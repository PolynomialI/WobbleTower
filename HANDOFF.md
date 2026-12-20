# Wobble Tower — AI Continuation Handoff Guide

**Repository:** `PolynomialI/GelThree` (branch `main`)  
**Anthology Family:** **Project Gel — Blob Anthology** (sibling reference repo: `PolynomialI/projectgel`, read-only reference — do not copy code/assets from other games, maintain shared original anthology identity)  
**Current Milestone:** **v3.0 — Project Gel Blob Anthology Edition** (`266.9 KB` standalone single-file HTML, **32/32** full verification checks passing, **24/24** challenges proven solvable at **3★**, zero errors, zero external runtime requests).

Read this file first alongside [`docs/wobble-tower-handoff.md`](docs/wobble-tower-handoff.md) (the original product brief), [`PLAN.md`](PLAN.md), and [`STATUS.md`](STATUS.md).

---

## 1. Non-Negotiable Vision & Hard Rules

1. **Preserve Project Gel DNA (User Directive):**
   The owner explicitly requires maintaining **`projectgel`'s blob physics, blob art, GUI art/style, and vision** across this anthology title:
   - **Blob Physics:**
     - Active tower blocks run a custom **120 Hz** fixed-timestep 2D shape-matched Position-Based Dynamics solver (`src/02-physics.js`) with signed-area preservation (vertical squash causes visible horizontal jelly bulge), support-ripple squash waves, elastic same-color/sticky gel bridges, and a scale-invariant torsional-spring frozen **Trunk** below the top 9 active blocks (`O(1)` cost at any height) that buckles on collapse (`shatterTrunkForCollapse`).
     - The overhead Hero Blob runs a spring-joint rig (`src/03-game.js`: `makeSpring2`, `stepSpring2`, `createHeroRig`, `stepHeroRig`) modeled directly on `projectgel/src/07-hero.js` (`pelvis`, `chest`, `head`, `footL/R`, `shL/R`, `elL/R`, `fiL/R` damped springs driven by swing acceleration + volume-preserving squash spring `k = 170, z = 0.32, isq = 1 / Math.sqrt(sq)` + outward fist fling on block release + Perfect/Gel Lock/hurt impulses + idle home dozing after 9 s).
   - **Blob Art & Goo Shading:**
     - `gooShade`-matched translucent lighting (`src/04-render.js`): cool-indigo wrap shadow, inner luminous Fresnel rim halo, subsurface core glow, twin wet specular highlights, and luminous Fresnel outer edge.
     - Classic Hero Blob identity (`src/01-data.js`, `src/04-render.js`): electric cyan `#18d2ff` body, glowing `#7b55f5` violet bulbous fists, `#8ef3ff` Fresnel rim, round domed head -> soft neck -> broad sloping shoulders -> seamless tapered curved jelly arms (`drawSeamlessGooArm`), dangling legs drawn behind the held block, and `#1c1626` tall vertical oval eyes with crisp white glints (`^ ^` happy, `> <` hurt, `O` + sweat drop worry, sleepy breathing bubble).
   - **GUI Art & Style (`src/index.html`, `src/08-ui.js`):**
     - Open `#2f8bff -> #8bd6ff` sky stage on Home (no white box wrapping the menu), thick white-stroked `#2f8bff` Fredoka `WOBBLE TOWER` title + orange-stroked `A BLOB ANTHOLOGY GAME` subtitle, bottom white `ENDLESS RECORD` card cleanly below the cake stand, giant golden breathing `.jelly.gold.big` `PLAY`, violet `DAILY`, red `LEVELS`, floating white `.mbtn` rows (`Blobs`, `Gel Themes`, `Worlds`) with colored `.ic` tiles & right chevrons, left-slide `translate: -6px 0` hover, `.tapfx` expanding white click ripples, `Choose your blob` Shop with live left-stage preview + bottom golden `Buy` / `Equipped` bar, frosted blue `24 Levels` grid, golden HUD pause button + dark-navy height pill, `.switch` Settings toggles, and Project Gel's smiling-blob portrait `#rotate` screen.
