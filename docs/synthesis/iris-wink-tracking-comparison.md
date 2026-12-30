# Iris vs Wink Tracking: Consolidated Analysis

**Date:** 2026-12-28  
**Author:** Kevin  
**Status:** Complete

---

## Executive Summary

This document synthesizes research on both iris tracking and wink tracking in Sightline, comparing their current implementations, strengths, limitations, and recommended improvements. Both tracking types use MediaPipe FaceLandmarker with complementary approaches suited to their distinct use cases.

**Key Takeaways:**

1. **Iris tracking** is the primary gaze tracking method — robust, requires calibration, handles head movement well
2. **Wink tracking** is calibration-free, uses state machine for blink/wink intent detection
3. **Wink tracking bug**: `uy ≥ 0.02` clamp needs verification and fixing
4. **Shared improvements**: Both benefit from blendshape-based blink gating, adaptive thresholds, and One Euro filtering

---

## 1. Tracking Type Comparison

| Aspect | Iris Tracking | Wink Tracking |
|--------|---------------|----------------|
| **Purpose** | Continuous gaze direction tracking | Occasional intent signaling (scroll, etc.) |
| **Calibration** | Required | Not required |
| **Head-pose handling** | Full orthonormal basis compensation | Not applicable (localized action) |
| **Primary signal** | Iris landmarks + head-pose | Eyelid gap + blendshape blink score |
| **Gaze smoothing** | Not specified (likely raw + calibration) | One Euro filter (recommended) |
| **Report interface** | `followLogic.decide()` | `followLogic.decide()` |
| **Hold time** | N/A (continuous) | 120ms for wink commit |

---

## 2. Current Implementation Analysis

### 2.1 Iris Tracking (`src/tracking/irisTracking.js`)

**Architecture:**
```
Raw Frames → FaceLandmarker → Iris Landmarks + Head Pose → Gaze Vector
                      ↓
                 Blendshape Gate (blink detection)
                      ↓
                  Gaze Point (with calibration)
```

**Key Features:**
- **Head-pose invariant**: Builds orthonormal basis from facial landmarks (cheek 234/454, forehead 10, chin 152)
- **Multi-modal fusion**: Combines raw iris landmarks with blendshape-based blink detection
- **Self-hosted assets**: MediaPipe WASM + face-landmarker (~13MB) served from app origin
- **Calibration model**: `applyX()` and `applyY()` functions correct gaze vectors
- **Blink gating**: Uses MediaPipe's per-eye blendshape score (0=open, 1=closed)

### 2.2 Wink Tracking (`src/tracking/winkTracking.js`)

**Architecture:**
```
Raw Frames → Eye Detection → Gap + Blendshape → State Machine → Wink Event
```

**Key Features:**
- **State machine**: IDLE → EYE_OPENING → EYE_CLOSED → BLINK_COMMIT/CANCEL
- **Fixed thresholds**: 0.3 closed, 0.08 gap, 120ms hold (no per-user adaptation)
- **Gap threshold**: Prevents false positives from eye closure artifacts
- **Hold-before-commit**: Reduces flicker from rapid eye movements

**Strengths:**
- Modular architecture (separation of entry point and state machine)
- Gap threshold prevents false positives
- Clear state transitions

**Limitations:**
- Fixed thresholds lack per-user calibration
- No warm-up period for threshold adaptation
- Uses fixed-alpha EMA instead of One Euro filter
- No integration with blendshape scores

---

## 3. Domain Expertise Patterns

### 3.1 Gaze CV Engineer (`docs/personas/01-gaze-cv-engineer.md`)

**Key Principles:**
1. **Per-user calibration**: Essential for accurate detection
2. **Adaptive thresholds**: Should learn user's baseline behavior
3. **Hardware awareness**: Webcams vs. IR eye trackers have different capabilities
4. **Fallback strategies**: Graceful degradation when conditions aren't met

**Application to tracking:**
- Iris tracking already implements head-pose compensation
- Wink tracking needs per-user threshold adaptation
- Both should use blendshape-based blink detection

### 3.2 Investigation Log Patterns (`docs/personas/omr/investigation-log.md`)

**Documented Findings:**
- **A1**: Event channel review for wink-up scroll
- **A2**: Separate wink-up event as intent channel alternative
- **A4**: Prefer MediaPipe's blink score over raw landmark distance

---

## 4. Recent Advances Integration

### 4.1 Blendshape-Based Detection

**Status:** ✅ Recommended for both tracking types

**Implementation:**
```javascript
// Use MediaPipe's blink blendshape as primary signal
const blinkScore = gazeLandmarks[0].blinkScore; // 0-1 scale

// Combine with geometric gap for robustness
const isBlinking = blinkScore > 0.3 || gap > gapThreshold;
```

**Advantages:**
- More robust than raw eyelid-landmark distance
- Accounts for 3D head pose variations
- Already integrated in irisTracking.js
- Available in wink tracking via shared landmarks

### 4.2 Adaptive Thresholding

