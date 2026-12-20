/* The app shell: four screens and the controls around the music.
 *
 *   Open music  →  How should pages turn?  →  Get ready  →  Play
 *   (home)          (mode)                     (ready)       (play)
 *
 * A fifth, About (about), explains the app to someone new and opens from home.
 *
 * The music (#score) is always laid out underneath, so its width and the
 * detected lines are already right when Play opens. Which screen shows is
 * body[data-screen]; which mode is active is body[data-mode] (settings.js
 * applyModeUI). Everything here works at any window size: layout is CSS, and
 * anything that depends on geometry is measured when it's needed.
 */
import { cfg, state } from './appState.js';
import { $, toast, setPill, syncRunUI, applyBand, refreshControlStates } from './ui.js';
import { loadPdf, renderAll } from './pdf.js';
import { startCamera } from './camera.js';
import { runPursuitCalibration, recenter, orientKey } from './calibration.js';
import { runAccuracyTest } from './accuracyTest.js';
import { runWinkCalibration } from './winkCalibrate.js';
import { setFollowing, clearSnapTarget } from './followController.js';
import { followGate } from './tracking/index.js';
import {
  applyModeUI, applySnapshot, snapshotSettings, persistSettings, resetDefaults, resetTrackingRuntime,
} from './settings.js';
import { runAnalysis, toggleAutoScroll, pauseAutoScrollUI } from './autoScrollUI.js';
import { repositionAutoScroll } from './autoScrollController.js';
import {
  pieceKey, rememberPiece, readRecent, loadPdfBytes, forgetPiece,
  loadPieceSettings, savePieceSettings, clearPieceSettings, ago,
} from './pieceStore.js';

const MODE_NAMES = { eyes: 'Eyes', wink: 'Wink', tempo: 'Tempo', pedal: 'Pedal or keys' };
const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

let currentKey = null;      // the open piece's storage key (pieceStore.js)
let chosenMode = null;      // highlighted card on the mode screen, applied on Continue

/* ---------------------------------------------------------------------- *
 *  Screens
 * ---------------------------------------------------------------------- */
export function currentScreen() { return document.body.dataset.screen; }

export function go(screen) {
  const from = currentScreen();
  if (from === 'play' && screen !== 'play') { pauseAll(); closeSheet(); }
  document.body.dataset.screen = screen;
  if (screen === 'home') renderRecent();
  if (screen === 'about') { $('aboutScreen').scrollTop = 0; $('aboutTitle').focus({ preventScroll: true }); }
  if (screen === 'mode') enterMode();
  if (screen === 'ready') enterReady();
  if (screen === 'play') enterPlay(from);
  window.scrollTo({ top: screen === 'play' ? window.scrollY : 0 });
}

/* ---------------------------------------------------------------------- *
 *  Open music
 * ---------------------------------------------------------------------- */
async function openPiece(buffer, name) {
  $('loadingNote').classList.remove('hidden');
  const size = buffer.byteLength;
  const bytes = buffer.slice(0); // pdf.js takes ownership of (and may detach) the one it's given
  const before = state.pdfDoc;
  try {
    await loadPdf(buffer);
  } finally {
    $('loadingNote').classList.add('hidden');
  }
  if (!state.pdfDoc || state.pdfDoc === before) return;

  // A different piece: leave the last one's playback and position behind.
  pauseAll();
  window.scrollTo(0, 0);
  currentKey = pieceKey(state.pdfHash, name, size);
  const saved = loadPieceSettings(currentKey);
  if (saved) applySnapshot(saved, true);
  lastSaved = JSON.stringify(snapshotSettings());
  document.querySelectorAll('.pieceName').forEach((el) => { el.textContent = name.replace(/\.pdf$/i, ''); });
  document.title = name.replace(/\.pdf$/i, '') + ' · Sightline';
  rememberPiece({ key: currentKey, name, pages: state.pdfDoc.numPages, bytes }).then(renderRecent);
  go('mode');
}

function readFile(f) {
  if (!f) return;
  if (f.type && f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) { toast('That is not a PDF'); return; }
  const reader = new FileReader();
  reader.onload = () => openPiece(reader.result, f.name);
  reader.onerror = () => toast('Could not read that file. Try another one.');
  reader.readAsArrayBuffer(f);
}