2. **Hard Constraints (from original brief):**
   - **Original work only.** Never copy third-party code, art, music, or existing crane-tower/block-stacking recreations.
   - **Zero external runtime URLs/CDNs** in standalone `dist/wobble-tower.html`. Total size must stay `< 2 MB` (currently `266.9 KB` including inlined Fredoka Latin woff2).
   - **Screens & Input:** Desktop `1100×720` first, touch landscape `640×360+`, upright mobile portrait (`360×640`) shows `#rotate` guard only (no portrait game layout). Mouse, keyboard (`Space`, `Esc`/`P`, `M`), and touch all work.
   - **No text needed to play:** Teach via pulsing tap-hand icon on first drop of first run, icons, and animation. Keep HUD/menu copy ultra-short.
   - **Determinism:** Gameplay simulation (`src/02-physics.js`, `src/03-game.js`) must use ONLY `game.rng` (Mulberry32) and fixed `PHYS_DT = 1/120` — never `Math.random()` or wall-clock time. Daily Tower must remain bit-for-bit identical for identical seed + drop ticks (`maxDiff = 0`).
   - **Portal Adapter:** All portal hooks stay behind `src/07-portal.js` (Poki v2, CrazyGames v3, standalone stub). Mute during ads, pause on blur/visibilitychange, gesture-gated Web Audio start.
   - **Never upload, publish, or touch Poki / CrazyGames accounts.**

---

## 2. Repository Map

