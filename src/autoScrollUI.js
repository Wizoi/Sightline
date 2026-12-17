import { state } from './appState.js';
import { $, toast, setStatus, syncAutoScrollButton } from './ui.js';
import { analyzeScore } from './scoreAnalysis.js';
import { renderAll } from './pdf.js';
import { startAutoScroll, pauseAutoScroll, stopAutoScroll, currentTempoLabel, rebuildScheduleLive } from './autoScrollController.js';
import { tempoSequence } from './lib/tempoSchedule.js';
import { startLiveTempo, stopLiveTempo } from './liveTempo.js';
import { resolveBand, scoreCanvases } from './systemGeometry.js';
import { setFollowing } from './followController.js';

export function initAutoScrollUI() {
  $('beatsPerMeasure').addEventListener('input', () => {
    const v = parseInt($('beatsPerMeasure').value, 10);
    state.autoScroll.beatsPerMeasure = v;
    $('beatsPerMeasureV').textContent = $('beatsPerMeasure').value;
    // Keep the active section's own remembered value in sync, so switching
    // sections and back restores what was set for each one.
    const sec = state.autoScroll.sections[state.autoScroll.activeSectionIndex];
    if (sec) sec.beatsPerMeasure = v;
    rebuildScheduleLive();
  });
  $('beatsPerMeasureV').textContent = $('beatsPerMeasure').value;

  $('bpmInput').addEventListener('input', () => {
    const v = parseInt($('bpmInput').value, 10);
    state.autoScroll.bpm = v;
    $('bpmV').textContent = $('bpmInput').value + ' bpm';
    const sec = state.autoScroll.sections[state.autoScroll.activeSectionIndex];
    if (sec) sec.bpm = v;
    rebuildScheduleLive();
    refreshTempoLabel();
  });
  $('bpmV').textContent = $('bpmInput').value + ' bpm';

  $('tempoPct').addEventListener('input', () => {
    state.autoScroll.tempoPct = parseFloat($('tempoPct').value) / 100;
    $('tempoPctV').textContent = $('tempoPct').value + '%';
    refreshTempoLabel();
  });
  $('tempoPctV').textContent = $('tempoPct').value + '%';

  $('analyzeScoreBtn').onclick = () => { runAnalysis(); };

  $('sectionsSelect').addEventListener('change', () => {
    selectSection(parseInt($('sectionsSelect').value, 10));
  });

  $('liveTempoToggle').addEventListener('change', async () => {
    const as = state.autoScroll;
    const el = $('liveTempoToggle');
    if (el.checked) {
      as.liveTempoEnabled = true;
      await startLiveTempo();
      // startLiveTempo() flips liveTempoEnabled back off itself if mic
      // access failed; reflect that back into the switch.
      el.checked = as.liveTempoEnabled;
    } else {
      as.liveTempoEnabled = false;
      stopLiveTempo();
    }
  });

  if (state.autoScroll.analyzed) renderSummary({ systemCount: state.autoScroll.systemBands.length, warnings: [] });
  syncAutoScrollButton();
}

// Reads the score for Tempo mode: finds the systems and measure counts and
// any printed tempo. Runs on its own when Tempo is chosen (shell.js), using
// the cached result for a PDF it has seen before, and again on demand from
// "Read the music again". Resolves to the analysis result, or null when no
// PDF is loaded.
let analyzing = null;
export function runAnalysis() {
  if (!state.pdfDoc) { toast('Open a piece first'); return Promise.resolve(null); }
  if (analyzing) return analyzing;
  analyzing = (async () => {
    stopAutoScroll();
    $('analyzeScoreBtn').disabled = true;
    $('autoScrollSummary').textContent = 'Reading the music…';
    let result;
    try {
      result = await analyzeScore();
    } finally {
      $('analyzeScoreBtn').disabled = false;
    }
    // Analyze may have found (and silently corrected) a page whose declared
    // /Rotate flag was wrong (see scoreAnalysis.js's probePageRotation) — the
    // visible canvases were rendered from the ORIGINAL declared rotation, so
    // they need one more render pass to pick up the correction.
    if (result.rotationOverridesChanged) await renderAll();
    renderSummary(result);
    syncAutoScrollButton();
    document.dispatchEvent(new CustomEvent('sightline:analyzed', { detail: { systemCount: result.systemCount } }));
    return result;
  })();
  analyzing.finally(() => { analyzing = null; });
  return analyzing;
}

// One control, toggling start/pause, used by the toolbar's pause button and
// by the pedal/Space/tap toggle. Returns whether auto-scroll is now playing.
export function toggleAutoScroll() {
  if (state.autoScroll.playing) {
    pauseAutoScrollUI();
    setStatus('', 'auto-scroll paused');
    return false;
  }
  const as = state.autoScroll;
  // Resume where it was paused; only a fresh start (no schedule yet) begins
  // at the first line.
  if (as.schedule) {
    as.playing = true;
    syncAutoScrollButton();
  } else if (!startAutoScroll()) {
    return false;
  }
  // Eye/wink tracking and Auto-scroll are alternatives, not used
  // together — both drive window.scrollTo() on their own rAF loop.
  if (state.following) setFollowing(false);
  refreshTempoLabel();
  return true;
}

