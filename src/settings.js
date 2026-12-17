import { cfg, state } from './appState.js';
import { $, gazeEl, toast, applyBand, setStatus, refreshControlStates } from './ui.js';
import { detectSystems, renderSysMarks } from './systemDetection.js';
import { renderAll } from './pdf.js';
import { setCameraZoom } from './camera.js';
import { TRACKING_TYPES, getActiveTracking, setTrackingType } from './tracking/index.js';
import { resetWinkTrackingState } from './tracking/winkTracking.js';
import { resetIrisTrackingState } from './tracking/irisTracking.js';
import { cancelPursuitCalibration } from './calibration.js';

// Global settings: the starting point for any piece that has none of its
// own. Each piece's own copy lives in pieceStore.js, keyed by the PDF's
// content hash. A new key, not the old 'eyepagescroller.settings', because
// the redesign changed defaults that an old save would silently undo (one
// line at a time instead of smooth scrolling); the old one is read once as a
// migration source below, minus the fields whose meaning changed.
const SETTINGS_KEY = 'sightline.settings';
const LEGACY_SETTINGS_KEY = 'eyepagescroller.settings';
const LEGACY_DROP = new Set(['snap', 'drift', 'tracking']);

// ---------------------------------------------------------------------------
// Declarative settings registry (backlog F2 — see
// docs/reviews/2026-07-19-fable-review.md finding F2, and docs/personas/09-feature-strategy-lead.md). One table describes every persisted setting, slider or not, so
// save/load/presets/reset/reset-and-every-onclick-handler all iterate this
// same list instead of each hand-duplicating get/set/DOM-sync logic (the
// pre-refactor shape had that duplicated across bind(), currentToggles(),
// applyToggles(), and each control's own onclick handler).
//
// Each entry:
//   key      - the property name the value is saved under (in the `s` object
//              for kind:'slider', `t` for everything else). Chosen to exactly
//              match the pre-refactor persisted JSON keys so existing
//              localStorage data (both "Save settings" and per-piece
//              presets, saved before this refactor existed) keeps loading
//              unchanged -- this is the one thing this file must never
//              silently break, since it's a real user's own saved state.
//   kind     - 'slider' | 'toggle' | 'value' (also selects the s vs t bucket:
//              only 'slider' goes to `s`).
//   get()    - current value, used by collectRaw/currentToggles (save) and
//              to capture this entry's own default at registration time
//              (see `reg()`), which is what "Load defaults" restores.
//   set(v)   - restores `v` into the underlying cfg/state field *and* syncs
//              any dependent DOM (button text/class, formatted readout, a
//              disabled camera-zoom side effect, etc). This is the "quiet"
//              path: safe to call from load/preset-restore/reset because it
//              never fires a toast, a status-bar message, or invalidates
//              calibration -- exactly matching what applyToggles() (as
//              opposed to each setting's own onclick handler) did for these
//              fields before this refactor.
//   presence - (kind:'toggle'/'value' only) how a loaded `t` object decides
//              whether to apply this key at all. Reproduces each field's
//              original guard exactly, so an old save missing a field added
//              in a later app version leaves the current value alone
//              instead of clobbering it with a default:
//                'always'       - coerce unconditionally (missing => falsy).
//                                 drift/band/sys/snap have existed since the
//                                 `t` object's first shape.
//                'boolean'      - only if typeof === 'boolean' (pose/auto
//                                 were added later; old saves may lack them).
//                'string'       - only if typeof === 'string' (tracking).
//                'finite'       - only if Number.isFinite (cz/winkStrength/
//                                 bpm/beatsPerMeasure/tempoPct).
//                'finiteOrNull' - always applied, coercing to null when not
//                                 finite (winkClosedThreshold/
//                                 winkGapThreshold already forced a reset to
//                                 "uncalibrated" (null) when absent,
//                                 pre-refactor -- preserved as-is).
//   wire()   - (optional, called once from initSettingsUI) attaches the live
//              DOM listener for a control the user interacts with directly.
//              Calls set() for the shared part, then layers on any
//              interactive-only side effect (calibration invalidation,
//              a toast, resetWinkTrackingState()) that only makes sense when
//              the *user* changes the value, not when it's being restored
//              quietly from storage -- matching the pre-refactor asymmetry
//              between applyToggles() and each control's own onclick
//              handler for pose/tracking-type (both of which invalidate
//              calibration on a live change but not on a restore).
const registry = [];
function reg(entry) {
  entry.default = entry.get();
  registry.push(entry);
  return entry;
}
const sliderEntries = () => registry.filter((e) => e.kind === 'slider');
const toggleEntries = () => registry.filter((e) => e.kind !== 'slider');

