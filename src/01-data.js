// ============================================================
// Block Shapes, Materials & Vertical-Slice Data
// ============================================================
const PX_PER_METER = 36;
const PHYS_DT = 1 / 120;
const MAX_SOFT_BLOCKS = 9;
const PLAT_HALF = 120;
const PLAT_THICK = 30;
const DROP_CLEARANCE = 195;

// Generate centered CCW perimeter vertex rings for each shape (world px)
function makeRectRing(w, h, nx, ny) {
  const pts = [];
  const hw = w * 0.5, hh = h * 0.5;
  // Bottom edge (-hw -> +hw)
  for (let i = 0; i < nx; i++) pts.push(-hw + (w * i) / nx, -hh);
  // Right edge (-hh -> +hh)
  for (let i = 0; i < ny; i++) pts.push(hw, -hh + (h * i) / ny);
  // Top edge (+hw -> -hw)
  for (let i = 0; i < nx; i++) pts.push(hw - (w * i) / nx, hh);
  // Left edge (+hh -> -hh)
  for (let i = 0; i < ny; i++) pts.push(-hw, hh - (h * i) / ny);
  return centerRing(pts);
}

function makeDomeRing(w, h) {
  const pts = [];
  const hw = w * 0.5;
  const baseY = -h * 0.42;
  const archH = h;
  // 3 segments along flat bottom (4 vertices including bottom corners)
  for (let i = 0; i < 3; i++) {
    pts.push(-hw + (w * i) / 3, baseY);
  }
  // Smooth arch from right corner (0 rad) to left corner (PI rad)
  const arcSteps = 8;
  for (let i = 0; i < arcSteps; i++) {
    const a = (Math.PI * i) / arcSteps;
    pts.push(Math.cos(a) * hw, baseY + Math.sin(a) * archH);
  }
  return centerRing(pts);
}

function makeRoundRing(d, n = 10) {
  const pts = [];
  const r = d * 0.5;
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n;
    pts.push(Math.cos(a) * r, Math.sin(a) * r);
  }
  return centerRing(pts);
}

function centerRing(pts) {
  const n = pts.length >> 1;
  let cx = 0, cy = 0;
  for (let i = 0; i < n; i++) {
    cx += pts[i * 2];
    cy += pts[i * 2 + 1];
  }
  cx /= n;
  cy /= n;
  const out = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) {
    out[i * 2] = pts[i * 2] - cx;
    out[i * 2 + 1] = pts[i * 2 + 1] - cy;
  }
  return out;
}

function rotateRing(ring, rotSteps) {
  const r = ((rotSteps % 4) + 4) % 4;
  const n = ring.length >> 1;
  const out = new Float64Array(n * 2);
  const cos = r === 0 ? 1 : r === 1 ? 0 : r === 2 ? -1 : 0;
  const sin = r === 0 ? 0 : r === 1 ? 1 : r === 2 ? 0 : -1;
  for (let i = 0; i < n; i++) {
    const x = ring[i * 2], y = ring[i * 2 + 1];
    out[i * 2] = x * cos - y * sin;
    out[i * 2 + 1] = x * sin + y * cos;
  }
  return out;
}

const SHAPES = {
  cube: {
    id: 'cube',
    name: 'Cube',
    w: 74,
    h: 74,
    ring: makeRectRing(74, 74, 2, 2),
    rotations: [0]
  },
  bar: {
    id: 'bar',
    name: 'Bar',
    w: 128,
    h: 42,
    ring: makeRectRing(128, 42, 4, 2),
    rotations: [0, 1]
  },
  dome: {
    id: 'dome',
    name: 'Dome',
    w: 94,
    h: 54,
    ring: makeDomeRing(94, 54),
    rotations: [0, 1, 2, 3]
  },
  round: {
    id: 'round',
    name: 'Round',
    w: 58,
    h: 58,
    ring: makeRoundRing(58, 10),
    rotations: [0]
  }
};

// Material properties tuned for 120 Hz shape-matched PBD
const SPECIALS = {
  normal: {
    id: 'normal',
    mass: 1.0,
    stiff: 0.28,      // lively ~10 Hz jelly wobble with clean ~12-16% landing squash
    areaStiff: 0.65,  // volume preservation -> crisp squash & bulge
    edgeStiff: 0.55,  // prevents overhanging bars from folding like wet noodles
    deformDamp: 10.5, // settles jiggle cleanly in ~0.35-0.45s
    friction: 0.78,
    bounce: 0.05,
    gravScale: 1.0,
    swayBoost: 1.0
  },
  heavy: {
    id: 'heavy',
    mass: 2.1,
    stiff: 0.52,
    areaStiff: 0.80,
    edgeStiff: 0.72,
    deformDamp: 15.0,
    friction: 0.88,
    bounce: 0.01,
    gravScale: 1.15,
    swayBoost: 1.0
  },
  bouncy: {
    id: 'bouncy',
    mass: 0.88,
    stiff: 0.22,
    areaStiff: 0.65,
    edgeStiff: 0.45,
    deformDamp: 4.5,
    friction: 0.62,
    bounce: 0.44,
    gravScale: 1.0,
    swayBoost: 1.05
  },
  sticky: {
    id: 'sticky',
    mass: 1.05,
    stiff: 0.30,
    areaStiff: 0.65,
    edgeStiff: 0.55,
    deformDamp: 12.0,
    friction: 0.96,
    bounce: 0.01,
    gravScale: 1.0,
    swayBoost: 0.92
  },
  slippery: {
    id: 'slippery',
    mass: 0.95,
    stiff: 0.34,
    areaStiff: 0.68,
    edgeStiff: 0.60,
    deformDamp: 9.5,
    friction: 0.11,
    bounce: 0.04,
    gravScale: 1.0,
    swayBoost: 1.0
  },
  balloon: {
    id: 'balloon',
    mass: 0.42,
    stiff: 0.24,
    areaStiff: 0.70,
    edgeStiff: 0.48,
    deformDamp: 7.5,
    friction: 0.66,
    bounce: 0.14,
    gravScale: 0.48,
    swayBoost: 1.55
  }
};

// Plain vibrant colors for vertical slice (will expand into full Dessert Themes in Step 4)
const SLICE_COLORS = ['#ff5c8a', '#ffbe2e', '#3cd488', '#3ba8ff'];