| Path | Responsibility |
|---|---|
| `build.mjs` | Zero-dependency Node 18+ build script. Inlines `src/fonts/fredoka-latin-wght.woff2` (base64) and concatenates `src/*.js` in sorted order into `src/index.html` -> outputs `dist/wobble-tower.html`, `dist/wobble-tower-web.zip`, `dist/poki/index.html`, `dist/wobble-tower-poki.zip`, and `dist/crazygames/index.html`. |
| `src/index.html` | Full DOM structure & Project Gel CSS tokens/components (`fitUi` CSS-zoom variables `--vw`, `--vh`, `.jelly`, `.mbtn`, `.shop-card`, `.chal-card`, `.switch`, `.tapfx`, `#rotate`). |
| `src/00-util.js` | Math helpers (`clamp`, `lerp`, `smoothstep`), `createRng` (Mulberry32), `hashSeed`, `todayUtcKey`, DOM `$` helper. |
| `src/01-data.js` | Constants (`PHYS_DT = 1/120`, `PX_PER_METER = 36`, `PLAT_HALF`, `DROP_CLEARANCE`), 4 `SHAPES` (`cube`, `bar`, `dome` flan crown, `round` plump mochi pad), 5 `SPECIALS` (`heavy`, `bouncy`, `sticky`, `slippery`, `balloon`), 4 `THEMES` (`Classic Gel`, `Caramel Flan`, `Pastel Mochi`, `Neon Gummy`), 6 Hero `SKINS` (`Classic`, `Bubble Chef`, `Grape King`, `Mint Cat`, `Sunny Astro`, `Prism Gel`), 4 altitude-evolving `WORLDS` (`Gel Sky`, `Sunset Bakery`, `Candy Clouds`, `Starlight Cosmos`), and all 24 handcrafted `CHALLENGES`. |
| `src/02-physics.js` | 120 Hz shape-matched PBD soft-body solver (`createSoftBlock`, `stepPhysics`, `applySupportRipple`, `resolveBlockPair`, `updateBonds`, `freezeOldestIfNeeded`, `shatterTrunkForCollapse`, `snapshotWorld`, `restoreWorldSnapshot`). |
| `src/03-game.js` | Hero Blob spring rig (`createHeroRig`, `resetHeroRig`, `stepHeroRig`), game state machine (`home`, `run`, `pause`, `collapse`, `revive`, `win_anim`, `results`), Home showcase setup (`setupHomeShowcase`), block generator & height difficulty curve (`generateNextBlockSpec`), drop/landing/perfect/Gel Lock/wind/heart/win-loss logic (`triggerDrop`, `stepGameTick`, `reviveWithHeart`). |
| `src/04-render.js` | Canvas 2D renderer: altitude-evolving backgrounds (`drawBackground` — Kitchen shelves -> Clouds + hot-air balloons -> Space aurora + Saturn planet), `drawHeightGuides`, `drawWindVisuals`, scalloped cake-stand pedestal, `gooShade` blocks (`drawGlossyBlock`), tucked gel bridges (`drawGelBonds`), cast landing shadow (`drawCastLandingShadow`), Project Gel Hero Blob (`drawHeroLegs`, `drawSeamlessGooArm`, `drawDropperBlob`), next-block bubble, first-drop hand, particles/rings/popups. |
| `src/05-audio.js` | Procedural Web Audio synthesizer (`AUDIO`): gesture-gated unlock, multi-voice marimba + bass + altitude shimmer music loop, layered SFX (`drop`, `land`, `heavy`, `bouncy`, `skid`, `bond`, `perfect`, `gellock`, `wobble`, `hurt`, `milestone`, `collapse`, `win`, `buy`, `click`), mute & tab-blur suspend/resume. |
| `src/06-save.js` | Hardened `localStorage` + CrazyGames `Data` save/load (`defaultSave`, `sanitizeSave`, `loadSave`, `persistSave`) resilient to corrupt JSON, wrong types, invalid IDs, and missing fields. |
| `src/07-portal.js` | Unified portal adapter (`PORTAL`, `portalInit`, `portalLoaded`, `portalPlay`, `portalBreak`, `portalReward`) for Poki SDK v2, CrazyGames SDK v3 (including `Data` module & `muteAudio`), and standalone no-portal stub. |
| `src/08-ui.js` | Responsive `fitUi()`, all screen bindings (`bindUi`, `syncScreens`, `updateHudLive`), preview-first Shop with live Hero Blob SVG cards & bottom `Buy`/`Equipped` action bar, 24-level Challenges grid, Settings switches, Results & Revive modals, `.tapfx` click ripple emitter. |
| `src/09-main.js` | Boot sequence, fixed-step RAF loop, and `window.__WT` deterministic verification/bot API (`setManual`, `start`, `home`, `openSub`, `drop`, `step`, `render`, `snapshot`). |
| `test/full_verify.py` | Comprehensive **32-check** Playwright + Chrome verification suite: bundle size, zero external requests, desktop `1100×720` & mobile `640×360` + portrait `360×640` layouts, Shop preview & purchase persistence, 58-block Space frame-time benchmark, buckling collapse, Daily bit-exact determinism, 50-run noisy-timing bot (`σ = 67 ms`), Challenges, corrupt-save recovery, Poki/CrazyGames/adblock portal mocks, and screenshot captures to `test/shots/`. |
| `test/verify_challenges.py` | Real-timing Playwright solver verifying all **24 / 24** challenges are completable at **3★** with zero errors and no teleporting. |
| `test/slice_test.py` & `test/verify_slice.py` | Earlier vertical-slice physics smoke tests (retained for reference). |
| `docs/wobble-tower-handoff.md` | Exact verbatim original product brief & hard rules. |
| `PLAN.md`, `STATUS.md`, `PORTAL_LISTING.md`, `README.md` | Architecture plan + ticked checklist, running status log, portal submission copy/thumbnail concepts, and quickstart guide. |

---

## 3. Build, Verify & Visual Inspection Workflow

Always run these commands from the repo root (`/home/antigravity/PolynomialI/GelThree` or your clone root) after any change:

```bash
# 1. Build standalone + Poki + CrazyGames HTML & ZIP outputs
node build.mjs

# 2. Run all 32 automated browser, physics, determinism, bot, save & portal checks
#    (also refreshes all 12 screenshots in test/shots/)
python3 test/full_verify.py

# 3. Prove all 24 handcrafted challenges remain solvable at 3★ with real timing
python3 test/verify_challenges.py
```

**Mandatory visual verification:** Never trust numeric checks alone. After visual/CSS/render edits, inspect the generated PNGs in `test/shots/`:
- Desktop `1100×720`: `desktop_home.png`, `desktop_shop_skins.png`, `desktop_shop.png`, `desktop_challenges.png`, `desktop_gameplay.png`, `desktop_clouds.png`, `desktop_space_tall.png`, `desktop_results.png`
- Mobile `640×360` touch: `mobile_home_640x360.png`, `mobile_gameplay_640x360.png`, `mobile_results_640x360.png`
- Mobile portrait `360×640` touch: `mobile_portrait_360x640.png`

---

## 4. Subtle Physics & Layout Invariants (Do Not Accidentally Regress)

1. **Moving-Platform Velocity Damping (`src/02-physics.js`):** Resting horizontal velocity damping MUST damp relative to `world.platformVx` (not world `0`), or blocks drift backward off moving trays (Challenges 5, 16, 21, 22, 24).
2. **Dome & Round Geometry (`src/01-data.js`):**
   - `dome` uses a rounded pudding-flan crown with `rotations: [0, 2]` (never 90°/270° sideways instability) so domes are fun, readable, and fair.
   - `round` (`makeRoundRing`) has a slightly plump mochi landing pad so spheres roll playfully on slopes without impossible single-pixel instability.
   - `bouncy` restitution is tuned so blocks visibly bounce twice without yeeting laterally off flat stacks.
3. **Home Screen Framing (`src/03-game.js` `setupHomeShowcase`, `src/04-render.js` `drawHeightGuides`):**
   - `demoSpecs` (4 blocks), `dr.y = 365`, `cam.x = 185, cam.y = 148, cam.zoom = 0.76` guarantee that on BOTH `1100×720` and `640×360` the scalloped cake stand sits cleanly above `ENDLESS RECORD` and the Hero Blob (+ tall hats like Chef/Astro) sits cleanly below `A BLOB ANTHOLOGY GAME`.
   - `drawHeightGuides` returns early when `game.state === 'home'` and omits meter text when `sy <= 76` so `15m`/`20m` labels never collide with top-left HUD/Pause buttons.
4. **Shop Preview Contract (`src/03-game.js`, `src/08-ui.js`):**
   - Clicking a locked item previews it live via `game.preview.{skin,theme,world}` without mutating `game.save`. Purchasing uses `#btnShopAction` (or clicking the active previewed card). Leaving Shop (`Back`) clears all temporary previews cleanly.
5. **Determinism & `window.__WT`:**
   - Do not break `window.__WT` methods used by `test/full_verify.py` and `test/verify_challenges.py`.
   - Never call `Math.random()` inside simulation/gameplay loops; always use `game.rng`.

---

## 5. Prioritized Backlog for Further Improvement

The owner asked to **"keep working on everything, absolutely everything needs improvement."** The game is already complete, portal-ready, and passing 32/32 + 24/24 3★, so the next AI can push quality from "great polished build" to **"best-in-class Poki/CrazyGames feature-tier hit"** by working down this prioritized list:

### P0 — Physics & Tactile Feel Depth
- **Expressive Living Jelly Blocks:** Add subtle Project Gel-style micro-expressions or sleepy/surprised wobble faces (optional or on specials/perfect-landed blocks) and stronger overhang corner-droop deformation so tall leaning towers look hilariously alive right before tipping!
- **Richer Tearable Goo Strands:** Upgrade `drawGelBonds` (`src/04-render.js`) into smooth curved hourglass metaball bridges (pinched waist that thins dynamically with stretch distance + snapping droplets when a bond tears during collapse).
- **Collapse Drama:** Add a brief ~120 ms dramatic suspense zoom/slow-mo cue when `trunk.angle` crosses the point of no return right before `shatterTrunkForCollapse` fires, plus bouncy comedic splats when tumbling blocks hit the kitchen counter.
- **Landing Dust & Juice Polish:** Add translucent jelly splash droplets colored per block, tiny ground/block contact squash ripple rings, and subtle screen-edge gold glow during active **Gel Lock**!