// Pauses auto-scroll — a thin, named wrapper kept for the call site in
// main.js (switching to Follow eyes while auto-scroll is playing), which
// reads more clearly as "pause the UI" than "call the controller function
// directly." pauseAutoScroll() itself already keeps the Start/Pause button
// in sync (see ui.js's syncAutoScrollButton()).
export function pauseAutoScrollUI() {
  pauseAutoScroll();
}

function refreshTempoLabel() {
  $('tempoText').textContent = currentTempoLabel();
}

function renderSummary(result) {
  const base = result.systemCount ? `Found ${result.systemCount} systems.` : 'No lines of music found.';
  // This PDF had no text layer, so measure numbers were read from the page
  // image (OCR). Say so — reads are usually reliable but worth a glance, and the
  // measures list below stays editable if any need correcting.
  $('autoScrollSummary').textContent = result.usedOcr
    ? `${base} No embedded text — measure numbers read from the page image; check the list if any look off.`
    : base;

  renderMeasureReadings();

  $('autoScrollWarnings').innerHTML = result.warnings.map((w) => '<li>' + w + '</li>').join('');

  // More than one section means this PDF is a full score plus individual
  // parts (or similar) -- see lib/scoreSections.js. A single section is by
  // far the common case (this app's core audience is single-staff band
  // parts), so the picker stays hidden and nothing about the UI changes.
  if (state.autoScroll.sections.length > 1) {
    $('sectionsBox').classList.remove('hidden');
    selectSection(0); // also renders the sections list + measures list + tempo banner
  } else {
    $('sectionsBox').classList.add('hidden');
    // A single section doesn't go through selectSection(), so mirror its Tempo
    // slider sync here: analyzeScore() may have adopted the score's printed
    // opening tempo as the new base, and the slider must reflect it.
    $('bpmInput').value = state.autoScroll.bpm;
    $('bpmV').textContent = state.autoScroll.bpm + ' bpm';
    refreshTempoLabel();
    refreshTempoInfo();
    renderMeasuresList();
    // selectSection() would normally also render the time-signature
    // suggestion for the active section -- a single-section file (this app's
    // most common real case, a single band part -- see persona 6) never
    // reaches selectSection() at all, which silently left this suggestion
    // dead for that whole common case ever since it was introduced. Found
    // directly while verifying the OCR/Bravura work above against real
    // single-section files (2026-07-23) -- see docs/personas/omr/investigation-log.md.
    renderTimeSigSuggestion(state.autoScroll.sections[0]);
  }
}

// Printed tempo changes (♩=N marks) are applied automatically; show them so
// it's clear the piece won't run at one flat tempo, and that the manual
// Tempo slider now scales all of them together. A single tempo (or none
// detected) shows nothing — the slider behaves exactly as it always has.
//
// Computed from the ACTIVE SECTION's own bpmPerSystem slice, not a
// whole-document sequence (Finding 4, a real multi-part "Score and Parts"-
// style file): every part reprints the same tempo structure, so a
// whole-document sequence made a normal "speeds up once, slows down once"
// piece look like it changed tempo on every part boundary too. Re-run
// whenever the active section changes (selectSection), not just once at
// Analyze time.
function refreshTempoInfo() {
  const as = state.autoScroll;
  const sec = as.sections[as.activeSectionIndex];
  const bpmPerSystem = sec ? sec.bpmPerSystem : as.bpmPerSystem;
  const seq = tempoSequence(bpmPerSystem);
  const tempoInfo = $('autoScrollTempoInfo');
  tempoInfo.textContent = seq.length > 1
    ? `Tempo changes detected (${seq.map((b) => '♩=' + b).join(' → ')}) — applied automatically. Use Speed to practice slower.`
    : '';
}

// Swaps a section's own remembered systemBands/measuresPerSystem/tempo/
// time-signature into the live top-level state.autoScroll fields -- see
// appState.js's comment on `sections` for why this is a reference swap,
// not a copy: autoScrollController.js only ever reads the top-level
// fields, so nothing there needs to know sections exist.
function selectSection(idx) {
  const as = state.autoScroll;
  const sec = as.sections[idx];
  if (!sec) return;

  as.activeSectionIndex = idx;
  as.systemBands = sec.systemBands;
  as.measuresPerSystem = sec.measuresPerSystem;
  as.beatsPerMeasure = sec.beatsPerMeasure;
  as.bpm = sec.bpm;
  as.bpmPerSystem = sec.bpmPerSystem;
  as.bpmBase = sec.bpmBase;

  $('beatsPerMeasure').value = sec.beatsPerMeasure;
  $('beatsPerMeasureV').textContent = String(sec.beatsPerMeasure);
  $('bpmInput').value = sec.bpm;
  $('bpmV').textContent = sec.bpm + ' bpm';
  refreshTempoLabel();
  refreshTempoInfo();

  // the active range just changed -- any in-progress schedule is stale.
  // stopAutoScroll() also re-syncs the Start/Pause button, using the
  // measuresPerSystem/analyzed values already updated above.
  stopAutoScroll();

  renderSectionsList();
  renderMeasuresList();

  const first = sec.systemBands[0];
  if (first) {
    const g = resolveBand(first, scoreCanvases());
    if (g) window.scrollTo(0, Math.max(0, g.center - window.innerHeight / 2));
  }
}

