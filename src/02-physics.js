// ============================================================
// 2D Soft-Body PBD Physics + Swaying Frozen Trunk (Fixed 120 Hz)
// ============================================================
// Every active block is a closed ring of N point masses with:
//   1. Exact 2D polar-decomposition shape matching (cannot invert)
//   2. Exact signed-area preservation (compressing vertically bulges horizontally)
//   3. Perimeter edge-length smoothing
//   4. Bottom-to-top convex vertex-vs-edge contact resolution + Coulomb friction
//   5. Elastic same-color / sticky gel bonds (rendered as glossy jelly bridges)
// Blocks deeper than MAX_SOFT_BLOCKS freeze into a single swaying Trunk pivoted
// at (platformX, 0) via a damped torsional spring, keeping cost O(1) at any height.

const PBD_ITERS = 6;
const GRAVITY = -980;
const BOND_TEAR_MULT = 2.6;

function createPhysicsWorld() {
  return {
    tick: 0,
    nextId: 1,
    blocks: [],          // active soft-body blocks
    trunk: {
      blocks: [],        // frozen blocks stored in trunk-local coords around (0, 0)
      angle: 0,
      omega: 0,
      cos: 1,
      sin: 0,
      mass: 0,
      comLocalX: 0,
      comLocalY: 0,
      inertia: 180000,
      collapsed: false,
      collapseDir: 0
    },
    bonds: [],           // active elastic gel bonds between soft blocks (or soft-to-trunk)
    platformX: 0,
    platformVx: 0,
    platformAmp: 0,
    platformFreq: 0,
    windForce: 0,
    windTarget: 0,
    gelLockTimer: 0,
    gelLockDrops: 0,
    events: [],          // per-step events consumed by game/render/audio
    // Scratch buffers (zero per-frame allocation in hot loops)
    _order: [],
    _gradX: new Float64Array(16),
    _gradY: new Float64Array(16),
    _platVerts: new Float64Array(8)
  };
}

function createSoftBlock(world, opts) {
  const shape = SHAPES[opts.shape || 'cube'];
  const mat = SPECIALS[opts.special || 'normal'];
  const rotSteps = opts.rotSteps || 0;
  const rest = rotateRing(shape.ring, rotSteps);
  const n = rest.length >> 1;

  const px = new Float64Array(n);
  const py = new Float64Array(n);
  const ox = new Float64Array(n);
  const oy = new Float64Array(n);
  const vx = new Float64Array(n);
  const vy = new Float64Array(n);
  const edgeLen = new Float64Array(n);

  const initTilt = opts.tilt || 0;
  const ct = Math.cos(initTilt), st = Math.sin(initTilt);
  let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;

  for (let i = 0; i < n; i++) {
    const rx = rest[i * 2], ry = rest[i * 2 + 1];
    const wx = opts.x + rx * ct - ry * st;
    const wy = opts.y + rx * st + ry * ct;
    px[i] = ox[i] = wx;
    py[i] = oy[i] = wy;
    vx[i] = opts.vx || 0;
    vy[i] = opts.vy || 0;
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wy < minY) minY = wy;
    if (wy > maxY) maxY = wy;
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    edgeLen[i] = Math.hypot(rest[j * 2] - rest[i * 2], rest[j * 2 + 1] - rest[i * 2 + 1]);
  }

  const areaRest = Math.abs(polyArea(rest, n));
  const blk = {
    id: world.nextId++,
    shapeId: shape.id,
    specialId: mat.id,
    colorIdx: opts.colorIdx || 0,
    rotSteps,
    n,
    rest,
    edgeLen,
    areaRest,
    px, py, ox, oy, vx, vy,
    cx: opts.x, cy: opts.y,
    angle: initTilt,
    cos: ct, sin: st,
    minX, maxX, minY, maxY,
    restW: maxX - minX,
    restH: maxY - minY,
    mass: mat.mass,
    invMass: 1 / mat.mass,
    stiff: mat.stiff,
    areaStiff: mat.areaStiff,
    edgeStiff: mat.edgeStiff,
    deformDamp: mat.deformDamp,
    friction: mat.friction,
    bounce: mat.bounce,
    gravScale: mat.gravScale,
    swayBoost: mat.swayBoost,
    // State flags
    falling: true,
    landed: false,
    settled: false,
    settleTimer: 0,
    age: 0,
    supported: false,
    supportId: -1,        // -1 none, 0 platform, >0 block id
    supportX: 0,
    supportW: PLAT_HALF * 2,
    bouncesLeft: mat.id === 'bouncy' ? 2 : 0,
    perfectAwarded: false,
    gelLocked: false,
    squashPeak: 0,
    squashFlash: 0,
    bondedIds: []         // ids of blocks currently gel-bonded to this block
  };
  world.blocks.push(blk);
  return blk;
}

function updateBlockDerived(b) {
  const n = b.n, px = b.px, py = b.py, rest = b.rest;
  let cx = 0, cy = 0;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = px[i], y = py[i];
    cx += x; cy += y;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  cx /= n; cy /= n;
  b.cx = cx; b.cy = cy;
  b.minX = minX; b.maxX = maxX; b.minY = minY; b.maxY = maxY;

  let ac = 0, as = 0;
  for (let i = 0; i < n; i++) {
    const qx = px[i] - cx, qy = py[i] - cy;
    const rx = rest[i * 2], ry = rest[i * 2 + 1];
    ac += qx * rx + qy * ry;
    as += qy * rx - qx * ry;
  }
  const len = Math.hypot(ac, as);
  if (len > 1e-6) {
    b.cos = ac / len;
    b.sin = as / len;
    b.angle = Math.atan2(b.sin, b.cos);
  }
}

function updateTrunkWorldVerts(world) {
  const tr = world.trunk;
  tr.cos = Math.cos(tr.angle);
  tr.sin = Math.sin(tr.angle);
  const px0 = world.platformX;
  const c = tr.cos, s = tr.sin;
  const list = tr.blocks;
  // Update world vertices for top 4 blocks (collisions) + AABBs for all blocks (rendering)
  for (let k = 0; k < list.length; k++) {
    const tb = list[k];
    const n = tb.n, lx = tb.lx, ly = tb.ly, wx = tb.wx, wy = tb.wy;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) {
      const x = px0 + lx[i] * c - ly[i] * s;
      const y = lx[i] * s + ly[i] * c;
      wx[i] = x; wy[i] = y;
      cx += x; cy += y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    tb.cx = cx / n; tb.cy = cy / n;
    tb.minX = minX; tb.maxX = maxX; tb.minY = minY; tb.maxY = maxY;
  }
}

