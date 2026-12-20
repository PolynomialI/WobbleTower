// ============================================================
// Responsive UI Controller, Screens, HUD, Shop, Challenges & Input
// Fits 1100x720 desktop and 640x360 landscape mobile cleanly.
// ============================================================
const UI_H = 580;
const UI = {
  subScreen: null, // null | 'daily' | 'challenges' | 'shop' | 'settings'
  shopTab: 'theme',
  resetArm: false
};

function fitUi() {
  const ui = $('ui');
  if (!ui) return;
  const w = window.innerWidth, h = window.innerHeight;
  const z = w >= h * 1.1 && h < UI_H ? Math.max(0.45, h / UI_H) : 1;
  ui.style.zoom = z === 1 ? '' : String(z);
  const vw = w / z, vh = h / z;
  ui.style.setProperty('--vw', (vw / 100) + 'px');
  ui.style.setProperty('--vh', (vh / 100) + 'px');
  ui.classList.toggle('compact', vh <= 620 || vw <= 920);
}

const CHALLENGE_ICON_GLYPH = {
  cap: '🎯', bar: '▬', move: '↔', wind: '🍃',
  sticky: '🍯', heavy: '⚓', bouncy: '⚡', ice: '❄',
  balloon: '🎈', dome: '⌒', round: '●', fast: '⏩',
  perf: '★', bond: '🔗'
};

function setVisible(id, on) {
  const el = $(id);
  if (el) el.hidden = !on;
}

function updateMuteButtons(save) {
  const muted = !save.sfx && !save.music;
  const glyph = muted ? '🔇' : '🔊';
  if ($('btnHomeMute')) $('btnHomeMute').textContent = glyph;
  if ($('btnHudMute')) $('btnHudMute').textContent = glyph;
  if ($('btnPauseSfx')) $('btnPauseSfx').textContent = save.sfx ? 'SFX: ON' : 'SFX: OFF';
  if ($('btnPauseMusic')) $('btnPauseMusic').textContent = save.music ? 'Music: ON' : 'Music: OFF';
  if ($('btnSetSfx')) $('btnSetSfx').textContent = save.sfx ? 'ON' : 'OFF';
  if ($('btnSetMusic')) $('btnSetMusic').textContent = save.music ? 'ON' : 'OFF';
}

function toggleGlobalMute(game) {
  const anyOn = game.save.sfx || game.save.music;
  game.save.sfx = !anyOn;
  game.save.music = !anyOn;
  writeSave(game.save);
  AUDIO.syncSettings(game.save);
  updateMuteButtons(game.save);
}

function syncScreens(game) {
  const st = game.state;
  const inHome = st === 'home';

  setVisible('scrHome', inHome && !UI.subScreen);
  setVisible('scrDaily', inHome && UI.subScreen === 'daily');
  setVisible('scrChallenges', inHome && UI.subScreen === 'challenges');
  setVisible('scrShop', inHome && UI.subScreen === 'shop');
  setVisible('scrSettings', inHome && UI.subScreen === 'settings');

  setVisible('hud', st === 'run' || st === 'pause' || st === 'collapse' || st === 'win_anim');
  setVisible('scrPause', st === 'pause');
  setVisible('scrRevive', st === 'revive');
  setVisible('scrResults', st === 'results');

  // Home badges
  if ($('homeCoins')) $('homeCoins').textContent = String(game.save.coins);
  if ($('homeBest')) $('homeBest').textContent = game.save.bestEndlessM > 0 ? `🏆 ${game.save.bestEndlessM}m` : 'Endless';
  if ($('homeStars')) $('homeStars').textContent = `★ ${getTotalStars(game.save)}/${CHALLENGES.length * 3}`;
  if ($('shopDot')) $('shopDot').hidden = !hasAffordableUnlock(game.save);
  updateMuteButtons(game.save);

  if (inHome && UI.subScreen === 'daily') renderDailyScreen(game);
  if (inHome && UI.subScreen === 'challenges') renderChallengesGrid(game);
  if (inHome && UI.subScreen === 'shop') renderShopScreen(game);
  if (st === 'results') renderResultsScreen(game);
  if (st === 'revive') renderReviveScreen(game);
}

