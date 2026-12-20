// ============================================================
// Core Run Loop, Dropper, Scoring & Camera (Vertical Slice)
// ============================================================
const PERFECT_TOL_RATIO = 0.14; // 14% of supporting block width

function createGameState() {
  return {
    state: 'run', // 'home' | 'run' | 'pause' | 'collapse' | 'results'
    mode: 'endless',
    seed: 1337,
    rng: createRng(1337),
    world: createPhysicsWorld(),
    // Dropper
    dropper: {
      x: 0,
      y: DROP_CLEARANCE,
      vx: 0,
      phase: 0,
      amp: 125,
      speed: 1.45,
      tilt: 0,
      blinkTimer: 2.2,
      blinking: 0,
      holding: null,   // { shape, special, colorIdx, rotSteps }
      next: null,      // preview bubble
      cooldown: 0,
      waitingBlockId: -1
    },
    // Run stats
    hearts: 3,
    maxHearts: 3,
    heightM: 0,
    peakHeightM: 0,
    peakHeightPx: 0,
    blocksDropped: 0,
    blocksStacked: 0,
    perfectStreak: 0,
    bestStreak: 0,
    totalPerfects: 0,
    gelLocks: 0,
    bondsFormed: 0,
    coinsEarned: 0,
    collapseTimer: 0,
    failReason: '',
    // Camera
    cam: {
      x: 0,
      y: 160,
      zoom: 1.0,
      targetX: 0,
      targetY: 160,
      targetZoom: 1.0,
      shake: 0
    },
    // Visual bursts (pooled / lightweight)
    particles: [],
    rings: [],
    firstDropHint: true
  };
}

function generateNextBlockSpec(game, blockNum) {
  const rng = game.rng;
  // Vertical slice uses 3 shapes (cube, bar, dome) + plain colors
  // Early blocks (1..4) are easy and wide
  let shape = 'cube';
  let rotSteps = 0;
  let colorCount = blockNum <= 6 ? 3 : 4;

  if (blockNum <= 2) {
    shape = blockNum === 1 ? 'bar' : 'cube';
    rotSteps = 0;
  } else if (blockNum <= 5) {
    shape = rng.next() < 0.55 ? 'cube' : 'bar';
    rotSteps = 0;
  } else {
    const r = rng.next();
    if (r < 0.42) shape = 'cube';
    else if (r < 0.74) shape = 'bar';
    else shape = 'dome';

    if (shape === 'bar' && blockNum >= 7 && rng.next() < 0.25) rotSteps = 1;
    if (shape === 'dome' && blockNum >= 9 && rng.next() < 0.35) rotSteps = rng.pick([1, 2, 3]);
  }

  const colorIdx = rng.int(colorCount);
  return { shape, special: 'normal', colorIdx, rotSteps };
}

function startSliceRun(game, seed = 1337) {
  game.state = 'run';
  game.seed = seed >>> 0 || 1;
  game.rng = createRng(game.seed);
  game.world = createPhysicsWorld();

  game.hearts = 3;
  game.maxHearts = 3;
  game.heightM = 0;
  game.peakHeightM = 0;
  game.peakHeightPx = 0;
  game.blocksDropped = 0;
  game.blocksStacked = 0;
  game.peakSettledCount = 0;
  game.perfectStreak = 0;
  game.bestStreak = 0;
  game.totalPerfects = 0;
  game.gelLocks = 0;
  game.bondsFormed = 0;
  game.coinsEarned = 0;
  game.collapseTimer = 0;
  game.failReason = '';
  game.particles.length = 0;
  game.rings.length = 0;

  const dr = game.dropper;
  dr.phase = 0;
  dr.x = 0;
  dr.vx = 0;
  dr.y = DROP_CLEARANCE;
  dr.amp = 125;
  dr.speed = 1.40;
  dr.tilt = 0;
  dr.cooldown = 0;
  dr.waitingBlockId = -1;
  dr.holding = generateNextBlockSpec(game, 1);
  dr.next = generateNextBlockSpec(game, 2);

  game.cam.x = 0;
  game.cam.y = 165;
  game.cam.zoom = 1.0;
  game.cam.targetX = 0;
  game.cam.targetY = 165;
  game.cam.targetZoom = 1.0;
  game.cam.shake = 0;
}

function getHeldBlockHalfH(spec) {
  const ring = rotateRing(SHAPES[spec.shape].ring, spec.rotSteps);
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    const y = ring[i + 1];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return (maxY - minY) * 0.5;
}