// Zero-allocation 2D Convex SAT: finds minimum separation axis pointing from B -> A.
// Returns true if polygons overlap, writing unit normal (nx, ny) (from B to A) and pen.
const _sat = { nx: 0, ny: 1, pen: 0 };

function testSatAxes(ax, ay, an, bx, by, bn, flip, best) {
  for (let i = 0; i < an; i++) {
    const j = (i + 1) % an;
    const ex = ax[j] - ax[i];
    const ey = ay[j] - ay[i];
    const len = Math.hypot(ex, ey);
    if (len < 1e-6) continue;
    let nx = ey / len;
    let ny = -ex / len;

    let minA = Infinity, maxA = -Infinity;
    for (let k = 0; k < an; k++) {
      const p = ax[k] * nx + ay[k] * ny;
      if (p < minA) minA = p;
      if (p > maxA) maxA = p;
    }
    let minB = Infinity, maxB = -Infinity;
    for (let k = 0; k < bn; k++) {
      const p = bx[k] * nx + by[k] * ny;
      if (p < minB) minB = p;
      if (p > maxB) maxB = p;
    }
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= 0) return false; // Separating axis found!
    if (overlap < best.pen) {
      best.pen = overlap;
      // Ensure normal points from original B's center toward original A's center
      const midA = (minA + maxA) * 0.5;
      const midB = (minB + maxB) * 0.5;
      if (flip ? (midB < midA) : (midA < midB)) { nx = -nx; ny = -ny; }
      best.nx = nx;
      best.ny = ny;
    }
  }
  return true;
}

function computeSatNormal(ax, ay, an, bx, by, bn, out) {
  out.pen = Infinity;
  if (!testSatAxes(ax, ay, an, bx, by, bn, false, out)) return false;
  if (!testSatAxes(bx, by, bn, ax, ay, an, true, out)) return false;
  return out.pen < Infinity;
}

// Resolve a front-facing vertex (ax, ay) against facing edges of polygon B
// whose outward normals align with (dirNx, dirNy). Immune to soft-body concavity!
function resolveVertexVsFacingEdges(
  ax, ay, aOx, aOy, wA,
  bx, by, bOx, bOy, bn, wB,
  mu, dirNx, dirNy,
  out
) {
  let bestPen = 0;
  let bestEdge = -1;
  let bestNx = 0, bestNy = 0, bestEx = 0, bestEy = 0, bestT = 0;

  for (let i = 0; i < bn; i++) {
    const j = (i + 1) % bn;
    const dx = bx[j] - bx[i];
    const dy = by[j] - by[i];
    const elen = Math.hypot(dx, dy);
    if (elen < 1e-6) continue;
    const ex = dx / elen;
    const ey = dy / elen;
    const nx = ey;
    const ny = -ex;
    // Only test edges on the contacting face aligned with the SAT normal
    if (nx * dirNx + ny * dirNy <= 0.35) continue;

    // Check longitudinal span along this edge
    const proj = (ax - bx[i]) * ex + (ay - by[i]) * ey;
    if (proj < -1.5 || proj > elen + 1.5) continue;

    // Signed distance along outward normal (negative = penetrating inside B)
    const d = (ax - bx[i]) * nx + (ay - by[i]) * ny;
    if (d >= 0) continue;
    const pen = -d;
    if (pen > 30) continue; // Behind the block, not touching this face

    if (pen > bestPen) {
      bestPen = pen;
      bestEdge = i;
      bestNx = nx;
      bestNy = ny;
      bestEx = ex;
      bestEy = ey;
      bestT = clamp(proj / elen, 0, 1);
    }
  }
  if (bestEdge < 0) return 0;

  const i0 = bestEdge;
  const i1 = (bestEdge + 1) % bn;
  const t0 = 1 - bestT;
  const t1 = bestT;

  const denom = wA + wB * (t0 * t0 + t1 * t1);
  if (denom < 1e-9) return 0;

  const corr = (bestPen * 0.72) / denom;
  const dAx = bestNx * corr * wA;
  const dAy = bestNy * corr * wA;
  const dB0x = -bestNx * corr * wB * t0;
  const dB0y = -bestNy * corr * wB * t0;
  const dB1x = -bestNx * corr * wB * t1;
  const dB1y = -bestNy * corr * wB * t1;

  // Coulomb tangential friction based on displacement during this substep
  const rdx = (ax + dAx - aOx) - (t0 * (bx[i0] + dB0x - bOx[i0]) + t1 * (bx[i1] + dB1x - bOx[i1]));
  const rdy = (ay + dAy - aOy) - (t0 * (by[i0] + dB0y - bOy[i0]) + t1 * (by[i1] + dB1y - bOy[i1]));
  const slide = rdx * bestEx + rdy * bestEy;
  const maxF = mu * bestPen * 2.2;
  const fMag = clamp(slide, -maxF, maxF);
  const fCorr = (fMag * 0.92) / denom;

  out.dAx = dAx - bestEx * fCorr * wA;
  out.dAy = dAy - bestEy * fCorr * wA;
  out.dB0x = dB0x + bestEx * fCorr * wB * t0;
  out.dB0y = dB0y + bestEy * fCorr * wB * t0;
  out.dB1x = dB1x + bestEx * fCorr * wB * t1;
  out.dB1y = dB1y + bestEy * fCorr * wB * t1;
  out.i0 = i0;
  out.i1 = i1;
  out.nx = bestNx;
  out.ny = bestNy;
  out.pen = bestPen;
  return bestPen;
}

const _hit = { dAx: 0, dAy: 0, dB0x: 0, dB0y: 0, dB1x: 0, dB1y: 0, i0: 0, i1: 0, nx: 0, ny: 0, pen: 0 };

