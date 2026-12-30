import { state } from '../appState.js';
import { eyeBlinkScores } from '../lib/gazeMath.js';
import { createWinkState, decideWink } from '../lib/winkLogic.js';
import { createWinkCalibration } from '../lib/winkCalibration.js';
import { hasWinkCalibration, getWinkCalibration, getDefaultWinkCalibration } from '../lib/calibrationModel.js';
import { oneEuroStep } from '../lib/oneEuroFilter.js';

export const id = 'wink';
export const label = 'Wink tracking (left eye = up, right eye = down)';
export const needsCalibration = false;

// Long enough to filter a normal blink's brief eye-to-eye timing skew (they
// rarely close in perfect lockstep), short enough not to stack badly with
// followLogic.decide()'s own hold (cfg.holdMs, 350ms by default), which runs
// after this on every committed wink frame.
const WINK_HOLD_MS = 120;

// Warm-up period to collect baseline eye openness data (~3 seconds at 60fps)
const WINK_WARMUP_MS = 180;

// One Euro filter parameters for wink scores
const WINK_ONE_EURO_MIN_CUTOFF = 0.5;  // Hz - minimum smoothing for steady signals
const WINK_ONE_EURO_BETA = 1.5;        // Hz - sensitivity to signal speed

// Initialize One Euro filter state for left and right wink scores
let winkScoreFilterLeft = null;
let winkScoreFilterRight = null;

// Initialize calibration instance
let winkCalibration = createWinkCalibration();

// Per frame: read MediaPipe's per-eye blink scores, debounce them into a
// committed left/right wink (lib/winkLogic.js), then — while one is held —
// report a direct "scroll up"/"scroll down" intent for followLogic.decide()'s
// explicit `winkIntent` channel. This used to synthesize a fake on-screen
// gaze point positioned just past decide()'s dead-zone edge instead, which
// worked but was fragile: the synthesized point had to exactly track
// decide()'s own capped, per-direction dead-zone geometry (deadZoneBounds) to
// avoid landing back inside the zone it was meant to clear, and that broke
// once already (see docs/personas/05-realtime-control-engineer.md). A direct intent has no geometry
// to get out of sync with in the first place — wink tracking was never
// really "looking" anywhere, so it no longer pretends to.
export function onFrame(_lm, res) {
  const { left, right } = eyeBlinkScores(res);
  state.winkScores = { left, right };   // live debug readout, shown in Setup
  
  // Update calibration with current eye openness (left eye for wink detection)
  winkCalibration.updateEyeOpenness(left);
  
  const now = performance.now();
  
  // Apply One Euro filtering to wink scores for smoothness
  const dt = 1 / 60; // Assume 60fps; adjust if actual frame time is available
  const oneEuroStateLeft = oneEuroStep(winkScoreFilterLeft, left, dt, WINK_ONE_EURO_MIN_CUTOFF, WINK_ONE_EURO_BETA);
  const oneEuroStateRight = oneEuroStep(winkScoreFilterRight, right, dt, WINK_ONE_EURO_MIN_CUTOFF, WINK_ONE_EURO_BETA);
  
  // Expose filtered scores to state for followLogic
  state.winkScoresFiltered = {
    left: oneEuroStateLeft.value,
    right: oneEuroStateRight.value
  };
  
  // Also thread the filter state (mutate the state objects)
  winkScoreFilterLeft = oneEuroStateLeft;
  winkScoreFilterRight = oneEuroStateRight;
  
  // Check if we're in warm-up period
  const useAdaptive = !winkCalibration.calibrated;
  
  // During warm-up: use adaptive thresholds based on collected baseline
  // After warm-up: use calibrated thresholds or fallback to defaults
  let effectiveClosedThreshold, effectiveGapThreshold;
  
  if (useAdaptive) {
    // Use adaptive thresholds during warm-up
    effectiveClosedThreshold = winkCalibration.getAdaptiveClosedThreshold();
    effectiveGapThreshold = winkCalibration.getAdaptiveGapThreshold();
  } else {
    // Use calibrated or default thresholds
    const calib = getWinkCalibration(state.calibData);
    if (calib) {
      // Use calibrated thresholds from model
      effectiveClosedThreshold = calib.closedThreshold;
      effectiveGapThreshold = calib.gapThreshold;
    } else {
      // Fall back to defaults if no calibration data
      const defaults = getDefaultWinkCalibration();
      effectiveClosedThreshold = defaults.closedThreshold;
      effectiveGapThreshold = defaults.gapThreshold;
    }
  }
  
  const result = decideWink(winkState, {
    left: oneEuroStateLeft.value,  // Use filtered scores for decision
    right: oneEuroStateRight.value,
    now, holdMs: WINK_HOLD_MS,
    closedThreshold: effectiveClosedThreshold,
    gapThreshold: effectiveGapThreshold,
  });
  winkState = result.state;
  
  // Expose calibration progress to state for UI display
  state.winkCalibrationProgress = winkCalibration.getCalibrationProgress();
  
  if (!result.wink) return null;

  // strength is a direct 0..1 dial (Wink strength slider) — decide() maps it
  // straight to scroll speed in smooth mode; snap mode ignores it (a snap
  // trigger is a boolean, not a magnitude).
  return { intent: result.wink === 'left' ? 'up' : 'down', strength: state.winkStrength };
}

/**
 * Get current calibration progress
 */
export function getWinkCalibrationProgress() {
  return winkCalibration.getCalibrationProgress();
}

/**
 * Reset wink tracking and calibration state
 */
export function resetWinkTrackingState() {
  winkState = createWinkState();
  winkCalibration = createWinkCalibration();
  winkScoreFilterLeft = null;
  winkScoreFilterRight = null;
  state.winkCalibrationProgress = undefined;
}

/**
 * Record missed detection for long-term threshold refinement
 */
export function recordWinkMissedDetection() {
  winkCalibration.recordMissedDetection(
    state.winkClosedThreshold ?? undefined,
    state.winkGapThreshold ?? undefined
  );
}

/**
 * Record false positive for long-term threshold refinement
 */
export function recordWinkFalsePositive() {
  winkCalibration.recordFalsePositive();
}

/**
 * Manually trigger calibration completion with provided thresholds
 */
export function completeWinkCalibration(thresholds = getDefaultWinkCalibration()) {
  winkCalibration.setCalibrated(true);
  winkCalibration.setClosedThreshold(thresholds.closedThreshold);
  winkCalibration.setGapThreshold(thresholds.gapThreshold);
  state.winkCalibrationProgress = winkCalibration.getCalibrationProgress();
  return state.winkCalibrationProgress;
}

/**
 * Export wink calibration state (for persistence or debugging)
 */
export function exportWinkCalibrationState() {
  return {
    calibrated: winkCalibration.calibrated,
    progress: winkCalibration.getCalibrationProgress(),
    thresholds: winkCalibration.getThresholds(),
    baselineMean: winkCalibration.baselineMean,
    baselineStdDev: winkCalibration.baselineStdDev,
  };
}
