# Wobble Tower — Engineering & Design Plan

**Repository:** `PolynomialI/GelThree`  
**Family:** Blob Anthology (sibling to *Project Gel*)  
**Target portals:** Poki, CrazyGames, and standalone single-file HTML5 web distribution

---

## 1. Assumptions & Clarifications on the Brief

Before writing code, here are the explicit design choices and places where the brief left room for interpretation or potential pitfalls, along with our chosen solution:

1. **Topple vs. Single-Block Fall (Preventing Unfair Early Game-Overs)**
   - *Ambiguity in brief:* "the run ends when hearts run out or the tower topples (the top falls below a set share of its height)". If a player has only 1 or 2 blocks stacked and a dropped block knocks the top block off, the height drops by 50–100%, which would unfairly kill the run on 1 mistake instead of costing 1 heart.
   - *Chosen solution:* Distinguish **missed/slipped drop** (costs 1 of 3 hearts) from **tower topple** (only triggers once the tower has reached at least **4 settled blocks**, when settled tower height drops below **65%** of the run's peak settled height, OR when the trunk's lean exceeds the tipping threshold of **24°** and collapses). This preserves the 3-heart forgiveness early while making real collapses dramatic and decisive.
2. **Horizontal Release Velocity on Drop**
   - *Ambiguity in brief:* "Shapes rotate a quarter turn now and then, so the dropper's swing matters." If a dropped block inherits 100% of the dropper's horizontal speed, tapping when visually aligned over the tower sends the block flying off the side, which feels unfair.
   - *Chosen solution:* The dropper glides along a smooth sinusoidal arc with subtle pendulum tilt. On release, the block inherits **12%** of the dropper's horizontal velocity plus a tiny natural tilt from the swing, so tapping directly over the target lands cleanly while fast swings still nudge imperfect drops into subtle wobble.
3. **Height Units**
   - *Choice:* Display tower height in **meters** (`1m = 36 world px`, shown as whole or tenth meters like `18m` / `18.4m` on results). A standard cube is ~`2.0m` tall; a 15-block tower is ~`25–30m`; a 50-block tower is ~`85–100m`. Meters read cleanly on narrow HUDs and reward vertical bars naturally.
4. **Same-Color Matching & First-Minute Discovery**
   - *Choice:* Use 4 distinct, high-contrast jelly colors per theme (Strawberry, Mango, Lime, Blueberry in default Jelly). For blocks 1–6 of Endless, restrict the palette to 3 colors so players almost always trigger a glossy same-color gel bridge within their first 30 seconds.
5. **Rewarded Continue ("+1 Heart") on Topple vs. Hearts-Out**
   - *Choice:* Keep a lightweight deterministic snapshot of the tower state immediately before each drop. If the player triggers a rewarded Continue (available once per run only when a portal ad SDK is active), we restore the last stable pre-drop tower snapshot with damped sway and grant `+1` heart so Continue works cleanly whether the player lost their last heart or toppled the tower.
6. **Challenge Progression**
   - *Choice:* Challenges 1–4 are unlocked immediately so players can sample variety right away; completing any challenge unlocks the next 2 (with 1+ star), keeping progression quick and frustration-free across all 24 handcrafted levels.
7. **Font & Visual Family**
   - *Choice:* Bundle `Fredoka` (SIL Open Font License 1.1, ~29 KB `.woff2` inline base64, matching *Project Gel* in the Blob Anthology) so zero external network requests are made at runtime and menus share the bright, glossy, bubbly Blob Anthology identity.
8. **Canvas 2D vs. WebGL**
   - *Choice:* Use **HTML5 Canvas 2D** for the game world (procedural smooth Catmull-Rom / quadratic-spline closed curves around the soft-body vertices, multi-stop radial inner glow, clipped specular jelly highlights, glossy gel bridges, squash splatters, and parallax height backgrounds). Canvas 2D renders crisp antialiased organic jelly curves with zero shader/WebGL context-loss risk on school Chromebooks, keeps bundle size tiny (< 250 KB), and easily holds 60 fps with pooled scratch arrays.

---

## 2. Core Loop (3 Sentences)

1. A cheerful, blinking dropper blob glides back and forth above the tower holding the next glossy jelly block while a small bubble previews the block after next.
2. One tap, click, or Space press drops the block onto the stack, where soft-body jelly physics squash it on impact, pass its wobble down the swaying tower, reward centered landings with rising perfect streaks (3 in a row triggers a stabilizing Gel Lock), and fuse touching same-color blocks with glossy gel bridges.
3. Keep climbing through rising speed, tricky shapes, specials, and wind gusts until you lose all 3 hearts or the tower topples into a comedic splat, then watch the camera pull back over your full height and spend earned coins on quick cosmetic unlocks.