function createGelBondsBetween(world, a, b, isTrunkB) {
  if (a.bondedIds.includes(b.id)) return;
  const sameColor = a.colorIdx === b.colorIdx;
  const isSticky = a.specialId === 'sticky' || b.specialId === 'sticky';
  if (!sameColor && !isSticky) return;

  const bx = isTrunkB ? b.wx : b.px;
  const by = isTrunkB ? b.wy : b.py;
  const pairs = [];
  for (let i = 0; i < a.n; i++) {
    for (let j = 0; j < b.n; j++) {
      const d = Math.hypot(a.px[i] - bx[j], a.py[i] - by[j]);
      if (d < 34) {
        pairs.push({ i, j, d });
      }
    }
  }
  if (pairs.length === 0) return;
  pairs.sort((u, v) => u.d - v.d);

  const usedA = new Set(), usedB = new Set();
  let added = 0;
  for (let k = 0; k < pairs.length && added < 2; k++) {
    const p = pairs[k];
    if (usedA.has(p.i) || usedB.has(p.j)) continue;
    usedA.add(p.i);
    usedB.add(p.j);
    world.bonds.push({
      aId: a.id,
      bId: b.id,
      bIsTrunk: !!isTrunkB,
      ai: p.i,
      bi: p.j,
      restLen: Math.max(4, Math.min(18, p.d)),
      stiff: isSticky ? 0.34 : 0.24,
      colorIdx: isSticky ? (a.specialId === 'sticky' ? a.colorIdx : b.colorIdx) : a.colorIdx,
      sticky: isSticky
    });
    added++;
  }
  if (added > 0) {
    a.bondedIds.push(b.id);
    if (!isTrunkB && b.bondedIds) b.bondedIds.push(a.id);
    world.events.push({
      type: 'bond',
      x: (a.cx + b.cx) * 0.5,
      y: (a.cy + b.cy) * 0.5,
      colorIdx: a.colorIdx,
      sticky: isSticky
    });
  }
}

function solveBlockPair(world, a, b, iter, isLastIter) {
  if (a.maxX < b.minX - 2 || a.minX > b.maxX + 2 || a.maxY < b.minY - 2 || a.minY > b.maxY + 2) {
    return;
  }
  if (!computeSatNormal(a.px, a.py, a.n, b.px, b.py, b.n, _sat)) return;
  const satNx = _sat.nx, satNy = _sat.ny;

  const mu = Math.min(a.friction, b.friction);
  let wA = a.invMass;
  let wB = b.invMass;
  if (a.cy > b.cy + 8 && b.supported) {
    wB *= 0.35;
  } else if (b.cy > a.cy + 8 && a.supported) {
    wA *= 0.35;
  }

  let anyHit = false;
  let topContactA = false;
  let topContactB = false;

  // Front-facing vertices of A vs facing edges of B (along B -> A normal)
  for (let i = 0; i < a.n; i++) {
    if ((a.px[i] - a.cx) * (-satNx) + (a.py[i] - a.cy) * (-satNy) < -4) continue;
    if (a.px[i] < b.minX - 2 || a.px[i] > b.maxX + 2 || a.py[i] < b.minY - 2 || a.py[i] > b.maxY + 2) continue;
    const pen = resolveVertexVsFacingEdges(
      a.px[i], a.py[i], a.ox[i], a.oy[i], wA,
      b.px, b.py, b.ox, b.oy, b.n, wB,
      mu, satNx, satNy, _hit
    );
    if (pen > 0) {
      anyHit = true;
      a.px[i] += _hit.dAx;
      a.py[i] += _hit.dAy;
      b.px[_hit.i0] += _hit.dB0x;
      b.py[_hit.i0] += _hit.dB0y;
      b.px[_hit.i1] += _hit.dB1x;
      b.py[_hit.i1] += _hit.dB1y;
      if (_hit.ny > 0.45) topContactA = true;
    }
  }

  // Front-facing vertices of B vs facing edges of A (along A -> B normal = -satN)
  for (let i = 0; i < b.n; i++) {
    if ((b.px[i] - b.cx) * satNx + (b.py[i] - b.cy) * satNy < -4) continue;
    if (b.px[i] < a.minX - 2 || b.px[i] > a.maxX + 2 || b.py[i] < a.minY - 2 || b.py[i] > a.maxY + 2) continue;
    const pen = resolveVertexVsFacingEdges(
      b.px[i], b.py[i], b.ox[i], b.oy[i], wB,
      a.px, a.py, a.ox, a.oy, a.n, wA,
      mu, -satNx, -satNy, _hit
    );
    if (pen > 0) {
      anyHit = true;
      b.px[i] += _hit.dAx;
      b.py[i] += _hit.dAy;
      a.px[_hit.i0] += _hit.dB0x;
      a.py[_hit.i0] += _hit.dB0y;
      a.px[_hit.i1] += _hit.dB1x;
      a.py[_hit.i1] += _hit.dB1y;
      if (_hit.ny > 0.45) topContactB = true;
      if (_hit.ny < -0.45) topContactA = true;
    }
  }

  if (anyHit) {
    if (topContactA && a.cy > b.cy) {
      a.supported = true;
      if (a.falling || a.supportId <= 0) {
        a.supportId = b.id;
        a.supportX = b.cx;
        a.supportW = Math.max(44, b.maxX - b.minX);
      }
    }
    if (topContactB && b.cy > a.cy) {
      b.supported = true;
      if (b.falling || b.supportId <= 0) {
        b.supportId = a.id;
        b.supportX = a.cx;
        b.supportW = Math.max(44, a.maxX - a.minX);
      }
    }
    if (isLastIter && (!a.falling || a.supported) && (!b.falling || b.supported)) {
      createGelBondsBetween(world, a, b, false);
    }
  }
}

function solveBlockVsStaticPoly(world, a, sx, sy, sOx, sOy, sn, sFriction, supportId, supportX, supportW, trunkBlock, isLastIter) {
  let sMinX = Infinity, sMaxX = -Infinity, sMinY = Infinity, sMaxY = -Infinity;
  let scx = 0, scy = 0;
  for (let i = 0; i < sn; i++) {
    scx += sx[i]; scy += sy[i];
    if (sx[i] < sMinX) sMinX = sx[i];
    if (sx[i] > sMaxX) sMaxX = sx[i];
    if (sy[i] < sMinY) sMinY = sy[i];
    if (sy[i] > sMaxY) sMaxY = sy[i];
  }
  scx /= sn; scy /= sn;
  if (a.maxX < sMinX - 2 || a.minX > sMaxX + 2 || a.maxY < sMinY - 2 || a.minY > sMaxY + 2) {
    return false;
  }
  if (!computeSatNormal(a.px, a.py, a.n, sx, sy, sn, _sat)) return false;
  const satNx = _sat.nx, satNy = _sat.ny;

  const mu = Math.min(a.friction, sFriction);
  let anyHit = false;
  let topHit = false;

  // Front-facing vertices of active block vs facing edges of static polygon
  for (let i = 0; i < a.n; i++) {
    if ((a.px[i] - a.cx) * (-satNx) + (a.py[i] - a.cy) * (-satNy) < -4) continue;
    if (a.px[i] < sMinX - 2 || a.px[i] > sMaxX + 2 || a.py[i] < sMinY - 2 || a.py[i] > sMaxY + 2) continue;
    const pen = resolveVertexVsFacingEdges(
      a.px[i], a.py[i], a.ox[i], a.oy[i], a.invMass,
      sx, sy, sOx, sOy, sn, 0,
      mu, satNx, satNy, _hit
    );
    if (pen > 0) {
      anyHit = true;
      a.px[i] += _hit.dAx;
      a.py[i] += _hit.dAy;
      if (_hit.ny > 0.45) topHit = true;
    }
  }

  // Front-facing vertices of static polygon vs facing edges of active block
  for (let i = 0; i < sn; i++) {
    if ((sx[i] - scx) * satNx + (sy[i] - scy) * satNy < -4) continue;
    if (sx[i] < a.minX - 2 || sx[i] > a.maxX + 2 || sy[i] < a.minY - 2 || sy[i] > a.maxY + 2) continue;
    const pen = resolveVertexVsFacingEdges(
      sx[i], sy[i], sOx[i], sOy[i], 0,
      a.px, a.py, a.ox, a.oy, a.n, a.invMass,
      mu, -satNx, -satNy, _hit
    );
    if (pen > 0) {
      anyHit = true;
      a.px[_hit.i0] += _hit.dB0x;
      a.py[_hit.i0] += _hit.dB0y;
      a.px[_hit.i1] += _hit.dB1x;
      a.py[_hit.i1] += _hit.dB1y;
      if (_hit.ny < -0.45) topHit = true;
    }
  }

  if (anyHit && topHit) {
    a.supported = true;
    if (a.falling || a.supportId < 0) {
      a.supportId = supportId;
      a.supportX = supportX;
      a.supportW = supportW;
    }
  }
  if (anyHit && isLastIter && trunkBlock) {
    createGelBondsBetween(world, a, trunkBlock, true);
  }
  return anyHit;
}

