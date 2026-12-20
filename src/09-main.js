// ============================================================
// Entry Point, Fixed-Timestep Loop & Deterministic Test Hook
// ============================================================
const GAME = createGameState();
const canvas = $('game');
const ctx = canvas.getContext('2d');

let lastTime = 0;
let accum = 0;
let manualMode = false;

startSliceRun(GAME, 1337);

function onDropAction(e) {
  if (e && e.cancelable) e.preventDefault();
  if (GAME.state === 'results') {
    startSliceRun(GAME, GAME.seed + 1);
    return;
  }
  triggerDrop(GAME);
}

window.addEventListener('pointerdown', onDropAction, { passive: false });
window.addEventListener('keydown', e => {
  if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'Enter') {
    if (e.repeat) return;
    onDropAction(e);
  }
});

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
    renderGame(ctx, canvas, GAME);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Deterministic test & tuning hook
window.__WT = {
  game: GAME,
  setManual(on) { manualMode = !!on; },
  start(seed) { startSliceRun(GAME, seed); },
  drop() { return triggerDrop(GAME); },
  step(ticks = 1) {
    for (let i = 0; i < ticks; i++) stepGameTick(GAME, PHYS_DT);
  },
  render() { renderGame(ctx, canvas, GAME); },
  snapshot() {
    const w = GAME.world;
    return {
      tick: w.tick,
      state: GAME.state,
      hearts: GAME.hearts,
      heightM: GAME.heightM,
      peakHeightM: GAME.peakHeightM,
      blocksDropped: GAME.blocksDropped,
      blocksStacked: GAME.blocksStacked,
      softCount: w.blocks.length,
      trunkCount: w.trunk.blocks.length,
      bonds: w.bonds.length,
      trunkAngleDeg: +(w.trunk.angle * 180 / Math.PI).toFixed(2),
      perfects: GAME.totalPerfects,
      gelLocks: GAME.gelLocks,
      failReason: GAME.failReason
    };
  }
};