function bind(id, key, fmt, transform) {
  const el = $(id), out = $(id + 'v');
  const apply = () => { const raw = parseFloat(el.value); cfg[key] = transform ? transform(raw) : raw; out.textContent = fmt(raw); };
  el.addEventListener('input', apply); apply();
  reg({
    key: id, kind: 'slider',
    get: () => parseFloat(el.value),
    set: (v) => { el.value = v; apply(); },
  });
}

function collectRaw() {
  const o = {};
  sliderEntries().forEach((e) => { o[e.key] = e.get(); });
  return o;
}
function applyRaw(o, rerender) {
  sliderEntries().forEach((e) => { if (o && Number.isFinite(o[e.key])) e.set(o[e.key]); });
  applyBand();
  if (rerender && state.pdfDoc) renderAll();
}

// All on/off + numeric/string state, so a snapshot captures everything.
function currentToggles() {
  const o = {};
  toggleEntries().forEach((e) => { o[e.key] = e.get(); });
  return o;
}
function applyToggles(t) {
  if (!t) return;
  toggleEntries().forEach((e) => {
    switch (e.presence) {
      case 'always': e.set(!!t[e.key]); break;
      case 'finiteOrNull': e.set(Number.isFinite(t[e.key]) ? t[e.key] : null); break;
      case 'finite': if (Number.isFinite(t[e.key])) e.set(t[e.key]); break;
      case 'boolean': if (typeof t[e.key] === 'boolean') e.set(t[e.key]); break;
      case 'string': if (typeof t[e.key] === 'string') e.set(t[e.key]); break;
      default: break; // unreachable -- every non-slider entry declares a presence
    }
  });
}


// Turn timing: one control for "does the page turn when I want it to",
// replacing three sliders whose interaction nobody could predict. Each step
// moves the dwell time and the line-end point together. Smoothing is left
// alone on purpose: calibration measures this user's real gaze noise and
// sets it (calibration.js), and a timing preference shouldn't undo that.
export const TURN_TIMINGS = [
  { name: 'Earliest', holdMs: 150, rightZone: 55 },
  { name: 'Early', holdMs: 250, rightZone: 58 },
  { name: 'Middle', holdMs: 350, rightZone: 62 },
  { name: 'Late', holdMs: 550, rightZone: 70 },
  { name: 'Latest', holdMs: 800, rightZone: 78 },
];

// Applies the mode-dependent bits of the page: which Fine-tune sections and
// toolbar groups show (CSS keys off body[data-mode]), and the tracking type
// behind Eyes/Wink. Mode is the single source of truth; the tracking type
// is derived from it so the two can never disagree.
export function applyModeUI() {
  document.body.dataset.mode = state.mode;
  if (state.mode === 'eyes') setTrackingType('iris');
  else if (state.mode === 'wink') setTrackingType('wink');
  applyBand();
  refreshControlStates();
}

function setSeg(segId, attr, value) {
  document.querySelectorAll(`#${segId} [data-${attr}]`).forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset[attr] === String(value)));
  });
}
function syncTimingUI() {
  setSeg('timingSeg', 'timing', state.turnTiming);
  setSeg('timingGroup', 'timing', state.turnTiming);
}
function syncStyleUI() {
  setSeg('styleSeg', 'style', state.snapOn ? 'line' : 'smooth');
  const smooth = $('smoothOnly');
  if (smooth) smooth.classList.toggle('hidden', state.snapOn);
}

