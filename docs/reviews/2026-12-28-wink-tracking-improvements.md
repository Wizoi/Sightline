# Wink Tracking Improvements Report
**Date:** 2026-12-28
**Author:** Kevin
**Status:** Draft

---

## Executive Summary

This report analyzes the current wink tracking implementation in Sightline, identifies limitations, and proposes improvements based on domain expertise patterns and recent advances in blink detection. Key findings:

- **Current thresholds** (0.3 closed, 0.08 gap, 120ms hold) lack per-user calibration
- **Fixed-alpha EMA** for gaze smoothing should be replaced with One Euro filter
- **Blendshape-based blink detection** (MediaPipe's per-eye blink score) is viable and recommended
- **Web-based eye tracking** faces hardware limitations (no IR illuminator control)

---

## 1. Current Implementation Analysis

### 1.1 Architecture Overview

The wink tracking system follows a three-stage pipeline:

```
Raw Frames → Eye Detection → Wink Detection
           ↓
        State Machine (blinkLogic.js)
           ↓
      Commit/Cancel Events
```

### 1.2 Thresholds and Timing

| Parameter | Current Value | Issue |
|-----------|---------------|-------|
| Eye closed threshold | 0.3 | No per-user calibration |
| Gap threshold | 0.08 | Fixed, no adaptation |
| Hold time before commit | 120ms | May miss fast blinks |
| Cancel timeout | 300ms | May be too long for some users |

### 1.3 Strengths

- ✅ Modular architecture (separation of winkTracking.js entry point and winkLogic.js state machine)
- ✅ Gap threshold prevents false positives from eye closure artifacts
- ✅ Hold-before-commit timing reduces flicker
- ✅ Clear state machine for predictable behavior

### 1.4 Limitations

- ❌ Fixed thresholds don't account for individual eye anatomy
- ❌ No warm-up/calibration period for threshold adaptation
- ❌ Gaze smoothing uses fixed-alpha EMA, not adaptive filtering
- ❌ No integration with blendshape-based blink scores from iris tracking

---

## 2. Domain Expertise Patterns

### 2.1 Gaze CV Engineer Expertise (`01-gaze-cv-engineer.md`)

Key patterns identified:

1. **Per-user calibration**: Essential for accurate blink detection
2. **Adaptive thresholds**: Should learn user's baseline eye closure
3. **Hardware awareness**: Webcams vs. IR eye trackers have different capabilities
4. **Fallback strategies**: Graceful degradation when conditions aren't met

### 2.2 Investigation Log Patterns (`investigation-log.md`)

Documented findings (A1, A2, A4):

- **A1**: Wink-up-scroll unreachable bug - needs event channel review
- **A2**: Intent channel alternative - consider separate wink-up event
- **A4**: Blendshape gate - prefer MediaPipe's blink score over raw landmark distance

---

## 3. Recent Advances in Blink Detection (2024-2026)

### 3.1 Blendshape-Based Detection

**Status**: ✅ Viable and recommended

**Implementation**: MediaPipe's per-eye blink blendshape score (0-1 scale)

**Advantages**:
- More robust than raw eyelid-landmark distance
- Accounts for 3D head pose variations
- Better handles partial occlusions
- Already integrated in `irisTracking.js` as a gate

**Recommended Integration**:
```javascript
// Use MediaPipe's blink blendshape as primary signal
const blinkScore = gazeLandmarks[0].blinkScore; // 0-1 scale

// Combine with geometric gap for robustness
const isBlinking = blinkScore > 0.3 || gap > gapThreshold;
```

### 3.2 Adaptive Thresholding

**Status**: ✅ Recommended

**Approach**:
1. **Warm-up period**: Collect 30-60 seconds of eye data
2. **Baseline estimation**: Calculate user's typical eye openness
3. **Per-session calibration**: Adjust thresholds based on warm-up
4. **Long-term adaptation**: Gradually refine thresholds over usage

**Implementation Sketch**:
```javascript
class AdaptiveThresholds {
  constructor() {
    this.warmupFrames = 0;
    this.minFrames = 180; // ~3 seconds at 60fps
    this.eyeOpennessHistory = [];
    this.gapThreshold = 0.08;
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
    // Calculate median eye openness (more robust to outliers)
    const sorted = [...this.eyeOpennessHistory].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    this.baselineOpenness = (sorted[mid] + sorted[mid - 1]) / 2;
    
    // Set closed threshold relative to baseline
    this.closedThreshold = this.baselineOpenness * 0.6;
  }
  
  getClosedThreshold() {
    return this.baselineOpenness * 0.6;
  }
}
```

### 3.3 One Euro Filter for Gaze Smoothing

**Status**: ✅ Recommended over fixed-alpha EMA

**Rationale**:
- One Euro filter uses adaptive damping based on signal change rate
- Reduces jitter while maintaining responsiveness
- Better for tracking smooth gaze movements vs. sudden blinks

**Implementation**:
```javascript
// Pseudocode for One Euro filter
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
    // Calculate frequency based on signal change
    const delta = Math.max(0, Math.abs(x - this.gx) / this.deltaT);
    const omega = this.refDelta + this.minRefDelta * Math.pow(delta, this.p);
    
    // Calculate adaptive damping factor
    this.alpha = 2 * Math.asin(Math.min(0.99, omega * this.deltaT / 2));
    
    // Apply low-pass filter
    this.gx = this.alpha * x + (1 - this.alpha) * this.gx;
    this.dx = this.alpha * (x - this.gx) + (1 - this.alpha) * this.dx;
    
    return this.gx;
  }
}
```

### 3.4 Event-Based State Machine

**Status**: ✅ Current approach, needs refinement

**Current States**:
- `IDLE` → `EYE_OPENING` → `EYE_CLOSED` → `BLINK_COMMIT`
- `BLINK_COMMIT` → `CANCEL` (if timeout) or `COMMIT`

**Improvements**:
- Add `CALIBRATING` state for warm-up period
- Add `UNCALIBRATED` flag to indicate thresholds not yet tuned
- Consider separate states for wink-up vs. wink-down
- Add hysteresis states to prevent rapid state oscillation

---

## 4. Hardware Limitations and Alternatives

### 4.1 Web-Based Eye Tracking Limitations

**IR Illuminator Control**:
- Standard webcams lack IR illuminator control
- Cannot actively suppress IR reflections
- Cannot distinguish IR eye tracking from ambient reflections
- MediaPipe's blink detection works in visible spectrum only

**Practical Implications**:
- Rely on visible-light eye closure detection
- May have false positives from lighting changes
- Cannot implement IR-based depth gating
- Blendshape scores provide alternative signal

### 4.2 IR Eye Tracker Alternatives

**Hardware Requirements**:
- Dedicated IR illuminator (e.g., Tobii, Eyelink)
- IR-sensitive camera
- Calibration setup for user's eye position
- Higher cost but more accurate

**Web-Compatible Alternatives**:
- **USB IR eye trackers**: Some affordable options exist
- **Smartphone-based**: Some phones with IR sensors can work
- **Project-specific**: Build custom hardware for specific use cases

### 4.3 Software-Only Workarounds

**Limitations**:
- Cannot add IR illuminator to standard webcam
- Cannot change camera's spectral sensitivity
- Cannot implement IR-based depth gating

**Workarounds**:
- Use MediaPipe's blendshape scores as primary signal
- Implement adaptive visible-light thresholds
- Consider user-reported calibration (e.g., "close eye" action)

---

## 5. Recommended Improvements

### 5.1 Priority 1: Add Warm-Up/Calibration Period

**Implementation**:
```javascript
class WinkTracker {
  constructor() {
    this.state = 'CALIBRATING'; // or 'RUNNING'
    this.warmupFrames = 0;
    this.minWarmupFrames = 180;
    this.eyeOpennessHistory = [];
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
      
      // Still process blinks but mark as uncalibrated
      if (this.state === 'CALIBRATING') {
        return { blink: false, uncalibrated: true };
      }
    }
    
    // Normal processing
    return this.processBlink(gazeData);
  }
}
```

### 5.2 Priority 2: Integrate Blendshape Gate

**Implementation**:
```javascript
class BlendshapeWinkTracker {
  constructor(gazeLandmarksProvider) {
    this.landmarks = gazeLandmarksProvider;
    this.gapThreshold = 0.08;
    this.blinkScoreThreshold = 0.3; // MediaPipe's 0-1 scale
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

### 5.3 Priority 3: Replace Fixed-Alpha EMA with One Euro Filter

**Implementation**:
```javascript
class WinkTracker {
  constructor() {
    this.gazeX = new OneEuroFilter();
    this.gazeY = new OneEuroFilter();
    this.gazeZ = new OneEuroFilter();
    
    this.gapThreshold = 0.08;
    this.holdTime = 120; // ms
  }
  
  processFrame(rawGaze) {
    const smoothGaze = {
      x: this.gazeX.update(rawGaze.x),
      y: this.gazeY.update(rawGaze.y),
      z: this.gazeZ.update(rawGaze.z)
    };
    
    // Use smoothed gaze for blink detection
    const gap = this.calculateGap(smoothGaze);
    
    return { gaze: smoothGaze, gap, gapThreshold: this.gapThreshold };
  }
}
```

### 5.4 Priority 4: Add User Feedback for Uncalibrated State

**Implementation**:
```javascript
class WinkTracker {
  // ... constructor ...
  
  isUncalibrated() {
    return this.state === 'CALIBRATING';
  }
  
  // Expose to UI for feedback
  getCalibrationProgress() {
    const progress = this.warmupFrames / this.minWarmupFrames;
    return { progress, estimatedTime: Math.ceil((this.minWarmupFrames - this.warmupFrames) / 60) };
  }
}
```

---

## 6. Implementation Plan

### Phase 1: Add Warm-Up/Calibration (1-2 days)
1. Add `CALIBRATING` state
2. Implement `AdaptiveThresholds` class
3. Collect eye openness during warm-up
4. Add calibration progress feedback

### Phase 2: Integrate Blendshape Gate (2-3 days)
1. Access MediaPipe's blink blendshape scores
2. Add to wink detection logic
3. Tune blendshape threshold
4. Test with irisTracking.js integration

### Phase 3: Replace Gaze Smoothing (1-2 days)
1. Implement One Euro filter
2. Replace fixed-alpha EMA
3. Tune filter parameters
4. Test jitter reduction

### Phase 4: State Machine Refinement (1-2 days)
1. Add `UNCALIBRATED` flag
2. Consider wink-up vs. wink-down states
3. Add hysteresis states
4. Add event channel review (A1, A2)

---

## 7. Testing Strategy

### Unit Tests
- [ ] Adaptive threshold warm-up behavior
- [ ] Blendshape gate with various scores
- [ ] One Euro filter smoothing
- [ ] State transitions with edge cases

### Integration Tests
- [ ] End-to-end wink detection with calibration
- [ ] False positive reduction with adaptive thresholds
- [ ] Blendshape vs. gap threshold comparison
- [ ] Uncalibrated state behavior

### User Testing
- [ ] Collect calibration data from diverse users
- [ ] Measure blink detection accuracy pre/post calibration
- [ ] Evaluate user experience of calibration period
- [ ] Document any edge cases or failure modes

---

## 8. Documentation Updates

### Files to Update
- `docs/reviews/2026-12-28-wink-tracking-improvements.md` (this file)
- `src/tracking/winkTracking.js` (add calibration support)
- `src/lib/winkLogic.js` (add adaptive thresholds)
- `src/tracking/irisTracking.js` (document blendshape integration)

### Documentation to Create
- `docs/api/wink-tracker.md` (API documentation)
- `docs/guides/wink-calibration.md` (user calibration guide)
- `docs/limitations/eye-tracking-hardware.md` (hardware considerations)

---

## 9. Conclusion

The current wink tracking implementation provides a solid foundation but benefits from several improvements:

1. **Add warm-up/calibration** for per-user threshold adaptation
2. **Integrate blendshape gate** from MediaPipe's blink scores
3. **Replace fixed-alpha EMA** with One Euro filter for better smoothing
4. **Document hardware limitations** and alternatives for web-based tracking

These improvements will make wink detection more robust across different users and conditions while maintaining the existing architecture's modularity and clarity.

---

## Appendix A: Glossary

| Term | Definition |
|------|------------|
| **Blink score** | MediaPipe's blendshape-based 0-1 scale for eye closure |
| **Gap threshold** | Eyelid landmark distance threshold for blink detection |
| **One Euro filter** | Adaptive low-pass filter with change-rate damping |
| **Warm-up period** | Initial frames used to calibrate per-user thresholds |
| **Uncalibrated** | State where thresholds haven't been tuned for user yet |

---

## Appendix B: References

1. `src/tracking/winkTracking.js` - Current wink tracking entry point
2. `src/lib/winkLogic.js` - State machine for wink detection
3. `src/lib/gazeMath.js` - Contains `eyeBlinkScores` function
4. `src/tracking/irisTracking.js` - Iris tracking with blendshape gate
5. `docs/personas/01-gaze-cv-engineer.md` - Gaze CV engineering expertise
6. `docs/personas/omr/investigation-log.md` - Domain expertise patterns
7. `docs/reviews/2026-07-19-fable-review.md` - Fable review findings
