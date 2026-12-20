// ============================================================
// Core Game State: Endless, Daily Tower, 24 Challenges, Wind,
// Perfect Streaks, Gel Lock, Impact Juice, Sprinkles & Shop Preview
// ============================================================
const PERFECT_TOL_RATIO = 0.145;

// Project Gel damped spring joint (modeled directly on Spring3 in projectgel/src/07-hero.js)
function makeSpring2(rx, ry, k, z, inertia) {
  return {
    rx, ry, x: rx, y: ry, vx: 0, vy: 0, tx: rx, ty: ry,
    k, c: 2 * z * Math.sqrt(k), inertia
  };
}

function stepSpring2(sp, dt, ax, ay) {
  const fx = sp.k * (sp.tx - sp.x) - sp.c * sp.vx - ax * sp.inertia;
  const fy = sp.k * (sp.ty - sp.y) - sp.c * sp.vy - ay * sp.inertia;
  sp.vx += fx * dt;
  sp.vy += fy * dt;
  sp.x += sp.vx * dt;
  sp.y += sp.vy * dt;
}

function createHeroRig() {
  return {
    time: 0,
    sq: 1,
    sqV: 0,
    hurtTimer: 0,
    sleep: 0,
    bubbleTimer: 2.5,
    pelvis: makeSpring2(0, 2, 420, 0.62, 0.015),
    chest:  makeSpring2(0, 14, 260, 0.42, 0.036),
    head:   makeSpring2(0, 32, 170, 0.34, 0.062),
    footL:  makeSpring2(-9.5, -14, 280, 0.45, 0.052),
    footR:  makeSpring2(9.5, -14, 280, 0.45, 0.052),
    shL:    makeSpring2(-17, 15, 300, 0.50, 0.036),
    shR:    makeSpring2(17, 15, 300, 0.50, 0.036),
    elL:    makeSpring2(-32, 4, 220, 0.45, 0.048),
    elR:    makeSpring2(32, 4, 220, 0.45, 0.048),
    fiL:    makeSpring2(-32, -21, 180, 0.38, 0.062),
    fiR:    makeSpring2(32, -21, 180, 0.38, 0.062)
  };
}

function resetHeroRig(rig) {
  rig.sq = 1;
  rig.sqV = 0;
  rig.hurtTimer = 0;
  rig.sleep = 0;
  for (const k of ['pelvis', 'chest', 'head', 'footL', 'footR', 'shL', 'shR', 'elL', 'elR', 'fiL', 'fiR']) {
    const sp = rig[k];
    sp.x = sp.tx = sp.rx;
    sp.y = sp.ty = sp.ry;
    sp.vx = sp.vy = 0;
  }
}

