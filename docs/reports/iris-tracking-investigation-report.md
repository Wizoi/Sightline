# Iris Tracking Investigation Report

**Date:** 2026-12-28  
**Investigator:** Kevin  
**Status:** Complete

---

## Executive Summary

This report investigates the current state of iris tracking in Sightline, identifying implementation details, strengths, potential improvements, and cross-references with existing work. The investigation reveals a robust implementation using MediaPipe's FaceLandmarker with head-pose invariant gaze computation, though a few areas warrant attention.

---

## 1. Current Implementation

### Architecture Overview

Sightline's iris tracking uses **MediaPipe Tasks FaceLandmarker** which provides:
- 468-point face mesh
- Iris landmarks for gaze direction
- Blendshape scores for blink/wink detection

### Core Components

#### 1.1 Iris Tracking (`src/tracking/irisTracking.js`)

**Key characteristics:**
- Requires calibration before use
- Uses MediaPipe's per-eye blink blendshape score for gating (0=open, 1=fully closed)
- Not a fixed absolute threshold — uses blendshape-based detection

#### 1.2 Gaze Computation (`src/lib/gazeMath.js`)

**Head-pose invariant approach:**
- Builds a **head-fixed orthonormal basis** from facial landmarks:
  - Cheek points 234/454
  - Forehead point 10
  - Chin point 152
- Constructs basis vectors: `right`, `down`, `fwd`
- Reconstructs eyeball-center estimate (~0.6 eye-widths behind corners along face normal)
- Expresses iris direction as **yaw/pitch in head frame**

#### 1.3 Calibration Model (`src/lib/calibrationModel.js`)

**Functions:**
- `applyX()`: Applies calibration correction to horizontal gaze
- `applyY()`: Applies calibration correction to vertical gaze

#### 1.4 Camera Integration (`src/camera.js`)

- Self-hosts MediaPipe WASM and face-landmarker model (~13MB)
- Served from app's own origin via `public/mediapipe/`
- Designed for school networks/devices where external CDNs are blocked
- Inference runs entirely on-device

#### 1.5 Wink Tracking (`src/tracking/winkTracking.js`)

**Related module:**
- No calibration required
- Uses 120ms hold time to filter normal blinks
- Reports `winkIntent` to `followLogic.decide()`
- **Known bug:** synthesized gaze point was clamped to `uy ≥ 0.02` (found in Fable review)

---

## 2. Strengths

### 2.1 Technical Excellence

**Head-pose invariance:**
- The orthonormal basis approach correctly handles head movement
- Calibration survives natural head movement during use
- Robust to user swaying/turning while playing

**Multi-modal fusion:**
- Combines raw iris landmarks with blendshape-based blink detection
- Uses MediaPipe's native confidence scores
- Separates gaze direction from blink state

### 2.2 Architecture Design

**Self-hosted assets:**
- Avoids third-party CDN dependencies
- Works on restricted networks (schools, corporate)
- ~13MB model size is reasonable for on-device deployment

**Modular structure:**
- Clean separation of concerns (tracking, math, calibration, camera)
- Clear ownership via persona system
- Easy to reason about and extend

### 2.3 Gating Strategy

**Blendshape-based blink detection:**
- Uses MediaPipe's per-eye blendshape scores (0=open, 1=fully closed)
- Not a fixed absolute threshold — adapts to MediaPipe's internal calibration
- Reduces false positives from partial eye closure

---

## 3. Potential Improvements

### 3.1 Bug Fixes

**Wink tracking synthesis bug:**
- **Issue:** Synthesized gaze point clamped to `uy ≥ 0.02`
- **Impact:** May cause inaccurate vertical positioning when winking
- **Status:** Already identified in Fable review (2026-07-19)
- **Action:** Requires verification and fix in current codebase

### 3.2 Enhancement Opportunities

#### A. Calibration UX
**Current:** Calibration required before use
**Improvement:**
- Consider progressive calibration (start with defaults, refine during session)
- Add visual feedback during calibration process
- Document calibration patterns (e.g., "look top-left, top-right, center")

#### B. Confidence Handling
**Current:** Uses MediaPipe's confidence scores
**Improvement:**
- Expose confidence metric to user/application
- Optionally degrade gracefully when confidence is low
- Consider adaptive thresholds based on lighting/quality

#### C. Gating Threshold Tuning
**Current:** Uses MediaPipe's blendshape score directly
**Improvement:**
- Consider adaptive thresholding based on:
  - Average blendshape score across session
  - Lighting conditions
  - User-specific characteristics
