// ============================================================
// Unified Portal Adapter: Poki, CrazyGames v3, and No-Portal Stub
// ============================================================
// build.mjs outputs:
//   dist/wobble-tower.html       (standalone stub, zero external scripts)
//   dist/poki/index.html         (loads Poki SDK v2)
//   dist/crazygames/index.html   (loads CrazyGames SDK v3)
const PORTAL = {
  kind: null,     // null | 'poki' | 'crazy'
  sdk: null,
  ready: false,
  loaded: false,
  playing: false,
  want: false,
  ad: false,
  muted: false,
  mute: false,    // CrazyGames muteAudio portal override
  adsOn: null,    // CrazyGames session ad availability
  data: null      // CrazyGames Data module when enabled
};

function portalInit() {
  const cg = window.CrazyGames && window.CrazyGames.SDK;
  if (cg && typeof cg.init === 'function') return crazyInit(cg);
  const sdk = window.PokiSDK;
  if (!sdk || typeof sdk.init !== 'function') return Promise.resolve();
  PORTAL.kind = 'poki';
  PORTAL.sdk = sdk;
  const done = () => { PORTAL.ready = true; };
  try {
    return Promise.resolve(sdk.init()).then(done, done);
  } catch (_) {
    done();
    return Promise.resolve();
  }
}

async function crazyInit(cg) {
  try { await cg.init(); } catch (_) { return; }
  if (cg.environment !== 'crazygames' && cg.environment !== 'local') return;
  PORTAL.kind = 'crazy';
  PORTAL.sdk = cg;
  PORTAL.ready = true;
  try { cg.game.loadingStart(); } catch (_) { /* continue loading */ }
  try {
    cg.data.getItem(SAVE_KEY);
    PORTAL.data = cg.data;
    if (PORTAL.data.getItem(SAVE_KEY) == null) {
      const localVal = localStorage.getItem(SAVE_KEY);
      if (localVal != null) PORTAL.data.setItem(SAVE_KEY, localVal);
    }
  } catch (_) {
    PORTAL.data = null;
  }
  try {
    PORTAL.mute = !!(cg.game.settings && cg.game.settings.muteAudio);
    cg.game.addSettingsChangeListener(s => {
      PORTAL.mute = !!(s && s.muteAudio);
      portalApplyMute();
    });
  } catch (_) { /* ignore */ }
  portalApplyMute();
  try {
    Promise.resolve(cg.ad.hasAdblock()).then(b => { if (b) PORTAL.adsOn = false; }, () => {});
  } catch (_) { /* ignore */ }
}

function portalAds() {
  return !!(PORTAL.sdk && PORTAL.ready) && (PORTAL.kind !== 'crazy' || PORTAL.adsOn === true);
}

const PORTAL_CALLS = {
  poki: { loaded: 'gameLoadingFinished', start: 'gameplayStart', stop: 'gameplayStop' },
  crazy: { loaded: 'loadingStop', start: 'gameplayStart', stop: 'gameplayStop', happy: 'happytime' }
};

function portalCall(what) {
  try {
    if (!PORTAL.sdk || !PORTAL.ready) return;
    const name = PORTAL_CALLS[PORTAL.kind][what];
    const obj = PORTAL.kind === 'crazy' ? PORTAL.sdk.game : PORTAL.sdk;
    if (name && typeof obj[name] === 'function') obj[name]();
  } catch (_) { /* non-fatal */ }
}

function portalLoaded() {
  if (PORTAL.loaded) return;
  PORTAL.loaded = true;
  portalCall('loaded');
  portalSync();
}

function portalPlay(on) {
  // On CrazyGames, pause from losing tab focus does not send gameplayStop
  if (!on && PORTAL.kind === 'crazy' && PORTAL.want && typeof GAME !== 'undefined' && GAME.state === 'pause' && (document.hidden || !document.hasFocus())) {
    return;
  }
  PORTAL.want = !!on;
  portalSync();
}

function portalSync() {
  if (!PORTAL.loaded || PORTAL.ad || PORTAL.want === PORTAL.playing) return;
  PORTAL.playing = PORTAL.want;
  portalCall(PORTAL.playing ? 'start' : 'stop');
}