function getHeldBlockHalfW(spec) {
  if (!spec) return 30;
  const ring = rotateRing(SHAPES[spec.shape].ring, spec.rotSteps);
  let minX = Infinity, maxX = -Infinity;
  for (let i = 0; i < ring.length; i += 2) {
    const x = ring[i];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  return (maxX - minX) * 0.5;
}

function stepHeroRig(dr, dt, isHomeIdle, ax, ay) {
  const r = dr.rig;
  r.time += dt;
  if (r.hurtTimer > 0) r.hurtTimer = Math.max(0, r.hurtTimer - dt);

  const breathe = Math.sin(r.time * Math.PI * 2 / 3.4);
  const bob = Math.sin(r.time * 2.4) * 1.4;
  const swingKick = clamp(-dr.vx * 0.035, -10, 10);

  // Spine targets (y up in world px relative to dr.y)
  r.pelvis.tx = 0;
  r.pelvis.ty = 2 + bob * 0.6;
  r.chest.tx = swingKick * 0.25;
  r.chest.ty = 14 + bob + breathe * 1.1;
  r.head.tx = swingKick * 0.45;
  r.head.ty = 32 + bob * 1.2 + breathe * 1.4;

  // Dangling gel legs kick subtly out of phase as the hero glides overhead
  const kickA = Math.sin(r.time * 4.2) * 3.5;
  r.footL.tx = -9.5 + swingKick * 0.85;
  r.footL.ty = -14 + kickA;
  r.footR.tx = 9.5 + swingKick * 0.85;
  r.footR.ty = -14 - kickA;

  // Elastic arms arch smoothly out from broad shoulders to cradle the held block with big glowing accent fists,
  // or fling cheerfully outward right after releasing a block!
  const hold = dr.holding;
  const gripHalfW = hold ? clamp(getHeldBlockHalfW(hold) * 0.78, 22, 46) : 35;
  const fistY = hold ? -21 : (10 + Math.sin(r.time * 5) * 3);
  const elX = hold ? (gripHalfW * 0.92 + 9) : 29;
  const elY = hold ? 4 : 11;

  r.shL.tx = -17 + swingKick * 0.22; r.shL.ty = 15 + bob;
  r.shR.tx =  17 + swingKick * 0.22; r.shR.ty = 15 + bob;
  r.elL.tx = -elX + swingKick * 0.35; r.elL.ty = elY + bob;
  r.elR.tx =  elX + swingKick * 0.35; r.elR.ty = elY + bob;
  r.fiL.tx = -gripHalfW; r.fiL.ty = fistY;
  r.fiR.tx =  gripHalfW; r.fiR.ty = fistY;

  const lax = clamp(ax, -900, 900);
  const lay = clamp(ay, -900, 900);
  for (const k of ['pelvis', 'chest', 'head', 'footL', 'footR', 'shL', 'shR', 'elL', 'elR', 'fiL', 'fiR']) {
    stepSpring2(r[k], dt, lax, lay);
  }

  // Global volume-preserving squash spring (exact Project Gel constants: k=170, z=0.32)
  const sk = 170, sc2 = 2 * 0.32 * Math.sqrt(sk);
  r.sqV += (sk * (1 - r.sq) - sc2 * r.sqV) * dt;
  r.sq = clamp(r.sq + r.sqV * dt, 0.65, 1.40);

  // Subtle idle dozing on Home screen after ~9s (classic Project Gel charm!)
  const wantSleep = isHomeIdle ? 1 : 0;
  r.sleep += (wantSleep - r.sleep) * Math.min(1, dt * (wantSleep ? 2.5 : 10));
}

function createGameState(save) {
  return {
    save: save || defaultSave(),
    state: 'home',       // 'home' | 'run' | 'pause' | 'collapse' | 'revive' | 'win_anim' | 'results'
    mode: 'endless',     // 'endless' | 'daily' | 'challenge'
    dailyKey: todayUtcKey(),
    challenge: null,
    seed: 1337,
    rng: createRng(1337),
    world: createPhysicsWorld(),
    // Live shop preview overrides (shown only while browsing Shop)
    preview: { theme: null, skin: null, world: null },
    // Dropper (full Project Gel spring-rigged Hero Blob!)
    dropper: {
      x: 0,
      y: DROP_CLEARANCE,
      vx: 0,
      prevVx: 0,
      phase: 0,
      amp: 125,
      speed: 1.40,
      tilt: 0,
      recoilY: 0,        // playful upward recoil hop on drop!
      recoilVy: 0,
      lookY: 0,          // eyes look down at falling block
      happyTimer: 0,     // happy ^ ^ eyes on Perfect / Gel Lock
      blinkTimer: 2.0,
      blinking: 0,
      holding: null,
      next: null,
      cooldown: 0,
      waitingBlockId: -1,
      worry: 0,          // 0..1 when tower leans hard ("holding breath" + sweat drop!)
      rig: createHeroRig()
    },
    // Run metrics
    hearts: 3,
    maxHearts: 3,
    heartFlash: 0,
    heightM: 0,
    peakHeightM: 0,
    peakHeightPx: 0,
    peakSettledCount: 0,
    passedBestLive: false,
    nextMilestoneM: 15,
    blocksDropped: 0,
    blocksStacked: 0,
    maxBlocks: 0,
    perfectStreak: 0,
    bestStreak: 0,
    totalPerfects: 0,
    gelLocks: 0,
    bondsFormed: 0,
    coinsEarned: 0,
    bonusCoins: 0,
    starsEarned: 0,
    newBest: false,
    won: false,
    adRevived: false,
    adDoubled: false,
    collapseTimer: 0,
    failReason: '',
    hitstop: 0,
    gelLockWave: 0,      // 0..1 shimmer wave traveling down the top blocks
    // Wind scheduler
    windMax: 0,
    windTimer: 2.0,
    windDir: 1,
    // Pre-drop snapshot for rewarded Continue (+1 Heart)
    lastSafeSnap: null,
    // Camera
    cam: {
      x: 0, y: 155, zoom: 1.0,
      targetX: 0, targetY: 155, targetZoom: 1.0,
      shake: 0
    },
    // Effects (pooled / capped)
    particles: [],
    rings: [],
    popups: [],
    sprinkles: [],
    firstDropHint: true,
    hintPulse: 0,
    homeTimer: 0,
    toastTimer: 0,
    toastText: '',
    onStateChange: null
  };
}

function getActiveTheme(game) {
  return getThemeById((game.state === 'home' && game.preview.theme) || game.save.theme);
}
function getActiveSkin(game) {
  return getSkinById((game.state === 'home' && game.preview.skin) || game.save.skin);
}
function getActiveWorld(game) {
  return getWorldById((game.state === 'home' && game.preview.world) || game.save.world);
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

function generateNextBlockSpec(game, blockNum) {
  const rng = game.rng;
  const ch = game.mode === 'challenge' ? game.challenge : null;

  if (ch) {
    let shape = rng.pick(ch.shapes);
    if (blockNum === 1 && ch.shapes.includes('bar')) shape = 'bar';
    else if (blockNum === 1 && ch.shapes.includes('cube')) shape = 'cube';

    let rotSteps = 0;
    if (blockNum > 1 && ch.allowRot > 0) {
      if (shape === 'bar' && rng.next() < (ch.allowRot >= 2 ? 0.42 : 0.25)) rotSteps = 1;
      if (shape === 'dome' && rng.next() < (ch.allowRot >= 2 ? 0.32 : 0.18)) rotSteps = 2;
    }

    let special = 'normal';
    if (blockNum > 1 && ch.specialPool.length > 0 && rng.next() < ch.specialChance) {
      special = rng.pick(ch.specialPool);
    }

    const colorIdx = rng.int(Math.max(2, Math.min(4, ch.colorCount || 4)));
    return { shape, special, colorIdx, rotSteps };
  }

  // Endless & Daily Tower height-scaled progression curve
  const hM = Math.max(game.peakHeightM, (blockNum - 1) * 1.65);
  let shape = 'cube';
  let rotSteps = 0;
  let special = 'normal';
  const colorCount = blockNum <= 6 ? 3 : 4;

  if (blockNum === 1) {
    shape = 'bar';
  } else if (blockNum <= 5 || hM < 10) {
    shape = rng.next() < 0.55 ? 'cube' : 'bar';
  } else if (hM < 22) {
    const r = rng.next();
    if (r < 0.42) shape = 'cube';
    else if (r < 0.72) shape = 'bar';
    else shape = 'dome';
    if (shape === 'bar' && rng.next() < 0.22) rotSteps = 1;
    if (rng.next() < 0.14) special = rng.pick(['sticky', 'heavy']);
  } else if (hM < 38) {
    const r = rng.next();
    if (r < 0.34) shape = 'cube';
    else if (r < 0.62) shape = 'bar';
    else if (r < 0.84) shape = 'dome';
    else shape = 'round';
    if (shape === 'bar' && rng.next() < 0.30) rotSteps = 1;
    if (shape === 'dome' && rng.next() < 0.22) rotSteps = 2;
    if (rng.next() < 0.24) special = rng.pick(['sticky', 'heavy', 'bouncy', 'slippery']);
  } else if (hM < 58) {
    const r = rng.next();
    if (r < 0.28) shape = 'cube';
    else if (r < 0.56) shape = 'bar';
    else if (r < 0.80) shape = 'dome';
    else shape = 'round';
    if (shape === 'bar' && rng.next() < 0.36) rotSteps = 1;
    if (shape === 'dome' && rng.next() < 0.28) rotSteps = 2;
    if (rng.next() < 0.32) special = rng.pick(['sticky', 'heavy', 'bouncy', 'slippery', 'balloon']);
  } else {
    const r = rng.next();
    if (r < 0.24) shape = 'cube';
    else if (r < 0.52) shape = 'bar';
    else if (r < 0.76) shape = 'dome';
    else shape = 'round';
    if (shape === 'bar' && rng.next() < 0.40) rotSteps = 1;
    if (shape === 'dome' && rng.next() < 0.34) rotSteps = 2;
    if (rng.next() < 0.40) special = rng.pick(['sticky', 'heavy', 'bouncy', 'slippery', 'balloon']);
  }

  const colorIdx = rng.int(colorCount);
  return { shape, special, colorIdx, rotSteps };
}

function setGameState(game, nextState) {
  if (game.state === nextState) return;
  game.state = nextState;
  if (typeof portalPlay === 'function') {
    portalPlay(nextState === 'run');
  }
  if (typeof game.onStateChange === 'function') {
    game.onStateChange(nextState);
  }
}

function initSprinkles(game) {
  game.sprinkles.length = 0;
  for (let i = 0; i < 30; i++) {
    game.sprinkles.push({
      x: game.rng.range(-480, 480),
      y: game.rng.range(-100, 620),
      len: game.rng.range(9, 17),
      rot: game.rng.range(0, Math.PI * 2),
      vrot: game.rng.range(-4, 4),
      colorIdx: i % 4,
      speedScale: game.rng.range(0.75, 1.35)
    });
  }
}

function startRun(game, opts = {}) {
  game.preview.theme = null;
  game.preview.skin = null;
  game.preview.world = null;

  const mode = opts.mode || 'endless';
  game.mode = mode;
  game.dailyKey = todayUtcKey();
  game.challenge = mode === 'challenge' ? getChallengeById(opts.challengeId || 1) : null;

  let seed;
  if (opts.seed !== undefined) {
    seed = opts.seed >>> 0 || 1;
  } else if (mode === 'daily') {
    seed = hashSeed('WT-DAILY-' + game.dailyKey);
  } else if (mode === 'challenge') {
    seed = hashSeed('WT-CH-' + game.challenge.id + '-' + game.challenge.seed);
  } else {
    seed = (Date.now() ^ (Math.floor(Math.random() * 0x7fffffff))) >>> 0 || 1;
  }

  game.seed = seed;
  game.rng = createRng(seed);
  game.world = createPhysicsWorld();

  if (game.challenge) {
    game.world.platformAmp = game.challenge.platformAmp;
    game.world.platformFreq = game.challenge.platformFreq;
    game.windMax = game.challenge.windMax;
    game.maxBlocks = game.challenge.maxBlocks || 0;
    game.toastText = `Level ${game.challenge.id} · ${game.challenge.name} · 🏁 ${game.challenge.targetHeight}m`;
    game.toastTimer = 2.0;
  } else {
    game.world.platformAmp = 0;
    game.world.platformFreq = 0;
    game.windMax = 0;
    game.maxBlocks = 0;
    game.toastText = mode === 'daily' ? `📅 Daily · ${game.dailyKey}` : '';
    game.toastTimer = mode === 'daily' ? 1.8 : 0;
  }

  game.hearts = 3;
  game.maxHearts = 3;
  game.heartFlash = 0;
  game.heightM = 0;
  game.peakHeightM = 0;
  game.peakHeightPx = 0;
  game.peakSettledCount = 0;
  game.passedBestLive = false;
  game.nextMilestoneM = 15;
  game.blocksDropped = 0;
  game.blocksStacked = 0;
  game.perfectStreak = 0;
  game.bestStreak = 0;
  game.totalPerfects = 0;
  game.gelLocks = 0;
  game.bondsFormed = 0;
  game.coinsEarned = 0;
  game.bonusCoins = 0;
  game.starsEarned = 0;
  game.newBest = false;
  game.won = false;
  game.adRevived = false;
  game.adDoubled = false;
  game.collapseTimer = 0;
  game.failReason = '';
  game.hitstop = 0;
  game.gelLockWave = 0;
  game.windTimer = game.windMax > 0 ? 1.8 : 4.0;
  game.windDir = game.rng.next() < 0.5 ? 1 : -1;
  game.lastSafeSnap = null;
  game.particles.length = 0;
  game.rings.length = 0;
  game.popups.length = 0;
  game.firstDropHint = (game.save.runsPlayed === 0);
  game.hintPulse = 0;

  initSprinkles(game);

  const dr = game.dropper;
  dr.phase = 0;
  dr.x = 0;
  dr.vx = 0;
  dr.prevVx = 0;
  dr.y = DROP_CLEARANCE;
  dr.amp = 125;
  dr.speed = 1.40 * (game.challenge ? game.challenge.speedMult : 1.0);
  dr.tilt = 0;
  dr.recoilY = 0;
  dr.recoilVy = 0;
  dr.lookY = 0;
  dr.happyTimer = 0;
  dr.cooldown = 0;
  dr.waitingBlockId = -1;
  dr.worry = 0;
  resetHeroRig(dr.rig);
  dr.holding = generateNextBlockSpec(game, 1);
  dr.next = generateNextBlockSpec(game, 2);

  game.cam.x = 0;
  game.cam.y = 155;
  game.cam.zoom = 1.0;
  game.cam.targetX = 0;
  game.cam.targetY = 155;
  game.cam.targetZoom = 1.0;
  game.cam.shake = 0;

  setGameState(game, 'run');
}

function startSliceRun(game, seed = 1337) {
  startRun(game, { mode: 'endless', seed });
}

function setupHomeShowcase(game) {
  game.mode = 'endless';
  game.challenge = null;
  game.rng = createRng(202607);
  game.world = createPhysicsWorld();
  game.particles.length = 0;
  game.rings.length = 0;
  game.popups.length = 0;
  game.toastTimer = 0;
  game.homeTimer = 0;
  initSprinkles(game);

  const demoSpecs = [
    { shape: 'bar',  rotSteps: 0, colorIdx: 0, special: 'normal', x: 0,  y: 22 },
    { shape: 'cube', rotSteps: 0, colorIdx: 1, special: 'normal', x: -3, y: 80 },
    { shape: 'cube', rotSteps: 0, colorIdx: 1, special: 'normal', x: 4,  y: 154 },
    { shape: 'dome', rotSteps: 0, colorIdx: 2, special: 'normal', x: -1, y: 214 }
  ];
  for (const sp of demoSpecs) {
    const b = createSoftBlock(game.world, sp);
    b.falling = false;
    b.landed = true;
    b.settled = true;
    b.supported = true;
  }
  for (let i = 0; i < 120; i++) stepPhysics(game.world, PHYS_DT);
  game.world.trunk.omega = 0.28;

  const dr = game.dropper;
  dr.phase = 0.38;
  dr.x = Math.sin(0.38) * 90;
  dr.vx = 0;
  dr.prevVx = 0;
  dr.y = 365;
  dr.amp = 90;
  dr.speed = 1.12;
  dr.recoilY = 0;
  dr.recoilVy = 0;
  dr.lookY = 0;
  dr.happyTimer = 0;
  dr.worry = 0;
  resetHeroRig(dr.rig);
  dr.holding = { shape: 'cube', special: 'normal', colorIdx: 0, rotSteps: 0 };
  dr.next = { shape: 'dome', special: 'normal', colorIdx: 3, rotSteps: 0 };

  game.cam.x = 185;
  game.cam.y = 148;
  game.cam.zoom = 0.76;
  game.cam.targetX = 185;
  game.cam.targetY = 148;
  game.cam.targetZoom = 0.76;
  game.cam.shake = 0;
  setGameState(game, 'home');
}

function triggerDrop(game) {
  if (game.state !== 'run') return false;
  const dr = game.dropper;
  if (!dr.holding || dr.cooldown > 0) return false;
  if (game.maxBlocks > 0 && game.blocksDropped >= game.maxBlocks) return false;

  game.lastSafeSnap = {
    world: snapshotWorld(game.world),
    holding: { ...dr.holding },
    next: dr.next ? { ...dr.next } : null,
    blocksDropped: game.blocksDropped,
    peakHeightPx: game.peakHeightPx,
    peakHeightM: game.peakHeightM,
    peakSettledCount: game.peakSettledCount,
    rngState: game.rng.state
  };

  game.firstDropHint = false;
  const spec = dr.holding;
  const halfH = getHeldBlockHalfH(spec);
  const blk = createSoftBlock(game.world, {
    x: dr.x,
    y: dr.y - 22 - halfH,
    vx: dr.vx * 0.10,
    vy: -65,
    tilt: 0,
    shape: spec.shape,
    special: spec.special,
    colorIdx: spec.colorIdx,
    rotSteps: spec.rotSteps
  });

  game.blocksDropped++;
  dr.holding = null;
  dr.waitingBlockId = blk.id;
  dr.cooldown = 0.22;
  // Cheerful Project Gel elastic squash pop & outward arm fling on release!
  dr.recoilVy = 155;
  dr.lookY = 1.0;
  dr.rig.sqV += 2.6;
  dr.rig.fiL.vx -= 140;
  dr.rig.fiR.vx += 140;
  dr.rig.fiL.vy += 120;
  dr.rig.fiR.vy += 120;

  if (game.world.gelLockDrops > 0) {
    game.world.gelLockDrops--;
  }
  if (typeof AUDIO !== 'undefined') AUDIO.play('drop');
  return true;
}

function reviveWithHeart(game) {
  if (game.adRevived || !game.lastSafeSnap) return false;
  game.adRevived = true;
  const snap = game.lastSafeSnap;
  restoreWorldSnapshot(game.world, snap.world);
  game.rng.state = snap.rngState;
  game.hearts = 1;
  game.blocksDropped = snap.blocksDropped;
  game.peakHeightPx = snap.peakHeightPx;
  game.peakHeightM = snap.peakHeightM;
  game.peakSettledCount = snap.peakSettledCount;
  game.failReason = '';
  game.collapseTimer = 0;

  const dr = game.dropper;
  dr.holding = { ...snap.holding };
  dr.next = snap.next ? { ...snap.next } : generateNextBlockSpec(game, game.blocksDropped + 2);
  dr.waitingBlockId = -1;
  dr.cooldown = 0.25;

  setGameState(game, 'run');
  if (typeof AUDIO !== 'undefined') AUDIO.play('gellock');
  return true;
}

function getCurrentBestTargetM(game) {
  if (game.mode === 'endless') return game.save.bestEndlessM || 0;
  if (game.mode === 'daily') return game.save.dailyBest[game.dailyKey] || 0;
  if (game.mode === 'challenge' && game.challenge) return game.challenge.targetHeight;
  return 0;
}

function spawnParticles(game, x, y, color, count, speed = 170, spreadFlat = false) {
  for (let i = 0; i < count; i++) {
    if (game.particles.length > 220) break;
    const a = spreadFlat
      ? (i % 2 === 0 ? game.rng.range(0.05, 0.75) : game.rng.range(Math.PI - 0.75, Math.PI - 0.05))
      : game.rng.range(0, Math.PI * 2);
    const sp = game.rng.range(speed * 0.4, speed);
    game.particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp + (spreadFlat ? 45 : 80),
      r: game.rng.range(3, 7.5),
      color,
      life: game.rng.range(0.32, 0.76),
      maxLife: 0.76,
      star: false
    });
  }
}

