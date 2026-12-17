import { cfg, state } from './appState.js';
import { $, setStatus, setPill, syncRunUI, zoneText, velText } from './ui.js';
import { createFollowState, decide } from './lib/followLogic.js';
import { describeWinkStatus } from './lib/winkStatus.js';

let followState = createFollowState();
let lastFrame = 0;

/* ---------------------------------------------------------------------- *
 *  Turn hold during rotation / resize.
 *  While the screen is rotating or the window is being resized, the music
 *  reflows under the reader and the camera frame changes shape; any gaze
 *  sample from that moment is measured against a layout that no longer
 *  exists. Rather than act on it, following holds still until things settle:
 *  until camera.js reports the frame shape settled, and for at least ~1 s
 *  after the last resize event. Following itself stays on, so the player
 *  carries on without pressing anything.
 * ---------------------------------------------------------------------- */
const RESIZE_HOLD_MS = 1000;
let holdUntil = 0;
let cameraUnsettled = false;
window.addEventListener('resize', () => { holdUntil = Math.max(holdUntil, performance.now() + RESIZE_HOLD_MS); });
window.addEventListener('orientationchange', () => { holdUntil = Math.max(holdUntil, performance.now() + RESIZE_HOLD_MS); });
window.addEventListener('sightline:camerashape', (e) => {
  cameraUnsettled = !(e.detail && e.detail.settled);
  if (!cameraUnsettled) holdUntil = Math.max(holdUntil, performance.now() + 300);
});
export function isTurnHeld(now = performance.now()) {
  return cameraUnsettled || now < holdUntil;
}

/* ---------------------------------------------------------------------- *
 *  Auto-pause when the face is lost.
 *  Eyes and Wink need a face. If it's gone for 2 s (the player looked at the
 *  conductor, leaned to the stand, walked off), following pauses itself and
 *  says why, instead of sitting there "on" while ignoring them. If the pause
 *  was automatic, following resumes by itself once the face has been back
 *  for a second; a pause the player chose is never undone for them.
 * ---------------------------------------------------------------------- */
const FACE_LOST_MS = 2000;
const FACE_BACK_MS = 1000;
let faceLostSince = 0;
let faceBackSince = 0;
let autoPaused = false;

function watchFace(now) {
  const gazeMode = state.mode === 'eyes' || state.mode === 'wink';
  if (!gazeMode || !state.camReady) { faceLostSince = 0; return; }
  if (state.following) {
    if (state.facePresent) { faceLostSince = 0; return; }
    if (!faceLostSince) faceLostSince = now;
    if (now - faceLostSince > FACE_LOST_MS) {
      setFollowing(false, { auto: true });
      faceLostSince = 0;
    }
    return;
  }
  if (!autoPaused) return;
  if (!state.facePresent) { faceBackSince = 0; return; }
  if (!faceBackSince) faceBackSince = now;
  if (now - faceBackSince > FACE_BACK_MS) { faceBackSince = 0; setFollowing(true); }
}

/* ---------------------------------------------------------------------- *
 *  Dwell ring: shows the player the page is about to turn, and how soon.
 *  Fills while the eyes rest past the line-end point; the turn happens when
 *  it closes. Only drawn for Eyes (a wink is instant, Tempo and Pedal have
 *  no dwell).
 * ---------------------------------------------------------------------- */
const RING_LEN = 125.7; // 2πr for r = 20 in the SVG
function showDwell(progress) {
  const ring = $('dwellRing');
  if (!ring) return;
  if (progress == null) { ring.classList.remove('show'); return; }
  const x = Math.min(window.innerWidth - 32, cfg.rightZoneFrac * window.innerWidth + 44);
  ring.style.left = x + 'px';
  ring.style.top = (cfg.bandPos * window.innerHeight) + 'px';
  $('dwellArc').style.strokeDashoffset = String(RING_LEN * (1 - Math.max(0, Math.min(1, progress))));
  ring.classList.add('show');
}

function pillFor(status) {
  if (!state.facePresent) return ['bad', "Can't see you"];
  if (status.cls === 's-bad') return ['bad', "Can't see you"];
  if (status.cls === 's-warn') return ['warn', 'Looking away'];
  return ['good', 'Following'];
}

function tick(now) {
  requestAnimationFrame(tick);
  const dt = lastFrame ? (now - lastFrame) / 1000 : 0;
  lastFrame = now;
  watchFace(now);
  if (!state.following) { velText.textContent = '0'; showDwell(null); return; }

  if (isTurnHeld(now)) {
    // Drop any half-finished turn: its target was measured on the old layout.
    followState = { ...followState, snapTarget: null, curZone: 0, zoneSince: now };
    showDwell(null);
    setPill('warn', 'Adjusting');
    setStatus('s-warn', 'holding while the screen settles');
    return;
  }

  const result = decide(followState, {
    now, dt, cfg, biasY: state.biasY,
    rawGaze: state.rawGaze,
    winkIntent: state.winkIntent,
    driftOn: false, snapOn: state.snapOn, systemCentersDoc: state.systemCentersDoc,
    staffPriorOn: state.staffPriorOn,
    scrollY: window.scrollY,
    docMax: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
    viewportW: window.innerWidth, viewportH: window.innerHeight,
  });

  followState = result.state;
  state.biasY = result.biasY;

  if (result.scroll) {
    if (result.scroll.type === 'by') window.scrollBy(0, result.scroll.amount);
    else window.scrollTo(0, result.scroll.y);
  }

  const fs = result.state;
  const dwelling = state.trackingType !== 'wink' && fs.curZone === 1 && fs.snapTarget == null && cfg.holdMs > 0;
  showDwell(dwelling ? (now - fs.zoneSince) / cfg.holdMs : null);

  // decide() only knows about gaze zones/timing, not which tracking type
  // produced the point — translate its status into wink-phrased text when
  // that's the active type, rather than always showing gaze language.
  const status = state.trackingType === 'wink'
    ? describeWinkStatus(result.status, result.zoneText)
    : result.status;
  setStatus(status.cls, status.text);
  const [pc, pt] = pillFor(status);
  setPill(pc, pt);
  zoneText.textContent = result.zoneText;
  velText.textContent = result.velText;
}

export function clearSnapTarget() {
  followState = { ...followState, snapTarget: null };
}

export function startFollowLoop() {
  requestAnimationFrame(tick);
}

// Central place to flip state.following on/off, so every caller (the pause
// button, the pedal/Space/tap toggle, auto-pause, the accuracy check) gets
// the same bookkeeping. `auto` marks a pause the app made on its own (face
// lost), which is the only kind it will also undo on its own.
export function setFollowing(on, { auto = false } = {}) {
  state.following = on;
  autoPaused = !on && auto;
  faceLostSince = 0; faceBackSince = 0;
  if (!on) { setStatus('', 'paused'); clearSnapTarget(); showDwell(null); }
  syncRunUI();
  document.dispatchEvent(new CustomEvent('sightline:following', { detail: { on, auto } }));
}
