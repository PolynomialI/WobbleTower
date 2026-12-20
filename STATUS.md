# Wobble Tower — Status Log

## Current State
**Complete & Project Gel Aligned (v3.0 — Project Gel Blob Anthology Edition).**  
Round 3 aligned **blob physics, blob art, GUI art/style, and vision** directly with sibling repo `projectgel` (`05-glsl.js` `gooShade`, `07-hero.js` spring-joint Hero rig, `10-data.js` skins, `10g-face.js` Classic Face, and `src/index.html` open-stage sky GUI). All builds are verified in headless Google Chrome across **32/32** automated checks + **24/24** challenges proven solvable at **3★**, visually inspected across 12 desktop/mobile screenshots, and committed cleanly on `main`.

## Completed
- **Plan, Handoffs & Architecture (`HANDOFF.md`, `docs/wobble-tower-handoff.md`, `PLAN.md`):** Preserved the verbatim original brief (`docs/wobble-tower-handoff.md`), documented full architecture/assumptions/24-challenge design (`PLAN.md`), and added an AI continuation guide (`HANDOFF.md`) with Project Gel physics/art/GUI invariants and a prioritized P0–P4 polish backlog.
- **Custom 120 Hz Soft-Body Stack & Project Gel Spring-Rigged Hero Physics (`src/02-physics.js`, `src/03-game.js`):**
  - 2D polar-decomposition shape matching + exact signed-area preservation (vertical squash produces horizontal jelly bulge) + perimeter edge smoothing.
  - Concavity-immune SAT-guided facing-edge contact solver with Coulomb friction tuned to the moving-platform reference frame (`world.platformVx`).
  - Support-ripple squash waves (`applySupportRipple`) propagating visibly down the top 2–3 supporting blocks on every landing.
  - Elastic same-color and `sticky` gel bonds with automatic tear on collapse; `skid` ice-spark events on sliding `slippery` blocks.
  - Scale-invariant torsional-spring frozen Trunk above 9 soft blocks (`O(1)` physics cost at any height), buckling collapse (`shatterTrunkForCollapse` unfreezes the top 7 trunk blocks into live tumbling soft bodies), and pre-drop world snapshot/restore for rewarded `+1 Heart` Continue.
  - Full Project Gel Hero Blob spring rig (`makeSpring2`, `stepSpring2`, `createHeroRig`, `stepHeroRig` modeled directly on `projectgel/src/07-hero.js`): damped spine & limb springs (`pelvis`, `chest`, `head`, `footL/R`, `shL/R`, `elL/R`, `fiL/R`) driven by swing acceleration, volume-preserving squash spring (`k=170, z=0.32`, `isq=1/sqrt(sq)`), drop outward fist fling, Perfect/Gel Lock/hurt impulses, and idle home dozing after 9s.
- **Full Content & Game Feel (`src/01-data.js`, `src/03-game.js`):**
  - 4 shapes (`cube`, `bar`, `dome` flan silhouette with upright/inverted rotations, `round` plump mochi silhouette) and 5 specials (`heavy`, `bouncy`, `sticky`, `slippery`, `balloon`).
  - Micro-hitstop on Perfects, Gel Lock, and Heavy slams; Hero recoil hop, look-down tracking, happy `^ ^` eyes, hurt `> <` wince, nervous `O` + sweat drop + lean-tension audio cue; star-shaped confetti & horizontal splash crowns; live mid-run `🏆 NEW BEST!` and every-`15m` milestone celebrations; level intro toasts.
  - Endless mode (with best-height flag), UTC date-seeded Daily Tower, and all 24 handcrafted Challenges (**24/24 proven solvable at 3★** with real timing).
  - Project Gel aligned palettes & skins with live try-on preview before buying: 4 Gel Themes (default `Classic Gel` `#18d2ff`/`#ff4fa8`/`#ffc21f`/`#3fe0a0`), 6 Hero Blobs (default `Classic` cyan body + `#7b55f5` glowing violet fists, `Bubble Chef`, `Grape King`, `Mint Cat`, `Sunny Astro`, `Prism Gel`), and 4 Height-Evolving Worlds (default `Gel Sky` `#2f8bff -> #8bd6ff`).
- **Project Gel Goo Art, GUI Style & Audio (`src/04-render.js`, `src/05-audio.js`, `src/08-ui.js`, `src/index.html`):**
  - Project Gel `gooShade`-matched block & Hero rendering: cool-indigo wrap shadow, inner luminous Fresnel rim halo, subsurface translucent glow, twin wet specular highlights, and luminous Fresnel outer rim.
  - Round-headed, soft-necked, broad-shouldered Hero Blob silhouette with seamless tapered curved jelly arms (`drawSeamlessGooArm`), plump glowing accent fists cradling the held block, dangling legs drawn behind the block for depth overlap, and authentic `#1c1626` Classic vertical oval eyes with crisp white glints.
  - Project Gel GUI language throughout: open `#2f8bff` stage Home (`WOBBLE TOWER` thick white-stroked `#2f8bff` Fredoka + orange `A BLOB ANTHOLOGY GAME` subtitle, bottom white `ENDLESS RECORD` card, giant breathing golden `.jelly.gold.big` `PLAY`, violet `DAILY`, red `LEVELS`, floating white `.mbtn` rows with colored `.ic` icon tiles & right chevrons, left-slide `translate: -6px 0` hover, `.tapfx` click ripples), `Choose your blob` Shop with full-body Hero Blob SVGs + bottom golden `Buy` / `Equipped` bar, frosted blue `24 Levels` grid, golden HUD pause button + dark-navy height bar, `.switch` Settings toggles, and exact Project Gel smiling-blob `#rotate` phone screen.
  - Multi-voice marimba + warm bass + high-altitude bell shimmer Web Audio soundtrack and layered SFX, gesture-gated unlock, mute toggles, and auto-pause/suspend on tab blur.
  - Responsive CSS-zoom UI (`fitUi()`) verified at `1100×720` desktop and `640×360` touch mobile landscape, plus portrait rotate-phone overlay (`360×640`).