function spawnStars(game, x, y, count = 14) {
  const cols = ['#ffe866', '#ff6ba8', '#6ef7ff', '#ffffff', '#98ff7a'];
  for (let i = 0; i < count; i++) {
    if (game.particles.length > 220) break;
    const a = game.rng.range(0, Math.PI * 2);
    const sp = game.rng.range(90, 260);
    game.particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp + 110,
      r: game.rng.range(4.5, 8.5),
      color: cols[i % cols.length],
      life: game.rng.range(0.45, 0.92),
      maxLife: 0.92,
      star: true
    });
  }
}

function spawnRing(game, x, y, color, maxR = 76) {
  if (game.rings.length > 28) game.rings.shift();
  game.rings.push({ x, y, r: 10, maxR, color, life: 0.48, maxLife: 0.48 });
}

function spawnPopup(game, x, y, text, color = '#ffe866', scale = 1.0) {
  if (game.popups.length > 18) game.popups.shift();
  game.popups.push({ x, y, vy: 62, text, color, scale, life: 0.92, maxLife: 0.92 });
}

function finalizeRun(game) {
  const heightCoins = Math.floor(game.peakHeightM * 2);
  let totalCoins = heightCoins + game.coinsEarned;
  game.save.runsPlayed = (game.save.runsPlayed || 0) + 1;
  if (game.bestStreak > (game.save.bestStreak || 0)) game.save.bestStreak = game.bestStreak;

  if (game.mode === 'endless') {
    if (game.peakHeightM > (game.save.bestEndlessM || 0)) {
      game.save.bestEndlessM = game.peakHeightM;
      game.newBest = true;
    }
  } else if (game.mode === 'daily') {
    const prev = game.save.dailyBest[game.dailyKey] || 0;
    if (game.peakHeightM > prev) {
      game.save.dailyBest[game.dailyKey] = game.peakHeightM;
      game.newBest = true;
    }
  } else if (game.mode === 'challenge' && game.challenge && game.won) {
    const ch = game.challenge;
    let stars = 1;
    const spareBlocks = ch.maxBlocks > 0 ? (ch.maxBlocks - game.blocksDropped) : 0;
    if (game.hearts >= 2 || spareBlocks >= 1) stars = 2;
    const bonusOk =
      (ch.minPerf3 ? game.totalPerfects >= ch.minPerf3 : true) &&
      (ch.minBonds3 ? game.bondsFormed >= ch.minBonds3 : true);
    if (game.hearts >= 3 && bonusOk && (ch.maxBlocks === 0 || spareBlocks >= 1 || game.peakHeightM >= ch.targetHeight + 1.5)) {
      stars = 3;
    }
    game.starsEarned = stars;
    const prevStars = game.save.challengeStars[String(ch.id)] || 0;
    if (stars > prevStars) {
      const gained = stars - prevStars;
      game.save.challengeStars[String(ch.id)] = stars;
      totalCoins += gained * 25;
      game.newBest = true;
    }
    if (typeof portalHappy === 'function') portalHappy();
  }

  game.coinsEarned = Math.max(5, totalCoins);
  game.save.coins = (game.save.coins || 0) + game.coinsEarned;
  writeSave(game.save);
  setGameState(game, 'results');
}