function portalHappy() {
  portalCall('happy');
}

function portalApplyMute() {
  try {
    if (typeof AUDIO !== 'undefined' && AUDIO.master) {
      AUDIO.master.gain.value = PORTAL.mute ? 0 : AUDIO.level;
    }
  } catch (_) { /* ignore */ }
}

function portalAdHold() {
  PORTAL.ad = true;
  document.body.classList.add('portal-ad');
  if (PORTAL.playing) {
    PORTAL.playing = false;
    portalCall('stop');
  }
}

function portalAdMute() {
  try {
    if (typeof AUDIO !== 'undefined' && AUDIO.ctx && AUDIO.ctx.state === 'running') {
      AUDIO.ctx.suspend();
      PORTAL.muted = true;
    }
  } catch (_) { /* ignore */ }
}

function portalAdEnd() {
  PORTAL.ad = false;
  document.body.classList.remove('portal-ad');
  try {
    if (PORTAL.muted && typeof AUDIO !== 'undefined' && AUDIO.ctx) AUDIO.ctx.resume();
  } catch (_) { /* ignore */ }
  PORTAL.muted = false;
  portalSync();
}

function crazyAd(type, done) {
  let fin = false;
  const end = code => {
    if (fin) return;
    fin = true;
    if (code === 'adsDisabled' || code === 'adblock') PORTAL.adsOn = false;
    else if (code === null || code === 'unfilled' || code === 'adCooldown') PORTAL.adsOn = true;
    portalAdEnd();
    done(code);
  };
  try {
    PORTAL.sdk.ad.requestAd(type, {
      adStarted: () => { PORTAL.adsOn = true; portalAdMute(); },
      adFinished: () => end(null),
      adError: e => end((e && e.code) || 'other')
    });
  } catch (_) {
    end('other');
  }
}

// Commercial / midgame break between runs (never on resume in CrazyGames)
function portalBreak(go, where = 'play') {
  if (PORTAL.ad) return;
  if (PORTAL.kind === 'crazy') {
    if (!PORTAL.ready || where === 'resume' || PORTAL.adsOn === false) { go(); return; }
    portalAdHold();
    crazyAd('midgame', () => go());
    return;
  }
  if (!portalAds()) { go(); return; }
  portalAdHold();
  portalAdMute();
  let fin = false;
  const end = () => { if (fin) return; fin = true; portalAdEnd(); go(); };
  try {
    Promise.resolve(PORTAL.sdk.commercialBreak(() => {})).then(end, end);
  } catch (_) {
    end();
  }
}

// Rewarded ad: done(true) ONLY when ad actually completed
function portalReward(done) {
  if (PORTAL.ad) return;
  if (!portalAds()) { done(false); return; }
  if (PORTAL.kind === 'crazy') {
    portalAdHold();
    crazyAd('rewarded', code => done(code === null));
    return;
  }
  portalAdHold();
  portalAdMute();
  let fin = false;
  const end = ok => { if (fin) return; fin = true; portalAdEnd(); done(ok === true); };
  try {
    Promise.resolve(PORTAL.sdk.rewardedBreak(() => {})).then(end, () => end(false));
  } catch (_) {
    end(false);
  }
}

function storeGet(k) {
  if (PORTAL.data) {
    try { return PORTAL.data.getItem(k); } catch (_) { /* fallback */ }
  }
  return localStorage.getItem(k);
}

function storeSet(k, v) {
  if (PORTAL.data) {
    try { PORTAL.data.setItem(k, v); return; } catch (_) { /* fallback */ }
  }
  localStorage.setItem(k, v);
}

function storeRemove(k) {
  if (PORTAL.data) {
    try { PORTAL.data.removeItem(k); } catch (_) { /* ignore */ }
  }
  localStorage.removeItem(k);
}

// Prevent wheel events from scrolling portal host page outside scrollable lists
function portalWheel(e) {
  for (let el = e.target; el && el !== document.body && el.nodeType === 1; el = el.parentElement) {
    const oy = getComputedStyle(el).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
      if (e.deltaY < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1) return;
    }
  }
  if (e.cancelable) e.preventDefault();
}
