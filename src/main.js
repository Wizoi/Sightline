import './style.css';
import { state } from './appState.js';
import { $, toast, setStatus, showRecalBanner, hideRecalBanner, applyBand, refreshControlStates, isTempoMode } from './ui.js';
import { loadPdf, renderAll } from './pdf.js';
import { startCamera } from './camera.js';
import {
  runCalibration, runPursuitCalibration, cancelCalibration, cancelPursuitCalibration,
  recenter, currentFingerprint, orientKey, restoreSavedCalibration,
} from './calibration.js';
import { getActiveTracking } from './tracking/index.js';
import { calibMismatch } from './lib/calibrationModel.js';
import { runAccuracyTest, beginAccuracySequence } from './accuracyTest.js';
import { runWinkCalibration, beginWinkCalibrationSequence } from './winkCalibrate.js';
import { startFollowLoop, setFollowing } from './followController.js';
import { initSettingsUI, loadSettings } from './settings.js';
import { initAutoScrollUI, pauseAutoScrollUI } from './autoScrollUI.js';
import { startAutoScrollLoop, repositionAutoScroll } from './autoScrollController.js';
import { initTabsUI } from './tabsUI.js';
import { initBandDrag } from './bandDrag.js';

initSettingsUI();
initAutoScrollUI();
initTabsUI();
initBandDrag();

/* ---------------------------------------------------------------------- *
 *  Primary controls
 * ---------------------------------------------------------------------- */
$('loadBtn').onclick = () => $('file').click();
$('file').onchange = (e) => {
  const f = e.target.files[0]; if (!f) return;
  const reader = new FileReader();
  reader.onload = () => loadPdf(reader.result);
  reader.onerror = () => { setStatus('s-bad', 'could not read that file'); toast('Could not load PDF — try another file'); };
  reader.readAsArrayBuffer(f);
};
$('camBtn').onclick = startCamera;
// Smooth-pursuit is the PRIMARY calibration (see docs/personas/01-gaze-cv-engineer.md):
// real-use testing found it dramatically easier to complete, with accuracy
// indistinguishable from the 9-dot grid within that session's measurement
// noise. The 9-dot flow stays available as a fallback rather than being
// removed -- it's the proven path, and someone whose eyes don't pursue
// smoothly (or whose saved calibration predates this) still needs it.
$('calibBtn').onclick = runPursuitCalibration;
$('calibFallbackBtn').onclick = runCalibration;
$('calibCancel').onclick = cancelCalibration;
$('pursuitCancel').onclick = cancelPursuitCalibration;
$('runBtn').onclick = () => {
  const turningOn = !state.following;
  // Eye/wink tracking and time-based Auto-scroll are alternatives, not
  // used together — both drive window.scrollTo() on their own rAF loop,
  // so running both at once would have them fight over scroll position.
  if (turningOn && state.autoScroll.playing) {
    pauseAutoScrollUI();
    toast('Auto-scroll paused — switched to Follow eyes');
  } else {
    toast(turningOn ? 'Following' : 'Paused');
  }
  setFollowing(turningOn);
};
$('recenterBtn').onclick = recenter;
$('testBtn').onclick = runAccuracyTest;
$('accStart').onclick = beginAccuracySequence;
$('accRecal').onclick = () => { $('accres').style.display = 'none'; runPursuitCalibration(); };
$('accClose').onclick = () => { $('accres').style.display = 'none'; };
$('winkCalibrateBtn').onclick = runWinkCalibration;
$('winkTestStart').onclick = beginWinkCalibrationSequence;
$('winkTestRetry').onclick = () => { $('winkTestRes').style.display = 'none'; runWinkCalibration(); };
$('winkTestClose').onclick = () => { $('winkTestRes').style.display = 'none'; };
$('recalNow').onclick = () => { hideRecalBanner(); runPursuitCalibration(); };
$('recalDismiss').onclick = hideRecalBanner;

/* The pedal, Space, and a click anywhere on the score all mean the same
 * thing: "pause or resume what I'm doing". They used to be wired straight to
 * the Follow-eyes button, which is only that thing in Eye/Wink mode -- in
 * Tempo mode, pressing the pedal to pause the auto-scroll instead STARTED
 * eye following (which in turn paused the auto-scroll and handed scrolling
 * to the camera). The two modes are alternatives, so the toggle has to
 * resolve to whichever one is actually in play. */
function togglePlayback() {
  // Whatever is running wins, even if the user has since switched tabs to
  // look at something -- that's the thing they're asking to stop.
  if (state.autoScroll.playing) { $('autoScrollStart').click(); return; }
  if (state.following) { $('runBtn').click(); return; }
  // Nothing running: start the mode the user is actually in.
  const btn = isTempoMode() ? $('autoScrollStart') : $('runBtn');
  if (!btn.disabled) btn.click();
}

// Foot pedal / mouse click anywhere on the score = pause toggle
// (clicks on the control panel and overlays are ignored).
document.addEventListener('mousedown', (e) => {
  // #band handles its own presses (bandDrag.js) and re-fires this click
  // itself for a tap that didn't turn into a drag.
  if (e.target.closest && e.target.closest('#panel, #band, #calib, #pursuitCalib, #acctest, #accres, #winkTest, #winkTestRes, #recal')) return;
  togglePlayback();
});
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
  navigator.mediaDevices.addEventListener('devicechange', () => {
    if (state.calibrated) showRecalBanner(['camera list changed']);
  });
}

