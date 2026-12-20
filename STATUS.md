# Wobble Tower — Status Log

## Current State
**Complete & Verified (v1.0 Portal-Ready Build).**  
All deliverables are built, verified in headless Google Chrome via automated tests and visual screenshot inspection, and committed cleanly on `main`.

## Completed
- **Plan & Architecture (`PLAN.md`):** Documented assumptions, 3-sentence core loop, 120 Hz Shape-Matched PBD + swaying trunk math, block/special specs, height difficulty curve, screen list, all 24 challenges, and verification checklist.
- **Custom 120 Hz Soft-Body Engine (`src/02-physics.js`):**
  - 2D polar-decomposition shape matching + exact signed-area preservation (vertical squash produces horizontal jelly bulge) + perimeter edge smoothing.
  - Concavity-immune SAT-guided facing-edge contact solver with Coulomb friction (eliminates corner wall snagging and concave-dent false misses).
  - Elastic same-color and `sticky` gel bonds with automatic tear on collapse.
  - Scale-invariant torsional-spring frozen Trunk above 9 soft blocks (`O(1)` physics cost at any height) + pre-drop world snapshot/restore for rewarded `+1 Heart` Continue.
- **Full Content (`src/01-data.js`, `src/03-game.js`):**
  - 4 shapes (`cube`, `bar`, `dome`, `round`) with quarter-turn rotations.
  - 5 specials (`heavy`, `bouncy`, `sticky`, `slippery`, `balloon`).
  - Endless mode (with best-height flag), UTC date-seeded Daily Tower, and all 24 handcrafted Challenges (1–3 stars, moving platforms, block caps, bars-only, wind storms, mixed gauntlets).
  - Deterministic visual wind gusts telegraphed by drifting pastel sprinkles and breeze ribbons.
  - Quick cosmetic unlocks: 4 Dessert Themes (`Fruit Jelly`, `Caramel Flan`, `Soft Mochi`, `Sugar Gummy`), 6 Dropper Blob Skins (`Aqua`, `Pastry Chef`, `Berry King`, `Mochi Cat`, `Astro Gel`, `Prism Gel`), and 4 Height-Evolving Worlds (each shifting Kitchen Counter → Clouds → Space as you climb).
- **Glossy Visuals, Menus, HUD & Audio (`src/04-render.js`, `src/05-audio.js`, `src/08-ui.js`, `src/index.html`):**
  - Translucent multi-layer jelly shading, specular highlights, theme garnishes, special material emblems, pinched curved gel bridges, expressive blinking dropper blob ("holding breath" when tower leans), next-block thought bubble, and pulsing first-drop tap hand (zero tutorial text).
  - Procedural Web Audio SFX (squelch, heavy thud, bouncy boing, rising pentatonic perfect dings, Gel Lock chord, bubble bond, wind whoosh, comedic collapse splat, win fanfare) + light marimba background loop, gesture-gated unlock, mute toggles, and automatic pause/suspend on tab blur.
  - Responsive CSS-zoom UI (`fitUi()`) verified at `1100×720` desktop and `640×360` touch mobile landscape, plus portrait rotate-phone overlay (`360×640`).
- **Hardened Saves & Portal Builds (`src/06-save.js`, `src/07-portal.js`, `build.mjs`):**
  - `node build.mjs` produces `dist/wobble-tower.html` (`213.8 KB`), `dist/poki/index.html`, `dist/crazygames/index.html`, `dist/wobble-tower-web.zip`, and `dist/wobble-tower-poki.zip`.
  - Unified portal adapter supporting Poki SDK v2, CrazyGames SDK v3 (including Data module & `muteAudio`), and standalone no-portal stub.
- **Portal Listing (`PORTAL_LISTING.md`):** Title, one-line pitch, controls, and 3 thumbnail concepts ready for Poki/CrazyGames submission.

## Verification Log (2026-12-19)
Executed `node build.mjs && python3 test/full_verify.py` in headless Google Chrome (`158.0.8127.36`) via Playwright:
- **Result:** `29 / 29` checks passed, **`0` failures**, **`0` console/page errors**, **`0` external network requests** in standalone build.
- **Bundle Size:** `dist/wobble-tower.html` = `213.8 KB` (well under 2 MB target).
- **Determinism (Daily Tower):** Bit-exact match (`maxDiff = 0` across 158 vertex coordinates).
- **50-Run Noisy-Timing Bot (`σ = 67 ms`):** `min = 6.8m`, `p25 = 16.6m`, `median = 19.6m`, `mean = 19.6m`, `p75 = 22.6m`, `max = 28.6m` (42 topples, 8 hearts-out).
- **58-Block Tall Tower Benchmark (`100.8m` in Space, full glossy renderer):** `p95 = 1.5 ms`, `avg = 5.07 ms` per 60 fps frame (vertical slice 60-block physics+plain render avg `0.555 ms`).
- **Saves & Unlocks:** Verified Shop purchases (`Caramel Flan`, `Pastry Chef`, `Sunset Bakery`), reload persistence, and corrupt JSON / invalid field recovery.
- **Challenges:** Verified all 24 cards rendered, Challenge 1 completion + stars, Challenge 5 moving platform (`platformX = 38.2`), Challenge 17 wind gusts (`windForce = -231.4`).
- **Portal Adapter:** Verified standalone stub, mocked Poki SDK (`init`, `gameLoadingFinished`, `gameplayStart`/`Stop`, `commercialBreak`, `rewardedBreak` for `+1 Heart` & `2× Coins`, equal-sized `No Thanks` beside pink `🎬`), mocked CrazyGames SDK v3 (`init`, `loadingStart`/`Stop`, `midgame` skipped on Resume, `Data` module, `muteAudio`), and Poki build with `poki.com` blocked.
- **Screenshots Visually Inspected (`test/shots/`):**
  - Desktop `1100×720`: `desktop_home.png`, `desktop_gameplay.png`, `desktop_space_tall.png`, `desktop_results.png`, `desktop_challenges.png`, `desktop_shop.png`.
  - Mobile `640×360` (touch): `mobile_home_640x360.png`, `mobile_gameplay_640x360.png`, `mobile_results_640x360.png`.
  - Mobile Portrait `360×640` (touch): `mobile_portrait_360x640.png`.

## What Was Not Verified (Honest Gaps)
- **Physical speaker listening:** Web Audio synthesis code and gesture-unlock/suspend states were tested in headless Chrome, but audio timbres/volume balance were not auditioned through physical speakers.
- **Physical mobile device & low-end Chromebook hardware:** Touch input, `640×360` layout, portrait guard, and `p95 = 1.5 ms` frame times were verified in headless Chrome emulation, not on physical iOS/Android hardware or a physical school Chromebook.
- **Live Poki / CrazyGames staging environments:** Both SDKs were verified against faithful mocks and ad-blocker aborts; real portal QA and uploading remain with the owner.

## Next (Optional Follow-Ups for Owner)
1. Open `dist/wobble-tower.html` in a local browser to playtest feel and audition Web Audio SFX/music volume.
2. Upload `dist/wobble-tower-poki.zip` to Poki Inspector and `dist/crazygames/index.html` to CrazyGames QA tool.
3. Capture final promotional thumbnails using the 3 concepts in `PORTAL_LISTING.md`.
