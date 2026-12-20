# Wobble Tower

A one-button 2D soft-body jelly stacking game from the **Project Gel — Blob Anthology**, built as a self-contained single HTML file (`266.9 KB`, zero external runtime dependencies) for web portals (Poki & CrazyGames) and direct browser play.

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
python3 test/verify_challenges.py
```

- `test/full_verify.py` runs **32 automated checks** (zero-error boot, bundle size, desktop `1100×720` & mobile `640×360` + portrait `360×640` layouts, live Shop try-on preview & purchases, all shapes/specials/wind, 58-block Space frame-time benchmark, buckling collapse, 50-run noisy-timing bot, Daily Tower bit-exact determinism, save persistence & corrupt recovery, Challenges, and Poki/CrazyGames/stub/adblock portal adapter tests) and refreshes 12 verification screenshots in `test/shots/`.
- `test/verify_challenges.py` proves all **24 / 24** handcrafted challenges are solvable at **3★** using real timing.

## Docs & Handoffs
- `HANDOFF.md` — **Start here for AI/developer continuation**: Project Gel alignment tokens & physics/art DNA, full file-by-file architecture map, invariants not to break, and prioritized next-iteration backlog
- `docs/wobble-tower-handoff.md` — original game brief & hard rules
- `PLAN.md` — architecture, physics model, difficulty curve, 24-challenge design, and verified done checklist
- `STATUS.md` — build status, verification metrics, and honest remaining gaps
- `PORTAL_LISTING.md` — pitch, controls, and thumbnail ideas for Poki & CrazyGames