function freezeLowestBlockIntoTrunk(world) {
  // Freeze lowest well-settled block when active settled count exceeds MAX_SOFT_BLOCKS
  let settledCount = 0;
  let lowestIdx = -1;
  let lowestY = Infinity;
  for (let i = 0; i < world.blocks.length; i++) {
    const b = world.blocks[i];
    if (b.settled && b.cy > 0) {
      settledCount++;
      if (b.cy < lowestY) {
        lowestY = b.cy;
        lowestIdx = i;
      }
    }
  }
  if (settledCount <= MAX_SOFT_BLOCKS || lowestIdx < 0) return;

  const b = world.blocks[lowestIdx];
  const tr = world.trunk;
  const c = tr.cos, s = tr.sin;
  const px0 = world.platformX;
  const n = b.n;
  const lx = new Float64Array(n);
  const ly = new Float64Array(n);
  const wx = new Float64Array(n);
  const wy = new Float64Array(n);
  const oWx = new Float64Array(n);
  const oWy = new Float64Array(n);

  let lcx = 0, lcy = 0;
  for (let i = 0; i < n; i++) {
    const dx = b.px[i] - px0;
    const dy = b.py[i];
    // Inverse-rotate world coords into trunk-local frame
    lx[i] = dx * c + dy * s;
    ly[i] = -dx * s + dy * c;
    wx[i] = oWx[i] = b.px[i];
    wy[i] = oWy[i] = b.py[i];
    lcx += lx[i]; lcy += ly[i];
  }
  lcx /= n; lcy /= n;

  const tb = {
    id: b.id,
    shapeId: b.shapeId,
    specialId: b.specialId,
    colorIdx: b.colorIdx,
    rotSteps: b.rotSteps,
    n,
    lx, ly, wx, wy, oWx, oWy,
    lcx, lcy,
    cx: b.cx, cy: b.cy,
    minX: b.minX, maxX: b.maxX, minY: b.minY, maxY: b.maxY,
    mass: b.mass,
    friction: b.friction,
    swayBoost: b.swayBoost,
    bondedIds: b.bondedIds.slice()
  };

  tr.blocks.push(tb);
  world.blocks.splice(lowestIdx, 1);

  // Convert any existing gel bonds referencing b.id so they attach to trunk block (or drop internal trunk-trunk bonds)
  for (let i = world.bonds.length - 1; i >= 0; i--) {
    const bond = world.bonds[i];
    if (bond.aId === b.id && bond.bIsTrunk) {
      world.bonds.splice(i, 1);
    } else if (bond.aId === b.id) {
      // Swap so aId is always the soft block and bId is the trunk block
      bond.aId = bond.bId;
      bond.bId = b.id;
      const tmp = bond.ai; bond.ai = bond.bi; bond.bi = tmp;
      bond.bIsTrunk = true;
    } else if (bond.bId === b.id) {
      bond.bIsTrunk = true;
    }
  }

  recomputeTrunkMassProps(world);
}

function recomputeTrunkMassProps(world) {
  const tr = world.trunk;
  let m = 0, mx = 0, my = 0, I = 140000;
  for (let i = 0; i < tr.blocks.length; i++) {
    const tb = tr.blocks[i];
    m += tb.mass;
    mx += tb.mass * tb.lcx;
    my += tb.mass * tb.lcy;
    I += tb.mass * (tb.lcx * tb.lcx + tb.lcy * tb.lcy + 1400);
  }
  tr.mass = m;
  tr.comLocalX = m > 0 ? mx / m : 0;
  tr.comLocalY = m > 0 ? my / m : 0;
  tr.inertia = Math.max(140000, I);
}

function getBlockById(world, id) {
  for (let i = 0; i < world.blocks.length; i++) {
    if (world.blocks[i].id === id) return world.blocks[i];
  }
  return null;
}

function getTrunkBlockById(world, id) {
  const list = world.trunk.blocks;
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i].id === id) return list[i];
  }
  return null;
}

// Compute tower peak Y (world px) and top block; settledOnly avoids counting flying/tumbling drops
function getTowerTop(world, settledOnly = false) {
  let maxY = 0;
  let topBlock = null;
  const tbList = world.trunk.blocks;
  for (let i = 0; i < tbList.length; i++) {
    const tb = tbList[i];
    if (tb.maxY > maxY) { maxY = tb.maxY; topBlock = tb; }
  }
  for (let i = 0; i < world.blocks.length; i++) {
    const b = world.blocks[i];
    const ok = settledOnly ? b.settled : (!b.falling && b.landed && b.supported);
    if (ok && b.maxY > maxY && b.minY > -15) {
      maxY = b.maxY;
      topBlock = b;
    }
  }
  return { y: maxY, block: topBlock };
}

function getTotalSettledCount(world) {
  let c = world.trunk.blocks.length;
  for (let i = 0; i < world.blocks.length; i++) {
    if (world.blocks[i].settled && world.blocks[i].minY > -15) c++;
  }
  return c;
}