---

## 3. Soft-Body Physics Approach & Architecture

### Chosen Method: 2D Shape-Matched Position-Based Dynamics (XPBD / Meshless Shape Matching) + Torsional-Spring Frozen Trunk

**Why this approach (over pure spring-mass lattices or rigid-body approximations):**
- **Pure spring-mass grids** invert, sag flat under 6+ stacked blocks, and jitter under corner impacts.
- **Pure rigid bodies** with fake render wobble cannot physically transmit squashes, asymmetric edge leans, or color-bond tension through a stack.
- **Shape-Matched PBD (Müller et al., 2005)** models each active block as a closed perimeter ring of `N = 8–12` point masses constrained by:
  1. **Closed-form 2D Procrustes / polar-decomposition shape matching:** computes exact center of mass `c` and optimal rotation `(cos θ, sin θ)` each iteration and pulls every vertex toward its rotated rest offset `c + R r_i` with material stiffness `alpha` (`0.22–0.58`). Because 2D rotation extraction is analytic (`atan2` / normalized dot-cross), blocks can **never** invert or collapse to zero thickness.
  2. **Signed-area preservation constraint:** computes exact polygon area `A = ½ Σ (x_i y_{i+1} − y_i x_{i+1})` and displaces perimeter vertices along outward edge normals whenever `A < A_rest`. Compressing a block vertically automatically bulges its sides outward — true jelly physics!
  3. **Perimeter edge-length constraints:** lightweight neighbor distance constraints keep the silhouette smooth around corners.
  4. **Vertex-vs-edge convex contact solver with friction & bounce:** runs bottom-to-top (sorted by `cy`) across 6 PBD iterations per fixed **120 Hz** timestep (`dt = 1/120` s). Bottom-to-top shock propagation plus mild depth-weighted inverse mass keeps 10-high stacks rock-solid without sinking or jitter.
  5. **Same-color & sticky gel bonds:** touching vertices of same-color blocks (or any block touching a `sticky` block) form elastic distance bonds that resist shear and render as glossy curved jelly bridges; bonds tear cleanly if overstretched during a collapse.

### Flat O(1) Cost at Any Tower Height: The Swaying Trunk
- Only the **top 9 settled blocks** (+ the currently falling block) run full soft-body PBD (`≤ 10 × 12 = 120` vertices total).
- Once a soft block is well settled and has 9 settled blocks above it, it freezes into the **Trunk** (`trunk.blocks[]`), preserving its exact settled local vertex shape relative to the trunk pivot at `(platformX, 0)`.
- The **Trunk** sways as one cohesive wobbly column via a damped torsional spring at its base:
  - Restoring spring + damping (`-k_base * θ - c_base * ω`)
  - Gravitational lean torque from the combined center-of-mass offset of the trunk + active soft blocks
  - Impulse torque `r × J` injected whenever active blocks land on or push against the top trunk blocks
  - Wind torque from gusts acting on upper blocks
- Collision checks only test active soft blocks against the **top 3 trunk blocks** (plus the ground/platform). Rendering culls trunk blocks outside the camera frustum.
- **Determinism:** Fixed `1/120` s physics step (accumulated from frame `dt`, clamped to max 4 substeps per frame), seeded **Mulberry32** PRNG exclusively for all gameplay/block/wind randomness, and zero dependency on wall-clock time or unseeded `Math.random()` in simulation code.
- **Zero Hot-Loop Garbage:** Pre-allocated typed/reusable scratch arrays for contacts, vertex deltas, and particles.

---

## 4. Block List & Properties

### Base Shapes (4)
| Shape | World Size (px) | Vertices | Rotation Behavior | Gameplay Role |
|---|---:|---:|---|---|
| **Cube** | `74 × 74` | 8 | 0° (symmetric) | Reliable bread-and-butter block; forgiving early landing. |
| **Long Bar** | `128 × 42` | 12 | 0° (flat plank) or 90° (tall pillar) | Flat stabilizes messy tops; vertical gives big height boost but wobbles hard. |
| **Half-Dome** | `94 × 54` | 12 | 0° (flat base), 90°/270° (side), 180° (rocker) | Stable when flat-side down, curved crown makes the *next* drop roll unless centered or gel-bonded. |
| **Small Round** | `58 × 58` (circle) | 10 | 0° (symmetric) | Compact dessert drop; tends to roll off slopes unless centered or bonded. |

