// Wink calibration utilities for per-user threshold adaptation
// 
// This module provides:
// - Warm-up period to collect baseline eye openness data
// - Adaptive threshold calculation based on user's natural blink behavior
// - Long-term threshold refinement over usage
//
// See docs/guides/wink-calibration.md for user-facing calibration guide.

import { DEFAULT_CLOSED_THRESHOLD, DEFAULT_GAP_THRESHOLD } from './winkLogic.js';

/**
 * AdaptiveThresholds - Collects warm-up data and computes per-user thresholds
 */
export class AdaptiveThresholds {
  /**
   * @param {Object} options
   * @param {number} [options.minWarmupFrames=180] - Minimum frames (~3 sec at 60fps)
   * @param {number} [options.gapThresholdMultiplier=0.7] - Baseline * multiplier for closed threshold
   * @param {number} [options.minGapThreshold=0.05] - Floor for gap threshold
   * @param {number} [options.maxGapThreshold=0.15] - Ceiling for gap threshold
   */
  constructor(options = {}) {
    this.minWarmupFrames = options.minWarmupFrames ?? 180;
    this.gapThresholdMultiplier = options.gapThresholdMultiplier ?? 0.7;
    this.minGapThreshold = options.minGapThreshold ?? 0.05;
    this.maxGapThreshold = options.maxGapThreshold ?? 0.15;

    this.warmupFrames = 0;
    this.eyeOpennessHistory = [];
    this.baselineOpenness = undefined;
    this.closedThreshold = DEFAULT_CLOSED_THRESHOLD;
    this.gapThreshold = DEFAULT_GAP_THRESHOLD;
    this.calibrated = false;
  }

  /**
   * Update with new frame's eye openness (0-1 from MediaPipe blink score)
   * 
   * @param {number} eyeOpenness - MediaPipe's per-eye blink score (0=open, 1=closed)
   * @returns {boolean} True if calibration is complete
   */
  updateEyeOpenness(eyeOpenness) {
    // Only collect during warm-up
    if (!this.calibrated && this.warmupFrames < this.minWarmupFrames) {
      this.eyeOpennessHistory.push(eyeOpenness);
      this.warmupFrames++;

      // Re-sort periodically to handle large arrays
      if (this.eyeOpennessHistory.length % 60 === 0) {
        this.eyeOpennessHistory.sort((a, b) => a - b);
      }
    }

    // Once warm-up complete, compute baseline
    if (!this.calibrated && this.warmupFrames >= this.minWarmupFrames) {
      this.computeBaseline();
      this.calibrated = true;
    }

    return this.calibrated;
  }

  /**
   * Compute baseline from collected history
   * Uses median of sorted history for robustness
   */
  computeBaseline() {
    if (this.eyeOpennessHistory.length === 0) return;

    // Sort once to find median
    const sorted = [...this.eyeOpennessHistory].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    this.baselineOpenness = (sorted[mid] + sorted[mid - 1]) / 2;

    // Adjust thresholds based on baseline
    // Closed threshold: user's typical openness * 0.7 (below resting level)
    this.closedThreshold = this.baselineOpenness * this.gapThresholdMultiplier;

    // Gap threshold: adaptive based on baseline spread
    // Clamp to reasonable range
    this.gapThreshold = Math.max(
      this.minGapThreshold,
      Math.min(this.maxGapThreshold, this.baselineOpenness * 0.15)
    );

    console.log('Wink calibration complete:', {
      baselineOpenness: this.baselineOpenness.toFixed(2),
      closedThreshold: this.closedThreshold.toFixed(2),
      gapThreshold: this.gapThreshold.toFixed(2),
    });
  }

  /**
   * Get current thresholds
   */
  getThresholds() {
    return {
      closedThreshold: this.closedThreshold,
      gapThreshold: this.gapThreshold,
      calibrated: this.calibrated,
    };
  }

  /**
   * Get calibration progress
   */
  getCalibrationProgress() {
    if (this.calibrated) {
      return { calibrated: true, progress: 1, estimatedTime: 0 };
    }

    const progress = this.warmupFrames / this.minWarmupFrames;
    const remainingFrames = this.minWarmupFrames - this.warmupFrames;
    const estimatedTime = remainingFrames / 60; // Assuming 60fps

    return {
      calibrated: false,
      progress: progress,
      estimatedTime: Math.ceil(estimatedTime),
      framesCollected: this.warmupFrames,
    };
  }

