// ============================================================
// Shapes, Specials, Dessert Themes, Skins, Worlds & 24 Challenges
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
  for (let i = 0; i < nx; i++) pts.push(-hw + (w * i) / nx, -hh);
  for (let i = 0; i < ny; i++) pts.push(hw, -hh + (h * i) / ny);
  for (let i = 0; i < nx; i++) pts.push(hw - (w * i) / nx, hh);
  for (let i = 0; i < ny; i++) pts.push(-hw, hh - (h * i) / ny);
  return centerRing(pts);
}

function makeDomeRing(w, h) {
  // Dessert flan / gumdrop silhouette: wide flat base, smooth curved shoulders,
  // and a rounded ~42% crown so dead-center drops can perch while off-center hits slide!
  const hw = w * 0.5;
  const baseY = -h * 0.44;
  const topY = baseY + h;
  const pts = [
    -hw, baseY,
    -hw * 0.34, baseY,
     hw * 0.34, baseY,
     hw, baseY,
     hw * 0.90, baseY + h * 0.44,
     hw * 0.68, baseY + h * 0.82,
     hw * 0.42, topY,
    -hw * 0.42, topY,
    -hw * 0.68, baseY + h * 0.82,
    -hw * 0.90, baseY + h * 0.44
  ];
  return centerRing(pts);
}

function makeRoundRing(d, n = 10) {
  const pts = [];
  const r = d * 0.5;
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n;
    const sa = Math.sin(a);
    let x = Math.cos(a) * r * 1.04;
    // Plump mochi-bun silhouette: rounded sides that roll if off-center, gentle ~29px pad on poles
    if (Math.abs(sa) > 0.9) x *= 1.45;
    const y = sa * r * 0.85;
    pts.push(x, y);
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
  cube:  { id: 'cube',  name: 'Cube',  w: 74,  h: 74, ring: makeRectRing(74, 74, 2, 2),   rotations: [0] },
  bar:   { id: 'bar',   name: 'Bar',   w: 128, h: 42, ring: makeRectRing(128, 42, 4, 2),  rotations: [0, 1] },
  dome:  { id: 'dome',  name: 'Dome',  w: 94,  h: 54, ring: makeDomeRing(94, 54),         rotations: [0, 2] },
  round: { id: 'round', name: 'Round', w: 64,  h: 56, ring: makeRoundRing(62, 10),        rotations: [0] }
};

// Material properties tuned for 120 Hz shape-matched PBD
const SPECIALS = {
  normal:   { id: 'normal',   mass: 1.0,  stiff: 0.28, areaStiff: 0.65, edgeStiff: 0.55, deformDamp: 10.5, friction: 0.78, bounce: 0.05, gravScale: 1.0,  swayBoost: 1.0 },
  heavy:    { id: 'heavy',    mass: 2.1,  stiff: 0.52, areaStiff: 0.80, edgeStiff: 0.72, deformDamp: 15.0, friction: 0.88, bounce: 0.01, gravScale: 1.18, swayBoost: 1.0 },
  bouncy:   { id: 'bouncy',   mass: 0.88, stiff: 0.23, areaStiff: 0.65, edgeStiff: 0.48, deformDamp: 6.2,  friction: 0.65, bounce: 0.36, gravScale: 1.0,  swayBoost: 1.05 },
  sticky:   { id: 'sticky',   mass: 1.05, stiff: 0.30, areaStiff: 0.65, edgeStiff: 0.55, deformDamp: 12.0, friction: 0.96, bounce: 0.01, gravScale: 1.0,  swayBoost: 0.90 },
  slippery: { id: 'slippery', mass: 0.95, stiff: 0.34, areaStiff: 0.68, edgeStiff: 0.60, deformDamp: 9.5,  friction: 0.15, bounce: 0.04, gravScale: 1.0,  swayBoost: 1.0 },
  balloon:  { id: 'balloon',  mass: 0.42, stiff: 0.24, areaStiff: 0.70, edgeStiff: 0.48, deformDamp: 7.5,  friction: 0.66, bounce: 0.14, gravScale: 0.46, swayBoost: 1.55 }
};