function updateHudLive(game) {
  if (game.state !== 'run' && game.state !== 'collapse' && game.state !== 'win_anim') return;

  // Hearts + damage shake flash
  const heartsEl = $('hudHearts');
  if (heartsEl) {
    let html = '';
    for (let i = 0; i < game.maxHearts; i++) {
      html += `<span class="heart ${i < game.hearts ? 'on' : 'off'}">❤</span>`;
    }
    if (heartsEl._last !== html) {
      heartsEl.innerHTML = html;
      heartsEl._last = html;
    }
    heartsEl.classList.toggle('hurt', game.heartFlash > 0.15);
  }

  // Height & target / best
  const hTxt = `${game.heightM.toFixed(1)}m`;
  if ($('hudHeight') && $('hudHeight').textContent !== hTxt) $('hudHeight').textContent = hTxt;

  const targetEl = $('hudTarget');
  if (targetEl) {
    let txt = '';
    if (game.mode === 'challenge' && game.challenge) {
      const rem = game.maxBlocks > 0 ? ` · ${Math.max(0, game.maxBlocks - game.blocksDropped)}🧊` : '';
      txt = `🏁 ${game.challenge.targetHeight}m${rem}`;
    } else {
      const best = getCurrentBestTargetM(game);
      txt = best > 0 ? `🏆 ${best}m` : (game.mode === 'daily' ? `📅 ${game.dailyKey.slice(5)}` : '');
    }
    if (targetEl.textContent !== txt) targetEl.textContent = txt;
    targetEl.hidden = !txt;
  }

  // Perfect streak pips (3 dots -> Gel Lock!)
  const pipsEl = $('hudPips');
  if (pipsEl) {
    const locked = game.world.gelLockTimer > 0 || game.world.gelLockDrops > 0;
    const fill = locked ? 3 : (game.perfectStreak % 3);
    const key = `${fill}-${locked ? 1 : 0}`;
    if (pipsEl._last !== key) {
      pipsEl._last = key;
      pipsEl.classList.toggle('locked', locked);
      const dots = pipsEl.children;
      for (let i = 0; i < dots.length; i++) {
        dots[i].classList.toggle('on', i < fill);
      }
    }
  }

  // Coins
  const coinsVal = String(game.save.coins + Math.floor(game.peakHeightM * 2) + game.coinsEarned);
  if ($('hudCoins') && $('hudCoins').textContent !== coinsVal) $('hudCoins').textContent = coinsVal;
}

function renderDailyScreen(game) {
  const key = todayUtcKey();
  if ($('dailyDate')) $('dailyDate').textContent = key;
  const best = game.save.dailyBest[key] || 0;
  if ($('dailyBestVal')) $('dailyBestVal').textContent = best > 0 ? `${best}m` : '--';
}

function renderChallengesGrid(game) {
  const grid = $('chalGrid');
  if (!grid) return;
  const maxOpen = getHighestUnlockedChallenge(game.save);
  if ($('chalStarsTotal')) $('chalStarsTotal').textContent = `★ ${getTotalStars(game.save)} / ${CHALLENGES.length * 3}`;

  grid.innerHTML = '';
  for (const ch of CHALLENGES) {
    const stars = game.save.challengeStars[String(ch.id)] || 0;
    const unlocked = ch.id <= maxOpen;
    const btn = document.createElement('button');
    btn.className = `chal-card tier-${ch.tier}` + (unlocked ? '' : ' locked') + (stars === 3 ? ' perfect' : '');
    btn.disabled = !unlocked;
    btn.dataset.id = String(ch.id);
    const iconsHtml = ch.icons.map(k => CHALLENGE_ICON_GLYPH[k] || '').join(' ');
    const starsHtml = [1, 2, 3].map(s => `<span class="${s <= stars ? 'st-on' : 'st-off'}">★</span>`).join('');
    btn.innerHTML = `
      <span class="ch-num">${ch.id}</span>
      <span class="ch-ic">${unlocked ? iconsHtml : '🔒'}</span>
      <span class="ch-nm">${ch.name}</span>
      <span class="ch-goal">${ch.targetHeight}m${ch.maxBlocks ? ' / ' + ch.maxBlocks : ''}</span>
      <span class="ch-stars">${starsHtml}</span>
    `;
    btn.onclick = () => {
      AUDIO.unlock();
      AUDIO.play('click');
      UI.subScreen = null;
      portalBreak(() => startRun(game, { mode: 'challenge', challengeId: ch.id }), 'play');
    };
    grid.appendChild(btn);
  }
}

