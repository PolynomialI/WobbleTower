You are building a complete, polished browser game for the web portals Poki and CrazyGames. It belongs to the "Blob Anthology", a family of small games starring glossy, squishy goo blobs in bright colors. The game must stand on its own, be fun within 10 seconds, and make players want "one more try".

# The game: Wobble Tower

**Hook:** Stack jelly blocks as high as you can, and they all wobble. Land them well and the tower holds. Land them badly and the whole thing sways, leans and topples.

**Genre:** a one-button stacking game with soft-body physics, in 2D side view. One run is 1 to 3 minutes.

## Core loop
1. A cheerful blob, the "dropper", floats near the top of the screen. It holds the next jelly block and drifts from side to side. A small bubble shows the block after next.
2. One tap, click or press of Space drops the block. It falls, lands with a squash and a splat, and settles.
3. Every block is soft: it squashes on landing, jiggles, and passes its wobble down the tower. The tower sways as one wobbly thing.
4. **Perfect drops:** landing almost exactly centred on the block below gives a "perfect" splash and a bonus. Three perfects in a row make a "gel lock" that stiffens the top of the tower for a moment.
5. **Same colors stick:** blocks of the same color touching each other gel together (the joint shows a glossy bridge), which makes the tower more stable. The next-block bubble lets players plan matches.
6. **Losing:**
   - a block that falls off the tower costs one of 3 hearts;
   - the run ends when hearts run out or the tower topples (the top falls below a set share of its height);
   - the camera then pulls out to show the whole tower and its height.

## Blocks
- **Shapes:** cubes, long bars, half-domes and small rounds, like jelly desserts. Shapes rotate a quarter turn now and then, so the dropper's swing matters.
- **Specials** come in gradually as the tower gets higher:
  - heavy (a dark jelly that squashes less);
  - bouncy (springs up a little before settling);
  - sticky (gels to any color);
  - slippery (an icy jelly that slides);
  - balloon (light and floaty, and it makes the top sway more).
- **Difficulty rises with height:** the dropper swings faster, the shapes get awkward, and gentle wind gusts start (shown by drifting sprinkles, never by text).

## Modes and progression
- **Endless:** go as high as you can. Your best height is marked on the tower with a flag.
- **Daily tower:** the same seeded block order for everyone each day. Show your best for the day.
- **Challenges** (24 handmade levels), for example:
  - reach a height with a limited number of blocks;
  - build with only bars;
  - stack on a moving platform;
  - stack in strong wind.
  Each has 1 to 3 stars.
- **Coins** come from height and perfects, and buy cosmetics only: dessert themes (jelly, pudding, mochi, gummy), dropper blob skins, and backgrounds that change with height (kitchen counter, clouds, space).
- Unlocks should come quickly in the first sessions: quick hits, not a grind.

## Controls
- **Drop:** one input only (a click, a tap anywhere, or Space). Nothing else is needed to play.
- **Optional:** no rotating and no moving the dropper. The timing is the whole game.

## Physics (the heart of the game; get this right first)
- Model each block as a small soft body: a ring or grid of points joined by springs (Verlet or position-based dynamics), with pressure or shape-matching so it springs back to its shape. Aim for jelly, not water.
- Collisions between blocks and with the ground should be stable, with no jitter and no blocks sinking into each other. Use a fixed physics timestep (e.g. 120 Hz) whatever the frame rate.
- **Performance:**
  - only the top 8 to 10 blocks are fully soft;
  - once a block is well settled and covered, freeze it into a rigid "trunk" that still sways as a whole through a simple spring at its base;
  - this keeps the tower wobbly and keeps the cost flat however tall it gets.
- A small, MIT-licensed 2D physics library may be bundled inline if it really helps, but a custom soft-body solver is preferred: it is smaller and easier to tune for the feel.

## Look and sound
- Glossy, translucent jelly blocks with highlights and a soft inner glow. The dropper blob has big eyes and blinks.
- The camera rises with the tower and zooms out a little as it grows, so the player can always see the swaying.
- Sounds: squelch on landing, rising "ding" notes for perfects in a row, wobbling boings, a big comedic splat when the tower falls. Use Web Audio synthesized sounds and a light music loop with a mute button.
- Good thumbnail frame: a towering, leaning stack of glossy jelly, with a blob on top holding its breath.

