// ============================================================
// Deterministic PRNG & Math Utilities
// ============================================================
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const $ = id => document.getElementById(id);

// Seeded Mulberry32 PRNG — used for all deterministic gameplay & physics randomness
function createRng(seed) {
  let s = (seed >>> 0) || 1;
  return {
    get state() { return s; },
    set state(v) { s = (v >>> 0) || 1; },
    next() {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    int(n) {
      return Math.floor(this.next() * n);
    },
    range(a, b) {
      return a + this.next() * (b - a);
    },
    pick(arr) {
      return arr[Math.floor(this.next() * arr.length)];
    }
  };
}

// Hash a string (like YYYY-MM-DD for Daily Tower) into a 32-bit unsigned seed
function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function todayUtcKey() {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Compute signed area of a CCW polygon from flat [x0,y0, x1,y1, ...]
function polyArea(pts, n) {
  let a = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1];
  }
  return a * 0.5;
}