function renderRecent() {
  const list = readRecent();
  const ul = $('recentList');
  ul.innerHTML = '';
  $('recentBox').classList.toggle('hidden', !list.length);
  // The big invitation is for someone new; after that the header button is enough.
  $('aboutCard').classList.toggle('hidden', !!list.length);
  list.forEach((e) => {
    const li = document.createElement('li');
    const open = document.createElement('button');
    open.className = 'link rOpen';
    const text = document.createElement('span');
    text.className = 'rText';
    const nm = document.createElement('span');
    nm.className = 'rName';
    nm.textContent = e.name.replace(/\.pdf$/i, '');
    const meta = document.createElement('span');
    meta.className = 'rMeta';
    meta.textContent = `${e.pages ? e.pages + (e.pages === 1 ? ' page · ' : ' pages · ') : ''}opened ${ago(e.openedAt)}`;
    text.append(nm, meta);
    open.append(text);
    open.onclick = () => openRecent(e);
    const forget = document.createElement('button');
    forget.className = 'link rForget';
    forget.textContent = 'Remove';
    forget.setAttribute('aria-label', 'Remove ' + nm.textContent + ' from recent pieces');
    forget.onclick = async () => { await forgetPiece(e.key); renderRecent(); };
    li.append(open, forget);
    ul.appendChild(li);
  });
}

async function openRecent(e) {
  const bytes = await loadPdfBytes(e.key);
  if (bytes) { openPiece(bytes, e.name); return; }
  // Not stored (storage refused, or cleared by the browser): ask for the file.
  toast(`Choose "${e.name}" again`);
  $('file').click();
}

function initHome() {
  $('loadBtn').onclick = () => $('file').click();
  $('file').onchange = (ev) => {
    const f = ev.target.files[0];
    ev.target.value = ''; // choosing the same file again must still fire
    if (!f) return;
    readFile(f);
  };
  const dz = $('dropZone');
  ['dragenter', 'dragover'].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((t) => dz.addEventListener(t, () => dz.classList.remove('over')));
  dz.addEventListener('drop', (e) => { e.preventDefault(); readFile(e.dataTransfer.files[0]); });
  // A PDF dropped anywhere on the home screen counts, not just on the box.
  window.addEventListener('dragover', (e) => { if (currentScreen() === 'home') e.preventDefault(); });
  window.addEventListener('drop', (e) => {
    if (currentScreen() !== 'home' || e.defaultPrevented) return;
    e.preventDefault();
    readFile(e.dataTransfer.files[0]);
  });
}

/* ---------------------------------------------------------------------- *
 *  About
 *  It has its own address (#about) so the phone's back button returns to the
 *  home screen instead of leaving the app, and so it can be linked to.
 * ---------------------------------------------------------------------- */
const ABOUT_HASH = '#about';
let aboutOpener = null; // what to give focus back to; null when opened by a link

function closeAbout() {
  // Opened from home: step back over the entry it added. Opened by a link:
  // there is nothing of ours to step back to, so just drop the #about.
  if (aboutOpener) { history.back(); return; }
  history.replaceState(null, '', location.pathname + location.search);
  syncAbout();
}

function syncAbout() {
  const wanted = location.hash === ABOUT_HASH;
  if (wanted && currentScreen() === 'home') go('about');
  else if (!wanted && currentScreen() === 'about') {
    go('home');
    if (aboutOpener) aboutOpener.focus();
    aboutOpener = null;
  }
}

function initAbout() {
  ['aboutBtn', 'aboutCard'].forEach((id) => {
    $(id).onclick = () => { aboutOpener = $(id); location.hash = ABOUT_HASH; };
  });
  $('aboutBack').onclick = closeAbout;
  $('aboutOpen').onclick = () => { closeAbout(); $('file').click(); };
  window.addEventListener('hashchange', syncAbout);
  window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && currentScreen() === 'about') closeAbout(); });
  syncAbout();
}

/* ---------------------------------------------------------------------- *
 *  How should pages turn?
 * ---------------------------------------------------------------------- */
function markMode(m) {
  chosenMode = m;
  document.querySelectorAll('.modeCard').forEach((c) => c.setAttribute('aria-checked', String(c.dataset.mode === m)));
}
function enterMode() { markMode(state.mode); }

function applyChosenMode() {
  const m = chosenMode || state.mode;
  if (m !== state.mode) {
    pauseAll();
    state.mode = m;
    resetTrackingRuntime();
    applyModeUI();
  }
}