function renderSectionsList() {
  const as = state.autoScroll;
  const select = $('sectionsSelect');
  select.innerHTML = '';
  as.sections.forEach((sec, i) => {
    const opt = document.createElement('option');
    opt.value = String(i);
    // A genericName section (see lib/scoreSections.js) was split purely from
    // a printed measure-number reset, with no instrument name to back it up
    // -- labeling it plainly as "Section 7" would read as an authoritative,
    // deliberate name exactly like a real one, when it's really just an
    // approximate auto-detected split point (worse still on noisy-OCR files
    // that can over-split into many of these — Music Educator persona).
    // Marking it makes that distinction visible without hiding the section
    // (its own per-section measure counts are still real and useful).
    opt.textContent = sec.genericName
      ? `${sec.name} — auto-detected split (${sec.systemBands.length} systems)`
      : `${sec.name} (${sec.systemBands.length} systems)`;
    select.appendChild(opt);
  });
  select.value = String(as.activeSectionIndex);

  const activeSec = as.sections[as.activeSectionIndex];
  $('sectionMeta').textContent = activeSec && activeSec.tempoMarking ? `Tempo marking detected: ${activeSec.tempoMarking}` : '';

  renderTimeSigSuggestion(activeSec);
}

// Best-effort time-signature suggestion (see scoreAnalysis.js /
// lib/scoreText.js's extractTimeSignatures / timeSigDetection.js) -- offered,
// never applied. Sometimes this is a real text-layer read (exact, `source:
// 'text'`), sometimes a shape-matched pixel guess (`source: 'grid'`/`'ocr'`)
// -- either way it still needs the user's explicit confirmation before it
// touches anything, so the UI doesn't distinguish the two here.
function renderTimeSigSuggestion(sec) {
  const container = $('sectionTimeSigSuggestion');
  container.innerHTML = '';
  if (!sec || !sec.detectedTimeSig) return;
  const ts = sec.detectedTimeSig;
  const btn = document.createElement('button');
  btn.textContent = `Time signature: ${ts.beatsPerMeasure}/${ts.noteValue} detected — use this?`;
  btn.onclick = () => {
    sec.beatsPerMeasure = ts.beatsPerMeasure;
    const as = state.autoScroll;
    if (sec === as.sections[as.activeSectionIndex]) {
      as.beatsPerMeasure = ts.beatsPerMeasure;
      $('beatsPerMeasure').value = ts.beatsPerMeasure;
      $('beatsPerMeasureV').textContent = String(ts.beatsPerMeasure);
    }
    container.innerHTML = '';
  };
  container.appendChild(btn);
}

function renderMeasuresList() {
  const list = $('measuresList');
  list.innerHTML = '';
  state.autoScroll.measuresPerSystem.forEach((m, i) => {
    const row = document.createElement('div');
    row.className = 'measureRow';
    row.innerHTML = `<span>System ${i + 1}</span><input type="number" min="1" max="64" value="${m}" data-idx="${i}" />`;
    list.appendChild(row);
  });
  list.querySelectorAll('input').forEach((inp) => {
    inp.addEventListener('change', () => {
      const idx = parseInt(inp.dataset.idx, 10);
      const v = Math.max(1, parseInt(inp.value, 10) || 1);
      state.autoScroll.measuresPerSystem[idx] = v;
      inp.value = v;
    });
  });
}

// When an image PDF was read two ways and they disagree (state.measureReadings),
// offer the user a radio to switch between them. Selecting one re-slices its
// whole-document counts into the sections and refreshes the editable list, so a
// piece that suits the other method can be corrected in one click rather than by
// hand-editing every wrong system.
function renderMeasureReadings() {
  const box = $('measureReadingsBox');
  const opts = $('measureReadingsOpts');
  const readings = state.autoScroll.measureReadings;
  opts.innerHTML = '';
  if (!readings) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  readings.options.forEach((opt, i) => {
    const id = `reading${i}`;
    const label = document.createElement('label');
    label.className = 'readingOpt';
    label.innerHTML = `<input type="radio" name="measureReading" id="${id}" ${i === readings.active ? 'checked' : ''} /> ${opt.label}`;
    label.querySelector('input').addEventListener('change', () => {
      readings.active = i;
      applyReading(opt.measures);
    });
    opts.appendChild(label);
  });
}

// Push a chosen whole-document count array into the active section + editable
// list, and rebuild any in-progress schedule so the change takes effect live.
function applyReading(measures) {
  const as = state.autoScroll;
  as.sections.forEach((sec) => {
    sec.measuresPerSystem = measures.slice(sec.startSystemIndex, sec.endSystemIndex + 1);
  });
  const sec = as.sections[as.activeSectionIndex];
  as.measuresPerSystem = sec ? sec.measuresPerSystem : measures.slice();
  renderMeasuresList();
  rebuildScheduleLive();
}