function doubleResultCoins(game) {
  if (game.adDoubled || game.state !== 'results') return false;
  game.adDoubled = true;
  game.bonusCoins = game.coinsEarned;
  game.save.coins += game.bonusCoins;
  writeSave(game.save);
  if (typeof AUDIO !== 'undefined') AUDIO.play('coin');
  return true;
}

function stepHomeTick(game, dt = PHYS_DT) {
  game.homeTimer += dt;
  const world = game.world;
  world.windTarget = Math.sin(game.homeTimer * 0.7) * 32;
  stepPhysics(world, dt);

  const dr = game.dropper;
  const prevX = dr.x;
  dr.prevVx = dr.vx;
  dr.phase += dr.speed * dt;
  dr.x = Math.sin(dr.phase) * dr.amp;
  dr.vx = (dr.x - prevX) / dt;
  dr.tilt = clamp(dr.vx / 420, -0.28, 0.28);
  dr.blinkTimer -= dt;
  if (dr.blinkTimer <= 0) { dr.blinking = 0.14; dr.blinkTimer = 2.6; }
  if (dr.blinking > 0) dr.blinking = Math.max(0, dr.blinking - dt);

  const ax = (dr.vx - dr.prevVx) / dt;
  stepHeroRig(dr, dt, game.homeTimer > 9.0, ax, 0);

  for (let i = 0; i < game.sprinkles.length; i++) {
    const sp = game.sprinkles[i];
    sp.x += 18 * sp.speedScale * dt;
    sp.y -= 10 * sp.speedScale * dt;
    sp.rot += sp.vrot * dt;
    if (sp.x > 460) sp.x = -460;
    if (sp.y < -60) sp.y = 560;
  }
}