// Main fixed-timestep physics step (dt = 1/120 s)
function stepPhysics(world, dt = PHYS_DT) {
  world.tick++;
  world.events.length = 0;

  if (world.gelLockTimer > 0) {
    world.gelLockTimer = Math.max(0, world.gelLockTimer - dt);
  }

  // Smoothly update moving platform (challenges)
  const prevPlatX = world.platformX;
  if (world.platformAmp > 0) {
    const t = world.tick * dt;
    world.platformX = Math.sin(t * world.platformFreq) * world.platformAmp;
  } else {
    world.platformX = 0;
  }
  world.platformVx = (world.platformX - prevPlatX) / dt;

  // Smooth wind toward target
  world.windForce += (world.windTarget - world.windForce) * Math.min(1, dt * 2.2);

  // Save previous trunk world vertices for friction
  const tr = world.trunk;
  for (let i = Math.max(0, tr.blocks.length - 4); i < tr.blocks.length; i++) {
    const tb = tr.blocks[i];
    tb.oWx.set(tb.wx);
    tb.oWy.set(tb.wy);
  }

  // Step swaying Trunk torsional spring (scale-invariant frequency + spine-eccentricity lean)
  const totalCount = getTotalSettledCount(world);
  if (totalCount > 0) {
    let totalMass = tr.mass;
    let totalEccX = tr.mass * tr.comLocalX;
    let totalHeightMoment = tr.mass * Math.max(40, tr.comLocalY);
    let swayMult = 1.0;

    for (let i = 0; i < world.blocks.length; i++) {
      const b = world.blocks[i];
      if (!b.landed || b.minY < -20) continue;
      totalMass += b.mass;
      // Offset relative to the rotated trunk spine at height b.cy
      const spineX = world.platformX - b.cy * tr.sin;
      totalEccX += b.mass * (b.cx - spineX);
      totalHeightMoment += b.mass * Math.max(30, b.cy);
      if (b.swayBoost > swayMult) swayMult = b.swayBoost;
    }

    const gelLockActive = world.gelLockTimer > 0 || world.gelLockDrops > 0;
    const eccX = totalMass > 0 ? totalEccX / totalMass : 0;
    const meanH = totalMass > 0 ? totalHeightMoment / totalMass : 40;
    const effInertia = Math.max(160000, tr.inertia + totalMass * meanH * meanH * 0.45);

    // Taller towers sway slower and wider; balloon blocks amplify sway; Gel Lock stiffens
    const omega0 = clamp(4.6 / (1 + totalCount * 0.022), 2.0, 4.6) / Math.sqrt(swayMult);
    const lockMult = gelLockActive ? 2.1 : 1.0;
    const kBase = effInertia * omega0 * omega0 * lockMult;
    const zeta = gelLockActive ? 0.52 : 0.22;
    const cBase = 2 * zeta * effInertia * omega0 * Math.sqrt(lockMult);

    // Eccentric off-center stacking bends the tower toward the heavy side
    const leanSens = Math.max(72, 132 - totalCount * 0.72);
    const leanTorque = -kBase * (eccX / leanSens) * 0.88;
    const windTorque = -world.windForce * kBase * 0.00028 * swayMult;
    const platAccelKick = -world.platformVx * effInertia * 0.00016;

    if (!tr.collapsed) {
      const torque = -kBase * tr.angle - cBase * tr.omega + leanTorque + windTorque + platAccelKick;
      tr.omega += (torque / effInertia) * dt;
      tr.angle += tr.omega * dt;

      // Check trunk tip-over collapse threshold (~23.5 deg once tower has >= 4 settled blocks)
      const tipAngle = 0.41;
      if (totalCount >= 4 && Math.abs(tr.angle) > tipAngle) {
        tr.collapsed = true;
        tr.collapseDir = Math.sign(tr.angle) || 1;
        world.events.push({ type: 'trunk_topple', dir: tr.collapseDir });
      }
    } else {
      // Dramatic collapse fall
      tr.omega += tr.collapseDir * 3.8 * dt;
      tr.angle = clamp(tr.angle + tr.omega * dt, -1.45, 1.45);
    }
  } else {
    tr.angle *= 0.92;
    tr.omega *= 0.92;
  }

  updateTrunkWorldVerts(world);

  // Build platform polygon (previous + current for moving-platform friction)
  const platPrevX = prevPlatX;
  const platCurX = world.platformX;
  const platOx = [platPrevX - PLAT_HALF, platPrevX + PLAT_HALF, platPrevX + PLAT_HALF, platPrevX - PLAT_HALF];
  const platOy = [-PLAT_THICK, -PLAT_THICK, 0, 0];
  const platX = [platCurX - PLAT_HALF, platCurX + PLAT_HALF, platCurX + PLAT_HALF, platCurX - PLAT_HALF];
  const platY = [-PLAT_THICK, -PLAT_THICK, 0, 0];

  const blocks = world.blocks;
  const nb = blocks.length;

  // 1. Predict vertex positions from external forces (gravity + wind)
  for (let bi = 0; bi < nb; bi++) {
    const b = blocks[bi];
    b.age += dt;
    b.supported = false;
    if (b.squashFlash > 0) b.squashFlash = Math.max(0, b.squashFlash - dt * 3.2);

    const gAcc = GRAVITY * b.gravScale;
    const windAcc = (b.falling ? world.windForce * 0.50 : world.windForce * 0.14) * b.swayBoost * b.invMass;
    const n = b.n, px = b.px, py = b.py, ox = b.ox, oy = b.oy, vx = b.vx, vy = b.vy;
    for (let i = 0; i < n; i++) {
      ox[i] = px[i];
      oy[i] = py[i];
      vx[i] += windAcc * dt;
      vy[i] += gAcc * dt;
      const sp2 = vx[i] * vx[i] + vy[i] * vy[i];
      if (sp2 > 1400 * 1400) {
        const sc = 1400 / Math.sqrt(sp2);
        vx[i] *= sc; vy[i] *= sc;
      }
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
    }
    updateBlockDerived(b);
  }

  // Sort active blocks bottom-to-top for stable stacking
  const order = world._order;
  order.length = nb;
  for (let i = 0; i < nb; i++) order[i] = i;
  order.sort((i, j) => blocks[i].cy - blocks[j].cy);

  const gelLockActive = world.gelLockTimer > 0 || world.gelLockDrops > 0;
  const gradX = world._gradX, gradY = world._gradY;

  // 2. PBD Constraint Projection Loop
  for (let iter = 0; iter < PBD_ITERS; iter++) {
    const isLast = iter === PBD_ITERS - 1;

    // 2a. Internal soft-body constraints: Shape Matching + Area Preservation + Edge Smoothing
    for (let oi = 0; oi < nb; oi++) {
      const b = blocks[order[oi]];
      const n = b.n, px = b.px, py = b.py, rest = b.rest;

      let cx = 0, cy = 0;
      for (let i = 0; i < n; i++) { cx += px[i]; cy += py[i]; }
      cx /= n; cy /= n;

      let ac = 0, as = 0;
      for (let i = 0; i < n; i++) {
        const qx = px[i] - cx, qy = py[i] - cy;
        const rx = rest[i * 2], ry = rest[i * 2 + 1];
        ac += qx * rx + qy * ry;
        as += qy * rx - qx * ry;
      }
      const len = Math.hypot(ac, as);
      let cos = b.cos, sin = b.sin;
      if (len > 1e-6) { cos = ac / len; sin = as / len; }

      const targetStepStiff = Math.min(0.65, b.stiff * (gelLockActive && !b.falling ? 1.65 : 1.0));
      const alphaIter = 1 - Math.pow(1 - targetStepStiff, 1 / PBD_ITERS);
      for (let i = 0; i < n; i++) {
        const rx = rest[i * 2], ry = rest[i * 2 + 1];
        const gx = cx + cos * rx - sin * ry;
        const gy = cy + sin * rx + cos * ry;
        px[i] += (gx - px[i]) * alphaIter;
        py[i] += (gy - py[i]) * alphaIter;
      }

      // Signed-area preservation (vertical squash -> horizontal jelly bulge!)
      let area = 0;
      let sumG2 = 0;
      for (let i = 0; i < n; i++) {
        const ip = (i + 1) % n;
        const im = (i + n - 1) % n;
        area += px[i] * py[ip] - px[ip] * py[i];
        const gx = 0.5 * (py[ip] - py[im]);
        const gy = 0.5 * (px[im] - px[ip]);
        gradX[i] = gx;
        gradY[i] = gy;
        sumG2 += gx * gx + gy * gy;
      }
      area *= 0.5;
      const errA = area - b.areaRest;
      if (sumG2 > 1e-4 && Math.abs(errA) > 1.0) {
        const aFactor = (b.areaStiff / PBD_ITERS) * (-errA / sumG2);
        for (let i = 0; i < n; i++) {
          px[i] += gradX[i] * aFactor;
          py[i] += gradY[i] * aFactor;
        }
      }

      // Edge-length smoothing
      const eStiff = b.edgeStiff / PBD_ITERS;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const dx = px[j] - px[i];
        const dy = py[j] - py[i];
        const d = Math.hypot(dx, dy);
        if (d > 1e-6) {
          const diff = (d - b.edgeLen[i]) / d * 0.5 * eStiff;
          px[i] += dx * diff;
          py[i] += dy * diff;
          px[j] -= dx * diff;
          py[j] -= dy * diff;
        }
      }

      updateBlockDerived(b);
    }

    // 2b. Elastic Gel Bonds (same-color & sticky)
    for (let i = world.bonds.length - 1; i >= 0; i--) {
      const bond = world.bonds[i];
      const a = getBlockById(world, bond.aId);
      const b = bond.bIsTrunk ? getTrunkBlockById(world, bond.bId) : getBlockById(world, bond.bId);
      if (!a || !b) {
        world.bonds.splice(i, 1);
        continue;
      }
      const bx = bond.bIsTrunk ? b.wx[bond.bi] : b.px[bond.bi];
      const by = bond.bIsTrunk ? b.wy[bond.bi] : b.py[bond.bi];
      const dx = bx - a.px[bond.ai];
      const dy = by - a.py[bond.ai];
      const d = Math.hypot(dx, dy);

      if (d > Math.max(46, bond.restLen * BOND_TEAR_MULT)) {
        if (isLast) {
          world.bonds.splice(i, 1);
          const idxA = a.bondedIds.indexOf(bond.bId);
          if (idxA >= 0) a.bondedIds.splice(idxA, 1);
          world.events.push({ type: 'bond_snap', x: a.px[bond.ai], y: a.py[bond.ai], colorIdx: bond.colorIdx });
        }
        continue;
      }

      if (d > bond.restLen && d > 1e-5) {
        const wA = a.invMass;
        const wB = bond.bIsTrunk ? 0 : b.invMass;
        const wSum = wA + wB;
        if (wSum > 1e-9) {
          const corr = ((d - bond.restLen) / d) * (bond.stiff / PBD_ITERS) / wSum;
          a.px[bond.ai] += dx * corr * wA;
          a.py[bond.ai] += dy * corr * wA;
          if (!bond.bIsTrunk) {
            b.px[bond.bi] -= dx * corr * wB;
            b.py[bond.bi] -= dy * corr * wB;
          }
        }
      }
    }

    // 2c. Collisions (bottom-to-top: platform -> top trunk blocks -> active block pairs)
    const trunkTopStart = Math.max(0, tr.blocks.length - 3);
    for (let oi = 0; oi < nb; oi++) {
      const a = blocks[order[oi]];

      // vs Platform
      solveBlockVsStaticPoly(
        world, a, platX, platY, platOx, platOy, 4, 0.85,
        0, world.platformX, PLAT_HALF * 2, null, isLast
      );
      updateBlockDerived(a);

      // vs Top Trunk blocks
      for (let tk = trunkTopStart; tk < tr.blocks.length; tk++) {
        const tb = tr.blocks[tk];
        solveBlockVsStaticPoly(
          world, a, tb.wx, tb.wy, tb.oWx, tb.oWy, tb.n, tb.friction,
          tb.id, tb.cx, Math.max(44, tb.maxX - tb.minX), tb, isLast
        );
      }
      updateBlockDerived(a);

      // vs Previously solved (lower) active blocks
      for (let oj = 0; oj < oi; oj++) {
        const b = blocks[order[oj]];
        solveBlockPair(world, a, b, iter, isLast);
      }
      updateBlockDerived(a);
    }
  }

  // 3. Derive velocities, handle landings, bounce, deformation damping, & settling
  const invDt = 1 / dt;
  for (let bi = nb - 1; bi >= 0; bi--) {
    const b = blocks[bi];
    const n = b.n, px = b.px, py = b.py, ox = b.ox, oy = b.oy, vx = b.vx, vy = b.vy;

    // Pre-collision average vertical speed (for detecting crisp impact)
    let prevVy = 0;
    for (let i = 0; i < n; i++) prevVy += vy[i];
    prevVy /= n;

    let vcx = 0, vcy = 0;
    for (let i = 0; i < n; i++) {
      vx[i] = (px[i] - ox[i]) * invDt;
      vy[i] = (py[i] - oy[i]) * invDt;
      vcx += vx[i];
      vcy += vy[i];
    }
    vcx /= n; vcy /= n;

    // Suppress artificial PBD upward catapulting on non-bouncy supported blocks
    if (b.supported && b.bouncesLeft <= 0 && vcy > 28) {
      const cut = vcy - 28;
      for (let i = 0; i < n; i++) vy[i] -= cut;
      vcy = 28;
    }

    // First-landing detection!
    if (b.falling && b.supported) {
      b.falling = false;
      b.landed = true;
      b.squashFlash = 1.0;

      const impactSpeed = Math.max(0, -prevVy);
      const offsetX = b.cx - b.supportX;
      // Inject sway kick into trunk based on impact leverage
      const swayLever = clamp((b.cx - world.platformX) / 140, -1.6, 1.6);
      tr.omega -= swayLever * (impactSpeed / 720) * 0.14 * b.mass * b.swayBoost;

      // Bouncy special springs upward slightly on first 1-2 impacts
      if (b.bouncesLeft > 0 && impactSpeed > 130) {
        b.bouncesLeft--;
        const kick = Math.min(255, impactSpeed * b.bounce);
        for (let i = 0; i < n; i++) {
          vx[i] = lerp(vx[i], world.platformVx, 0.38);
          vy[i] = Math.max(vy[i], kick);
        }
        vcy = Math.max(vcy, kick);
        b.falling = true;
        // Subtle downward squash kick into supporting block below
        applySupportRipple(world, b, impactSpeed * 0.45);
        world.events.push({ type: 'bounce', block: b, x: b.cx, y: b.minY, speed: impactSpeed });
      } else {
        // Absorb impact energy cleanly into juicy jelly squash rather than launching back up
        for (let i = 0; i < n; i++) {
          if (vy[i] > 20) vy[i] *= 0.25;
        }
        // Transmit a juicy jelly ripple down into the top 2-3 blocks below!
        applySupportRipple(world, b, impactSpeed * (b.specialId === 'heavy' ? 1.45 : 0.85));
        world.events.push({
          type: 'land',
          block: b,
          x: b.cx,
          y: b.minY,
          speed: impactSpeed,
          offsetX,
          supportW: b.supportW
        });
      }
    }

    // Slippery ice-skid visual spark event when sliding laterally on a tilted block
    if (b.specialId === 'slippery' && b.supported && !b.falling && Math.abs(vcx - world.platformVx) > 28 && (world.tick % 6 === 0)) {
      world.events.push({ type: 'skid', x: b.cx, y: b.minY + 2, vx: vcx });
    }

    // Recompute rigid linear & angular velocity for selective deformation damping
    vcx = 0; vcy = 0;
    for (let i = 0; i < n; i++) { vcx += vx[i]; vcy += vy[i]; }
    vcx /= n; vcy /= n;

    let angMom = 0, inertia = 0;
    for (let i = 0; i < n; i++) {
      const rx = px[i] - b.cx, ry = py[i] - b.cy;
      angMom += rx * (vy[i] - vcy) - ry * (vx[i] - vcx);
      inertia += rx * rx + ry * ry;
    }
    let omega = inertia > 1e-4 ? angMom / inertia : 0;
    // Prevent violent contact-corner spin spikes while allowing genuine off-center tipping
    if (b.supported) {
      omega = clamp(omega, -3.2, 3.2);
    }
    const dampDeform = Math.exp(-b.deformDamp * dt);
    const dampLin = b.supported ? Math.exp(-2.2 * dt) : 0.9995;
    const dampAng = b.supported ? Math.exp(-5.5 * dt) : 0.999;

    const baseVx = b.supported ? world.platformVx : 0;
    for (let i = 0; i < n; i++) {
      const rx = px[i] - b.cx, ry = py[i] - b.cy;
      const vrx = vcx - omega * ry;
      const vry = vcy + omega * rx;
      const dvx = (vx[i] - vrx) * dampDeform;
      const dvy = (vy[i] - vry) * dampDeform;
      const vrxD = baseVx + (vcx - baseVx) * dampLin - (omega * dampAng) * ry;
      const vryD = vcy * dampLin + (omega * dampAng) * rx;
      vx[i] = vrxD + dvx;
      vy[i] = vryD + dvy;
    }

    // Gentle micro-sleep damping when well supported and nearly still (kills sub-pixel buzz)
    const speed = Math.hypot(vcx - world.platformVx, vcy);
    if (b.supported && speed < 16 && Math.abs(omega) < 0.28) {
      for (let i = 0; i < n; i++) {
        vx[i] = lerp(vx[i], world.platformVx, 0.16);
        vy[i] *= 0.84;
      }
    }

    // Settled detection
    if (b.landed && b.supported && speed < 26 && Math.abs(omega) < 0.45) {
      b.settleTimer += dt;
      if (b.settleTimer > 0.24) b.settled = true;
    } else if (!b.supported) {
      b.settleTimer = 0;
    }

    // Measure current squash ratio for juicy rendering
    const curH = Math.max(8, b.maxY - b.minY);
    b.squashPeak = lerp(b.squashPeak, clamp(1 - curH / Math.max(16, b.restH), -0.3, 0.35), 0.25);

    // Fell off the tower / platform!
    if (b.maxY < -190 || Math.abs(b.cx - world.platformX) > 480) {
      world.blocks.splice(bi, 1);
      for (let k = world.bonds.length - 1; k >= 0; k--) {
        if (world.bonds[k].aId === b.id || world.bonds[k].bId === b.id) {
          world.bonds.splice(k, 1);
        }
      }
      world.events.push({ type: 'fell', block: b, wasSettled: b.settled });
    }
  }

  // Freeze lowest settled block into swaying trunk when stack grows tall
  freezeLowestBlockIntoTrunk(world);
}