function triggerDrop(game) {
  if (game.state !== 'run') return false;
  const dr = game.dropper;
  if (!dr.holding || dr.cooldown > 0) return false;

  game.firstDropHint = false;
  const spec = dr.holding;
  const halfH = getHeldBlockHalfH(spec);
  const blk = createSoftBlock(game.world, {
    x: dr.x,
    y: dr.y - 22 - halfH,
    vx: dr.vx * 0.10, // gentle carry so tapping directly over target lands fairly
    vy: -65,
    tilt: 0,          // spawn level so flat blocks land flush
    shape: spec.shape,
    special: spec.special,
    colorIdx: spec.colorIdx,
    rotSteps: spec.rotSteps
  });

  game.blocksDropped++;
  dr.holding = null;
  dr.waitingBlockId = blk.id;
  dr.cooldown = 0.22;

  if (game.world.gelLockDrops > 0) {
    game.world.gelLockDrops--;
  }
  return true;
}

function spawnParticles(game, x, y, color, count, speed = 170) {
  for (let i = 0; i < count; i++) {
    if (game.particles.length > 160) break;
    const a = game.rng.range(0, Math.PI * 2);
    const sp = game.rng.range(speed * 0.35, speed);
    game.particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp + 70,
      r: game.rng.range(3, 7),
      color,
      life: game.rng.range(0.32, 0.68),
      maxLife: 0.68
    });
  }
}

function spawnRing(game, x, y, color, maxR = 72) {
  game.rings.push({ x, y, r: 10, maxR, color, life: 0.42, maxLife: 0.42 });
}

