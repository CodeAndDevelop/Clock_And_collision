# Tempo — Timepiece & Collision Lab

Two small interactive sites in one cohesive static project: a precision **analog + digital clock** and a **canvas collision lab** where two balls collide under real elastic physics.

No build step, no frameworks, no dependencies. Plain HTML, CSS and JavaScript.

## Pages

| Page | What it does |
| --- | --- |
| `index.html` | **Timepiece** — a sweep-second analog clock, a large digital readout, 12/24-hour modes, timezone switching, day-progress bar, a countdown timer mirrored on the clock face, a lap stopwatch, and four independent world clocks (New York, London, Tokyo, Kathmandu). |
| `collision.html` | **Collision Lab** — two balls on an HTML5 canvas with elastic collisions, live telemetry, gravity/trails/vector toggles, speed and mass controls, and drag-to-launch slingshot interaction. |

Both pages share the same header, dark/light theme toggle (remembered in `localStorage`), mobile navigation and cross-links to each other.

## Run it

Open `index.html` directly in a browser, or serve the folder locally:

```bash
# from this folder
python3 -m http.server 4173
# then open http://localhost:4173/
```

Any static server works. No installation or build is required.

## Timepiece highlights

- **Smooth analog face** — hour, minute and second hands are animated with `requestAnimationFrame` against real milliseconds; a thin progress arc tracks the current minute around the bezel.
- **Digital readout** — synchronized to the same instant as the analog face. Switch between 12H and 24H; the choice is remembered.
- **Timezone selector** — Local, Los Angeles, New York, London, Paris, Dubai, Kathmandu, Tokyo or Sydney. Both clocks, the date, offset chip and day-progress bar follow the selection. Times are computed with `Intl.DateTimeFormat`, so daylight saving is handled automatically.
- **Day progress** — percentage of the current day elapsed for the selected timezone, with an accessible progress bar.
- **Countdown timer** — HH:MM:SS countdown with quick presets (1, 5, 10, 25 minutes and 1 hour) or custom hour/minute/second fields, Start / Pause / Resume / Restart and Reset controls, an elapsed progress bar, a final-10-seconds warning state, and a soft two-phrase Web Audio chime. Timing is anchored to a wall-clock deadline, so it finishes on time even in a background tab. Duration and chime preference persist in `localStorage` (`tempo-timer-duration`, `tempo-timer-sound`); the page title flips to *Time's up — Tempo* when it ends.
- **Countdown on the clock** — while the timer is running, paused or finished, the analog face grows a coral outer ring that drains with the remaining time, and the panel's "Sweep seconds" note is replaced by a live countdown pill (Countdown / Paused / Time's up) that links straight to the timer section.
- **Stopwatch** — counts up from zero with hundredths of a second (H:MM:SS.cc), Start / Pause / Resume, Lap and Reset. Laps are listed newest first with split and total times; once there are two or more, the fastest split is tagged lime and the slowest coral. Timing uses `performance.now()`, so throttled frames never lose time.
- **World clocks** — New York, London, Tokyo and Kathmandu always show their own local time, offset and relative day, with mini analog dials.

## Collision Lab highlights

- **Elastic physics** — collisions between the two balls conserve momentum and kinetic energy using the standard impulse equations along the collision normal. Walls reflect losslessly. Mass scales with area, `m ∝ r²`.
- **Stable integration** — physics runs in fixed sub-steps (2.5 ms) with an accumulator based on frame time, so fast or small balls never tunnel; the tab being backgrounded does not cause a jump.
- **Two balls, endlessly colliding** — the default layout is a head-on collision along the centre line, so the balls keep trading velocity, bouncing off the walls and meeting again on their own.
- **Live telemetry** — ball A/B speeds (m/s), total kinetic energy (J), momentum magnitude (kg·m/s), ball-to-ball impact counter and simulation time.
- **Controls**
  - **Pause / Play** (button or `Space`)
  - **Reset** (button or `R`)
  - **Gravity** toggle
  - **Trails** toggle — smooth comet-tail render of recent positions
  - **Vectors** toggle — velocity arrows scaled to speed
  - **Simulation speed** 0.25× – 2.00×
  - **Ball A / B radius** 20 – 52 px (changes mass and collision outcome)
- **Drag to launch** — grab either ball, pull it back and release. The ball stays frozen while held (status shows *Aiming*), a dashed ring marks the anchor and an arrow previews the launch direction/strength. Releasing sets its velocity from the pull vector (slingshot).
- **Impact feedback** — expanding rings, sparks and a short-lived “Impact N” badge on every meaningful ball-to-ball collision. Wall impacts do not inflate the counter.

### Physics notes

- Units: 100 px = 1 m, reference mass 1 kg at radius 32 px, gravity 380 px/s² (3.8 m/s²).
- Ball-to-ball coefficient of restitution `e = 1`; walls also reflect with `e = 1`.
- Mass: `m = (r / 32)²` kg.
- Only collisions with an approaching normal speed above 14 px/s are counted/celebrated, so resting micro-contacts do not spam effects.

## Project structure

```
.
├── index.html          # Timepiece page
├── collision.html      # Collision Lab page
├── favicon.svg
├── README.md
├── css/
│   ├── base.css        # Tokens, themes, header, buttons, CTA, footer
│   ├── clock.css       # Timepiece layout + analog/digital components
│   └── collision.css   # Collision Lab stage, telemetry, settings, responsive
└── js/
    ├── shared.js       # Theme toggle, mobile nav, footer year, header scroll state
    ├── clock.js        # Timezone math, analog/digital clocks, world clocks, countdown ring/pill mirror
    ├── timer.js        # Countdown timer: state machine, presets, persistence, chime
    ├── stopwatch.js    # Stopwatch: hundredths, laps, fastest/slowest splits
    └── collision.js    # Canvas engine, physics, drawing, pointer controls, telemetry
```

### Browser storage

| Key | Used by | Values |
| --- | --- | --- |
| `tempo-theme` | Both pages | `dark` / `light` |
| `tempo-format` | Timepiece | `12` / `24` |
| `tempo-timezone` | Timepiece | IANA timezone string, or `local` |
| `tempo-timer-duration` | Timepiece timer | Duration in seconds (`1` – `86399`) |
| `tempo-timer-sound` | Timepiece timer | `on` / `off` |

## Accessibility & responsiveness

- Semantic landmarks, one `h1` per page, labeled controls, `aria-pressed` toggles, visible `:focus-visible` rings, skip link.
- Canvas simulation controls are real buttons/range inputs and work from the keyboard (`Space` play/pause, `R` reset).
- `prefers-reduced-motion` reduces decorative animations.
- Layouts are verified from 320 px phones up to 1920 px desktops, including tablet breakpoints and theme switching.
- Fonts load from Google Fonts (Instrument Serif, DM Sans, JetBrains Mono) with system fallbacks; the site remains fully functional offline.

## Keyboard shortcuts (Collision Lab)

| Key | Action |
| --- | --- |
| `Space` | Pause / resume (when focus is not in a button, input or select) |
| `R` | Reset the simulation |