// Lightweight deep copy of physics world for pre-drop Continue (+1 Heart) restore
function snapshotWorld(world) {
  return {
    tick: world.tick,
    nextId: world.nextId,
    platformX: world.platformX,
    platformVx: world.platformVx,
    platformAmp: world.platformAmp,
    platformFreq: world.platformFreq,
    windForce: world.windForce,
    windTarget: world.windTarget,
    gelLockTimer: world.gelLockTimer,
    gelLockDrops: world.gelLockDrops,
    trunk: {
      angle: world.trunk.angle * 0.35, // gently stabilized on restore
      omega: 0,
      cos: Math.cos(world.trunk.angle * 0.35),
      sin: Math.sin(world.trunk.angle * 0.35),
      mass: world.trunk.mass,
      comLocalX: world.trunk.comLocalX,
      comLocalY: world.trunk.comLocalY,
      inertia: world.trunk.inertia,
      collapsed: false,
      collapseDir: 0,
      blocks: world.trunk.blocks.map(tb => ({
        ...tb,
        lx: new Float64Array(tb.lx),
        ly: new Float64Array(tb.ly),
        wx: new Float64Array(tb.wx),
        wy: new Float64Array(tb.wy),
        oWx: new Float64Array(tb.oWx),
        oWy: new Float64Array(tb.oWy),
        bondedIds: tb.bondedIds.slice()
      }))
    },
    blocks: world.blocks.map(b => ({
      ...b,
      rest: new Float64Array(b.rest),
      edgeLen: new Float64Array(b.edgeLen),
      px: new Float64Array(b.px),
      py: new Float64Array(b.py),
      ox: new Float64Array(b.ox),
      oy: new Float64Array(b.oy),
      vx: new Float64Array(b.n), // calm velocities on revive
      vy: new Float64Array(b.n),
      bondedIds: b.bondedIds.slice()
    })),
    bonds: world.bonds.map(bd => ({ ...bd }))
  };
}