### P1 — Visual Art & Project Gel Fidelity
- **Even Closer 3D-Lit `gooShade` Hero Blob:** Upgrade the Hero Blob rendering (`src/04-render.js`) with smooth-min / unified silhouette blending between shoulders and upper arms (zero line between arm root and chest), dynamic soft shadow cast from the Hero Blob's glowing fists onto the top of the held block, and skin-specific animated flourishes (e.g. shimmering crown glints on `Grape King`, floating rainbow trail on `Prism Gel`, twitching ears on `Mint Cat`, helmet visor sheen on `Sunny Astro`).
- **World-Specific Props Across All 4 Worlds:** Currently Kitchen shelves (`src/04-render.js`) are shared across worlds with palette shifts. Give `Sunset Bakery`, `Candy Clouds`, and `Starlight Cosmos` distinct landmark silhouettes (e.g. bakery awning/croissant jars, lollipop clouds/candy arches, floating gel satellites/comet tails) so unlocking a World feels genuinely exciting.
- **Home Stage Depth & Polish:** Add subtle floating background ambient gel mini-blobs or gentle animated shelf details on the Home stage (similar to `projectgel`'s lively open stage) while preserving `p95 < 2 ms` frame times and zero UI overlap.

### P2 — Audio & Music Polish (Needs Human Speaker Audition Too)
- **Altitude-Reactive Soundtrack (`src/05-audio.js`):** Smoothly layer instrumentation as tower altitude climbs (warm kitchen marimba -> airy cloud flute/pad -> sparkling space celesta arpeggio), plus a gentle heartbeat/marimba tension tremolo when `dr.worry > 0.5`.
- **Master Bus Polish:** Add a subtle `DynamicsCompressorNode` + soft lowpass warmth on the master gain bus so simultaneous landing squelches, perfect harmonic bells, and gel bonds never clip on speakers or headphones.

### P3 — Modes, Progression & Retention
- **Daily Tower Streak & Medal History:** Track consecutive daily plays and bronze/silver/gold daily height medals in `src/06-save.js` and display them on `#scrDaily`.
- **Achievements / Milestones Row (Matching `projectgel`):** Optionally add an `Achievements` modal/row (like `projectgel`'s 4th `.mbtn`) awarding coin bursts for fun feats (First Gel Lock, Reach Clouds 25m, Reach Space 60m, 10-Perfect Streak, 24/24 Levels, 72★ Master).
- **Personal Best & Challenge Records:** Persist best height and fewest blocks per challenge in `save.challengeBest` and show live PB ghosts/flags cleanly.

### P4 — Real-Hardware & Portal QA (Owner-Assisted)
- Audition Web Audio balance through physical speakers and headphones.
- Test touch responsiveness, battery/FPS, and landscape/portrait transitions on a physical phone and modest Chromebook.
- Validate `dist/wobble-tower-poki.zip` in Poki Inspector and `dist/crazygames/index.html` in CrazyGames QA Tool (never log in or upload on the owner's behalf).

---

## 6. Known Honest Gaps as of Commit `55f10fa`
- Audio was verified structurally (Web Audio graph, gesture unlock, mute, tab-blur suspend) in headless Chrome, **not** auditioned on physical speakers.
- Performance (`p95 = 1.4 ms` at 58 blocks / `100.8m`) and touch layouts (`640×360`, `360×640`) were verified in headless Chrome emulation, **not** on physical mobile/Chromebook hardware.
- Poki v2 and CrazyGames v3 SDK integrations were verified with faithful mocks and ad-blocker aborts, **not** inside live portal staging iframes.