function makeSkinSvg(skin) {
  const fill = skin.hat === 'rainbow' ? 'url(#prismG)' : skin.body;
  let hatSvg = '';
  if (skin.hat === 'chef') {
    hatSvg = '<circle cx="24" cy="14" r="6" fill="#fff"/><circle cx="32" cy="11" r="7" fill="#fff"/><circle cx="40" cy="14" r="6" fill="#fff"/><rect x="21" y="16" width="22" height="6" rx="2" fill="#fff" stroke="#cfe0f5" stroke-width="1.4"/>';
  } else if (skin.hat === 'crown') {
    hatSvg = '<polygon points="22,22 20,10 27,16 32,7 37,16 44,10 42,22" fill="#ffc824" stroke="#b86c00" stroke-width="1.6" stroke-linejoin="round"/>';
  } else if (skin.hat === 'cat') {
    hatSvg = `<polygon points="18,24 14,10 26,18" fill="${skin.body}" stroke="#fff" stroke-width="2"/><polygon points="46,24 50,10 38,18" fill="${skin.body}" stroke="#fff" stroke-width="2"/>`;
  } else if (skin.hat === 'astro') {
    hatSvg = '<circle cx="32" cy="36" r="22" fill="rgba(215,245,255,0.22)" stroke="#c8f2ff" stroke-width="2.4"/><line x1="32" y1="14" x2="32" y2="7" stroke="#ffe066" stroke-width="2.2"/><circle cx="32" cy="6" r="3" fill="#ff5e8a"/>';
  } else if (skin.hat === 'rainbow') {
    hatSvg = '<defs><linearGradient id="prismG" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ff5c93"/><stop offset="50%" stop-color="#ffd43b"/><stop offset="100%" stop-color="#3ba8ff"/></linearGradient></defs>';
  }
  return `<svg class="skin-svg" viewBox="0 0 64 56" xmlns="http://www.w3.org/2000/svg">${hatSvg}<ellipse cx="32" cy="36" rx="18" ry="14" fill="${fill}" stroke="#fff" stroke-width="2.5"/><ellipse cx="25" cy="29" rx="5.5" ry="2.5" transform="rotate(-18 25 29)" fill="rgba(255,255,255,0.65)"/><circle cx="26" cy="36" r="3.1" fill="#14325c"/><circle cx="38" cy="36" r="3.1" fill="#14325c"/><circle cx="25" cy="35" r="1.1" fill="#fff"/><circle cx="37" cy="35" r="1.1" fill="#fff"/><path d="M29 41 Q32 44 35 41" fill="none" stroke="#14325c" stroke-width="1.8" stroke-linecap="round"/></svg>`;
}