function initMode() {
  document.querySelectorAll('.modeCard').forEach((c) => {
    c.addEventListener('click', () => markMode(c.dataset.mode));
    c.addEventListener('dblclick', () => { markMode(c.dataset.mode); applyChosenMode(); go('ready'); });
  });
  // Arrow keys move between the cards like any radio group.
  $('modeScreen').addEventListener('keydown', (e) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
    const cards = [...document.querySelectorAll('.modeCard')];
    const i = cards.findIndex((c) => c.dataset.mode === chosenMode);
    const next = cards[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : cards.length - 1)) % cards.length];
    markMode(next.dataset.mode); next.focus(); e.preventDefault(); e.stopPropagation();
  });
  $('modeContinue').onclick = () => { applyChosenMode(); go('ready'); };
}

/* ---------------------------------------------------------------------- *
 *  Get ready
 * ---------------------------------------------------------------------- */
const needs = (el) => (el.dataset.needs || '').split(/\s+/);

function calibratedHere() {
  return state.calibrated && (!state.calibOrient || state.calibOrient === orientKey());
}

// What still stands between the player and Start, in words, or '' if nothing.
function startBlocker() {
  if (!state.pdfDoc) return 'Open a piece first.';
  switch (state.mode) {
    case 'eyes':
      if (!state.camReady) return 'Turn on the camera.';
      if (!calibratedHere()) return state.calibrated ? `Calibrate once with the screen ${orientKey()}.` : 'Calibrate.';
      if (!state.verified) return 'Finish the accuracy check.';
      return '';
    case 'wink':
      return state.camReady ? '' : 'Turn on the camera.';
    case 'tempo':
      if (!state.autoScroll.analyzed) return 'Reading the music…';
      return state.autoScroll.measuresPerSystem.length ? '' : 'No lines of music were found in this PDF.';
    default:
      return '';
  }
}

function stepDone(id) {
  switch (id) {
    case 'stepCamera': return state.camReady;
    case 'stepCalib': return calibratedHere() && state.verified;
    case 'stepWink': return state.winkClosedThreshold != null;
    case 'stepTempo': return state.autoScroll.analyzed && state.autoScroll.measuresPerSystem.length > 0;
    case 'stepPedal': return true;
    default: return false;
  }
}

function updateReady() {
  const mode = state.mode;
  document.querySelectorAll('#readyScreen [data-needs]').forEach((el) => {
    el.classList.toggle('hidden', !needs(el).includes(mode));
  });
  let n = 0, current = null;
  document.querySelectorAll('#readyScreen .step').forEach((el) => {
    if (el.classList.contains('hidden')) return;
    el.querySelector('.stepNum').textContent = String(++n);
    const done = stepDone(el.id);
    el.classList.toggle('done', done);
    const optional = el.id === 'stepWink';
    const isCurrent = !done && !current && !optional;
    if (isCurrent) current = el;
    el.classList.toggle('current', isCurrent);
  });
  const intro = {
    eyes: 'Two quick steps, then play. Your calibration is kept on this device for next time.',
    wink: 'Turn on the camera and play. Right wink: next line. Left wink: back a line.',
    tempo: 'Sightline read the lines and measures from your PDF. Set the tempo and press Start.',
    pedal: 'Nothing to set up.',
  }[mode];
  $('readyIntro').textContent = intro;
  $('previewOff').classList.toggle('hidden', state.camReady);
  if (state.camReady) $('camBtn').textContent = 'Camera on';
  $('camBtn').disabled = state.camReady;
  if (state.mode === 'eyes' && calibratedHere() && state.verified && !$('calibResult').textContent) {
    $('calibResult').textContent = 'Using your saved calibration.';
    $('calibResult').className = 'stepResult good';
  }
  const why = startBlocker();
  $('startBtn').disabled = !!why;
  $('startWhy').textContent = why;
}

function enterReady() {
  updateReady();
  if (state.mode === 'tempo' && state.pdfDoc && !state.autoScroll.analyzed) runAnalysis().then(updateReady);
}