function restoreWorldSnapshot(world, snap) {
  if (!snap) return;
  world.tick = snap.tick;
  world.nextId = snap.nextId;
  world.platformX = snap.platformX;
  world.platformVx = 0;
  world.platformAmp = snap.platformAmp;
  world.platformFreq = snap.platformFreq;
  world.windForce = snap.windForce * 0.3;
  world.windTarget = snap.windTarget * 0.3;
  world.gelLockTimer = Math.max(snap.gelLockTimer, 3.0); // brief stabilizing aura on revive
  world.gelLockDrops = Math.max(snap.gelLockDrops, 1);
  world.events.length = 0;
  world.trunk = {
    ...snap.trunk,
    blocks: snap.trunk.blocks.map(tb => ({
      ...tb,
      lx: new Float64Array(tb.lx),
      ly: new Float64Array(tb.ly),
      wx: new Float64Array(tb.wx),
      wy: new Float64Array(tb.wy),
      oWx: new Float64Array(tb.oWx),
      oWy: new Float64Array(tb.oWy),
      bondedIds: tb.bondedIds.slice()
    }))
  };
  world.blocks = snap.blocks.map(b => ({
    ...b,
    rest: new Float64Array(b.rest),
    edgeLen: new Float64Array(b.edgeLen),
    px: new Float64Array(b.px),
    py: new Float64Array(b.py),
    ox: new Float64Array(b.ox),
    oy: new Float64Array(b.oy),
    vx: new Float64Array(b.n),
    vy: new Float64Array(b.n),
    bondedIds: b.bondedIds.slice()
  }));
  world.bonds = snap.bonds.map(bd => ({ ...bd }));
  updateTrunkWorldVerts(world);
}