function setSlider(id, v) {
  const el = $(id);
  if (!el) return;
  el.value = String(v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

// Interactive (user-driven) timing change: moves the underlying sliders
// through their normal input path so cfg, readouts and the band all follow.
export function setTurnTiming(i) {
  const t = TURN_TIMINGS[i];
  if (!t) return;
  state.turnTiming = i;
  setSlider('hd', t.holdMs);
  setSlider('rt', t.rightZone);
  syncTimingUI();
}

export function snapshotSettings() { return { s: collectRaw(), t: currentToggles() }; }
export function applySnapshot(o, rerender) {
  if (!o) return;
  if (o.s) { applyRaw(o.s, rerender); applyToggles(o.t); } else applyRaw(o, rerender);
  syncTimingUI(); syncStyleUI(); applyModeUI();
}

export function persistSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(snapshotSettings())); } catch { /* storage blocked: settings just won't outlive the tab */ }
}
export function loadSettings() {
  try {
    const o = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (o) { applySnapshot(o, false); return true; }
    const old = JSON.parse(localStorage.getItem(LEGACY_SETTINGS_KEY) || 'null');
    if (old && old.s) {
      const t = Object.fromEntries(Object.entries(old.t || {}).filter(([k]) => !LEGACY_DROP.has(k)));
      applySnapshot({ s: old.s, t }, false);
      return true;
    }
  } catch { /* nothing saved yet, or storage blocked: defaults */ }
  return false;
}
// Every registered setting back to the default captured at registration
// time, before anything was loaded. Quiet set() path: no toasts per field.
export function resetDefaults() {
  registry.forEach((e) => e.set(e.default));
  syncTimingUI(); syncStyleUI(); applyModeUI();
  document.dispatchEvent(new CustomEvent('sightline:relayout'));
}

// A checkbox-backed boolean setting: the checkbox is the view, `state[field]`
// the value. `after` runs on every set (restore or user change).
function regCheckbox(key, id, field, after) {
  const el = $(id);
  const entry = reg({
    key, kind: 'toggle', presence: 'boolean',
    get: () => !!state[field],
    set: (v) => { state[field] = !!v; if (el) el.checked = !!v; if (after) after(!!v); },
  });
  if (el) el.addEventListener('change', () => entry.set(el.checked));
  return entry;
}

