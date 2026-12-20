<p align="center">
  <img src="public/logo.svg" width="120" alt="Sightline logo" />
</p>

<h1 align="center">Sightline</h1>

<p align="center"><em>Turn the pages of your sheet music with your eyes — so both hands stay on your instrument.</em></p>

<p align="center">
  ✔ Runs entirely in your browser &nbsp;·&nbsp; ✔ Nothing uploaded &nbsp;·&nbsp; ✔ No account &nbsp;·&nbsp; ✔ Free to host
</p>

---

Sightline watches where you're looking through your webcam and gently scrolls your
score so the music you're reading stays in a comfortable band on the screen. When
you reach the end of a line — or glance down at the next one — it turns the page for
you. No pedals to tap, no hands off the instrument.

Three ways to turn the page, pick whichever fits how you play:
- **Wink tracking** (default) — no calibration needed; wink your left eye to scroll up, your right to scroll down.
- **Iris tracking** — watches exactly where your eyes point for the most precise, natural page-following.
- **Auto-scroll (tempo-based)** — no camera at all; set your tempo and time signature and the page scrolls itself, like a metronome for sheet music.

## Contents

- [Try it](#try-it)
- [Quick start](#quick-start)
- [Your privacy](#your-privacy)
- [Using Sightline](#using-sightline)
- [Tempo mode](#tempo-mode)
- [Getting the best accuracy](#getting-the-best-accuracy)
- [Troubleshooting](#troubleshooting)
- [Under the hood](#under-the-hood)
- [Requirements](#requirements)
- [Development](#development)
- [Host your own copy](#host-your-own-copy)
- [Credits & license](#credits--license)

## Try it

**Online (nothing to download):** Sightline is hosted for free on GitHub Pages at
**<https://wizoi.github.io/Sightline/>** — just open that link in Chrome or Edge on a
computer with a webcam. That's the recommended way to use it; no install, no build step,
nothing to keep up to date yourself.

Want to run your own copy or work on the code? See [Development](#development) and
[Host your own copy](#host-your-own-copy).

## Quick start

Sightline is four screens: **open your music → choose how pages turn → get ready → play.**
New here? **How it works**, at the top of the first screen, explains it with pictures. You can also
link straight to it: <https://wizoi.github.io/Sightline/#about>.

1. **Open your music.** Drop a PDF on the page, or choose one. Pieces you've opened before are
   listed under *Recent pieces* and reopen with one tap.
2. **Choose how pages turn.** Pick one card:
   - **Eyes** (default): the music moves up a line when your eyes reach the end of it.
   - **Wink**: wink your right eye for the next line, your left to go back. No calibration.
   - **Tempo**: the music moves on its own at the tempo you set.
   - **Pedal or keys**: a foot pedal, the arrow keys or a tap moves one line at a time.
3. **Get ready.** The screen lists only the steps your mode needs. For Eyes: turn on the camera,
   then calibrate (follow a moving dot for about twenty seconds; a short accuracy check runs
   straight after). Light and distance meters next to the camera preview tell you if your
   setup needs a change. **Start playing** unlocks once everything is ready, and says what's
   missing if it isn't.
4. **Play.** The music fills the screen. A status light in the corner says *Following*,
   *Looking away*, *Can't see you* or *Paused*. The toolbar fades after a few seconds; move the
   mouse or touch the screen to bring it back.

Calibration and every setting are saved on this device, per piece, so next time you can go
straight from your music to playing.

## Your privacy

**Everything happens on your own computer, inside your browser.** Your camera feed is used
only to work out where you're looking, moment to moment — it is never recorded, saved, or
sent anywhere. The same goes for your microphone if you turn on *Live tempo correction*: audio
is analyzed locally, in real time, and never recorded or uploaded. There is no account, no
server, and no upload. Close the tab and nothing is kept except your saved settings, calibration and
recent pieces (which live only in your browser).

## Using Sightline

**One line at a time.** By default the page moves one system (line of music) at a time, and
stops with the next line where you read. If you prefer the page to glide continuously, choose
**Smooth scroll** under *Fine-tune → Turning style*.

**The reading band** is the horizontal stripe where your current line sits (Eyes and Wink).
In Eyes mode a small ring fills at the end of the band while your eyes rest there; the page
turns when it closes. You can drag the band while paused:

| On the band | What it changes |
|---|---|
| Drag the **middle** up or down | Where on screen you read |
| Drag the **top or bottom edge** (or **pinch** it on a touch screen) | How tall the reading zone is |
| Drag the **line-end marker** sideways *(Eyes only)* | How far along a line you look before the page turns |

**Turn timing** is the one setting most players need. On the toolbar it's five dots from
*Early* to *Late*: turn too late, pick an earlier dot; turn before you've finished the line,
pick a later one. It sets the wait and the line-end point together.

**Pause and carry on** with the spacebar, a **foot pedal**, the toolbar button, or a tap on the
music. In Pedal mode the same pedal moves to the next line instead, and a tap on the lower half
of the music goes forward while a tap on the upper half goes back. <kbd>↓</kbd>,
<kbd>Page Down</kbd>, <kbd>↑</kbd> and <kbd>Page Up</kbd> move one line in any mode.

**If Sightline can't see you** for two seconds (Eyes or Wink), it pauses by itself and says so,
then carries on by itself once it sees you again.

**Recenter** (<kbd>R</kbd>, or the button on the paused card) shows a target in the middle of
the band; look at it for a second and tracking lines back up with your eyes.

**Fine-tune** (toolbar, or <kbd>F</kbd>) holds everything else: turning style, music size, what
to show, wink strength, camera framing, head-movement correction, the detailed turning
sliders, live tempo, and *Reset this piece*. Changes save on their own for the piece you're
playing.

**Any screen, any way up.** Sightline fits phones, tablets and laptops, portrait or landscape.
Rotate or resize in the middle of a piece and it keeps your place on the page, holds still
while the screen settles, and switches to the calibration you made for that orientation. If
you haven't calibrated that way round yet, it asks you to calibrate once or turn back.

## Tempo mode

Instead of watching your eyes, the page moves in time with a tempo, like a metronome for the
page. When you pick **Tempo**, Sightline reads the music on its own: it finds each line, counts
the measures in it, and picks up any printed tempo (♩ = N) and tempo changes. The Get ready
screen shows what it found, with **Beats per measure** and **Tempo** to adjust.

- **Details** under the tempo opens the measure counts per line (fix any that look wrong; the
  schedule uses exactly what's there), any warnings, a time-signature suggestion if one was
  detected, and *Read the music again*.
- A combined "Score and Parts" PDF is split into **sections** automatically. Pick your own part
  and everything scopes to just that section.
- While playing, **Speed** on the toolbar nudges the pace (50–150%) without changing the tempo.
  Pause keeps your place; *Continue* carries on from there.
- **Listen and adjust to my tempo** (Fine-tune) uses the microphone to nudge the speed toward
  your actual playing. It's off by default and audio never leaves the device.

## Getting the best accuracy

Webcam eye-tracking isn't laser-precise, but a good setup makes it reliable:

- **Light your face** evenly (a lamp in front beats a bright window behind you).
- Put the **camera near eye level** and sit roughly **centered** in its view.
- Leave **Auto-frame** on — it zooms in on your face automatically so your eyes are well-resolved even if you sit back from the laptop.
- In **Eyes** mode the accuracy check runs right after calibrating (and again from *Get ready → Check accuracy again*): it shows you 7 targets and reports how close your gaze lands, whether up/down or sideways is weaker, and your room brightness — with specific fixes. Aim for "you'd land on the right line" being high.
- If it drifts mid-piece, pause and press <kbd>R</kbd> to recenter; if your setup changes (new camera, resized window), it'll suggest a quick recalibration.

## Troubleshooting

**The camera won't turn on.** Allow camera access when prompted. Camera access requires a
secure context (HTTPS or `localhost`) — the hosted GitHub Pages link and `npm run dev` /
`npm run preview` both satisfy that automatically.

**It turns when I look away (Eyes).** That's tracking drift. Add light, press <kbd>R</kbd> to
recenter, or calibrate again, and use the pedal/spacebar pause when you glance away. The
accuracy check will tell you what's off.

**It feels inaccurate (Eyes).** Recalibrate, keeping your eyes on the moving dot the whole way and resisting the urge to glance ahead of it; improve
lighting, and keep *Fine-tune → Head-movement correction* on so moving your head doesn't throw it off.

**Wink tracking misses winks, or a blink triggers a page turn by mistake.** Run the **wink check**
(on the Get ready screen) — it measures your own resting eyes and
each individual wink, and sets thresholds for your face instead of the shared default. Good,
even lighting on your face helps here too.

**Auto-scroll's measure counts look wrong.** Detection isn't perfect on dense, unusually-spaced,
or handwritten scores. Open **Details → Measures per line** on the Get ready screen and correct any counts by
hand — the schedule uses exactly what's there.

**Live tempo correction won't turn on, or keeps asking for the microphone.** Allow microphone
access when prompted — same secure-context requirement as the camera (HTTPS or `localhost`). It
also only does anything while Tempo mode is actually playing; while paused it just waits.

## Under the hood

<details>
<summary>Gaze tracking</summary>

Sightline uses Google's MediaPipe face-landmark model to locate your eyes and irises in the
webcam image. Rather than using raw iris position (which changes when you move your head), it
reconstructs where your eyes point **relative to your head** from the 3D face geometry, so
calibration survives you swaying and turning while you play. Blinks are detected and ignored.
</details>

<details>
<summary>Calibration</summary>

The nine calibration points fit a small **quadratic model** (plus the model's own eye-look
signals) mapping your eye direction to a point on screen, with feature standardization and
ridge regression so it stays stable and doesn't over-fit. The result is saved locally and
restored automatically; it's re-validated if your camera or window size changes.
</details>

<details>
<summary>Detecting musical systems</summary>

Sightline renders each page and finds the **staff lines** (long horizontal strokes), clusters
them into staves, then groups staves into systems — accepting the grouping only when it's
consistent. That's how a four-staff clarinet-quartet score is understood as whole systems while
a single-staff part is read line by line. Auto-scroll's measure counting builds directly on this.
</details>

<details>
<summary>Auto-scroll: measures and scheduling</summary>

Analyzing a score for auto-scroll reuses the same staff-line/system detection described above, then
scans each system's columns for **barlines** (tall vertical strokes) to estimate its measure
count. Those counts, together with your time signature and BPM, build a simple schedule — how
long each system should take — that the scroll position and highlight interpolate through
smoothly. If the PDF has no real text layer (a scanned or photographed page), the printed
measure numbers themselves are read back off the image via on-device OCR instead, as a more
accurate fallback than the barline estimate alone.
</details>

<details>
<summary>Sections: splitting a combined score</summary>

A PDF containing a full conductor score followed by individual instrument parts (a common
"Score and Parts" export) is automatically split into named sections, using the PDF's own real
embedded text — instrument names, tempo markings, and printed measure-number resets — rather
than guessing from pixels. Each section keeps its own measure counts, time signature, and tempo,
so picking your own part schedules auto-scroll against just that part, not the whole document. A
section detected only from a measure-number reset (no matching instrument name nearby) is
labeled as an auto-detected split rather than a real name, so an approximate boundary is never
presented as more certain than it is.
</details>

<details>
<summary>Live tempo correction</summary>

An [AudioWorklet](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet) analyzes
microphone input off the main thread for note onsets, using a simple rising-energy detector
rather than full pitch or beat tracking. Each detected onset is compared to when the schedule
expected the next beat, and the timing error nudges a small, clamped correction multiplier
(0.85×–1.15×) rather than re-estimating tempo from scratch — much simpler and more robust, and
it decays back to neutral whenever playing stops, so a rest or a missed note can never leave a
stale correction stuck in place.
</details>

<details>
<summary>Camera zoom</summary>

Auto-frame crops and upscales the view around your face before detection so your eyes get more
pixels when you sit back — it follows your face and periodically widens to the full frame to
re-lock. If your webcam exposes a hardware zoom, the manual zoom uses that instead for real
optical detail.
</details>

<details>
<summary>Rendering</summary>

Mozilla's PDF.js renders your score into one tall scrollable column that Sightline scrolls
smoothly (or snaps to a system) based on whatever is currently driving it — your eyes, a wink, or
the auto-scroll schedule.
</details>

## Requirements

- A **desktop or laptop with a webcam**.
- **Chrome or Edge** (they support the camera and the face model well).

MediaPipe's face-tracking model and WASM runtime, and PDF.js, are all bundled with the app itself
and served from the same place as everything else — no third-party CDN requests, so school
networks that filter external domains won't block it.

No sample scores are included — load your own PDF. (PDFs are git-ignored so your music never
ends up in the repo.)

## Development

Sightline is a normal Vite-based static web app: plain JS modules, no framework, no server
component. The build output is still just static HTML/CSS/JS — Node/npm are only needed to
build it, not to run it.

```bash
npm install       # install dependencies
npm run dev        # start a local dev server with hot reload
npm test            # run the unit test suite (Vitest)
npm run lint          # lint with ESLint
npm run build           # production build → dist/
npm run preview          # serve the production build locally
```

**Accuracy over time:** Analyze-score detection is checked against a 39-file real-world corpus
(band parts, duets, full scores) on every meaningful change, comparing each PDF's actual systems/
sections/measures/tempo against hand-verified ground truth. Earliest snapshot vs. the latest one
on record:

| Detected correctly | 2026-07-20 (earliest) | 2026-07-23 (latest) |
|---|---|---|
| Systems (lines of music) | 80.6% | 92.9% |
| Section names (in multi-part PDFs) | 63.8% | 72.5% |
| Measures per system¹ | 3.1% | 83.8% |
| Printed tempo marks | 43.6% | 96.8% |

¹ Only counted on files where system detection itself was already correct (a prerequisite for a
fair per-system comparison) — 20 of 39 files at the earliest snapshot, 28 of 39 at the latest;
not yet measurable on the rest.

Run `npm run benchmark:report` for the full trend across every snapshotted commit, straight from
the committed history in `benchmarks/snapshots/` — no setup or personal music corpus needed, it
works right after cloning. See `scripts/benchmark/` for the runner that produces those snapshots
(it drives the app against a real, git-ignored corpus of PDFs — not something a clone needs in
order to just read the trend).

**Layout:**

- `src/lib/` — pure, dependency-free logic (calibration math, gaze math, staff/system
  detection, the follow-controller's decision logic). This is the part covered by unit
  tests, colocated as `*.test.js` next to each module.
- `src/` (top level) — the DOM-facing modules that wire that logic up to the page: camera
  capture, calibration UI, PDF rendering, the accuracy test, settings and per-piece storage (`pieceStore.js`), the
  follow controller's per-frame loop, and `shell.js`, which runs the four screens (open music,
  choose mode, get ready, play), the toolbar and Fine-tune.
- `src/appState.js` — the shared runtime state (calibration, toggles, camera state) that
  those modules read and write.

Pushing to `main` runs the test suite and, if it passes, builds and publishes the app — see
[Host your own copy](#host-your-own-copy).

## Host your own copy

**GitHub Pages** hosts Sightline for free with a shareable HTTPS link (HTTPS means the camera
works anywhere, no local-server step). A GitHub Actions workflow (`.github/workflows/deploy.yml`)
builds the app and publishes it to a `gh-pages` branch on every push to `main`:

1. Push this repo to GitHub and push to `main` at least once (or trigger the *Deploy to GitHub
   Pages* workflow manually) so the `gh-pages` branch gets created.
2. On GitHub: **Settings → Pages**.
3. Under *Build and deployment*, set **Source: Deploy from a branch**, **Branch: `gh-pages` /
   `(root)`**, and Save.
4. Wait a minute, then visit <https://wizoi.github.io/Sightline/>.

From then on, every push to `main` that passes tests automatically redeploys.

Share that link with anyone — they just open it and play.

## Credits & license

Built with [PDF.js](https://mozilla.github.io/pdf.js/) (Mozilla) and
[MediaPipe Tasks](https://developers.google.com/mediapipe) (Google).

Released under the [MIT License](LICENSE).