### Special Materials (5)
| Special | Visual Cue | Mass | Stiffness (`alpha`) | Friction (`mu`) | Restitution | Special Behavior |
|---|---|---:|---:|---:|---:|---|
| **Normal** | Bright glossy fruit jelly | `1.0` | `0.30` | `0.62` | `0.10` | Standard squash, wobble, sticks to same color. |
| **Heavy** | Deep dark-plum/espresso dense jelly + subtle sink shimmer | `2.2` | `0.56` | `0.78` | `0.02` | Squashes very little; anchors the stack if centered, severely tilts tower if off-center. |
| **Bouncy** | Neon spring-lime / tangerine ring glow + inner coil sheen | `0.85` | `0.22` | `0.52` | `0.48` | Springs upward slightly once or twice on impact before settling; adds playful vertical jiggle. |
| **Sticky** | Honey-amber jelly with tiny glossy honey drops | `1.05` | `0.32` | `0.95` | `0.03` | Gels to **any** color on contact with extra-strong glossy bridges. |
| **Slippery** | Frosted pale-cyan icy jelly with frost sparkles | `0.95` | `0.38` | `0.09` | `0.08` | Slides easily on tilted surfaces unless flatly centered or caught by a sticky block. |
| **Balloon** | Pastel airy jelly with rising inner air bubbles + glossy highlight | `0.38` | `0.24` | `0.55` | `0.18` | Low effective gravity (floats down slower), resists falling fast, and increases top-of-tower sway amplitude & wind sensitivity. |

---

## 5. Difficulty Curve by Height (Endless & Daily)

| Height Band | Approx. Blocks | Dropper Speed (rad/s) | Swing Width | Colors | Shapes & Rotations | Specials Introduced | Wind Gusts |
|---|---:|---:|---:|---:|---|---|---|
| **0 – 10 m** | 1 – 5 | `1.35 → 1.55` | `125 px` | 3 | Wide Cubes & Flat Bars only (0°); generous onboarding | None (pure feel & first color bond / perfect) | None |
| **10 – 22 m** | 6 – 11 | `1.55 → 1.85` | `155 px` | 4 | Add upright Half-Domes & occasional 90° Bars | **Sticky** & **Heavy** (12% chance) | None |
| **22 – 38 m** | 12 – 19 | `1.85 → 2.15` | `178 px` | 4 | Add Small Rounds & 90°/270° Half-Domes | Add **Bouncy** & **Slippery** (22% chance) | Light periodic gusts (drifting sprinkles) |
| **38 – 58 m** | 20 – 29 | `2.15 → 2.45` | `195 px` | 4 | All shapes, all quarter turns (incl. 180° Domes) | Add **Balloon** (30% chance, all 5 specials) | Moderate alternating gusts |
| **58 – 85 m** | 30 – 45 | `2.45 → 2.80` | `210 px` | 4 | More awkward ratios (bars, rounds, rotated domes) | 38% specials; combos like slippery + wind | Stronger shifting gusts |
| **85 m+** | 46+ | `2.80 → 3.15` (capped) | `215 px` | 4 | Full mix with capped fair timing | 42% specials | Strong rhythmic gusts (always telegraphed by sprinkles first) |

- **Background altitude progression (automatic on every run):**
  - `0 – 25 m`: **Kitchen Counter** (tiled backsplash, sunlit shelves, pastel jar silhouettes)
  - `25 – 60 m`: **Clouds** (blue-to-warm sky gradient, drifting layered clouds, paper kites/birds)
  - `60 m+`: **Space** (deep twilight to starry cosmos, floating planets, shimmering nebula & shooting stars)

---

## 6. Screen List (All Fitting `1100×720` and `640×360`)