// 4 Gel Themes (cosmetic only; authentic Project Gel translucent goo palettes; first unlock at 40 coins!)
const THEMES = [
  {
    id: 'jelly',
    name: 'Classic Gel',
    price: 0,
    style: 'jelly',
    colors: [
      { base: '#18d2ff', hi: '#9cf6ff', deep: '#0d68d4', glow: '#8ef3ff' }, // Classic Cyan Gel
      { base: '#ff4fa8', hi: '#ffb3dd', deep: '#ba1c6e', glow: '#ffd1ea' }, // Berry Pink Gel
      { base: '#ffc21f', hi: '#fff19e', deep: '#cf7400', glow: '#fff6c2' }, // Sunny Gold Gel
      { base: '#3fe0a0', hi: '#b3ffe0', deep: '#118f62', glow: '#c8ffea' }  // Mint Goo
    ]
  },
  {
    id: 'pudding',
    name: 'Caramel Flan',
    price: 40,
    style: 'pudding',
    capColor: '#7b3510',
    capHi: '#c46825',
    colors: [
      { base: '#ffd96a', hi: '#fff1b3', deep: '#c88c1e', glow: '#fff6d4' }, // Vanilla
      { base: '#7be04a', hi: '#c9f5b0', deep: '#2f9133', glow: '#d8ffb0' }, // Matcha
      { base: '#b685ff', hi: '#e6ccff', deep: '#6a38c2', glow: '#efe0ff' }, // Taro
      { base: '#b0724c', hi: '#dbab8a', deep: '#6b3b1e', glow: '#ebd0bc' }  // Cocoa
    ]
  },
  {
    id: 'mochi',
    name: 'Soft Mochi',
    price: 110,
    style: 'mochi',
    colors: [
      { base: '#ff8cc2', hi: '#ffd4e8', deep: '#c94f88', glow: '#ffe8f2' }, // Sakura
      { base: '#ffe07d', hi: '#fff4c7', deep: '#d19b24', glow: '#fff9e0' }, // Yuzu
      { base: '#7ee6a6', hi: '#ccf7dc', deep: '#359c5d', glow: '#e0fce9' }, // Melon
      { base: '#b6a0ff', hi: '#e2d6ff', deep: '#6f54c4', glow: '#f0ebff' }  // Lavender
    ]
  },
  {
    id: 'gummy',
    name: 'Prism Gummy',
    price: 220,
    style: 'gummy',
    colors: [
      { base: '#ff3b6b', hi: '#ff94b0', deep: '#b80f3c', glow: '#ffc7d6' }, // Ruby
      { base: '#ff8a1f', hi: '#ffc98a', deep: '#c25000', glow: '#ffe0c0' }, // Sunset
      { base: '#7be04a', hi: '#c8ff9e', deep: '#249412', glow: '#dcffc4' }, // Toxic Lime
      { base: '#7b55f5', hi: '#c9b3ff', deep: '#4524b5', glow: '#e2d6ff' }  // Grape
    ]
  }
];

// 6 Project Gel Hero Blob Skins (iconic translucent goo body + glowing accent fists + Fresnel rim!)
const SKINS = [
  { id: 'aqua',    name: 'Classic',     price: 0,   body: '#18d2ff', hi: '#9ef7ff', deep: '#0b68d4', accent: '#7b55f5', rim: '#8ef3ff', hat: 'none' },
  { id: 'chef',    name: 'Bubble Chef', price: 35,  body: '#ff7ac8', hi: '#ffd3f0', deep: '#bf2e82', accent: '#9a4dff', rim: '#ffd3f0', hat: 'chef' },
  { id: 'crown',   name: 'Grape King',  price: 80,  body: '#9c6bff', hi: '#e0ccff', deep: '#552bc4', accent: '#ff5fb8', rim: '#e0ccff', hat: 'crown' },
  { id: 'cat',     name: 'Mint Cat',    price: 140, body: '#3ef0b8', hi: '#c8fff0', deep: '#128f78', accent: '#1a8cff', rim: '#c8fff0', hat: 'cat' },
  { id: 'astro',   name: 'Sunny Astro', price: 240, body: '#ffd23a', hi: '#fff3b0', deep: '#c87a06', accent: '#ff8a1f', rim: '#fff3b0', hat: 'astro' },
  { id: 'rainbow', name: 'Prism Gel',   price: 380, body: '#ff5fb8', hi: '#ffffff', deep: '#4ad8ff', accent: '#ffd23a', rim: '#ffffff', hat: 'rainbow' }
];

