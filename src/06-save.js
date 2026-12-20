// ============================================================
// Hardened Save Persistence, Unlocks & Progress Sanitization
// ============================================================
const SAVE_KEY = 'wobble_tower_save_v1';

function defaultSave() {
  return {
    v: 1,
    coins: 0,
    bestEndlessM: 0,
    dailyBest: {},          // { 'YYYY-MM-DD': number }
    challengeStars: {},     // { '1': 1..3 }
    unlockedThemes: ['jelly'],
    unlockedSkins: ['aqua'],
    unlockedWorlds: ['classic'],
    theme: 'jelly',
    skin: 'aqua',
    world: 'classic',
    sfx: true,
    music: true,
    runsPlayed: 0,
    bestStreak: 0
  };
}

function sanitizeSave(raw) {
  const d = defaultSave();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d;

  const num = (v, min = 0, max = 1e8) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : 0);

  d.coins = Math.floor(num(raw.coins, 0, 9999999));
  d.bestEndlessM = +num(raw.bestEndlessM, 0, 99999).toFixed(1);
  d.runsPlayed = Math.floor(num(raw.runsPlayed, 0, 999999));
  d.bestStreak = Math.floor(num(raw.bestStreak, 0, 9999));
  d.sfx = raw.sfx !== false;
  d.music = raw.music !== false;

  if (raw.dailyBest && typeof raw.dailyBest === 'object' && !Array.isArray(raw.dailyBest)) {
    const keys = Object.keys(raw.dailyBest).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort().slice(-30);
    for (const k of keys) {
      d.dailyBest[k] = +num(raw.dailyBest[k], 0, 99999).toFixed(1);
    }
  }

  if (raw.challengeStars && typeof raw.challengeStars === 'object' && !Array.isArray(raw.challengeStars)) {
    for (const ch of CHALLENGES) {
      const k = String(ch.id);
      if (raw.challengeStars[k] !== undefined) {
        const s = Math.floor(num(raw.challengeStars[k], 0, 3));
        if (s > 0) d.challengeStars[k] = s;
      }
    }
  }

  const validThemes = new Set(THEMES.map(t => t.id));
  const validSkins = new Set(SKINS.map(s => s.id));
  const validWorlds = new Set(WORLDS.map(w => w.id));

  const cleanList = (arr, valid, fallback) => {
    const out = new Set([fallback]);
    if (Array.isArray(arr)) {
      for (const id of arr) if (typeof id === 'string' && valid.has(id)) out.add(id);
    }
    return [...out];
  };

  d.unlockedThemes = cleanList(raw.unlockedThemes, validThemes, 'jelly');
  d.unlockedSkins = cleanList(raw.unlockedSkins, validSkins, 'aqua');
  d.unlockedWorlds = cleanList(raw.unlockedWorlds, validWorlds, 'classic');

  d.theme = (typeof raw.theme === 'string' && d.unlockedThemes.includes(raw.theme)) ? raw.theme : 'jelly';
  d.skin = (typeof raw.skin === 'string' && d.unlockedSkins.includes(raw.skin)) ? raw.skin : 'aqua';
  d.world = (typeof raw.world === 'string' && d.unlockedWorlds.includes(raw.world)) ? raw.world : 'classic';

  return d;
}

function loadSave() {
  try {
    const str = typeof storeGet === 'function' ? storeGet(SAVE_KEY) : localStorage.getItem(SAVE_KEY);
    if (!str) return defaultSave();
    return sanitizeSave(JSON.parse(str));
  } catch (_) {
    return defaultSave();
  }
}

function writeSave(save) {
  try {
    const clean = sanitizeSave(save);
    const str = JSON.stringify(clean);
    if (typeof storeSet === 'function') storeSet(SAVE_KEY, str);
    else localStorage.setItem(SAVE_KEY, str);
    return true;
  } catch (_) {
    return false;
  }
}

function resetSave(save) {
  const fresh = defaultSave();
  Object.assign(save, fresh);
  writeSave(save);
  return save;
}

// First 4 challenges are immediately open; beating level N unlocks up to N+2
function getHighestUnlockedChallenge(save) {
  let maxCleared = 0;
  for (const ch of CHALLENGES) {
    if ((save.challengeStars[String(ch.id)] || 0) > 0) {
      if (ch.id > maxCleared) maxCleared = ch.id;
    }
  }
  return Math.min(CHALLENGES.length, Math.max(4, maxCleared + 2));
}

function getTotalStars(save) {
  let total = 0;
  for (const ch of CHALLENGES) total += (save.challengeStars[String(ch.id)] || 0);
  return total;
}

function buyOrEquipCosmetic(save, category, id) {
  let catalog, listKey, equipKey;
  if (category === 'theme') { catalog = THEMES; listKey = 'unlockedThemes'; equipKey = 'theme'; }
  else if (category === 'skin') { catalog = SKINS; listKey = 'unlockedSkins'; equipKey = 'skin'; }
  else if (category === 'world') { catalog = WORLDS; listKey = 'unlockedWorlds'; equipKey = 'world'; }
  else return { ok: false, reason: 'invalid_category' };

  const item = catalog.find(x => x.id === id);
  if (!item) return { ok: false, reason: 'not_found' };

  if (save[listKey].includes(id)) {
    save[equipKey] = id;
    writeSave(save);
    return { ok: true, action: 'equipped', item };
  }
  if (save.coins < item.price) {
    return { ok: false, reason: 'insufficient_coins', needed: item.price - save.coins };
  }
  save.coins -= item.price;
  save[listKey].push(id);
  save[equipKey] = id;
  writeSave(save);
  return { ok: true, action: 'purchased', item };
}

function hasAffordableUnlock(save) {
  for (const t of THEMES) if (!save.unlockedThemes.includes(t.id) && save.coins >= t.price) return true;
  for (const s of SKINS) if (!save.unlockedSkins.includes(s.id) && save.coins >= s.price) return true;
  for (const w of WORLDS) if (!save.unlockedWorlds.includes(w.id) && save.coins >= w.price) return true;
  return false;
}