- **Hardened Saves & Portal Builds (`src/06-save.js`, `src/07-portal.js`, `build.mjs`):**
  - `node build.mjs` produces `dist/wobble-tower.html` (`266.9 KB`), `dist/poki/index.html`, `dist/crazygames/index.html`, `dist/wobble-tower-web.zip`, and `dist/wobble-tower-poki.zip`.
  - Unified portal adapter supporting Poki SDK v2, CrazyGames SDK v3 (including Data module & `muteAudio`), and standalone no-portal stub.
- **Portal Listing (`PORTAL_LISTING.md`):** Title, one-line pitch, controls, and 3 thumbnail concepts ready for Poki/CrazyGames submission.

## Verification Log (2026-12-20, Round 3 Project Gel Alignment)
Executed `node build.mjs && python3 test/full_verify.py && python3 test/verify_challenges.py` in headless Google Chrome (`158.0.8127.36`) via Playwright:
- **Full Suite (`test/full_verify.py`):** `32 / 32` checks passed, **`0` failures**, **`0` console/page errors**, **`0` external network requests** in standalone build.
- **All 24 Challenges (`test/verify_challenges.py`):** **`24 / 24` solvable at 3★** using real-timing drops only (zero teleporting, zero errors).
- **Bundle Size:** `dist/wobble-tower.html` = `266.9 KB` (well under 2 MB target).
- **Determinism (Daily Tower):** Bit-exact match (`maxDiff = 0`).
- **50-Run Noisy-Timing Bot (`σ = 67 ms`):** `min = 12.6m`, `p25 = 22.9m`, `median = 27.4m`, `mean = 28.6m`, `p75 = 32.5m`, `max = 49.0m` (36 topples, 14 hearts-out).
- **58-Block Tall Tower Benchmark (`100.8m` in Space, full glossy renderer):** `p95 = 1.4 ms`, `avg = 5.26 ms` per 60 fps frame; buckling collapse verified (`shattered = 7` top trunk blocks turned into tumbling soft bodies).
- **Saves & Shop Preview:** Verified preview-first try-on on locked cosmetics, clearing preview on Back, purchases (`Bubble Chef`, `Caramel Flan`, `Sunset Bakery`), reload persistence, and corrupt JSON / invalid field recovery.
- **Portal Adapter:** Verified standalone stub, mocked Poki SDK (`+1 Heart` & `2× Coins`, equal-sized `No Thanks` beside pink `🎬`), mocked CrazyGames SDK v3 (`midgame` skipped on Resume, `Data` module, `muteAudio`), and Poki build with `poki.com` blocked.
- **Screenshots Visually Inspected (`test/shots/`):**
  - Desktop `1100×720`: `desktop_home.png`, `desktop_gameplay.png`, `desktop_clouds.png`, `desktop_space_tall.png`, `desktop_results.png`, `desktop_challenges.png`, `desktop_shop.png`, `desktop_shop_skins.png`.
  - Mobile `640×360` (touch): `mobile_home_640x360.png`, `mobile_gameplay_640x360.png`, `mobile_results_640x360.png`.
  - Mobile Portrait `360×640` (touch): `mobile_portrait_360x640.png`.

## What Was Not Verified (Honest Gaps)
- **Physical speaker listening:** Web Audio synthesis code and gesture-unlock/suspend states were tested in headless Chrome, but audio timbres and volume balance were not auditioned through physical speakers.
- **Physical mobile device & low-end Chromebook hardware:** Touch input, `640×360` layout, portrait guard, and `p95 = 1.4 ms` frame times were verified in headless Chrome emulation, not on physical iOS/Android hardware or a physical school Chromebook.
- **Live Poki / CrazyGames staging environments:** Both SDKs were verified against faithful mocks and ad-blocker aborts; real portal QA and uploading remain with the owner.

## Next (Optional Follow-Ups for Owner)
1. Open the standalone `wobble-tower.html` build locally to playtest feel and audition Web Audio SFX/music balance.
2. Upload `dist/wobble-tower-poki.zip` to Poki Inspector and `dist/crazygames/index.html` to CrazyGames QA tool.
3. Capture final promotional thumbnails using the 3 concepts in `PORTAL_LISTING.md`.