function renderShopScreen(game) {
  if ($('shopCoins')) $('shopCoins').textContent = String(game.save.coins);
  for (const tab of ['theme', 'skin', 'world']) {
    const b = $('tab-' + tab);
    if (b) b.classList.toggle('active', UI.shopTab === tab);
  }

  const grid = $('shopGrid');
  if (!grid) return;
  grid.innerHTML = '';

  let list, unlocked, equipped;
  if (UI.shopTab === 'theme') {
    list = THEMES; unlocked = game.save.unlockedThemes; equipped = game.save.theme;
  } else if (UI.shopTab === 'skin') {
    list = SKINS; unlocked = game.save.unlockedSkins; equipped = game.save.skin;
  } else {
    list = WORLDS; unlocked = game.save.unlockedWorlds; equipped = game.save.world;
  }

  for (const item of list) {
    const isOwned = unlocked.includes(item.id);
    const isEq = equipped === item.id;
    const isPrev = !isOwned && game.preview[UI.shopTab] === item.id;
    const canBuy = !isOwned && game.save.coins >= item.price;

    const card = document.createElement('button');
    card.className = 'shop-card' + (isEq ? ' equipped' : '') + (isPrev ? ' previewing' : '') + (!isOwned && !canBuy ? ' unaffordable' : '');
    card.dataset.id = item.id;

    let swatchHtml = '';
    if (UI.shopTab === 'theme') {
      swatchHtml = `<span class="swatch-row">${item.colors.map(c => `<i style="background:linear-gradient(180deg,${c.hi},${c.base} 50%,${c.deep})"></i>`).join('')}</span>`;
    } else if (UI.shopTab === 'skin') {
      swatchHtml = makeSkinSvg(item);
    } else {
      swatchHtml = `<span class="world-bar" style="background:linear-gradient(180deg,${item.spaceTop} 0%,${item.cloudTop} 50%,${item.kitchenBot} 100%)"></span>`;
    }

    const actionHtml = isEq
      ? `<span class="shop-tag eq">✓ On</span>`
      : isOwned
        ? `<span class="shop-tag own">Use</span>`
        : isPrev && canBuy
          ? `<span class="shop-tag eq">Buy <i class="coin sm"></i>${item.price}</span>`
          : isPrev
            ? `<span class="shop-tag own">Preview</span>`
            : `<span class="shop-tag price"><i class="coin sm"></i>${item.price}</span>`;

    card.innerHTML = `${swatchHtml}<span class="shop-nm">${item.name}</span>${actionHtml}`;
    card.onclick = () => {
      AUDIO.unlock();
      if (!isOwned && !isPrev) {
        // First click on any locked cosmetic shows a LIVE try-on preview on the tower!
        game.preview[UI.shopTab] = item.id;
        AUDIO.play('click');
        renderShopScreen(game);
        return;
      }
      const res = buyOrEquipCosmetic(game.save, UI.shopTab, item.id);
      if (res.ok) {
        game.preview[UI.shopTab] = null;
        AUDIO.play(res.action === 'purchased' ? 'buy' : 'click');
        renderShopScreen(game);
        if ($('homeCoins')) $('homeCoins').textContent = String(game.save.coins);
      } else {
        AUDIO.play('click');
      }
    };
    grid.appendChild(card);
  }
}

function renderReviveScreen(game) {
  if ($('reviveHeight')) $('reviveHeight').textContent = `${game.peakHeightM.toFixed(1)}m`;
}

function renderResultsScreen(game) {
  const isChal = game.mode === 'challenge' && game.challenge;
  if ($('resTitle')) {
    $('resTitle').textContent = isChal
      ? (game.won ? `Level ${game.challenge.id} Clear!` : `Level ${game.challenge.id}`)
      : (game.mode === 'daily' ? 'Daily Tower' : (game.newBest ? 'New Best!' : 'Tower Toppled!'));
  }
  if ($('resHeight')) $('resHeight').textContent = `${game.peakHeightM.toFixed(1)}m`;

  const bestM = game.mode === 'daily'
    ? (game.save.dailyBest[game.dailyKey] || game.peakHeightM)
    : game.mode === 'challenge' && game.challenge
      ? game.challenge.targetHeight
      : (game.save.bestEndlessM || game.peakHeightM);
  if ($('resBestLabel')) $('resBestLabel').textContent = isChal ? 'Goal' : 'Best';
  if ($('resBest')) $('resBest').textContent = `${bestM}m`;
  if ($('resNewBadge')) $('resNewBadge').hidden = !game.newBest;

  // Stars row (Challenges only)
  const starsRow = $('resStars');
  if (starsRow) {
    starsRow.hidden = !isChal;
    if (isChal) {
      starsRow.innerHTML = [1, 2, 3]
        .map(s => `<span class="${s <= game.starsEarned ? 'st-on' : 'st-off'}">★</span>`)
        .join('');
    }
  }

  // Coins
  const totalShown = game.coinsEarned + game.bonusCoins;
  if ($('resCoins')) $('resCoins').textContent = `+${totalShown}`;

  // Rewarded 2x Coins button (shown ONLY when portal ads active and not yet doubled)
  const btnAd2x = $('btnResDouble');
  if (btnAd2x) {
    const showAd = !game.adDoubled && game.coinsEarned > 0 && portalAds();
    btnAd2x.hidden = !showAd;
  }

  // Primary Replay / Next Level button
  const btnAgain = $('btnResAgain');
  if (btnAgain) {
    if (isChal && game.won && game.challenge.id < CHALLENGES.length) {
      btnAgain.textContent = `Next (${game.challenge.id + 1})`;
    } else {
      btnAgain.textContent = 'Play Again';
    }
  }
}