// 4 Height-Evolving Worlds (each shifts Plaza/Kitchen -> Clouds -> Space with altitude!)
const WORLDS = [
  {
    id: 'classic',
    name: 'Gel Sky',
    price: 0,
    kitchenTop: '#2f8bff', kitchenBot: '#8bd6ff', counter: '#58b3ff', tile: 'rgba(255, 255, 255, 0.16)',
    cloudTop: '#1d7ff0', cloudBot: '#94dbff', cloudTint: 'rgba(255,255,255,0.92)',
    spaceTop: '#081538', spaceBot: '#1b3175', starTint: '#fff7d6', nebula: 'rgba(90, 175, 255, 0.24)'
  },
  {
    id: 'sunset',
    name: 'Sunset Bakery',
    price: 55,
    kitchenTop: '#ff9666', kitchenBot: '#ffe4bd', counter: '#e6a67c', tile: 'rgba(255, 245, 230, 0.22)',
    cloudTop: '#ff6e7f', cloudBot: '#ffd29d', cloudTint: 'rgba(255, 242, 228, 0.88)',
    spaceTop: '#160d2e', spaceBot: '#471e52', starTint: '#ffe3c4', nebula: 'rgba(255, 110, 175, 0.24)'
  },
  {
    id: 'midnight',
    name: 'Midnight Plaza',
    price: 150,
    kitchenTop: '#182b5c', kitchenBot: '#2f4e8f', counter: '#3e3a6e', tile: 'rgba(130, 195, 255, 0.16)',
    cloudTop: '#122c66', cloudBot: '#3362a6', cloudTint: 'rgba(195, 225, 255, 0.50)',
    spaceTop: '#040817', spaceBot: '#0f1c42', starTint: '#9ef2ff', nebula: 'rgba(65, 235, 200, 0.24)'
  },
  {
    id: 'candy',
    name: 'Candy Cosmos',
    price: 280,
    kitchenTop: '#b88aff', kitchenBot: '#ffd6ef', counter: '#f59ed4', tile: 'rgba(255, 255, 255, 0.22)',
    cloudTop: '#8e6bff', cloudBot: '#ffc2e6', cloudTint: 'rgba(255, 250, 255, 0.90)',
    spaceTop: '#1c0b3b', spaceBot: '#461a73', starTint: '#ffd4f5', nebula: 'rgba(255, 150, 240, 0.28)'
  }
];

function getThemeById(id) { return THEMES.find(t => t.id === id) || THEMES[0]; }
function getSkinById(id) { return SKINS.find(s => s.id === id) || SKINS[0]; }
function getWorldById(id) { return WORLDS.find(w => w.id === id) || WORLDS[0]; }

const SLICE_COLORS = THEMES[0].colors.map(c => c.base);