/* ---------------------------------------------------------------------- *
 *  Panel minimize
 * ---------------------------------------------------------------------- */
function toggleMin() {
  const min = $('panel').classList.toggle('min');
  document.documentElement.style.setProperty('--pane', min ? '46px' : '320px');
  $('minBtn').textContent = min ? '»' : '«';
  $('minBtn').title = (min ? 'Expand panel' : 'Collapse panel') + ' (M)';
  // Reflow the music to the new width, then re-snap auto-scroll to the
  // reflowed page (systemBands are page-relative, so no re-analyze needed).
  if (state.pdfDoc) renderAll().then(repositionAutoScroll);
}
$('minBtn').onclick = toggleMin;

/* ---------------------------------------------------------------------- *
 *  Keyboard fallback
 * ---------------------------------------------------------------------- */
window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
  // Escape backs out of either calibration overlay. Both are modal and
  // previously had no exit at all short of completing them, which left one
  // sitting open (and covered) behind whatever the user opened next.
  if (e.code === 'Escape') { cancelCalibration(); cancelPursuitCalibration(); return; }
  if (e.code === 'Space') { e.preventDefault(); togglePlayback(); }
  else if (e.code === 'ArrowDown') window.scrollBy(0, 60);
  else if (e.code === 'ArrowUp') window.scrollBy(0, -60);
  // Page-turn foot pedals commonly send PageUp/PageDown keycodes rather than
  // arrow keys — same scroll amount/direction as the Arrow fallback above.
  // preventDefault() since (unlike arrow keys) the browser's own default for
  // PageUp/PageDown is to scroll the viewport by a full page, which would
  // otherwise double up with the manual scrollBy() here.
  else if (e.code === 'PageDown') { e.preventDefault(); window.scrollBy(0, 60); }
  else if (e.code === 'PageUp') { e.preventDefault(); window.scrollBy(0, -60); }
  else if (e.key.toLowerCase() === 'c') runPursuitCalibration();
  else if (e.key.toLowerCase() === 'r') recenter();
  else if (e.key.toLowerCase() === 'b') { $('showBand').click(); }
  else if (e.key.toLowerCase() === 'm') toggleMin();
});

// Debounced so a drag-resize re-renders once after it settles, not on every
// intermediate event — renderAll() itself is also safe to call repeatedly
// (see its generation-counter guard), but there's no reason to re-render
// every PDF page several times a second while the window is mid-drag.
// Bound to both `resize` and `orientationchange` so a phone rotated in any
// direction reflows the same way a browser resize does. After the reflow,
// auto-scroll is re-snapped to the new layout (page-relative systemBands, so
// no re-analyze) — this is what keeps the reading line/highlight correct
// across rotations, window resizes, and sidebar collapse while paused.
// Rotation mid-session must not derail tracking (phones and tablets, any
// shape). Each orientation keeps its own calibration (see calibration.js
// orientKey); camera.js already stops reporting gaze the instant the
// orientation no longer matches. Once the rotation settles: switch to this
// orientation's saved calibration if there is one — following carries on —
// or else say what's needed, keeping the other one for when they turn back.
let rotationBanner = false;
function handleRotationForCalibration() {
  if (!state.camReady || !getActiveTracking().needsCalibration) return;
  const orient = orientKey();
  if (state.calibOrient === orient) {
    if (rotationBanner) { hideRecalBanner(); rotationBanner = false; }
    return;
  }
  const had = state.calibOrient;
  if (restoreSavedCalibration(orient)) {
    if (rotationBanner) { hideRecalBanner(); rotationBanner = false; }
    if (had) toast(`Rotated — using your ${orient} calibration`);
    return;
  }
  if (state.calibrated && had) {
    showRecalBanner([`screen rotated to ${orient} — calibrate once in this orientation, or turn back to ${had} to keep going`]);
    rotationBanner = true;
  }
}

let resizeTimer;
function scheduleReflow() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(async () => {
    if (state.pdfDoc) { await renderAll(); repositionAutoScroll(); }
    handleRotationForCalibration();
    if (state.calibrated && state.calibFp && state.calibOrient === orientKey()) {
      const reasons = calibMismatch(state.calibFp, currentFingerprint());
      if (reasons.length) showRecalBanner(reasons);
    }
  }, 400);
}
window.addEventListener('resize', scheduleReflow);
window.addEventListener('orientationchange', scheduleReflow);

/* ---------------------------------------------------------------------- *
 *  Boot
 * ---------------------------------------------------------------------- */
const hadSaved = loadSettings();
applyBand();
// Establish the initial enabled/disabled state of every control that has a
// prerequisite (camera, PDF, calibration), so nothing starts out looking
// clickable before it can actually do anything.
refreshControlStates();
$('showBand').textContent = state.showBand ? 'Hide band' : 'Show band';
setStatus('', hadSaved ? 'saved settings loaded' : 'idle');
startFollowLoop();
startAutoScrollLoop();