## Hard rules
1. **Original work only.** Don't copy names, characters, art, levels, music or the exact look of any existing game, including any existing block-stacking or crane-tower game. Genres and mechanics are fine; recreations are not.
2. **Format.** A single HTML file, or a small folder with an index.html, built by a simple script. No downloads from outside servers when the game runs (no CDNs). Keep the total under 5 MB (ideally under 2 MB). It must load and start in a few seconds on a school Chromebook.
3. **Screens and input.**
   - Desktop and laptop windows come first: check 1100x720 before anything else.
   - It must also work on phones and tablets held sideways (640x360 and up), with touch controls.
   - An upright phone shows a "turn your phone sideways" screen. Don't build portrait layouts.
   - Support mouse, keyboard and touch.
4. **No text needed to play.** Teach through the first drop (a pulsing "tap" hand on the first block only), icons and animation. Keep menu and HUD text short and few.
5. **Short runs and fair progression.** Save progress in localStorage, and make sure a corrupt save can't break the game.
6. **Portal-ready.**
   - Put every portal call behind one small adapter: game loading done, gameplay start/stop, ad break between runs, rewarded ad (e.g. "continue with one more heart" once per run, or "double coins").
   - Ship a stub that works with no portal, and test both cases.
   - Mute audio during ads. Pause when the tab loses focus. Start audio only after the first click or tap.
   - No outside links, no logins, no in-game purchases.
7. **Performance.** Hold 60 fps on a modest laptop at any tower height. Use Canvas 2D or WebGL. Don't create garbage every frame in hot loops.
8. **Never upload, publish or touch portal accounts.** The owner does that.

## Quality bar
- **Juicy feel:** squash and stretch on every landing, wobble that reads clearly, a satisfying perfect, and a funny, dramatic collapse.
- **Fairness:** every fall should feel like the player's fault. Physics must be deterministic for a given seed and input timing, so the daily tower is the same for everyone.
- **A clean first minute:** the first few blocks are easy and wide, the first perfect comes quickly, and the first unlock comes within the first run or two.
- **Menus:** a home screen (play endless, daily, challenges, shop, settings) and a results screen (height, best, coins, "play again"). Both must fit at 640x360.

## How to work
1. **Plan first.** Write PLAN.md before any code:
   - your assumptions;
   - the core loop in 3 sentences;
   - the soft-body approach you chose and why;
   - the block list with properties;
   - the difficulty curve by height;
   - the list of screens;
   - an outline of all 24 challenges;
   - a "done" checklist, which the game must meet before you call it finished.
   If anything in this brief is unclear or seems weak, say so and propose a better option. Don't silently guess.
2. **Build a vertical slice next:** the dropper, three block shapes, soft-body landing and stacking, and toppling, using plain colors. Tune until stacking 15 blocks feels great and stable before you add anything else.
3. **Verify everything you claim.**
   - Run the game in a real (headless) browser and check the console for errors.
   - Take screenshots at 1100x720 and 640x360 (touch). Look at them.
   - Measure frame time with a tall tower (50+ blocks).
   - Write a bot that drops blocks with timing noise and reports heights over 50 runs, and use it to tune difficulty.
   - Check that the same seed and inputs give the same tower.
   - Write automated checks for saves, unlocks, the run end and the portal adapter.
   - Never say something works unless you checked it. Say plainly what you did not verify.
4. **Then add content:** specials, wind, challenges, the daily tower, themes.
5. **Then add menus, HUD, audio, the portal adapter and the portal builds.**
6. **Keep notes.**
   - Keep a STATUS.md: what's done, what's next, known issues, what was checked and how.
   - Commit small, working steps often, with clear messages.
   - Update the notes before stopping, so another person or tool can pick up the work.
7. **Stay focused.** Make the smallest change that does the job. No extra features nobody asked for. Don't rewrite working code without a reason.

## Deliverables
- The playable game file(s) and the build script.
- PLAN.md (with the "done" checklist ticked against real checks), STATUS.md, and the screenshots you used to check it.
- A short note for the portal listing: title, a one-line pitch, controls, and three thumbnail ideas.