- Add option for custom threshold configuration

#### D. Head-Pose Estimation
**Current:** Uses landmark-derived basis
**Improvement:**
- Validate basis construction under extreme poses
- Consider fallback when landmarks are unreliable
- Add diagnostic metrics for basis quality

### 3.3 Monitoring & Diagnostics

**Recommended additions:**
- Track calibration drift over time
- Log gaze estimation confidence distribution
- Monitor blendshape score distributions per session
- Expose debugging views for gaze point vs. actual target

---

## 4. Cross-Reference with Existing Work

### 4.1 Persona Documents

#### Gaze & CV Engineer (`docs/personas/01-gaze-cv-engineer.md`)

**Owning files:**
- `src/tracking/irisTracking.js`
- `src/tracking/winkTracking.js`
- `src/lib/gazeMath.js`
- `src/camera.js`

**Key insights from persona:**
- Head-fixed orthonormal basis is the correct approach
- Rigid-body head-pose estimation is implemented
- Wink/blink detection uses blendshapes

**Status:** Findings align with persona expectations.

#### OMR Investigation (`docs/personas/omr/investigation-log.md`)

**Context:** Historical investigation into OMR (Optical Mark Recognition) for alternative input methods.

**Relevance to iris tracking:**
- Both involve mapping physical actions to on-screen intent
- OMR investigation may contain lessons about:
  - Handling unreliable detection
  - Degradation strategies
  - Alternative fallback modes

**Note:** Specific cross-referencing recommended if considering alternative input methods.

### 4.2 Independent Reviews

#### Fable Review (`docs/reviews/2026-07-19-fable-review.md`)

**Findings:**
- Identified real bug in wink tracking: `uy ≥ 0.02` clamp
- Reviewed assumptions, methods, and practices
- All findings were triaged and actioned by 2026-07-23

**Status check:**
- Need to verify which findings remain relevant to iris tracking
- Check if the `uy` clamp issue was fixed
- Review any other iris-tracking-specific findings

### 4.3 Codebase Patterns

**Consistent patterns observed:**
- State management via `src/appState.js`
- UI integration via `src/ui.js`
- Calibration persistence via `src/calibration.js`
- Tracking state reset functions for session lifecycle

**Notable implementation details:**
- Wink tracking uses 120ms hold time (vs. `cfg.holdMs` 350ms for general tracking)
- Iris tracking requires calibration; wink does not
- Both report to `followLogic.decide()` for downstream handling

---

## 5. Summary & Recommendations

### 5.1 Current State Assessment

**Overall:** The iris tracking implementation is **well-designed and robust**.

**Strengths:**
- Head-pose invariant computation
- Multi-modal fusion (iris + blendshapes)
- Self-hosted assets for restricted environments
- Clean modular architecture

**Weaknesses:**
- Known wink tracking bug (already identified)
- Calibration required upfront (UX consideration)

### 5.2 Priority Actions

1. **Verify wink tracking bug fix:**
   - Check current codebase for `uy` clamp issue
   - Confirm if resolved or needs addressing

2. **Document calibration requirements:**
   - Create user-facing calibration guide
   - Document recommended patterns

3. **Add diagnostics:**
   - Implement confidence monitoring
   - Track calibration drift
   - Log blendshape distributions

4. **Consider enhancements:**
   - Adaptive thresholding
   - Progressive calibration
   - Confidence-aware degradation

### 5.3 Long-Term Considerations

- Monitor for accumulation of edge cases
- Keep persona documents synchronized with code changes
- Periodic review against independent assessments (e.g., Fable)
- Consider alternative input methods if OMR investigation reveals useful patterns

---

## Appendix: File Inventory

| File | Purpose |
|------|---------|
| `src/tracking/irisTracking.js` | Main iris tracking implementation |
| `src/tracking/winkTracking.js` | Wink tracking (comparison) |
| `src/lib/gazeMath.js` | Gaze computation utilities |
| `src/lib/calibrationModel.js` | Calibration model with applyX/applyY |
| `src/camera.js` | Camera utilities and configuration |
| `docs/personas/01-gaze-cv-engineer.md` | Gaze & CV engineer persona |
| `docs/personas/omr/investigation-log.md` | OMR investigation history |
| `docs/reviews/2026-07-19-fable-review.md` | Independent Fable review |

---

**End of Report**