// Light and distance meters next to the camera preview: the two things that
// most decide tracking quality, shown as words a player can act on.
function meterWord(v, lo, hi, words) {
  if (v < lo) return [words[0], 'warn'];
  if (v > hi) return [words[2], 'warn'];
  return [words[1], 'good'];
}
function setMeter(wordId, barId, frac, [word, cls]) {
  const w = $(wordId);
  w.textContent = word; w.className = 'meterWord ' + cls;
  const b = $(barId);
  b.style.width = Math.round(Math.max(0.04, Math.min(1, frac)) * 100) + '%';
  b.className = cls;
}
function updateMeters() {
  if (currentScreen() !== 'ready' || !state.camReady) return;
  if (!state.facePresent) {
    setMeter('lightWord', 'lightBar', 0, ['No face', 'warn']);
    setMeter('distWord', 'distBar', 0, ['No face', 'warn']);
    return;
  }
  const br = state.frameBrightness;
  setMeter('lightWord', 'lightBar', br / 255, meterWord(br, 70, 230, ['Too dark', 'Good', 'Too bright']));
  const sz = state.faceBox.size;
  setMeter('distWord', 'distBar', sz / 0.7, meterWord(sz, 0.18, 0.55, ['Too far', 'Good', 'Too close']));
}

function startCalibration() {
  pauseAll();
  runPursuitCalibration();
}

function initReady() {
  document.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => go(b.dataset.go); });
  $('camBtn').onclick = startCamera;
  $('calibBtn').onclick = startCalibration;
  $('testBtn').onclick = () => { pauseAll(); runAccuracyTest(); };
  $('winkCalibrateBtn').onclick = runWinkCalibration;
  $('startBtn').onclick = () => { if (!startBlocker()) go('play'); };

  // Calibrating and checking are one step for the player: the check opens on
  // its own when the dot finishes (calibration.js dispatches this).
  document.addEventListener('sightline:calibrated', () => {
    $('calibResult').textContent = '';
    runAccuracyTest();
  });
  document.addEventListener('sightline:verified', (e) => {
    const { grade, thirdRate } = e.detail || {};
    const good = thirdRate >= 0.9;
    $('calibResult').textContent = `${String(grade).replace(/\s*🎯/, '')}: right line about ${Math.round((thirdRate || 0) * 100)}% of the time.`;
    $('calibResult').className = 'stepResult ' + (good ? 'good' : 'warn');
    updateReady();
  });
  document.addEventListener('sightline:winkchecked', (e) => {
    const ok = e.detail && e.detail.ok;
    $('winkResult').textContent = ok ? 'Winks tuned to your eyes.' : 'That check did not work. Winks still use the standard settings.';
    $('winkResult').className = 'stepResult ' + (ok ? 'good' : 'warn');
    updateReady();
  });
  ['sightline:controls', 'sightline:analyzed'].forEach((t) => document.addEventListener(t, updateReady));
  window.addEventListener('sightline:camready', updateReady);
  setInterval(updateMeters, 250);
}

/* ---------------------------------------------------------------------- *
 *  Play
 * ---------------------------------------------------------------------- */
function enterPlay(from) {
  $('tbModeName').textContent = MODE_NAMES[state.mode];
  $('recenterBtn').classList.toggle('hidden', state.mode !== 'eyes');
  showChrome();
  // The music may have been laid out while a screen covered it at another
  // window size; make sure positions are current before anything turns.
  // Starting a piece from the top: put its first line on the reading line
  // instead of showing the empty space above the first page.
  const atTop = window.scrollY < 4;
  if (from !== 'play') {
    reflowKeepingPlace().then(() => {
      const sys = state.systemCentersDoc;
      if (atTop && sys.length && !state.autoScroll.playing) window.scrollTo(0, Math.max(0, sys[0] - readingLineY()));
    });
  }
  if (state.mode === 'eyes' || state.mode === 'wink') {
    if (followGate()[0]) setFollowing(true);
  } else if (state.mode === 'tempo') {
    if (!state.autoScroll.playing) toggleAutoScroll();
  } else {
    setPill('good', 'Ready');
  }
  syncRunUI();
  updatePausedCard();
}

// Stop whatever is turning pages, whichever mode it belongs to.
export function pauseAll() {
  if (state.following) setFollowing(false);
  if (state.autoScroll.playing) pauseAutoScrollUI();
  syncRunUI();
}

// The pedal, Space, the pause button and a tap on the music all mean the
// same thing: pause or carry on with whatever turns pages in this mode.
export function togglePlayback() {
  if (state.mode === 'tempo') { toggleAutoScroll(); updatePausedCard(); return; }
  if (state.mode === 'pedal') { stepLine(1); return; }
  if (state.following) { setFollowing(false); updatePausedCard(); return; }
  const [ok, why] = followGate();
  if (!ok) { toast(why); return; }
  if (state.mode === 'eyes' && !calibratedHere()) { toast(`Calibrate once with the screen ${orientKey()}`); return; }
  setFollowing(true);
  updatePausedCard();
}

