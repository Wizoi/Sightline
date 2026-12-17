import { cfg, state } from './appState.js';

export const $ = (id) => document.getElementById(id);

export const scoreEl = $('score'), bandEl = $('band'), emptyEl = $('empty');
export const statusDot = $('statusDot'), statusText = $('statusText');
export const zoneText = $('zoneText'), velText = $('velText');
export const video = $('cam'), gazeEl = $('gaze'), sysMarksEl = $('sysMarks');

export function setStatus(cls, text) {
  statusDot.className = 'dot ' + cls;
  statusText.textContent = text;
}

export function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 1400);
}

// Whether time-based auto-scroll is the active mode. The mode cards (see
// shell.js) set state.mode; Tempo is the one mode where the page moves on its
// own clock instead of on gaze, a wink or the pedal, so everything that needs
// to know which loop owns scrolling (the reading band, the pause toggle) asks
// here rather than re-deriving it.
export function isTempoMode() {
  return state.mode === 'tempo';
}

// The reading band + "line-end" marker belong to Eyes and Wink: they show
// where the page turns. Tempo and Pedal have no gaze to place, so the band
// would only be clutter there.
export function applyBand() {
  const gazeMode = state.mode === 'eyes' || state.mode === 'wink';
  bandEl.style.display = (state.showBand && gazeMode) ? 'block' : 'none';
  bandEl.style.top = (cfg.bandPos * 100) + 'vh';
  bandEl.style.height = (cfg.deadZoneFrac * 2 * 100) + 'vh';
  $('rightMark').style.left = (cfg.rightZoneFrac * 100) + 'vw';
  // Wink mode turns the page on a deliberate wink, not on where the gaze
  // lands, so the line-end trigger has nothing to mark there.
  $('rightMark').style.display = (state.trackingType === 'wink') ? 'none' : 'block';
}

// The status light in the corner of the Play screen. Five states, one word
// or two each, so it can be read at a glance from a music stand:
// good (Following), warn (Looking away / Adjusting), bad (Can't see you),
// idle (Paused / Ready).
export function setPill(cls, text) {
  const dot = $('pillDot'), t = $('pillText');
  if (!dot || !t) return;
  if (t.textContent !== text) t.textContent = text;
  const c = 'dot ' + (cls || '');
  if (dot.className !== c) dot.className = c;
}

// Keeps the Play screen's pause/continue control, the paused card and the
// body.paused class in step with whatever is (or isn't) turning pages.
// Called from every place that starts or stops following or auto-scroll,
// including the controller loops (reaching the end of a piece stops
// auto-scroll without any click).
export function syncRunUI() {
  const running = state.following || state.autoScroll.playing;
  // Pedal mode has nothing to pause: every turn is a deliberate press.
  const paused = !running && state.mode !== 'pedal';
  document.body.classList.toggle('paused', paused);
  const label = $('runLabel');
  if (label) label.textContent = running ? 'Pause' : (state.mode === 'tempo' && !state.autoScroll.schedule ? 'Start' : 'Continue');
  if (paused) setPill('', 'Paused');
  else if (state.mode === 'pedal') setPill('good', 'Ready');
}
// Old name, kept so the auto-scroll modules read unchanged.
export const syncAutoScrollButton = syncRunUI;

export function showRecalBanner(reasons) {
  $('recalMsg').textContent = 'Setup changed (' + reasons.join(', ') + ') — recalibrate for best accuracy.';
  $('recal').style.display = 'flex';
}
export function hideRecalBanner() {
  $('recal').style.display = 'none';
}

// Single place that decides which controls are clickable right now.
// Previously each module flipped `disabled` on whichever buttons it happened
// to know about, which left several controls looking available while doing
// nothing when clicked (Recenter and wink calibration before the camera is
// on; Analyze score with no PDF loaded). A button that appears enabled and
// silently no-ops reads as a broken app rather than as a missing
// prerequisite, so the rule here is: if it can't work yet, it's visibly
// disabled, with a title saying what's missing.
//
// Lives in ui.js on purpose: nearly every module already imports from here,
// and this file imports almost nothing, so calling it from camera/pdf/
// calibration/accuracy/settings can't create an import cycle.
export function refreshControlStates() {
  const camReady = !!state.camReady;
  const hasPdf = !!state.pdfDoc;
  const calibrated = !!state.calibrated;

  const gate = (id, ok, why) => {
    const el = $(id);
    if (!el) return;
    el.disabled = !ok;
    if (ok) {
      // Restore whatever explanatory title the markup shipped with, rather
      // than clearing it outright -- several of these buttons have a real
      // description that should come back once they're usable again.
      const original = el.getAttribute('data-title') || '';
      if (original) el.title = original; else el.removeAttribute('title');
      el.removeAttribute('data-blocked');
    } else {
      // Stash the original title once, then replace it with the reason this
      // control isn't available yet -- a disabled button that says nothing
      // leaves the user guessing which prerequisite they're missing.
      if (!el.hasAttribute('data-title')) el.setAttribute('data-title', el.title || '');
      el.title = why;
      el.setAttribute('data-blocked', why);
    }
  };

  gate('calibBtn', camReady, 'Start the camera first');
  gate('winkCalibrateBtn', camReady, 'Start the camera first');
  gate('testBtn', camReady && calibrated, 'Calibrate first');
  gate('recenterBtn', camReady && calibrated, 'Calibrate first');
  gate('analyzeScoreBtn', hasPdf, 'Load a PDF first');
  gate('showSys', hasPdf, 'Load a PDF first');

  // The start gate on the Get ready screen, and the step checkmarks, are
  // drawn by shell.js; it listens for this so it never has to guess when a
  // prerequisite changed.
  document.dispatchEvent(new CustomEvent('sightline:controls'));
}