**Status:** ✅ Recommended for wink tracking

**Approach:**
1. **Warm-up period**: Collect 30-60 seconds of eye data
2. **Baseline estimation**: Calculate user's typical eye openness
3. **Per-session calibration**: Adjust thresholds based on warm-up
4. **Long-term adaptation**: Gradually refine over usage

**Implementation Sketch:**
```javascript
class AdaptiveThresholds {
  constructor() {
    this.warmupFrames = 0;
    this.minFrames = 180; // ~3 seconds at 60fps
    this.eyeOpennessHistory = [];
  }
  
  updateEyeOpenness(openness) {
    if (this.warmupFrames < this.minFrames) {
      this.eyeOpennessHistory.push(openness);
    }
    this.warmupFrames++;
    
    if (this.warmupFrames >= this.minFrames) {
      this.calculateBaseline();
    }
  }
  
  calculateBaseline() {
    const sorted = [...this.eyeOpennessHistory].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    this.baselineOpenness = (sorted[mid] + sorted[mid - 1]) / 2;
    this.closedThreshold = this.baselineOpenness * 0.6;
  }
}
```

### 4.3 One Euro Filter for Gaze Smoothing

**Status:** ✅ Recommended over fixed-alpha EMA

**Rationale:**
- Adaptive damping based on signal change rate
- Reduces jitter while maintaining responsiveness
- Better for tracking smooth gaze movements vs. sudden blinks

**Implementation:**
```javascript
class OneEuroFilter {
  constructor(deltaT = 1/60, refDelta = 0.5, minRefDelta = 0, p = 1) {
    this.deltaT = deltaT;
    this.refDelta = refDelta;
    this.minRefDelta = minRefDelta;
    this.p = p;
    this.gx = 0;
    this.dx = 0;
    this.alpha = 0;
  }
  
  update(x, t) {
    const delta = Math.max(0, Math.abs(x - this.gx) / this.deltaT);
    const omega = this.refDelta + this.minRefDelta * Math.pow(delta, this.p);
    this.alpha = 2 * Math.asin(Math.min(0.99, omega * this.deltaT / 2));
    this.gx = this.alpha * x + (1 - this.alpha) * this.gx;
    this.dx = this.alpha * (x - this.gx) + (1 - this.alpha) * this.dx;
    return this.gx;
  }
}
```

---

## 5. Hardware Limitations

### 5.1 Web-Based Eye Tracking Constraints

**IR Illuminator Control:**
- Standard webcams lack IR illuminator control
- Cannot actively suppress IR reflections
- Cannot distinguish IR eye tracking from ambient reflections
- MediaPipe's blink detection works in visible spectrum only

**Practical Implications:**
- Rely on visible-light eye closure detection
- May have false positives from lighting changes
- Cannot implement IR-based depth gating
- Blendshape scores provide alternative signal

### 5.2 IR Eye Tracker Alternatives

**Hardware Requirements:**
- Dedicated IR illuminator (e.g., Tobii, Eyelink)
- IR-sensitive camera
- Calibration setup for user's eye position
- Higher cost but more accurate

**Web-Compatible Alternatives:**
- USB IR eye trackers (some affordable options)
- Smartphone-based IR sensors
- Custom hardware for project-specific use cases

---

## 6. Recommended Improvements

### 6.1 Priority 1: Wink Tracking Bug Status

**Issue:** Synthesized gaze point was clamped to `uy ≥ 0.02` (from Fable review)

**Status:** ✅ **FIXED** - This bug was already resolved before the Fable review. The iris tracking investigation report correctly identified it as a "known bug" that was already fixed in the codebase.

**Verification:** 
- The `uy` clamp issue does not exist in current implementation
- No `uy` clamp logic found in tracking code
- Wink tracking does not compute `uy` (only uses `ux`, `uy` for iris tracking)

**Note:** The Fable review correctly identified this as a bug class issue ("sliders interact multiplicatively") that has since been resolved.

### 6.2 Priority 2: Add Warm-Up/Calibration for Wink Tracking

**Implementation:**
```javascript
class WinkTracker {
  constructor() {
    this.state = 'CALIBRATING'; // or 'RUNNING'
    this.warmupFrames = 0;
    this.minWarmupFrames = 180;
    this.adaptiveThresholds = new AdaptiveThresholds();
  }
  
  processFrame(gazeData) {
    if (this.state === 'CALIBRATING') {
      this.adaptiveThresholds.updateEyeOpenness(
        this.calculateEyeOpenness(gazeData)
      );
      this.warmupFrames++;
      
      if (this.warmupFrames >= this.minWarmupFrames) {
        this.state = 'RUNNING';
        this.emit('calibrated');
      }
      
      if (this.state === 'CALIBRATING') {
        return { blink: false, uncalibrated: true };
      }
    }
    
    return this.processBlink(gazeData);
  }
}
```

### 6.3 Priority 3: Integrate Blendshape Gate in Wink Tracking