1. **Home Screen:** Live animated swaying demo tower & blinking dropper on the left/background; bubbly outlined *Wobble Tower* title, Coin pill, Settings/Mute icons, big **Play** (Endless), **Daily**, **Levels** (24 Challenges), and **Shop** buttons.
2. **In-Game HUD:** Minimal top bar — Pause, Mute, 3 Hearts, Height (`18m`), Best Height badge, 3 Perfect-Streak pips, Coins counter, and (in Challenge mode) compact Goal progress pill (`12 / 18m` + remaining blocks icon). First drop of first run displays an animated pulsing tap-hand icon only (no tutorial text).
3. **Pause Overlay:** Clean modal card — Resume, Restart, SFX toggle, Music toggle, Home.
4. **Revive / Continue Modal (Portal Ads Only):** Shown once per run on failure when rewarded ads are available — pink `🎬 +1 Heart` button beside an equally large `No Thanks` button. Skipped cleanly when no portal SDK is active.
5. **Results Screen:** Camera zoomed out to reveal the entire tower + peak height flag! Displays Height, Best (with `NEW!` badge), Challenge Stars (if applicable), Coins earned, optional pink `🎬 2× Coins` (when portal ads active), primary `Play Again` (or `Next Level`), and `Home`.
6. **Daily Tower Modal / Launch:** Shows today's UTC date seed (`YYYY-MM-DD`), today's best height, and `Play Daily`.
7. **Challenges Screen:** 24 numbered level cards in a clean scrollable grid (4×6 or 6×4 responsive) showing star counts (`★☆☆`), compact mode icons (wind, moving base, bars-only, block cap), and quick Launch.
8. **Shop Screen:** 3 tabs — **Themes** (4 dessert styles), **Skins** (6 dropper blobs), **Worlds** (4 height-evolving background palettes). Live canvas preview behind the compact right-hand/bottom drawer; instant Buy/Equip with quick early prices (35–55 coins).
9. **Settings Modal:** SFX toggle, Music toggle, Reset Progress (two-click confirm), build info.
10. **Rotate Phone Screen:** Fullscreen overlay shown strictly on `@media (orientation: portrait) and (pointer: coarse)` with animated sideways-phone icon.

---

## 7. Outline of All 24 Handmade Challenges

Stars are awarded on completion: **1★** = clear goal, **2★** = clean clear (≥ 2 hearts left OR extra margin / perfects), **3★** = mastery (full hearts or tight block efficiency / high perfect count).

### Tier 1 — Sweet Basics (Levels 1–6)
1. **First Taste** — Reach `10m` using Cubes & flat Bars (max 8 blocks). *Teaches core rhythm.*
2. **Steady Hands** — Reach `13m` in at most `10` blocks (no hearts lost for 3★).
3. **Color Glue** — Reach `14m` in at most `12` blocks with 2-color palette; earn 3★ by forming 4+ same-color gel bridges.
4. **Plank Stack** — Reach `16m` with **Bars Only** (flat + occasional vertical bars).
5. **Moving Tray** — Reach `14m` on a **slowly moving platform**.
6. **Light Breeze** — Reach `16m` in gentle steady wind gusts.

### Tier 2 — Jelly Craft (Levels 7–12)
7. **Honey Trap** — Reach `16m` with frequent **Sticky** blocks and domes.
8. **Heavy Anchor** — Reach `18m` mixing **Heavy** blocks and wide bars; centering matters!
9. **Bouncy Castle** — Reach `18m` where half the stack is **Bouncy** jelly.
10. **Dome Parade** — Reach `15m` using **Flan Domes & Cubes** (upright & inverted bowls).
11. **Tall & Narrow** — Reach `18m` in at most `12` blocks (vertical bars rewarded!).
12. **Perfect Rhythm** — Reach `16m` in at most `12` blocks and land **3 Perfects** (triggers Gel Lock!) for 3★.

### Tier 3 — Wobble Mastery (Levels 13–18)
13. **Ice Rink** — Reach `18m` with **Slippery** ice jelly blocks.
14. **Cloud Nine** — Reach `19m` using buoyant **Balloon** blocks in breeze.
15. **Fast Swing** — Reach `20m` with a `1.40×` faster dropper.
16. **Conveyor Cake** — Reach `18m` on a brisk **moving platform** with Bars & Cubes.
17. **Sprinkle Storm** — Reach `19m` in **strong alternating wind gusts**.
18. **Marble Run** — Reach `14m` using **Mochi Rounds, Sticky & Bouncy** blocks.

### Tier 4 — Master Confectioner (Levels 19–24)
19. **Glacier Gale** — Reach `18m` combining **Slippery** blocks and **strong wind**.
20. **Tight Budget** — Reach `20m` in at most `14` blocks (bars + domes + heavy + breeze).
21. **Floating Circus** — Reach `20m` with **Balloon + Bouncy + Sticky** blocks on a moving tray.
22. **Vertical Limit** — Reach `20m` with **Bars Only** on a **moving platform** + wind.
23. **Sweet Chaos** — Reach `22m` with **all 4 shapes, all 5 specials**, gusts, and rapid swing.
24. **Grand Anthology** — Reach `24m` — moving tray, shifting gusts, all shapes, all specials, true master test!

---

## 8. "Done" Checklist (Every Item Verified Against Real Checks)

