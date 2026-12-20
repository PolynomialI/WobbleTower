// ============================================================
// Boot Sequence, Main Loop & Deterministic Verification Hook
// ============================================================
const SAVE = loadSave();
const GAME = createGameState(SAVE);
const canvas = $('game');
const ctx = canvas.getContext('2d');

let lastTime = 0;
let accum = 0;
let manualMode = false;

GAME.onStateChange = () => syncScreens(GAME);

async function boot() {
  await portalInit();
  // Re-load save in case CrazyGames Data module holds cloud progress
  if (PORTAL.data) {
    Object.assign(GAME.save, loadSave());
  }
  AUDIO.syncSettings(GAME.save);
  bindUi(GAME);
  setupHomeShowcase(GAME);
  syncScreens(GAME);
  portalLoaded();
  requestAnimationFrame(frame);
}

function frame(now) {
  if (!manualMode) {
    if (!lastTime) lastTime = now;
    const rawDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    accum += rawDt;
    let steps = 0;
    while (accum >= PHYS_DT && steps < 6) {
      stepGameTick(GAME, PHYS_DT);
      accum -= PHYS_DT;
      steps++;
    }
    updateHudLive(GAME);
    renderGame(ctx, canvas, GAME);
  }
  requestAnimationFrame(frame);
}

boot();

// Deterministic test, bot, save & portal verification hook
window.__WT = {
  game: GAME,
  portal: PORTAL,
  audio: AUDIO,
  ui: UI,
  setManual(on) { manualMode = !!on; },
  start(seedOrOpts) {
    if (typeof seedOrOpts === 'number') startRun(GAME, { mode: 'endless', seed: seedOrOpts });
    else startRun(GAME, seedOrOpts || { mode: 'endless' });
  },
  home() { UI.subScreen = null; setupHomeShowcase(GAME); syncScreens(GAME); },
  openSub(sub) { UI.subScreen = sub; syncScreens(GAME); },
  drop() { return triggerDrop(GAME); },
  step(ticks = 1) {
    for (let i = 0; i < ticks; i++) stepGameTick(GAME, PHYS_DT);
    updateHudLive(GAME);
  },
  render() { renderGame(ctx, canvas, GAME); },
  snapshot() {
    const w = GAME.world;
    return {
      tick: w.tick,
      state: GAME.state,
      mode: GAME.mode,
      hearts: GAME.hearts,
      heightM: GAME.heightM,
      peakHeightM: GAME.peakHeightM,
      blocksDropped: GAME.blocksDropped,
      blocksStacked: GAME.blocksStacked,
      softCount: w.blocks.length,
      trunkCount: w.trunk.blocks.length,
      bonds: w.bonds.length,
      trunkAngleDeg: +(w.trunk.angle * 180 / Math.PI).toFixed(2),
      windForce: +w.windForce.toFixed(1),
      perfects: GAME.totalPerfects,
      gelLocks: GAME.gelLocks,
      coinsEarned: GAME.coinsEarned,
      starsEarned: GAME.starsEarned,
      won: GAME.won,
      failReason: GAME.failReason
    };
  }
};