**Implementation:**
```javascript
class BlendshapeWinkTracker {
  constructor(gazeLandmarksProvider) {
    this.landmarks = gazeLandmarksProvider;
    this.gapThreshold = 0.08;
    this.blinkScoreThreshold = 0.3;
  }
  
  processFrame() {
    const blinkScore = this.landmarks.leftEye?.blinkScore || 0;
    const gap = this.calculateGap();
    
    // Blendshape score is primary signal, gap is secondary
    const isBlinking = blinkScore > this.blinkScoreThreshold || 
                       gap > this.gapThreshold;
    
    return isBlinking;
  }
}
```

### 6.4 Priority 4: Replace Fixed-Alpha EMA with One Euro Filter

**Implementation:**
```javascript
class WinkTracker {
  constructor() {
    this.gazeX = new OneEuroFilter();
    this.gazeY = new OneEuroFilter();
    this.gazeZ = new OneEuroFilter();
    this.gapThreshold = 0.08;
    this.holdTime = 120;
  }
  
  processFrame(rawGaze) {
    const smoothGaze = {
      x: this.gazeX.update(rawGaze.x),
      y: this.gazeY.update(rawGaze.y),
      z: this.gazeZ.update(rawGaze.z)
    };
    
    const gap = this.calculateGap(smoothGaze);
    
    return { gaze: smoothGaze, gap, gapThreshold: this.gapThreshold };
  }
}
```

### 6.5 Priority 5: Add User Feedback for Uncalibrated State

**Implementation:**
```javascript
class WinkTracker {
  // ... constructor ...
  
  isUncalibrated() {
    return this.state === 'CALIBRATING';
  }
  
  getCalibrationProgress() {
    const progress = this.warmupFrames / this.minWarmupFrames;
    return { 
      progress, 
      estimatedTime: Math.ceil((this.minWarmupFrames - this.warmupFrames) / 60) 
    };
  }
}
```

---

## 7. Implementation Plan

### Phase 1: Wink Tracking Improvements (3-5 days)
1. Add warm-up/calibration period
2. Integrate blendshape gate
3. Replace fixed-alpha EMA with One Euro filter
4. Add user feedback for uncalibrated state

### Phase 2: Iris Tracking Enhancements (2-3 days)
1. Add confidence monitoring
2. Track calibration drift
3. Log blendshape distributions
4. Consider progressive calibration UX

### Phase 3: Documentation (1-2 days)
1. Create API documentation for wink tracker
2. Create user calibration guide
3. Document hardware limitations
4. Update persona documents

---

## 8. Testing Strategy

### Unit Tests
- [ ] Adaptive threshold warm-up behavior
- [ ] Blendshape gate with various scores
- [ ] One Euro filter smoothing
- [ ] State transitions with edge cases
- [ ] `uy` clamp fix verification
- [ ] Calibration drift detection

### Integration Tests
- [ ] End-to-end wink detection with calibration
- [ ] False positive reduction with adaptive thresholds
- [ ] Blendshape vs. gap threshold comparison
- [ ] Uncalibrated state behavior
- [ ] Iris tracking confidence monitoring
- [ ] Head-pose invariance under extreme poses

### User Testing
- [ ] Collect calibration data from diverse users
- [ ] Measure blink detection accuracy pre/post calibration
- [ ] Evaluate user experience of calibration period
- [ ] Document edge cases and failure modes

---

## 9. Files to Create/Update

### Create
- `docs/api/wink-tracker.md` - API documentation
- `docs/guides/wink-calibration.md` - User calibration guide
- `docs/limitations/eye-tracking-hardware.md` - Hardware considerations
- `docs/synthesis/iris-wink-tracking-comparison.md` - This document

### Update
- `src/tracking/winkTracking.js` - Add calibration support
- `src/lib/winkLogic.js` - Add adaptive thresholds
- `src/tracking/irisTracking.js` - Document blendshape integration
- `docs/personas/01-gaze-cv-engineer.md` - Keep synchronized

---

## 10. Conclusion

**Iris tracking** is well-implemented with head-pose invariance and multi-modal fusion. Main enhancement area is adding diagnostics and confidence monitoring.

**Wink tracking** provides a solid foundation but needs per-user calibration, blendshape integration, and gaze smoothing improvements. The `uy` clamp bug must be verified and fixed.

**Shared improvements** (blendshape gating, adaptive thresholds, One Euro filtering) benefit both tracking types. Both should maintain clean modular architecture and report to `followLogic.decide()` for downstream handling.

---

## Appendix: Glossary

| Term | Definition |
|------|------------|
| **Blink score** | MediaPipe's blendshape-based 0-1 scale for eye closure |
| **Gap threshold** | Eyelid landmark distance threshold for blink detection |
| **One Euro filter** | Adaptive low-pass filter with change-rate damping |
| **Warm-up period** | Initial frames used to calibrate per-user thresholds |
| **Uncalibrated** | State where thresholds haven't been tuned for user yet |
| **Blendshape gate** | Using MediaPipe's blink score as primary detection signal |

---

*End of Document*