function bindUi(game) {
  fitUi();
  window.addEventListener('resize', fitUi);
  window.addEventListener('wheel', portalWheel, { passive: false });

  // Home buttons
  $('btnPlay').onclick = () => {
    AUDIO.unlock(); AUDIO.play('click');
    portalBreak(() => startRun(game, { mode: 'endless' }), 'play');
  };
  $('btnDaily').onclick = () => {
    AUDIO.unlock(); AUDIO.play('click');
    UI.subScreen = 'daily'; syncScreens(game);
  };
  $('btnChallenges').onclick = () => {
    AUDIO.unlock(); AUDIO.play('click');
    UI.subScreen = 'challenges'; syncScreens(game);
  };
  $('btnShop').onclick = () => {
    AUDIO.unlock(); AUDIO.play('click');
    UI.subScreen = 'shop'; syncScreens(game);
  };
  $('btnSettings').onclick = () => {
    AUDIO.unlock(); AUDIO.play('click');
    UI.resetArm = false;
    if ($('btnResetSave')) $('btnResetSave').textContent = 'Reset Save';
    UI.subScreen = 'settings'; syncScreens(game);
  };
  $('btnHomeMute').onclick = () => { AUDIO.unlock(); toggleGlobalMute(game); };

  // Daily screen
  $('btnDailyPlay').onclick = () => {
    AUDIO.unlock(); AUDIO.play('click');
    UI.subScreen = null;
    portalBreak(() => startRun(game, { mode: 'daily' }), 'play');
  };
  $('btnDailyBack').onclick = () => { AUDIO.play('click'); UI.subScreen = null; syncScreens(game); };

  // Challenges back
  $('btnChalBack').onclick = () => { AUDIO.play('click'); UI.subScreen = null; syncScreens(game); };

  // Shop tabs & back
  for (const tab of ['theme', 'skin', 'world']) {
    $('tab-' + tab).onclick = () => {
      AUDIO.unlock(); AUDIO.play('click');
      UI.shopTab = tab; renderShopScreen(game);
    };
  }
  $('btnShopBack').onclick = () => {
    AUDIO.play('click');
    game.preview.theme = null; game.preview.skin = null; game.preview.world = null;
    UI.subScreen = null;
    syncScreens(game);
  };

  // Settings controls
  $('btnSetSfx').onclick = () => {
    AUDIO.unlock();
    game.save.sfx = !game.save.sfx;
    writeSave(game.save); AUDIO.syncSettings(game.save);
    updateMuteButtons(game.save);
    if (game.save.sfx) AUDIO.play('click');
  };
  $('btnSetMusic').onclick = () => {
    AUDIO.unlock();
    game.save.music = !game.save.music;
    writeSave(game.save); AUDIO.syncSettings(game.save);
    updateMuteButtons(game.save);
    AUDIO.play('click');
  };
  $('btnResetSave').onclick = () => {
    AUDIO.unlock();
    if (!UI.resetArm) {
      UI.resetArm = true;
      $('btnResetSave').textContent = 'Confirm Reset?';
      return;
    }
    UI.resetArm = false;
    $('btnResetSave').textContent = 'Reset Save';
    resetSave(game.save);
    AUDIO.syncSettings(game.save);
    syncScreens(game);
  };
  $('btnSetBack').onclick = () => { AUDIO.play('click'); UI.subScreen = null; syncScreens(game); };

  // HUD buttons
  $('btnHudPause').onclick = e => {
    e.stopPropagation();
    AUDIO.unlock(); AUDIO.play('click');
    if (game.state === 'run') setGameState(game, 'pause');
  };
  $('btnHudMute').onclick = e => {
    e.stopPropagation();
    AUDIO.unlock();
    toggleGlobalMute(game);
  };

  // Pause buttons
  $('btnResume').onclick = () => {
    AUDIO.unlock(); AUDIO.play('click');
    portalBreak(() => setGameState(game, 'run'), 'resume');
  };
  $('btnPauseRestart').onclick = () => {
    AUDIO.unlock(); AUDIO.play('click');
    const opts = game.mode === 'challenge' && game.challenge
      ? { mode: 'challenge', challengeId: game.challenge.id }
      : { mode: game.mode };
    portalBreak(() => startRun(game, opts), 'play');
  };
  $('btnPauseSfx').onclick = () => {
    AUDIO.unlock();
    game.save.sfx = !game.save.sfx;
    writeSave(game.save); AUDIO.syncSettings(game.save);
    updateMuteButtons(game.save);
    if (game.save.sfx) AUDIO.play('click');
  };
  $('btnPauseMusic').onclick = () => {
    AUDIO.unlock();
    game.save.music = !game.save.music;
    writeSave(game.save); AUDIO.syncSettings(game.save);
    updateMuteButtons(game.save);
    AUDIO.play('click');
  };
  $('btnPauseHome').onclick = () => {
    AUDIO.unlock(); AUDIO.play('click');
    UI.subScreen = null;
    setupHomeShowcase(game);
  };

  // Revive modal buttons (Poki-compliant equally-sized No Thanks beside pink 🎬 button)
  $('btnReviveAd').onclick = () => {
    AUDIO.unlock();
    portalReward(ok => {
      if (ok) reviveWithHeart(game);
      else finalizeRun(game);
    });
  };
  $('btnReviveNo').onclick = () => {
    AUDIO.unlock(); AUDIO.play('click');
    finalizeRun(game);
  };

  // Results buttons
  $('btnResDouble').onclick = () => {
    AUDIO.unlock();
    portalReward(ok => {
      if (ok) {
        doubleResultCoins(game);
        renderResultsScreen(game);
      }
    });
  };
  $('btnResAgain').onclick = () => {
    AUDIO.unlock(); AUDIO.play('click');
    let opts = { mode: game.mode };
    if (game.mode === 'challenge' && game.challenge) {
      const nextId = (game.won && game.challenge.id < CHALLENGES.length) ? game.challenge.id + 1 : game.challenge.id;
      opts = { mode: 'challenge', challengeId: nextId };
    }
    portalBreak(() => startRun(game, opts), 'play');
  };
  $('btnResHome').onclick = () => {
    AUDIO.unlock(); AUDIO.play('click');
    UI.subScreen = null;
    setupHomeShowcase(game);
  };

  // One-input drop controls: tap/click anywhere on canvas or press Space
  const canvasEl = $('game');
  canvasEl.addEventListener('pointerdown', e => {
    if (PORTAL.ad) return;
    AUDIO.unlock();
    if (game.state === 'run') {
      if (e.cancelable) e.preventDefault();
      triggerDrop(game);
    }
  }, { passive: false });

  window.addEventListener('keydown', e => {
    if (PORTAL.ad) return;
    if (e.code === 'Space') {
      if (e.repeat) return;
      AUDIO.unlock();
      if (game.state === 'run') {
        e.preventDefault();
        triggerDrop(game);
      }
    } else if (e.code === 'Escape' || e.code === 'KeyP') {
      if (e.repeat) return;
      if (game.state === 'run') setGameState(game, 'pause');
      else if (game.state === 'pause') setGameState(game, 'run');
    } else if (e.code === 'KeyM') {
      if (e.repeat) return;
      AUDIO.unlock();
      toggleGlobalMute(game);
    }
  });

  // Pause & silence audio cleanly when tab loses focus
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (game.state === 'run') setGameState(game, 'pause');
      try { if (AUDIO.ctx && AUDIO.ctx.state === 'running') AUDIO.ctx.suspend(); } catch (_) {}
    } else {
      try { if (!PORTAL.ad && AUDIO.ctx && AUDIO.ctx.state === 'suspended') AUDIO.ctx.resume(); } catch (_) {}
    }
  });
  window.addEventListener('blur', () => {
    if (game.state === 'run') setGameState(game, 'pause');
  });
}
