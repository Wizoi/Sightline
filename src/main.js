import './style.css';
import { state } from './appState.js';
import { $, toast, setStatus, showRecalBanner, hideRecalBanner } from './ui.js';
import {
  runPursuitCalibration, cancelPursuitCalibration,
  recenter, currentFingerprint, orientKey, restoreSavedCalibration,
} from './calibration.js';
import { getActiveTracking } from './tracking/index.js';
import { calibMismatch } from './lib/calibrationModel.js';
import { beginAccuracySequence } from './accuracyTest.js';
import { runWinkCalibration, beginWinkCalibrationSequence } from './winkCalibrate.js';
import { startFollowLoop } from './followController.js';
import { initSettingsUI, loadSettings } from './settings.js';
import { initAutoScrollUI } from './autoScrollUI.js';
import { startAutoScrollLoop } from './autoScrollController.js';
import { initBandDrag } from './bandDrag.js';
import {
  initShell, currentScreen, go, pauseAll, togglePlayback, stepLine, toggleSheet, reflowKeepingPlace,
} from './shell.js';

initSettingsUI();
initAutoScrollUI();
initBandDrag();

/* ---------------------------------------------------------------------- *
 *  Overlays: calibration, accuracy check, wink check, setup-changed notice
 * ---------------------------------------------------------------------- */
function calibrateNow() { pauseAll(); runPursuitCalibration(); }

$('pursuitCancel').onclick = cancelPursuitCalibration;
$('accStart').onclick = beginAccuracySequence;
$('accRecal').onclick = () => { $('accres').style.display = 'none'; calibrateNow(); };
$('accClose').onclick = () => { $('accres').style.display = 'none'; };
$('winkTestStart').onclick = beginWinkCalibrationSequence;
$('winkTestRetry').onclick = () => { $('winkTestRes').style.display = 'none'; runWinkCalibration(); };
$('winkTestClose').onclick = () => { $('winkTestRes').style.display = 'none'; };
$('recalNow').onclick = () => {
  hideRecalBanner();
  // On the Play screen, calibrate right there; elsewhere the Get ready
  // screen is where calibrating lives.
  if (currentScreen() === 'play') calibrateNow(); else go('ready');
};
$('recalDismiss').onclick = hideRecalBanner;

if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
  navigator.mediaDevices.addEventListener('devicechange', () => {
    if (state.calibrated) showRecalBanner(['camera list changed']);
  });
}

/* ---------------------------------------------------------------------- *
 *  Keyboard and pedal. Page-turn pedals send PageDown/PageUp (or arrows,
 *  or Space); all of them work in every mode.
 * ---------------------------------------------------------------------- */
const overlayOpen = () => ['pursuitCalib', 'acctest', 'accres', 'winkTest', 'winkTestRes']
  .some((id) => { const el = $(id); return el && getComputedStyle(el).display !== 'none'; });

window.addEventListener('keydown', (e) => {
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (e.code === 'Escape') {
    cancelPursuitCalibration();
    if (!$('finetune').hidden) toggleSheet();
    return;
  }
  if (currentScreen() !== 'play' || overlayOpen()) return;
  // Buttons keep Enter/Space for themselves; everything else is playback.
  if (e.code === 'Space' && tag !== 'BUTTON') { e.preventDefault(); togglePlayback(); return; }
  if (e.code === 'ArrowDown' || e.code === 'PageDown') { e.preventDefault(); stepLine(1); return; }
  if (e.code === 'ArrowUp' || e.code === 'PageUp') { e.preventDefault(); stepLine(-1); return; }
  const k = e.key.toLowerCase();
  if (k === 'f') toggleSheet();
  else if (k === 'r' && state.mode === 'eyes') recenter();
  else if (k === 'c' && state.mode === 'eyes' && state.camReady) calibrateNow();
  else if (k === 'b') $('showBand').click();
});

/* ---------------------------------------------------------------------- *
 *  Rotation and resizing, mid-piece.
 *  Debounced so a drag-resize re-renders once after it settles. The re-render
 *  keeps the reader's place (shell.js reflowKeepingPlace), and while it
 *  settles following holds still (followController.js isTurnHeld). Each
 *  orientation keeps its own calibration (calibration.js orientKey);
 *  camera.js stops reporting gaze the instant the orientation no longer
 *  matches. Once the rotation settles: switch to this orientation's saved
 *  calibration if there is one, so following carries on, or else say what's
 *  needed, keeping the other one for when they turn back.
 * ---------------------------------------------------------------------- */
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
    if (had) toast(`Rotated: using your ${orient} calibration`);
    return;
  }
  if (state.calibrated && had) {
    showRecalBanner([`screen turned to ${orient}. Calibrate once this way, or turn back to ${had} to keep going`]);
    rotationBanner = true;
  }
}

let resizeTimer;
let lastW = window.innerWidth, lastH = window.innerHeight;
function scheduleReflow() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(async () => {
    // Phone browsers resize the viewport height as the address bar slides in
    // and out while scrolling. That's not a layout change worth a re-render
    // (pages are fitted to the width), so only a width change reflows.
    const widthChanged = window.innerWidth !== lastW;
    const orientChanged = (window.innerHeight > window.innerWidth) !== (lastH > lastW);
    lastW = window.innerWidth; lastH = window.innerHeight;
    if (widthChanged || orientChanged) await reflowKeepingPlace();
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
initShell();
setStatus('', hadSaved ? 'saved settings loaded' : 'idle');
startFollowLoop();
startAutoScrollLoop();