- [x] **Plan & Notes:** `PLAN.md` written before code; `STATUS.md` updated through every phase; small clean commits on `main`.
- [x] **Soft-Body Physics:** 120 Hz fixed-timestep custom PBD shape-matched soft bodies with area preservation, concavity-immune SAT-guided facing-edge contacts, moving-platform reference-frame damping, landing support-ripple waves, zero sinking/jitter, visible squash-and-stretch, same-color gel bridges, Gel Lock (3 perfects), swaying frozen trunk above 9 blocks, and buckling collapse (`shatterTrunkForCollapse`).
- [x] **Vertical Slice Tuned:** Verified 16+ consecutive blocks in slice (`31.2m`, zero NaNs) and 58–60 blocks (`100.8m–104.9m`) in stress tests; off-center towers lean and buckle dramatically with full-tower camera pullback.
- [x] **All Shapes & Specials:** Cubes, Long Bars, Flan Domes (upright & inverted), Mochi Rounds + Heavy, Bouncy, Sticky, Slippery (with ice-skid sparks), Balloon implemented and verified (`test/full_verify.py`, `test/verify_challenges.py`).
- [x] **Modes & Progression:** Endless (with live mid-run `🏆 NEW BEST!` & 15m milestone celebrations + best-height flag), Daily Tower (UTC date-seeded + daily best), all 24 handmade Challenges (**24/24 proven solvable at 3★** with real timing), Coins, and quick cosmetic unlocks with live try-on preview before buying (4 Dessert Themes, 6 Dropper Skins with custom vector SVG cards, 4 Height-Evolving Worlds; first unlocks at 35–55 coins).
- [x] **Visuals & Audio:** Volumetric multi-layer jelly shading with subsurface caustic glow, squash flash sheen, tucked glossy gel bridges, overhead cast landing shadow, expressive dropper blob (recoil hop, look-down tracking, happy `^ ^` eyes, nervous sweat drop), sunlit kitchen shelves & cake stand, shaded clouds with drifting hot-air balloons, silky Space aurora & ringed planet, drifting sprinkle wind cues (no text needed to play; pulsing tap-hand on first drop), micro-hitstop juice, multi-voice marimba + bass + bell Web Audio soundtrack & layered SFX + mute toggle + pause on tab blur. *(Audio synthesis/lifecycle verified in headless Chrome; subjective speaker listening not performed on headless VM.)*
- [x] **Responsive Screens & Controls:** Mouse, keyboard (`Space`, `Esc`/`P`, `M`), and touch verified at `1100×720` and `640×360` (touch); upright portrait `360×640` displays the rotate-phone overlay; zero console/page errors.
- [x] **Portal Builds & Adapter:** Single build script (`node build.mjs`) outputs standalone `dist/wobble-tower.html` (`266.9 KB`, zero external requests), `dist/poki/index.html`, `dist/crazygames/index.html`, `dist/wobble-tower-web.zip`, and `dist/wobble-tower-poki.zip`; verified with no-portal stub, mocked Poki SDK, mocked CrazyGames SDK v3, and ad-blocker abort. *(Live portal dashboard upload/real ad fill left to owner per Hard Rule 8.)*
- [x] **Automated Verification:**
  - [x] Headless Chrome zero-error run + 12 screenshots visually inspected at `1100×720`, `640×360`, and portrait `360×640` (including Clouds, Space, Shop Skins SVG, Challenges, and buckling Results).
  - [x] Frame-time benchmark with a `58`-block (`100.8m`) Space tower: `p95 = 1.4 ms`, `avg = 5.26 ms` in software headless Chrome.
  - [x] Noisy-timing bot across `50` full-game runs (`σ = 67 ms`): `median = 27.4m`, `mean = 28.6m`, `p25 = 22.9m`, `p75 = 32.5m`, range `12.6m–49.0m` (36 topples / 14 hearts-out).
  - [x] Determinism check: Daily Tower identical seed + inputs produce bit-for-bit identical coordinates (`maxDiff = 0`).
  - [x] All 24 handmade Challenges proven solvable at **3★** via real-timing Playwright solver (`test/verify_challenges.py`: **24/24 pass, 0 errors**).
  - [x] Automated checks for save persistence, corrupt-save recovery, preview-first Shop unlocks, buckling collapse, run-end conditions, daily seed, challenge completion, moving platform, wind gusts, and Poki/CrazyGames/stub portal callbacks — **32/32 passing, 0 failures**.
- [x] **Deliverables:** Playable builds + `build.mjs`, ticked `PLAN.md`, updated `STATUS.md`, AI continuation `HANDOFF.md`, original brief `docs/wobble-tower-handoff.md`, verification screenshots in `test/shots/`, `README.md`, and `PORTAL_LISTING.md`.