function updatePausedCard(auto = false) {
  const title = $('pausedTitle'), text = $('pausedText');
  if (auto) {
    title.textContent = "Paused: can't see you";
    text.textContent = 'Sightline carries on by itself when it sees you again, or press the pedal or Space.';
  } else if (state.mode === 'tempo') {
    title.textContent = state.autoScroll.schedule ? 'Paused' : 'Ready';
    text.textContent = 'Press the pedal or Space to ' + (state.autoScroll.schedule ? 'carry on.' : 'start from the top.');
  } else {
    title.textContent = 'Paused';
    text.textContent = 'Press the pedal or Space to carry on. You can drag the reading line while paused.';
  }
  $('resumeBtn').textContent = state.mode === 'tempo' && !state.autoScroll.schedule ? 'Start' : 'Continue';
}

// One line (system) forward or back, for the pedal, arrow keys and taps.
// Uses the lines found in the PDF; without them, moves most of a screen.
export function stepLine(dir) {
  if (state.mode === 'tempo' && state.autoScroll.playing) return;
  const lineY = window.innerHeight * (state.mode === 'tempo' ? cfg.autoScrollBandPos : cfg.bandPos);
  const here = window.scrollY + lineY;
  const sys = state.systemCentersDoc;
  let top;
  if (sys.length) {
    const target = dir > 0 ? sys.find((y) => y > here + 8) : [...sys].reverse().find((y) => y < here - 8);
    if (target == null) return;
    top = target - lineY;
  } else {
    top = window.scrollY + dir * window.innerHeight * 0.6;
  }
  const docMax = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  clearSnapTarget();
  window.scrollTo({ top: Math.max(0, Math.min(docMax, top)), behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/* Toolbar: shows on any touch, mouse move or key, hides after 3 s of quiet
 * while playing, and stays put while paused or while Fine-tune is open. */
let chromeTimer = 0;
function showChrome() {
  document.body.classList.remove('chromeHidden');
  clearTimeout(chromeTimer);
  chromeTimer = setTimeout(() => document.body.classList.add('chromeHidden'), 3000);
}

function openSheet() {
  $('finetune').hidden = false;
  document.body.classList.add('sheetOpen');
  $('tbFine').setAttribute('aria-expanded', 'true');
}
function closeSheet() {
  $('finetune').hidden = true;
  document.body.classList.remove('sheetOpen');
  $('tbFine').setAttribute('aria-expanded', 'false');
}
export function toggleSheet() { if ($('finetune').hidden) openSheet(); else closeSheet(); }

function nudgeZoom(delta) {
  const zm = $('zm');
  const v = Math.max(+zm.min, Math.min(+zm.max, (parseFloat(zm.value) || 100) + delta));
  if (v === parseFloat(zm.value)) return;
  zm.value = String(v);
  zm.dispatchEvent(new Event('input', { bubbles: true }));
  reflowKeepingPlace();
}

function initPlay() {
  $('runBtn').onclick = togglePlayback;
  $('resumeBtn').onclick = togglePlayback;
  $('recenterBtn').onclick = recenter;
  $('tbMode').onclick = () => go('mode');
  $('tbExit').onclick = () => go('home');
  $('tbFine').onclick = toggleSheet;
  $('fineClose').onclick = closeSheet;
  $('zoomIn').onclick = () => nudgeZoom(10);
  $('zoomOut').onclick = () => nudgeZoom(-10);
  $('fineCheck').onclick = () => { closeSheet(); go('ready'); };
  $('fineMode').onclick = () => { closeSheet(); go('mode'); };
  $('fineReset').onclick = () => {
    clearPieceSettings(currentKey);
    resetDefaults();
    lastSaved = JSON.stringify(snapshotSettings());
    toast('This piece is back to the standard settings');
  };

  document.addEventListener('sightline:following', (e) => {
    const auto = !!(e.detail && e.detail.auto);
    updatePausedCard(auto);
    if (auto) toast("Paused: can't see you");
  });
  document.addEventListener('sightline:pause', pauseAll);
  document.addEventListener('sightline:relayout', reflowKeepingPlace);

  ['pointermove', 'pointerdown', 'keydown', 'touchstart'].forEach((t) => window.addEventListener(t, () => {
    if (currentScreen() === 'play') showChrome();
  }, { passive: true }));

  // A tap or click on the music. In Pedal mode the lower half moves on a
  // line and the upper half moves back; everywhere else a tap pauses or
  // carries on. `click` rather than `pointerdown` so a finger dragging to
  // scroll on a phone doesn't count as a tap.
  const IGNORE = '.toolbar, .sheet, .pausedCard, .pill, #band, #pursuitCalib, #acctest, #accres, #winkTest, #winkTestRes, #recal, #camview, button, input, select, a, summary';
  document.addEventListener('click', (e) => {
    if (currentScreen() !== 'play') return;
    if (e.target.closest && e.target.closest(IGNORE)) return;
    musicTap(e.clientY);
  });
  // bandDrag.js turns a tap on the reading band (that didn't drag it) into this.
  document.addEventListener('sightline:tap', (e) => musicTap(e.detail.y));
}

function musicTap(y) {
  if (state.mode === 'pedal') { stepLine(y > window.innerHeight / 2 ? 1 : -1); return; }
  togglePlayback();
}

/* ---------------------------------------------------------------------- *
 *  Reflow that keeps your place.
 *  Rotating, resizing, or changing the music size re-renders every page at a
 *  new width, which moves every line. Before re-rendering, note which page
 *  and how far down it the reading line is; afterwards, scroll so the same
 *  spot is under the reading line again. Page-relative, so it holds at any
 *  width or orientation.
 * ---------------------------------------------------------------------- */
function readingLineY() {
  return window.innerHeight * (state.mode === 'tempo' ? cfg.autoScrollBandPos : cfg.bandPos);
}
function captureAnchor() {
  const canvases = [...document.querySelectorAll('#score canvas')];
  const y = readingLineY();
  for (let i = 0; i < canvases.length; i++) {
    const r = canvases[i].getBoundingClientRect();
    if (y < r.bottom || i === canvases.length - 1) return { page: i, frac: r.height ? (y - r.top) / r.height : 0 };
  }
  return null;
}
function restoreAnchor(a) {
  if (!a) return;
  const c = document.querySelectorAll('#score canvas')[a.page];
  if (!c) return;
  const r = c.getBoundingClientRect();
  window.scrollTo(0, Math.max(0, window.scrollY + r.top + a.frac * r.height - readingLineY()));
}
// By the time a resize event fires the viewport already has its new size
// while the pages still have their old one, so the place has to be measured
// BEFORE: it's kept up to date on every scroll, and frozen while a resize
// is under way (the browser's own scroll clamping during a resize would
// otherwise overwrite it with a wrong value).
let savedAnchor = null;
let lastResizeAt = 0;
let reflowing = null;
const resizeRecent = () => performance.now() - lastResizeAt < 1500;
window.addEventListener('resize', () => { lastResizeAt = performance.now(); }, { capture: true });
window.addEventListener('scroll', () => {
  if (!reflowing && !resizeRecent() && currentScreen() === 'play') savedAnchor = captureAnchor();
}, { passive: true });

export function reflowKeepingPlace() {
  if (!state.pdfDoc) return Promise.resolve();
  const anchor = (resizeRecent() && savedAnchor) ? savedAnchor : captureAnchor();
  const run = (async () => {
    await renderAll();
    restoreAnchor(anchor);
    savedAnchor = anchor;
    clearSnapTarget();
    repositionAutoScroll();
  })();
  reflowing = run;
  return run.finally(() => { if (reflowing === run) reflowing = null; });
}

/* ---------------------------------------------------------------------- *
 *  Auto-save: per piece, plus the global starting point for new pieces.
 * ---------------------------------------------------------------------- */
let lastSaved = '';
function autoSave() {
  const snap = snapshotSettings();
  const json = JSON.stringify(snap);
  if (json === lastSaved) return;
  lastSaved = json;
  if (currentKey) savePieceSettings(currentKey, snap);
  persistSettings();
}

export function initShell() {
  initHome();
  initAbout();
  initMode();
  initReady();
  initPlay();
  lastSaved = JSON.stringify(snapshotSettings());
  setInterval(autoSave, 2000);
  setInterval(() => {
    if (!reflowing && !resizeRecent() && currentScreen() === 'play') savedAnchor = captureAnchor();
  }, 500);
  window.addEventListener('pagehide', autoSave);
  renderRecent();
  applyBand();
  refreshControlStates();
  syncRunUI();
}