// 24 Handmade Challenges (4 tiers of 6)
// Icons: 'cap'=block limit, 'bar'=bars only, 'move'=moving platform, 'wind'=wind,
//        'sticky'=sticky, 'heavy'=heavy, 'bouncy'=bouncy, 'ice'=slippery, 'balloon'=balloon,
//        'dome'=domes, 'round'=rounds, 'fast'=fast swing, 'perf'=perfects, 'bond'=color glue
const CHALLENGES = [
  // Tier 1: Sweet Basics (1-6)
  { id: 1,  tier: 1, name: 'First Taste',     seed: 101, targetHeight: 10, maxBlocks: 8,  shapes: ['cube', 'bar'], allowRot: 0, colorCount: 3, specialPool: [], specialChance: 0, platformAmp: 0, platformFreq: 0, windMax: 0, speedMult: 0.92, icons: ['cap'] },
  { id: 2,  tier: 1, name: 'Steady Hands',    seed: 102, targetHeight: 13, maxBlocks: 10, shapes: ['cube', 'bar'], allowRot: 0, colorCount: 3, specialPool: [], specialChance: 0, platformAmp: 0, platformFreq: 0, windMax: 0, speedMult: 1.0,  icons: ['cap'] },
  { id: 3,  tier: 1, name: 'Color Glue',      seed: 103, targetHeight: 14, maxBlocks: 12, shapes: ['cube', 'bar', 'dome'], allowRot: 0, colorCount: 2, specialPool: [], specialChance: 0, platformAmp: 0, platformFreq: 0, windMax: 0, speedMult: 1.0, minBonds3: 4, icons: ['bond'] },
  { id: 4,  tier: 1, name: 'Plank Stack',     seed: 104, targetHeight: 16, maxBlocks: 0,  shapes: ['bar'], allowRot: 1, colorCount: 3, specialPool: [], specialChance: 0, platformAmp: 0, platformFreq: 0, windMax: 0, speedMult: 1.04, icons: ['bar'] },
  { id: 5,  tier: 1, name: 'Moving Tray',     seed: 105, targetHeight: 14, maxBlocks: 0,  shapes: ['cube', 'bar'], allowRot: 0, colorCount: 3, specialPool: [], specialChance: 0, platformAmp: 55, platformFreq: 0.70, windMax: 0, speedMult: 0.96, icons: ['move'] },
  { id: 6,  tier: 1, name: 'Light Breeze',    seed: 106, targetHeight: 16, maxBlocks: 0,  shapes: ['cube', 'bar', 'dome'], allowRot: 0, colorCount: 3, specialPool: [], specialChance: 0, platformAmp: 0, platformFreq: 0, windMax: 120, speedMult: 1.0, icons: ['wind'] },

  // Tier 2: Jelly Craft (7-12)
  { id: 7,  tier: 2, name: 'Honey Trap',      seed: 207, targetHeight: 16, maxBlocks: 0,  shapes: ['cube', 'dome', 'bar'], allowRot: 1, colorCount: 4, specialPool: ['sticky'], specialChance: 0.50, platformAmp: 0, platformFreq: 0, windMax: 0, speedMult: 1.05, icons: ['sticky'] },
  { id: 8,  tier: 2, name: 'Heavy Anchor',    seed: 208, targetHeight: 18, maxBlocks: 0,  shapes: ['cube', 'bar'], allowRot: 1, colorCount: 4, specialPool: ['heavy'], specialChance: 0.42, platformAmp: 0, platformFreq: 0, windMax: 0, speedMult: 1.06, icons: ['heavy'] },
  { id: 9,  tier: 2, name: 'Bouncy Castle',   seed: 209, targetHeight: 18, maxBlocks: 0,  shapes: ['cube', 'bar', 'dome'], allowRot: 0, colorCount: 4, specialPool: ['bouncy'], specialChance: 0.48, platformAmp: 0, platformFreq: 0, windMax: 0, speedMult: 1.05, icons: ['bouncy'] },
  { id: 10, tier: 2, name: 'Dome Parade',     seed: 210, targetHeight: 15, maxBlocks: 0,  shapes: ['dome', 'cube'], allowRot: 1, colorCount: 3, specialPool: ['sticky'], specialChance: 0.25, platformAmp: 0, platformFreq: 0, windMax: 0, speedMult: 1.04, icons: ['dome'] },
  { id: 11, tier: 2, name: 'Tall & Narrow',   seed: 211, targetHeight: 18, maxBlocks: 12, shapes: ['bar', 'cube'], allowRot: 2, colorCount: 3, specialPool: ['sticky'], specialChance: 0.24, platformAmp: 0, platformFreq: 0, windMax: 0, speedMult: 1.05, icons: ['cap', 'bar'] },
  { id: 12, tier: 2, name: 'Perfect Rhythm',  seed: 212, targetHeight: 16, maxBlocks: 12, shapes: ['cube', 'bar'], allowRot: 0, colorCount: 3, specialPool: [], specialChance: 0, platformAmp: 0, platformFreq: 0, windMax: 0, speedMult: 1.12, minPerf3: 3, icons: ['perf'] },

  // Tier 3: Wobble Mastery (13-18)
  { id: 13, tier: 3, name: 'Ice Rink',        seed: 313, targetHeight: 18, maxBlocks: 0,  shapes: ['cube', 'bar'], allowRot: 1, colorCount: 4, specialPool: ['slippery'], specialChance: 0.50, platformAmp: 0, platformFreq: 0, windMax: 0, speedMult: 1.08, icons: ['ice'] },
  { id: 14, tier: 3, name: 'Cloud Nine',      seed: 314, targetHeight: 19, maxBlocks: 0,  shapes: ['cube', 'bar', 'dome'], allowRot: 1, colorCount: 4, specialPool: ['balloon'], specialChance: 0.42, platformAmp: 0, platformFreq: 0, windMax: 85, speedMult: 1.06, icons: ['balloon'] },
  { id: 15, tier: 3, name: 'Fast Swing',      seed: 315, targetHeight: 20, maxBlocks: 0,  shapes: ['cube', 'bar', 'dome'], allowRot: 1, colorCount: 4, specialPool: ['heavy', 'sticky'], specialChance: 0.22, platformAmp: 0, platformFreq: 0, windMax: 0, speedMult: 1.40, icons: ['fast'] },
  { id: 16, tier: 3, name: 'Conveyor Cake',   seed: 316, targetHeight: 18, maxBlocks: 0,  shapes: ['bar', 'cube'], allowRot: 1, colorCount: 4, specialPool: ['sticky', 'heavy'], specialChance: 0.28, platformAmp: 70, platformFreq: 0.80, windMax: 0, speedMult: 1.06, icons: ['move', 'bar'] },
  { id: 17, tier: 3, name: 'Sprinkle Storm',  seed: 317, targetHeight: 19, maxBlocks: 0,  shapes: ['cube', 'bar', 'dome'], allowRot: 1, colorCount: 4, specialPool: ['heavy', 'sticky'], specialChance: 0.30, platformAmp: 0, platformFreq: 0, windMax: 190, speedMult: 1.08, icons: ['wind'] },
  { id: 18, tier: 3, name: 'Marble Run',      seed: 318, targetHeight: 14, maxBlocks: 0,  shapes: ['round', 'bar', 'cube'], allowRot: 0, colorCount: 3, specialPool: ['sticky', 'bouncy'], specialChance: 0.45, platformAmp: 0, platformFreq: 0, windMax: 0, speedMult: 1.06, icons: ['round', 'sticky'] },

  // Tier 4: Master Confectioner (19-24)
  { id: 19, tier: 4, name: 'Glacier Gale',    seed: 419, targetHeight: 18, maxBlocks: 0,  shapes: ['cube', 'bar', 'dome'], allowRot: 1, colorCount: 4, specialPool: ['slippery', 'heavy'], specialChance: 0.45, platformAmp: 0, platformFreq: 0, windMax: 175, speedMult: 1.10, icons: ['ice', 'wind'] },
  { id: 20, tier: 4, name: 'Tight Budget',    seed: 420, targetHeight: 20, maxBlocks: 14, shapes: ['bar', 'cube', 'dome'], allowRot: 1, colorCount: 4, specialPool: ['heavy', 'sticky'], specialChance: 0.32, platformAmp: 0, platformFreq: 0, windMax: 85, speedMult: 1.12, icons: ['cap'] },
  { id: 21, tier: 4, name: 'Floating Circus', seed: 421, targetHeight: 20, maxBlocks: 0,  shapes: ['cube', 'bar', 'dome'], allowRot: 1, colorCount: 4, specialPool: ['balloon', 'bouncy', 'sticky'], specialChance: 0.48, platformAmp: 58, platformFreq: 0.76, windMax: 95, speedMult: 1.08, icons: ['balloon', 'move'] },
  { id: 22, tier: 4, name: 'Vertical Limit',  seed: 422, targetHeight: 20, maxBlocks: 0,  shapes: ['bar'], allowRot: 1, colorCount: 4, specialPool: ['sticky', 'slippery'], specialChance: 0.36, platformAmp: 62, platformFreq: 0.78, windMax: 145, speedMult: 1.12, icons: ['bar', 'move', 'wind'] },
  { id: 23, tier: 4, name: 'Sweet Chaos',     seed: 423, targetHeight: 22, maxBlocks: 0,  shapes: ['cube', 'bar', 'dome', 'round'], allowRot: 1, colorCount: 4, specialPool: ['heavy', 'bouncy', 'sticky', 'slippery', 'balloon'], specialChance: 0.45, platformAmp: 0, platformFreq: 0, windMax: 155, speedMult: 1.22, icons: ['fast', 'wind'] },
  { id: 24, tier: 4, name: 'Grand Anthology', seed: 424, targetHeight: 24, maxBlocks: 0,  shapes: ['cube', 'bar', 'dome', 'round'], allowRot: 1, colorCount: 4, specialPool: ['heavy', 'bouncy', 'sticky', 'slippery', 'balloon'], specialChance: 0.42, platformAmp: 60, platformFreq: 0.74, windMax: 165, speedMult: 1.18, icons: ['move', 'wind', 'fast'] }
];

function getChallengeById(id) {
  return CHALLENGES.find(c => c.id === id) || CHALLENGES[0];
}