// Send a palpable downward squash + outward horizontal jelly bulge down the top 2-3 blocks below a landing
function applySupportRipple(world, landedBlock, strength) {
  const pulse = clamp(strength / 520, 0.2, 1.35);
  for (let i = 0; i < world.blocks.length; i++) {
    const o = world.blocks[i];
    if (o.id === landedBlock.id || o.falling) continue;
    const dy = landedBlock.cy - o.cy;
    if (dy <= 10 || dy > 210) continue;
    const falloff = (1 - dy / 220) * pulse;
    const n = o.n;
    o.squashFlash = Math.max(o.squashFlash, falloff * 0.75);
    for (let k = 0; k < n; k++) {
      const rx = o.px[k] - o.cx;
      const ry = o.py[k] - o.cy;
      // Vertical compression + outward horizontal jelly jiggle!
      o.vy[k] -= (ry > 0 ? 58 : 20) * falloff;
      o.vx[k] += (rx >= 0 ? 1 : -1) * 42 * falloff;
    }
  }
}

// Break the upper portion of the frozen trunk into live tumbling soft blocks on collapse
// so tall towers buckle, bend, and splat comically instead of tipping like one stiff stick!
function shatterTrunkForCollapse(world, dir) {
  const tr = world.trunk;
  const popCount = Math.min(7, tr.blocks.length);
  for (let p = 0; p < popCount; p++) {
    const tb = tr.blocks.pop();
    if (!tb) break;
    const shape = SHAPES[tb.shapeId] || SHAPES.cube;
    const mat = SPECIALS[tb.specialId] || SPECIALS.normal;
    const rest = rotateRing(shape.ring, tb.rotSteps || 0);
    const n = tb.n;
    const px = new Float64Array(tb.wx);
    const py = new Float64Array(tb.wy);
    const ox = new Float64Array(tb.wx);
    const oy = new Float64Array(tb.wy);
    const vx = new Float64Array(n);
    const vy = new Float64Array(n);
    const edgeLen = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      edgeLen[i] = Math.hypot(rest[j * 2] - rest[i * 2], rest[j * 2 + 1] - rest[i * 2 + 1]);
      const scatter = (popCount - p) * 26;
      vx[i] = dir * (95 + scatter) + ((i % 2 ? 1 : -1) * 18);
      vy[i] = 40 + (popCount - p) * 14;
    }
    const blk = {
      id: tb.id,
      shapeId: tb.shapeId,
      specialId: tb.specialId,
      colorIdx: tb.colorIdx,
      rotSteps: tb.rotSteps || 0,
      n, rest, edgeLen,
      areaRest: Math.abs(polyArea(rest, n)),
      px, py, ox, oy, vx, vy,
      cx: tb.cx, cy: tb.cy,
      angle: tr.angle, cos: tr.cos, sin: tr.sin,
      minX: tb.minX, maxX: tb.maxX, minY: tb.minY, maxY: tb.maxY,
      restW: Math.max(40, tb.maxX - tb.minX),
      restH: Math.max(36, tb.maxY - tb.minY),
      mass: mat.mass, invMass: 1 / mat.mass,
      stiff: mat.stiff, areaStiff: mat.areaStiff, edgeStiff: mat.edgeStiff,
      deformDamp: mat.deformDamp, friction: mat.friction, bounce: 0.25,
      gravScale: mat.gravScale, swayBoost: mat.swayBoost,
      falling: false, landed: true, settled: false, settleTimer: 0, age: 5,
      supported: false, supportId: -1, supportX: 0, supportW: 100,
      bouncesLeft: 0, perfectAwarded: true, gelLocked: false,
      squashPeak: 0, squashFlash: 0.6, bondedIds: []
    };
    world.blocks.push(blk);
  }
  // Drop bonds referencing shattered blocks so they fly free dramatically
  world.bonds.length = 0;
  recomputeTrunkMassProps(world);
}