  /**
   * Reset calibration state (useful for re-calibration)
   */
  reset() {
    this.warmupFrames = 0;
    this.eyeOpennessHistory = [];
    this.baselineOpenness = undefined;
    this.calibrated = false;
  }
}

/**
 * Long-term threshold refinement
 * Gradually adjusts thresholds based on missed detections/false positives
 */
export class ThresholdRefiner {
  constructor(options = {}) {
    this.minAdjustmentFrames = options.minAdjustmentFrames ?? 1000;
    this.adjustmentRate = options.adjustmentRate ?? 0.001; // Gradual adjustment
    this.minThresholdChange = options.minThresholdChange ?? 0.01;

    this.missedDetections = 0;
    this.falsePositives = 0;
    this.lastAdjustment = 0;
    this.adjustmentCooldown = options.adjustmentCooldown ?? 5000; // ms
    this.lastAdjustmentTime = 0;
  }

  /**
   * Record a missed detection (user winked but system didn't detect)
   * @param {number} currentClosedThreshold 
   * @param {number} currentGapThreshold 
   */
  recordMissedDetection(currentClosedThreshold, currentGapThreshold) {
    this.missedDetections++;
    this.lastAdjustmentTime = performance.now();
  }

  /**
   * Record a false positive (system detected wink when user didn't)
   */
  recordFalsePositive() {
    this.falsePositives++;
    this.lastAdjustmentTime = performance.now();
  }

  /**
   * Get adjusted thresholds if adjustment is needed
   */
  getAdjustedThresholds(currentClosedThreshold, currentGapThreshold) {
    const now = performance.now();

    // Cooldown after last adjustment
    if (now - this.lastAdjustmentTime < this.adjustmentCooldown) {
      return { closedThreshold: currentClosedThreshold, gapThreshold: currentGapThreshold };
    }

    // Need minimum missed detections to adjust up
    if (this.missedDetections >= this.minAdjustmentFrames) {
      this.missedDetections = 0;

      const newClosedThreshold = Math.min(
        0.6,
        currentClosedThreshold + this.adjustmentRate * this.missedDetections
      );

      return {
        closedThreshold: newClosedThreshold,
        gapThreshold: currentGapThreshold,
      };
    }

    // Need minimum false positives to adjust down
    if (this.falsePositives >= this.minAdjustmentFrames) {
      this.falsePositives = 0;

      const newGapThreshold = Math.max(
        this.minThresholdChange,
        currentGapThreshold - this.adjustmentRate * this.falsePositives
      );

      return {
        closedThreshold: currentClosedThreshold,
        gapThreshold: newGapThreshold,
      };
    }

    return { closedThreshold: currentClosedThreshold, gapThreshold: currentGapThreshold };
  }

  /**
   * Reset refiner state
   */
  reset() {
    this.missedDetections = 0;
    this.falsePositives = 0;
    this.lastAdjustmentTime = 0;
  }
}

/**
 * Create default calibration instance with both warm-up and refinement
 */
export function createWinkCalibration() {
  const adaptiveThresholds = new AdaptiveThresholds();
  const thresholdRefiner = new ThresholdRefiner();

  return {
    getThresholds: () => {
      // Start with defaults, refine with adaptive
      const base = adaptiveThresholds.getThresholds();
      return {
        ...base,
        ...thresholdRefiner.getAdjustedThresholds(
          base.closedThreshold,
          base.gapThreshold
        ),
      };
    },
    updateEyeOpenness: (eyeOpenness) => {
      return adaptiveThresholds.updateEyeOpenness(eyeOpenness);
    },
    getCalibrationProgress: () => adaptiveThresholds.getCalibrationProgress(),
    recordMissedDetection: (ct, gt) => thresholdRefiner.recordMissedDetection(ct, gt),
    recordFalsePositive: () => thresholdRefiner.recordFalsePositive(),
    reset: () => {
      adaptiveThresholds.reset();
      thresholdRefiner.reset();
    },
  };
}