function stepGameTick(game, dt = PHYS_DT) {
  if (game.state !== 'run' && game.state !== 'collapse') return;

  const world = game.world;
  const dr = game.dropper;

  // Step physics
  stepPhysics(world, dt);

  // Process physics events
  for (let i = 0; i < world.events.length; i++) {
    const ev = world.events[i];
    if (ev.type === 'land') {
      const b = ev.block;
      const col = SLICE_COLORS[b.colorIdx % SLICE_COLORS.length];
      spawnParticles(game, ev.x, ev.y + 4, col, 10, 150);
      game.cam.shake = Math.min(8, game.cam.shake + Math.min(4, ev.speed / 180));

      // Check Perfect landing (centered on supporting block/platform)
      const tol = Math.max(12, Math.min(24, ev.supportW * PERFECT_TOL_RATIO));
      if (!b.perfectAwarded && Math.abs(ev.offsetX) <= tol) {
        b.perfectAwarded = true;
        game.perfectStreak++;
        game.totalPerfects++;
        if (game.perfectStreak > game.bestStreak) game.bestStreak = game.perfectStreak;
        game.coinsEarned += 5 + Math.min(10, game.perfectStreak * 2);
        spawnRing(game, b.cx, b.cy, '#ffe866', 86);
        spawnParticles(game, b.cx, b.cy, '#fff49c', 14, 210);

        // 3 perfects in a row -> Gel Lock!
        if (game.perfectStreak > 0 && game.perfectStreak % 3 === 0) {
          game.gelLocks++;
          world.gelLockTimer = 5.5;
          world.gelLockDrops = 2;
          world.trunk.omega *= 0.2;
          spawnRing(game, b.cx, b.cy, '#6ef7ff', 135);
        }
      } else {
        game.perfectStreak = 0;
      }
    } else if (ev.type === 'bond') {
      game.bondsFormed++;
      game.coinsEarned += 2;
      spawnParticles(game, ev.x, ev.y, '#ffffff', 6, 95);
    } else if (ev.type === 'fell') {
      if (game.state === 'run') {
        game.perfectStreak = 0;
        if (!ev.wasSettled) {
          // Missed drop or slipped before settling -> costs 1 heart
          game.hearts = Math.max(0, game.hearts - 1);
          game.cam.shake = 10;
          if (game.hearts <= 0) {
            beginCollapse(game, 'hearts');
          }
        }
      }
    } else if (ev.type === 'trunk_topple') {
      if (game.state === 'run') {
        beginCollapse(game, 'topple');
      }
    }
  }

  // Update height from SETTLED blocks only (never count a mid-air flipping block as peak!)
  const settledTop = getTowerTop(world, true);
  const liveTop = getTowerTop(world, false);
  const settledCount = getTotalSettledCount(world);
  game.blocksStacked = settledCount;
  if (settledCount > (game.peakSettledCount || 0)) game.peakSettledCount = settledCount;

  const displayTopY = Math.max(settledTop.y, liveTop.y);
  game.heightM = +(displayTopY / PX_PER_METER).toFixed(1);
  if (settledTop.y > game.peakHeightPx) {
    game.peakHeightPx = settledTop.y;
    game.peakHeightM = +(settledTop.y / PX_PER_METER).toFixed(1);
  }

  // Tower topple check: once >= 4 blocks have settled, if settled tower height drops below 65% of peak
  if (game.state === 'run' && (game.peakSettledCount || 0) >= 4 && game.peakHeightPx > 140 && settledTop.y < game.peakHeightPx * 0.65) {
    beginCollapse(game, 'topple');
  }

  // Update dropper (when running)
  if (game.state === 'run') {
    if (dr.cooldown > 0) dr.cooldown = Math.max(0, dr.cooldown - dt);

    // Reload next block once waiting block has landed or disappeared
    if (!dr.holding && dr.cooldown <= 0) {
      const waitBlk = getBlockById(world, dr.waitingBlockId);
      if (!waitBlk || waitBlk.landed || waitBlk.age > 1.35) {
        dr.holding = dr.next;
        dr.next = generateNextBlockSpec(game, game.blocksDropped + 2);
        dr.waitingBlockId = -1;
      }
    }

    // Difficulty scales smoothly with height
    const hM = game.peakHeightM;
    dr.speed = clamp(1.38 + hM * 0.022, 1.38, 3.15);
    dr.amp = clamp(125 + hM * 1.4, 125, 215);

    const prevX = dr.x;
    dr.phase += dr.speed * dt;
    dr.x = world.platformX + Math.sin(dr.phase) * dr.amp;
    dr.vx = (dr.x - prevX) / dt;
    dr.tilt = clamp(dr.vx / 420, -0.35, 0.35);

    const desiredDropY = Math.max(DROP_CLEARANCE, displayTopY + DROP_CLEARANCE);
    dr.y += (desiredDropY - dr.y) * Math.min(1, dt * 6.0);

    // Blink animation
    dr.blinkTimer -= dt;
    if (dr.blinkTimer <= 0) {
      dr.blinking = 0.14;
      dr.blinkTimer = 2.4 + (world.tick % 17) * 0.14;
    }
    if (dr.blinking > 0) dr.blinking = Math.max(0, dr.blinking - dt);

    // Camera follows tower top and zooms out smoothly with height
    game.cam.targetX = world.platformX * 0.4;
    game.cam.targetY = Math.max(150, displayTopY + 50);
    game.cam.targetZoom = clamp(1.0 - (displayTopY / 2400) * 0.28, 0.72, 1.0);
  } else if (game.state === 'collapse') {
    game.collapseTimer += dt;
    // Camera pulls out smoothly to reveal the ENTIRE tower & its peak height!
    const spanY = Math.max(360, game.peakHeightPx + 180);
    game.cam.targetX = world.platformX * 0.3;
    game.cam.targetY = Math.max(140, game.peakHeightPx * 0.5 + 30);
    game.cam.targetZoom = clamp(500 / spanY, 0.22, 0.95);
    if (game.collapseTimer >= 1.55) {
      game.state = 'results';
    }
  }

  // Smooth camera interpolation
  const camLerp = Math.min(1, dt * (game.state === 'collapse' ? 3.2 : 5.5));
  game.cam.x = lerp(game.cam.x, game.cam.targetX, camLerp);
  game.cam.y = lerp(game.cam.y, game.cam.targetY, camLerp);
  game.cam.zoom = lerp(game.cam.zoom, game.cam.targetZoom, camLerp);
  if (game.cam.shake > 0) game.cam.shake = Math.max(0, game.cam.shake - dt * 28);

  // Step particles & rings
  for (let i = game.particles.length - 1; i >= 0; i--) {
    const p = game.particles[i];
    p.life -= dt;
    if (p.life <= 0) { game.particles.splice(i, 1); continue; }
    p.vy -= 540 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  for (let i = game.rings.length - 1; i >= 0; i--) {
    const r = game.rings[i];
    r.life -= dt;
    if (r.life <= 0) { game.rings.splice(i, 1); continue; }
    r.r = lerp(r.maxR, 10, r.life / r.maxLife);
  }
}

function beginCollapse(game, reason) {
  if (game.state === 'collapse' || game.state === 'results') return;
  game.state = 'collapse';
  game.failReason = reason;
  game.collapseTimer = 0;
  game.cam.shake = 14;
  if (reason === 'topple') {
    const dir = Math.sign(game.world.trunk.angle) || 1;
    if (game.world.trunk.blocks.length > 0 && !game.world.trunk.collapsed) {
      game.world.trunk.collapsed = true;
      game.world.trunk.collapseDir = dir;
    }
    // Give remaining upper soft blocks a dramatic comic topple nudge
    for (const b of game.world.blocks) {
      const hScale = clamp(b.cy / 240, 0.2, 1.5);
      for (let i = 0; i < b.n; i++) {
        b.vx[i] += dir * 95 * hScale;
      }
    }
  }
}
