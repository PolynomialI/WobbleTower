# Wobble Tower

A one-button 2D soft-body jelly stacking game from the **Blob Anthology**, built as a self-contained single HTML file (~214 KB, zero external runtime dependencies) for web portals (Poki & CrazyGames) and direct browser play.

## Play
Open `dist/wobble-tower.html` in any modern desktop or mobile browser (phones/tablets play sideways).

- **Drop block:** Click, Tap anywhere, or press `Space`
- **Pause:** `Esc` or `P`
- **Mute:** `M`

## Build
Requires Node.js 18+ (zero npm dependencies):

```bash
node build.mjs
```

Outputs:
- `dist/wobble-tower.html` — standalone single-file build (no portal SDK, no external requests)
- `dist/wobble-tower-web.zip` — zipped standalone `index.html`
- `dist/poki/index.html` & `dist/wobble-tower-poki.zip` — Poki SDK v2 build
- `dist/crazygames/index.html` — CrazyGames SDK v3 build

## Verify
Requires Python Playwright + Google Chrome:

```bash
python3 test/full_verify.py
```

Runs 29 automated checks (zero-error boot, bundle size, desktop `1100×720` & mobile `640×360` + portrait `360×640` layouts, all shapes/specials/wind, 58-block frame-time benchmark, 50-run noisy-timing bot, Daily Tower bit-exact determinism, save persistence & corrupt recovery, Challenges, and Poki/CrazyGames/stub/adblock portal adapter tests) and saves screenshots to `test/shots/`.

## Docs
- `PLAN.md` — architecture, physics model, difficulty curve, 24-challenge design, and verified done checklist
- `STATUS.md` — build status, verification metrics, and known gaps
- `PORTAL_LISTING.md` — pitch, controls, and thumbnail ideas for Poki & CrazyGames