function stepGameTick(game, dt = PHYS_DT) {
  if (game.state === 'home') {
    stepHomeTick(game, dt);
    return;
  }
  if (game.state !== 'run' && game.state !== 'collapse' && game.state !== 'win_anim') return;

  if (game.toastTimer > 0) game.toastTimer = Math.max(0, game.toastTimer - dt);
  if (game.heartFlash > 0) game.heartFlash = Math.max(0, game.heartFlash - dt * 2.5);
  if (game.gelLockWave > 0) game.gelLockWave = Math.max(0, game.gelLockWave - dt * 1.4);

  // Micro-hitstop freezes physics briefly on juicy Perfects / Gel Lock / Heavy slams
  if (game.hitstop > 0) {
    game.hitstop = Math.max(0, game.hitstop - dt);
    if (game.cam.shake > 0) game.cam.shake = Math.max(0, game.cam.shake - dt * 18);
    return;
  }

  const world = game.world;
  const dr = game.dropper;
  const theme = getActiveTheme(game);

  // Deterministic wind gusts
  const effWindMax = game.mode === 'challenge'
    ? game.windMax
    : (game.peakHeightM < 22 ? 0 : clamp((game.peakHeightM - 20) * 4.2, 60, 230));

  if (effWindMax > 0 && game.state === 'run') {
    game.windTimer -= dt;
    if (game.windTimer <= 0) {
      if (Math.abs(world.windTarget) > 5) {
        world.windTarget = 0;
        game.windTimer = game.rng.range(2.2, 3.8);
      } else {
        game.windDir = game.rng.next() < 0.65 ? -game.windDir : game.windDir;
        world.windTarget = game.windDir * game.rng.range(effWindMax * 0.65, effWindMax);
        game.windTimer = game.rng.range(2.6, 4.4);
        if (typeof AUDIO !== 'undefined') AUDIO.play('wind');
      }
    }
  } else {
    world.windTarget = 0;
  }

  // Gentle balloon float sway while falling
  for (let i = 0; i < world.blocks.length; i++) {
    const b = world.blocks[i];
    if (b.falling && b.specialId === 'balloon') {
      const flutter = Math.sin(world.tick * 0.09 + b.id) * 14;
      for (let k = 0; k < b.n; k++) b.vx[k] += flutter * dt;
    }
  }

  // Step physics
  stepPhysics(world, dt);

  // Process physics events
  for (let i = 0; i < world.events.length; i++) {
    const ev = world.events[i];
    if (ev.type === 'skid') {
      spawnParticles(game, ev.x, ev.y, '#e3fbff', 3, 75, true);
    } else if (ev.type === 'bounce') {
      const b = ev.block;
      const col = theme.colors[b.colorIdx % theme.colors.length].base;
      spawnParticles(game, ev.x, ev.y + 4, col, 10, 175, true);
      spawnRing(game, ev.x, ev.y + 6, '#c8ff55', 70);
      if (typeof AUDIO !== 'undefined') AUDIO.play('boing');
    } else if (ev.type === 'land') {
      const b = ev.block;
      const col = getBlockPalette(theme, b.colorIdx, b.specialId).base;
      const isHeavy = b.specialId === 'heavy';
      // Juicy horizontal jelly splash crown on every landing!
      spawnParticles(game, ev.x, ev.y + 3, col, isHeavy ? 18 : 11, isHeavy ? 220 : 165, true);
      game.cam.shake = Math.min(11, game.cam.shake + Math.min(isHeavy ? 7.5 : 4.2, ev.speed / 150));
      if (isHeavy) game.hitstop = Math.max(game.hitstop, 0.024);
      if (typeof AUDIO !== 'undefined') AUDIO.play(isHeavy ? 'thud' : 'squelch', clamp(0.85 + (ev.speed / 800) * 0.3, 0.8, 1.25));

      const tol = Math.max(12, Math.min(25, ev.supportW * PERFECT_TOL_RATIO));
      if (!b.perfectAwarded && Math.abs(ev.offsetX) <= tol) {
        b.perfectAwarded = true;
        game.perfectStreak++;
        game.totalPerfects++;
        if (game.perfectStreak > game.bestStreak) game.bestStreak = game.perfectStreak;
        const coinBonus = 5 + Math.min(10, game.perfectStreak * 2);
        game.coinsEarned += coinBonus;
        dr.happyTimer = 0.65;
        dr.rig.sqV += 2.0;
        game.hitstop = Math.max(game.hitstop, 0.022);
        spawnRing(game, b.cx, b.minY + 12, '#ffe866', 96);
        spawnRing(game, b.cx, b.minY + 12, '#ffffff', 64);
        spawnStars(game, b.cx, b.cy, 12);
        spawnPopup(game, b.cx, b.maxY + 20, game.perfectStreak >= 2 ? `★×${game.perfectStreak} +${coinBonus}` : `★ +${coinBonus}`, '#ffe866', 1.18);
        if (typeof AUDIO !== 'undefined') AUDIO.play('perfect', game.perfectStreak);

        if (game.perfectStreak > 0 && game.perfectStreak % 3 === 0) {
          game.gelLocks++;
          world.gelLockTimer = 5.8;
          world.gelLockDrops = 2;
          world.trunk.omega *= 0.2;
          game.gelLockWave = 1.0;
          game.hitstop = 0.036;
          dr.happyTimer = 1.1;
          dr.rig.sqV += 2.8;
          spawnRing(game, b.cx, b.cy, '#6ef7ff', 158);
          spawnStars(game, b.cx, b.cy, 22);
          spawnPopup(game, b.cx, b.maxY + 48, '✦ GEL LOCK!', '#7cf8ff', 1.35);
          if (typeof AUDIO !== 'undefined') AUDIO.play('gellock');
        }
      } else {
        game.perfectStreak = 0;
      }
    } else if (ev.type === 'bond') {
      game.bondsFormed++;
      game.coinsEarned += 2;
      spawnParticles(game, ev.x, ev.y, ev.sticky ? '#ffe066' : '#ffffff', 8, 105);
      if (typeof AUDIO !== 'undefined') AUDIO.play('bond');
    } else if (ev.type === 'fell') {
      if (game.state === 'run') {
        game.perfectStreak = 0;
        if (!ev.wasSettled) {
          game.hearts = Math.max(0, game.hearts - 1);
          game.heartFlash = 1.0;
          dr.rig.hurtTimer = 0.65;
          dr.rig.sqV -= 2.4;
          game.cam.shake = 10;
          if (typeof AUDIO !== 'undefined') AUDIO.play('hurt');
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

  // Update height from settled blocks
  const settledTop = getTowerTop(world, true);
  const liveTop = getTowerTop(world, false);
  const settledCount = getTotalSettledCount(world);
  game.blocksStacked = settledCount;
  if (settledCount > game.peakSettledCount) game.peakSettledCount = settledCount;

  const displayTopY = Math.max(settledTop.y, liveTop.y);
  game.heightM = +(displayTopY / PX_PER_METER).toFixed(1);
  if (settledTop.y > game.peakHeightPx) {
    game.peakHeightPx = settledTop.y;
    game.peakHeightM = +(settledTop.y / PX_PER_METER).toFixed(1);

    // Live celebration when passing personal Best flag mid-run!
    const prevBest = game.mode === 'endless' ? (game.save.bestEndlessM || 0)
      : game.mode === 'daily' ? (game.save.dailyBest[game.dailyKey] || 0) : 0;
    if (!game.passedBestLive && prevBest >= 5 && game.peakHeightM > prevBest) {
      game.passedBestLive = true;
      dr.happyTimer = 1.2;
      dr.rig.sqV += 2.2;
      spawnStars(game, 0, settledTop.y + 30, 26);
      spawnPopup(game, 0, settledTop.y + 52, '🏆 NEW BEST!', '#ffe866', 1.38);
      if (typeof AUDIO !== 'undefined') AUDIO.play('milestone');
    }
    // Live milestone cheer every 15m (15m, 30m, 45m, 60m...)
    if (game.peakHeightM >= game.nextMilestoneM) {
      spawnStars(game, 0, settledTop.y + 20, 16);
      spawnPopup(game, 0, settledTop.y + 38, `✨ ${game.nextMilestoneM}m!`, '#9efaff', 1.2);
      if (typeof AUDIO !== 'undefined') AUDIO.play('milestone');
      game.nextMilestoneM += 15;
    }
  }

  // Check Challenge WIN condition
  if (game.state === 'run' && game.mode === 'challenge' && game.challenge && game.peakHeightM >= game.challenge.targetHeight) {
    game.won = true;
    game.collapseTimer = 0;
    setGameState(game, 'win_anim');
    spawnStars(game, 0, displayTopY + 30, 38);
    if (typeof AUDIO !== 'undefined') AUDIO.play('win');
  }

  // Check Challenge out-of-blocks condition
  if (game.state === 'run' && game.maxBlocks > 0 && game.blocksDropped >= game.maxBlocks) {
    const anyFalling = world.blocks.some(b => b.falling || (!b.settled && b.age < 1.6));
    if (!anyFalling && game.peakHeightM < (game.challenge ? game.challenge.targetHeight : 999)) {
      beginCollapse(game, 'blocks');
    }
  }

  // Active-stack topple check
  if (game.state === 'run' && game.peakSettledCount >= 4 && game.peakHeightPx > 140 && settledTop.y < game.peakHeightPx * 0.65) {
    beginCollapse(game, 'topple');
  }

  // Update dropper
  if (game.state === 'run') {
    if (dr.cooldown > 0) dr.cooldown = Math.max(0, dr.cooldown - dt);
    if (dr.happyTimer > 0) dr.happyTimer = Math.max(0, dr.happyTimer - dt);
    game.hintPulse += dt * 4.5;

    // Spring-damper recoil hop on dropper
    const prevRecVy = dr.recoilVy;
    dr.recoilVy += (-140 * dr.recoilY - 14 * dr.recoilVy) * dt;
    dr.recoilY += dr.recoilVy * dt;

    if (!dr.holding && dr.cooldown <= 0 && (game.maxBlocks === 0 || game.blocksDropped < game.maxBlocks)) {
      const waitBlk = getBlockById(world, dr.waitingBlockId);
      if (!waitBlk || waitBlk.landed || waitBlk.age > 1.35) {
        dr.holding = dr.next;
        dr.next = generateNextBlockSpec(game, game.blocksDropped + 2);
        dr.waitingBlockId = -1;
        dr.rig.sqV -= 1.2; // soft catch squash when gripping the next block!
      }
    }

    dr.lookY = lerp(dr.lookY, dr.holding ? 0 : 1, Math.min(1, dt * 8));

    const hM = game.peakHeightM;
    const spdMult = game.challenge ? game.challenge.speedMult : 1.0;
    dr.speed = clamp((1.38 + hM * 0.021) * spdMult, 1.25, 3.25);
    dr.amp = clamp(125 + hM * 1.35, 125, 215);

    const prevX = dr.x;
    dr.prevVx = dr.vx;
    dr.phase += dr.speed * dt;
    dr.x = world.platformX + Math.sin(dr.phase) * dr.amp;
    dr.vx = (dr.x - prevX) / dt;
    dr.tilt = clamp(dr.vx / 420, -0.35, 0.35);

    const desiredDropY = Math.max(DROP_CLEARANCE, displayTopY + DROP_CLEARANCE);
    dr.y += (desiredDropY - dr.y) * Math.min(1, dt * 6.0);

    // Step Project Gel damped spring rig!
    stepHeroRig(dr, dt, false, (dr.vx - dr.prevVx) / dt, (dr.recoilVy - prevRecVy) / dt);

    // Expressive worry + subtle tension wobble cue when tower leans hard
    const leanRatio = clamp(Math.abs(world.trunk.angle) / 0.25, 0, 1);
    dr.worry = lerp(dr.worry, leanRatio, dt * 6);
    if (leanRatio > 0.55 && Math.abs(world.trunk.omega) > 0.22 && (world.tick % 90 === 0)) {
      if (typeof AUDIO !== 'undefined') AUDIO.play('wobble');
    }

    dr.blinkTimer -= dt;
    if (dr.blinkTimer <= 0) {
      dr.blinking = 0.14;
      dr.blinkTimer = 2.4 + (world.tick % 17) * 0.14;
    }
    if (dr.blinking > 0) dr.blinking = Math.max(0, dr.blinking - dt);

    game.cam.targetX = world.platformX * 0.4;
    game.cam.targetY = Math.max(150, displayTopY + 46);
    game.cam.targetZoom = clamp(1.0 - (displayTopY / 2400) * 0.28, 0.72, 1.0);
  } else if (game.state === 'collapse' || game.state === 'win_anim') {
    stepHeroRig(dr, dt, false, 0, 0);
    game.collapseTimer += dt;
    const spanY = Math.max(360, game.peakHeightPx + 220);
    game.cam.targetX = world.platformX * 0.3 + 95;
    game.cam.targetY = Math.max(140, game.peakHeightPx * 0.46 + 40);
    game.cam.targetZoom = clamp(470 / spanY, 0.10, 0.92);

    if (game.collapseTimer >= (game.state === 'win_anim' ? 1.35 : 1.50)) {
      const canRevive = game.state === 'collapse' && !game.adRevived && game.lastSafeSnap &&
        game.failReason !== 'blocks' && typeof portalAds === 'function' && portalAds();
      if (canRevive) {
        setGameState(game, 'revive');
      } else {
        finalizeRun(game);
      }
    }
  }

  // Smooth camera interpolation
  const camLerp = Math.min(1, dt * (game.state === 'run' ? 5.5 : 3.2));
  game.cam.x = lerp(game.cam.x, game.cam.targetX, camLerp);
  game.cam.y = lerp(game.cam.y, game.cam.targetY, camLerp);
  game.cam.zoom = lerp(game.cam.zoom, game.cam.targetZoom, camLerp);
  if (game.cam.shake > 0) game.cam.shake = Math.max(0, game.cam.shake - dt * 28);

  // Update wind sprinkles around camera viewport
  const windVis = world.windTarget * 0.55 + world.windForce * 0.45;
  const camMinY = game.cam.y - 380;
  const camMaxY = game.cam.y + 420;
  for (let i = 0; i < game.sprinkles.length; i++) {
    const sp = game.sprinkles[i];
    sp.x += windVis * 2.1 * sp.speedScale * dt;
    sp.y -= (24 + Math.abs(windVis) * 0.15) * sp.speedScale * dt;
    sp.rot += (sp.vrot + windVis * 0.03) * dt;
    if (sp.x > 520) sp.x = -520;
    else if (sp.x < -520) sp.x = 520;
    if (sp.y < camMinY) sp.y = camMaxY;
    else if (sp.y > camMaxY) sp.y = camMinY;
  }

  // Step particles, rings, popups
  for (let i = game.particles.length - 1; i >= 0; i--) {
    const p = game.particles[i];
    p.life -= dt;
    if (p.life <= 0) { game.particles.splice(i, 1); continue; }
    p.vy -= (p.star ? 380 : 540) * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  for (let i = game.rings.length - 1; i >= 0; i--) {
    const r = game.rings[i];
    r.life -= dt;
    if (r.life <= 0) { game.rings.splice(i, 1); continue; }
    r.r = lerp(r.maxR, 10, r.life / r.maxLife);
  }
  for (let i = game.popups.length - 1; i >= 0; i--) {
    const pop = game.popups[i];
    pop.life -= dt;
    if (pop.life <= 0) { game.popups.splice(i, 1); continue; }
    pop.y += pop.vy * dt;
    pop.vy *= 0.96;
  }
}

function beginCollapse(game, reason) {
  if (game.state === 'collapse' || game.state === 'results' || game.state === 'revive' || game.state === 'win_anim') return;
  game.failReason = reason;
  game.collapseTimer = 0;
  game.cam.shake = 16;
  game.dropper.worry = 1.0;
  setGameState(game, 'collapse');
  if (typeof AUDIO !== 'undefined') AUDIO.play('splat');

  const theme = getActiveTheme(game);
  if (reason === 'topple') {
    const dir = Math.sign(game.world.trunk.angle) || 1;
    // Unfreeze top 7 trunk blocks so tall collapses buckle dramatically instead of tipping rigidly!
    shatterTrunkForCollapse(game.world, dir);
    if (game.world.trunk.blocks.length > 0 && !game.world.trunk.collapsed) {
      game.world.trunk.collapsed = true;
      game.world.trunk.collapseDir = dir;
    }
    for (const b of game.world.blocks) {
      const hScale = clamp(b.cy / 240, 0.3, 1.8);
      for (let i = 0; i < b.n; i++) {
        b.vx[i] += dir * 120 * hScale;
        b.vy[i] += 35;
      }
      const c = theme.colors[b.colorIdx % theme.colors.length].base;
      spawnParticles(game, b.cx, b.cy, c, 5, 210);
    }
  }
}