export function initSettingsUI() {
  bind('dz', 'deadZoneFrac', (v) => v + '%', (v) => v / 100);
  bind('bp', 'bandPos', (v) => v + '%', (v) => v / 100);
  bind('sp', 'maxSpeed', (v) => v + ' px/s', (v) => v);
  bind('rt', 'rightZoneFrac', (v) => v + '%', (v) => v / 100);
  bind('sm', 'smoothWin', (v) => v, (v) => v);
  bind('hd', 'holdMs', (v) => v + ' ms', (v) => v);
  bind('mg', 'sheetMargin', (v) => v + '%', (v) => v / 100);
  bind('zm', 'zoom', (v) => v + '%', (v) => v / 100);
  ['dz', 'bp', 'rt'].forEach((id) => $(id).addEventListener('input', applyBand));
  // shell.js re-renders and keeps the reader's place on the page.
  $('zm').addEventListener('change', () => document.dispatchEvent(new CustomEvent('sightline:relayout')));

  // Mode (Eyes / Wink / Tempo / Pedal) — set from the mode cards (shell.js).
  reg({
    key: 'mode', kind: 'value', presence: 'string',
    get: () => state.mode,
    set: (v) => { if (['eyes', 'wink', 'tempo', 'pedal'].includes(v)) state.mode = v; applyModeUI(); },
  });

  reg({
    key: 'turnTiming', kind: 'value', presence: 'finite',
    get: () => state.turnTiming,
    set: (v) => { state.turnTiming = Math.max(0, Math.min(TURN_TIMINGS.length - 1, Math.round(v))); syncTimingUI(); },
  });
  document.querySelectorAll('[data-timing]').forEach((b) => {
    b.addEventListener('click', () => setTurnTiming(parseInt(b.dataset.timing, 10)));
  });

  // Turning style: one line (system) at a time, or smooth scrolling. Stored
  // under 'line', not the legacy 'snap' key, so old saves from before one
  // line at a time became the default don't switch it back off.
  const styleEntry = reg({
    key: 'line', kind: 'toggle', presence: 'boolean',
    get: () => state.snapOn,
    set: (v) => {
      state.snapOn = !!v;
      if (state.snapOn && state.pdfDoc && !state.systemCentersDoc.length) detectSystems();
      syncStyleUI();
    },
  });
  document.querySelectorAll('#styleSeg [data-style]').forEach((b) => {
    b.addEventListener('click', () => styleEntry.set(b.dataset.style === 'line'));
  });

  reg({
    key: 'cz', kind: 'value', presence: 'finite',
    get: () => parseFloat($('cz').value),
    set: (v) => { $('cz').value = v; },
  });
  $('cz').addEventListener('input', () => { if (!state.autoFrame) setCameraZoom(parseFloat($('cz').value) / 100); });

  regCheckbox('band', 'showBand', 'showBand', () => applyBand());
  regCheckbox('sys', 'showSys', 'showSys', () => renderSysMarks());
  regCheckbox('preview', 'webcamToggle', 'showPreview', (on) => { $('camview').classList.toggle('floating', on); });
  regCheckbox('dot', 'dotToggle', 'showGaze', (on) => { gazeEl.style.display = on ? 'block' : 'none'; });

  const autoEntry = regCheckbox('auto', 'autoFrameToggle', 'autoFrame', (on) => {
    $('czRow').classList.toggle('hidden', on);
    if (on) $('czv').textContent = 'auto'; else setCameraZoom(parseFloat($('cz').value) / 100);
  });
  autoEntry.set(state.autoFrame);

  const winkStrengthEntry = reg({
    key: 'winkStrength', kind: 'value', presence: 'finite',
    get: () => state.winkStrength,
    set: (v) => {
      state.winkStrength = v;
      $('ws').value = Math.round(v * 100);
      $('wsv').textContent = Math.round(v * 100) + '%';
    },
  });
  $('ws').addEventListener('input', () => { winkStrengthEntry.set(parseFloat($('ws').value) / 100); });
  $('wsv').textContent = $('ws').value + '%';

  // Calibrated wink thresholds: set only by the wink check, persisted here.
  reg({
    key: 'winkClosedThreshold', kind: 'value', presence: 'finiteOrNull',
    get: () => state.winkClosedThreshold,
    set: (v) => { state.winkClosedThreshold = v; },
  });
  reg({
    key: 'winkGapThreshold', kind: 'value', presence: 'finiteOrNull',
    get: () => state.winkGapThreshold,
    set: (v) => { state.winkGapThreshold = v; },
  });

  // Head-movement correction switches feature space, so a live change
  // invalidates the calibration (a restore from storage does not).
  const poseEl = $('poseToggle');
  const poseEntry = reg({
    key: 'pose', kind: 'toggle', presence: 'boolean',
    get: () => state.usePose,
    set: (v) => { state.usePose = !!v; poseEl.checked = !!v; },
  });
  poseEl.addEventListener('change', () => {
    poseEntry.set(poseEl.checked);
    state.calibrated = false; state.verified = false; state.coefX = state.coefY = null; state.gnorm = null;
    cancelPursuitCalibration();
    refreshControlStates();
    setStatus('s-warn', 'head-movement setting changed — recalibrate');
    toast('Calibrate again for this setting');
    document.dispatchEvent(new CustomEvent('sightline:setupchanged'));
  });

  // Auto-scroll tempo fields: live sliders and their side effects live in
  // autoScrollUI.js; these entries only let save/restore reach them.
  reg({
    key: 'bpm', kind: 'value', presence: 'finite',
    get: () => state.autoScroll.bpm,
    set: (v) => { state.autoScroll.bpm = v; $('bpmInput').value = v; $('bpmV').textContent = v + ' bpm'; },
  });
  reg({
    key: 'beatsPerMeasure', kind: 'value', presence: 'finite',
    get: () => state.autoScroll.beatsPerMeasure,
    set: (v) => { state.autoScroll.beatsPerMeasure = v; $('beatsPerMeasure').value = v; $('beatsPerMeasureV').textContent = String(v); },
  });
  reg({
    key: 'tempoPct', kind: 'value', presence: 'finite',
    get: () => state.autoScroll.tempoPct,
    set: (v) => { state.autoScroll.tempoPct = v; $('tempoPct').value = Math.round(v * 100); $('tempoPctV').textContent = Math.round(v * 100) + '%'; },
  });

  syncTimingUI(); syncStyleUI(); applyModeUI();
}

// Wink tracking state is per tracking type; switching modes must not leave
// one type's half-detected wink or gaze lingering into the other.
export function resetTrackingRuntime() {
  state.capturing = null;
  cancelPursuitCalibration();
  resetWinkTrackingState();
  resetIrisTrackingState();
  state.rawGaze = null; state.winkIntent = null;
  void getActiveTracking;
  void TRACKING_TYPES;
}
