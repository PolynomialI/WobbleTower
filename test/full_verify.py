import os, sys, json
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')
MAIN_HTML = os.path.join(DIST, 'wobble-tower.html')
POKI_HTML = os.path.join(DIST, 'poki', 'index.html')
CG_HTML = os.path.join(DIST, 'crazygames', 'index.html')
SHOTS = os.path.join(ROOT, 'test', 'shots')
os.makedirs(SHOTS, exist_ok=True)

fails = 0
def check(cond, msg):
    global fails
    print(('OK   ' if cond else 'FAIL ') + msg)
    if not cond:
        fails += 1

# 0. Bundle size & build deliverables check
main_kb = os.path.getsize(MAIN_HTML) / 1024
check(main_kb < 2048, f'Standalone HTML size = {main_kb:.1f} KB (< 2048 KB)')
for rel in ['wobble-tower.html', 'poki/index.html', 'crazygames/index.html', 'wobble-tower-web.zip', 'wobble-tower-poki.zip']:
    check(os.path.exists(os.path.join(DIST, rel)), f'Build artifact exists: dist/{rel}')

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path='/usr/bin/google-chrome',
        headless=True,
        args=['--autoplay-policy=no-user-gesture-required']
    )

    # ================================================================
    # 1. DESKTOP 1100x720: Home, Gameplay, Specials, Wind, Tall Space,
    #    Results, Challenges, Shop + Zero External Requests + Zero Errors
    # ================================================================
    ctx = browser.new_context(viewport={'width': 1100, 'height': 720})
    page = ctx.new_page()
    errors = []
    ext_reqs = []
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('console', lambda m: errors.append(f'console.error: {m.text}') if m.type == 'error' else None)
    page.on('request', lambda r: ext_reqs.append(r.url) if r.url.startswith('http') else None)

    page.goto('file://' + MAIN_HTML)
    page.wait_for_function('() => window.__WT && window.__WT.game && window.__WT.game.state === "home"')
    page.wait_for_timeout(350)
    page.screenshot(path=os.path.join(SHOTS, 'desktop_home.png'))

    check(len(ext_reqs) == 0, f'Zero external network requests in standalone build (got {len(ext_reqs)})')
    check(page.evaluate('() => !__WT.portal.sdk && !portalAds()'), 'Standalone stub active with no portal SDK')

    # Verify all Home buttons fit inside 1100x720 viewport
    home_fit = page.evaluate("""() => {
      const ids = ['btnPlay', 'btnDaily', 'btnChallenges', 'btnShop', 'btnSettings', 'btnHomeMute'];
      const bad = [];
      for (const id of ids) {
        const r = document.getElementById(id).getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0 || r.left < 0 || r.top < 0 || r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1) {
          bad.push({ id, r: [r.left, r.top, r.right, r.bottom] });
        }
      }
      return bad;
    }""")
    check(len(home_fit) == 0, f'Desktop 1100x720 Home buttons fit in viewport: {home_fit}')

    # Verify Challenges screen & screenshot
    page.click('#btnChallenges')
    page.wait_for_timeout(150)
    chal_count = page.evaluate('() => document.querySelectorAll("#chalGrid .chal-card").length')
    check(chal_count == 24, f'Challenges grid renders all 24 handmade levels (got {chal_count})')
    page.screenshot(path=os.path.join(SHOTS, 'desktop_challenges.png'))
    page.click('#btnChalBack')

    # Verify Shop live try-on preview, Project Gel Blobs tab, bottom Buy bar & persistence
    page.evaluate('() => { __WT.game.save.coins = 500; writeSave(__WT.game.save); syncScreens(__WT.game); }')
    page.click('#btnShop')
    page.wait_for_timeout(150)
    # Blobs tab opens first: click Chef -> previews live, click bottom golden Buy bar to purchase!
    page.click('#shopGrid .shop-card[data-id="chef"]')
    page.wait_for_timeout(100)
    page.screenshot(path=os.path.join(SHOTS, 'desktop_shop_skins.png'))
    page.click('#btnShopAction')
    # Switch to Gel Themes tab: click locked Gummy -> live try-on preview without spending coins!
    page.click('#tab-theme')
    page.click('#shopGrid .shop-card[data-id="gummy"]')
    prev_chk = page.evaluate('() => ({ previewTheme: __WT.game.preview.theme, savedTheme: __WT.game.save.theme, coins: __WT.game.save.coins })')
    check(prev_chk['previewTheme'] == 'gummy' and prev_chk['savedTheme'] == 'jelly' and prev_chk['coins'] == 465, f'Locked Shop item activates live try-on preview: {prev_chk}')

    # Two clicks buys & equips Pudding (40c) and Sunset (55c)
    page.click('#shopGrid .shop-card[data-id="pudding"]')
    page.click('#shopGrid .shop-card[data-id="pudding"]')
    page.click('#tab-world')
    page.click('#shopGrid .shop-card[data-id="sunset"]')
    page.click('#shopGrid .shop-card[data-id="sunset"]')
    page.wait_for_timeout(150)
    page.screenshot(path=os.path.join(SHOTS, 'desktop_shop.png'))

    # Preview locked Candy Cosmos then hit Back -> preview must clear!
    page.click('#shopGrid .shop-card[data-id="candy"]')
    page.click('#btnShopBack')
    prev_cleared = page.evaluate('() => !__WT.game.preview.theme && !__WT.game.preview.skin && !__WT.game.preview.world')
    check(prev_cleared, 'Leaving Shop clears temporary locked-item previews')

    shop_state = page.evaluate('() => ({ coins: __WT.game.save.coins, theme: __WT.game.save.theme, skin: __WT.game.save.skin, world: __WT.game.save.world })')
    check(shop_state == {'coins': 370, 'theme': 'pudding', 'skin': 'chef', 'world': 'sunset'}, f'Shop purchases & equips correctly: {shop_state}')

    # Reload and verify save persistence
    page.reload()
    page.wait_for_function('() => window.__WT && window.__WT.game.state === "home"')
    reloaded = page.evaluate('() => ({ coins: __WT.game.save.coins, theme: __WT.game.save.theme, skin: __WT.game.save.skin, world: __WT.game.save.world })')
    check(reloaded == shop_state, f'Save persists across page reload: {reloaded}')

    # Reset back to classic fruit jelly + aqua blob for clean gameplay screenshots
    page.evaluate('() => { __WT.game.save.theme = "jelly"; __WT.game.save.skin = "aqua"; __WT.game.save.world = "classic"; __WT.game.save.runsPlayed = 0; writeSave(__WT.game.save); syncScreens(__WT.game); }')

    # Play an active mid-run stack (Kitchen -> Clouds with specials & wind!) and capture gameplay + Clouds screenshots
    gp = page.evaluate("""() => {
      __WT.setManual(true);
      __WT.start({ mode: 'endless', seed: 2026 });
      const specials = ['normal','normal','sticky','normal','heavy','normal','bouncy','normal','slippery','normal','balloon','normal','normal'];
      const shapes = ['bar','cube','cube','bar','cube','dome','bar','cube','bar','dome','cube','round','cube'];
      for (let i = 0; i < 6 && __WT.game.state === 'run'; i++) {
        const top = getTowerTop(__WT.game.world, true);
        const tx = top.block ? top.block.cx : 0;
        const dr = __WT.game.dropper;
        if (dr.holding) {
          dr.holding.shape = shapes[i];
          dr.holding.special = specials[i];
          dr.holding.rotSteps = 0;
          dr.holding.colorIdx = i % 3;
        }
        dr.x = tx + (i % 2 === 0 ? 4 : -4);
        dr.vx = 60;
        dr.cooldown = 0;
        __WT.drop();
        __WT.step(145);
      }
      __WT.game.world.windTarget = 120;
      __WT.game.world.windForce = 105;
      __WT.step(20);
      __WT.render();
      return __WT.snapshot();
    }""")
    page.screenshot(path=os.path.join(SHOTS, 'desktop_gameplay.png'))
    # Continue climbing into Clouds altitude (~26m) to verify Clouds layer & hot-air balloons
    clouds_gp = page.evaluate("""() => {
      const specials = ['bouncy','normal','slippery','normal','balloon','normal','sticky','normal','heavy','normal','normal','normal'];
      const shapes = ['bar','cube','bar','dome','cube','round','cube','bar','cube','dome','cube','bar'];
      for (let i = 0; i < 12 && __WT.game.state === 'run'; i++) {
        const top = getTowerTop(__WT.game.world, true);
        const tx = top.block ? top.block.cx : 0;
        const dr = __WT.game.dropper;
        if (dr.holding) {
          dr.holding.shape = shapes[i];
          dr.holding.special = specials[i];
          dr.holding.rotSteps = 0;
          dr.holding.colorIdx = i % 4;
        }
        dr.x = tx;
        dr.vx = 0;
        dr.cooldown = 0;
        __WT.drop();
        __WT.step(145);
      }
      __WT.game.world.windTarget = 115;
      __WT.game.world.windForce = 105;
      __WT.step(20);
      __WT.render();
      return __WT.snapshot();
    }""")
    page.screenshot(path=os.path.join(SHOTS, 'desktop_clouds.png'))
    check(clouds_gp['blocksStacked'] >= 15 and clouds_gp['state'] == 'run', f'Gameplay stack with all 4 shapes & 5 specials stable through Clouds: {clouds_gp}')

    # Verify Space transition + 55+ block benchmark on FULL glossy renderer!
    perf = page.evaluate("""() => {
      __WT.setManual(true);
      __WT.start({ mode: 'endless', seed: 777 });
      for (let i = 0; i < 58 && __WT.game.state === 'run'; i++) {
        const top = getTowerTop(__WT.game.world, true);
        const tx = top.block ? top.block.cx : 0;
        const dr = __WT.game.dropper;
        if (dr.holding) {
          dr.holding.shape = (i % 3 === 0) ? 'bar' : 'cube';
          dr.holding.special = 'normal';
          dr.holding.rotSteps = 0;
          dr.holding.colorIdx = i % 2;
        }
        dr.x = tx;
        dr.vx = 0;
        dr.cooldown = 0;
        __WT.drop();
        for (let k = 0; k < 120; k++) {
          __WT.game.world.windTarget = 0;
          __WT.game.world.windForce = 0;
          __WT.step(1);
        }
      }
      __WT.render();
      const snap = __WT.snapshot();
      const times = [];
      for (let f = 0; f < 120; f++) {
        const t0 = performance.now();
        __WT.step(2);
        __WT.render();
        times.push(performance.now() - t0);
      }
      times.sort((a, b) => a - b);
      const avg = times.reduce((s, v) => s + v, 0) / times.length;
      return { snap, avgMs: +avg.toFixed(3), p95Ms: +times[Math.floor(times.length * 0.95)].toFixed(3), maxMs: +times[times.length - 1].toFixed(3) };
    }""")
    page.screenshot(path=os.path.join(SHOTS, 'desktop_space_tall.png'))
    check(perf['snap']['blocksStacked'] >= 55 and perf['avgMs'] < 12.0, f"55+ block glossy benchmark: stacked={perf['snap']['blocksStacked']} h={perf['snap']['heightM']}m avg={perf['avgMs']}ms p95={perf['p95Ms']}ms max={perf['maxMs']}ms")

    # Trigger collapse & verify buckling trunk shatter + Results screen with full tower pulled back!
    res_snap = page.evaluate("""() => {
      const preTrunk = __WT.game.world.trunk.blocks.length;
      const preSoft = __WT.game.world.blocks.length;
      beginCollapse(__WT.game, 'topple');
      const postTrunk = __WT.game.world.trunk.blocks.length;
      const postSoft = __WT.game.world.blocks.length;
      __WT.step(210);
      __WT.render();
      return { snap: __WT.snapshot(), shattered: (preTrunk - postTrunk), postSoft, preSoft };
    }""")
    page.screenshot(path=os.path.join(SHOTS, 'desktop_results.png'))
    check(res_snap['shattered'] >= 5 and res_snap['postSoft'] > res_snap['preSoft'], f"Tall collapse buckles top trunk blocks into live tumbling soft bodies (shattered={res_snap['shattered']})")
    check(res_snap['snap']['state'] == 'results' and res_snap['snap']['coinsEarned'] > 0, f"Collapse transitions cleanly to Results with coins: {res_snap['snap']}")

    # ================================================================
    # 2. DETERMINISM, 50-RUN FULL-GAME NOISY BOT, DAILY & CHALLENGES
    # ================================================================
    det = page.evaluate("""() => {
      __WT.setManual(true);
      const runDaily = () => {
        __WT.start({ mode: 'daily' });
        const drops = [6, 195, 385, 580, 775, 965, 1160, 1355, 1550, 1745];
        let di = 0;
        for (let t = 0; t < 2000; t++) {
          if (di < drops.length && t === drops[di]) { __WT.drop(); di++; }
          __WT.step(1);
        }
        const pts = [];
        for (const tb of __WT.game.world.trunk.blocks) for (let i = 0; i < tb.n; i++) pts.push(tb.wx[i], tb.wy[i]);
        for (const b of __WT.game.world.blocks) for (let i = 0; i < b.n; i++) pts.push(b.px[i], b.py[i]);
        return { seed: __WT.game.seed, pts, snap: __WT.snapshot() };
      };
      const a = runDaily(), b = runDaily();
      let maxDiff = 0;
      if (a.pts.length === b.pts.length) {
        for (let i = 0; i < a.pts.length; i++) maxDiff = Math.max(maxDiff, Math.abs(a.pts[i] - b.pts[i]));
      } else maxDiff = 999;
      return { seedA: a.seed, seedB: b.seed, count: a.pts.length, maxDiff };
    }""")
    check(det['seedA'] == det['seedB'] and det['maxDiff'] == 0 and det['count'] > 0, f'Daily Tower bit-exact determinism: {det}')

    # Full-game 50-run noisy-timing bot (all shapes, specials & wind!)
    bot = page.evaluate("""() => {
      __WT.setManual(true);
      const brng = createRng(77777);
      const heights = [];
      const reasons = { hearts: 0, topple: 0, cap: 0 };
      const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-7, brng.next()))) * Math.cos(2 * Math.PI * brng.next());

      for (let run = 0; run < 50; run++) {
        __WT.start({ mode: 'endless', seed: 5000 + run * 3571 });
        for (let d = 0; d < 45 && __WT.game.state === 'run'; d++) {
          const top = getTowerTop(__WT.game.world, true);
          const tx = top.block ? top.block.cx : 0;
          const jitter = Math.round(gauss() * 8.0); // ~67ms human timing jitter
          let wait = -1;
          for (let t = 0; t < 480 && __WT.game.state === 'run'; t++) {
            const dr = __WT.game.dropper;
            if (wait >= 0) {
              if (wait === 0) { __WT.drop(); break; }
              wait--;
            } else if (dr.holding && dr.cooldown <= 0) {
              const predX = dr.x + dr.vx * 0.10 * 0.42;
              if (Math.abs(predX - tx) < 8) {
                if (jitter <= 0) { __WT.drop(); break; }
                wait = jitter;
              }
            }
            __WT.step(1);
          }
          for (let s = 0; s < 165 && __WT.game.state === 'run'; s++) __WT.step(1);
        }
        const sn = __WT.snapshot();
        heights.push(sn.peakHeightM);
        if (sn.failReason === 'hearts') reasons.hearts++;
        else if (sn.failReason === 'topple') reasons.topple++;
        else reasons.cap++;
      }
      heights.sort((a, b) => a - b);
      const mean = heights.reduce((a, b) => a + b, 0) / heights.length;
      return {
        runs: heights.length,
        min: heights[0],
        p25: heights[12],
        median: heights[25],
        mean: +mean.toFixed(1),
        p75: heights[37],
        max: heights[49],
        reasons
      };
    }""")
    print('50-run full-game bot stats:', json.dumps(bot))
    check(10.0 <= bot['median'] <= 32.0 and bot['min'] >= 4.0, f"50-run noisy-timing bot balanced: median={bot['median']}m mean={bot['mean']}m range=[{bot['min']}m, {bot['max']}m]")

    # Challenge 1 completion + stars + moving platform (Ch 5) + wind (Ch 17)
    chal_checks = page.evaluate("""() => {
      __WT.setManual(true);
      // Clear Challenge 1 (10m in 8 blocks)
      __WT.start({ mode: 'challenge', challengeId: 1 });
      for (let i = 0; i < 8 && __WT.game.state === 'run'; i++) {
        const top = getTowerTop(__WT.game.world, true);
        const dr = __WT.game.dropper;
        dr.x = top.block ? top.block.cx : 0; dr.vx = 0; dr.cooldown = 0;
        __WT.drop();
        __WT.step(145);
      }
      __WT.step(200); // finish win_anim -> results
      const ch1 = __WT.snapshot();

      // Verify Challenge 5 moving platform actually moves
      __WT.start({ mode: 'challenge', challengeId: 5 });
      __WT.step(120);
      const ch5PlatX = __WT.game.world.platformX;

      // Verify Challenge 17 wind actually blows
      __WT.start({ mode: 'challenge', challengeId: 17 });
      __WT.step(400);
      const ch17Wind = __WT.game.world.windForce;

      return { ch1, ch5PlatX: +ch5PlatX.toFixed(1), ch17Wind: +ch17Wind.toFixed(1) };
    }""")
    check(chal_checks['ch1']['won'] and chal_checks['ch1']['starsEarned'] >= 1, f"Challenge 1 win & stars: {chal_checks['ch1']}")
    check(abs(chal_checks['ch5PlatX']) > 5, f"Challenge 5 moving platform active: platformX={chal_checks['ch5PlatX']}")
    check(abs(chal_checks['ch17Wind']) > 10, f"Challenge 17 wind gusts active: windForce={chal_checks['ch17Wind']}")

    # Corrupt save recovery test
    corrupt_ok = page.evaluate("""() => {
      localStorage.setItem(SAVE_KEY, '{corrupt json!!!');
      const s1 = loadSave();
      localStorage.setItem(SAVE_KEY, JSON.stringify({ coins: -999, bestEndlessM: 'NaN', theme: 'bogus', unlockedSkins: [123, 'fake'], challengeStars: { '1': 99 } }));
      const s2 = loadSave();
      return {
        s1Valid: s1.coins === 0 && s1.theme === 'jelly' && s1.skin === 'aqua',
        s2Valid: s2.coins === 0 && s2.bestEndlessM === 0 && s2.theme === 'jelly' && s2.challengeStars['1'] === 3
      };
    }""")
    check(corrupt_ok['s1Valid'] and corrupt_ok['s2Valid'], f'Corrupt save recovery sanitized cleanly: {corrupt_ok}')

    check(len(errors) == 0, f'Zero desktop console/page errors: {errors}')
    ctx.close()

    # ================================================================
    # 3. MOBILE LANDSCAPE 640x360 (TOUCH) & PORTRAIT 360x640 (ROTATE!)
    # ================================================================
    mctx = browser.new_context(viewport={'width': 640, 'height': 360}, has_touch=True, is_mobile=True)
    mpage = mctx.new_page()
    merrs = []
    mpage.on('pageerror', lambda e: merrs.append(str(e)))
    mpage.goto('file://' + MAIN_HTML)
    mpage.wait_for_function('() => window.__WT && window.__WT.game.state === "home"')
    mpage.wait_for_timeout(300)
    mpage.screenshot(path=os.path.join(SHOTS, 'mobile_home_640x360.png'))

    m_home_fit = mpage.evaluate("""() => {
      const ids = ['btnPlay', 'btnDaily', 'btnChallenges', 'btnShop'];
      const bad = [];
      for (const id of ids) {
        const r = document.getElementById(id).getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0 || r.right > window.innerWidth + 2 || r.bottom > window.innerHeight + 2) {
          bad.push({ id, r: [r.left, r.top, r.right, r.bottom] });
        }
      }
      return { bad, rotateVis: getComputedStyle(document.getElementById('rotate')).display };
    }""")
    check(len(m_home_fit['bad']) == 0 and m_home_fit['rotateVis'] == 'none', f'Mobile 640x360 landscape Home fits & rotate hidden: {m_home_fit}')

    # Tap Play + drop via touch!
    mpage.tap('#btnPlay')
    mpage.wait_for_function('() => __WT.game.state === "run"')
    mpage.wait_for_timeout(200)
    mpage.tap('#game', position={'x': 320, 'y': 200})
    mpage.wait_for_timeout(700)
    mpage.tap('#game', position={'x': 320, 'y': 200})
    mpage.wait_for_timeout(500)
    mpage.screenshot(path=os.path.join(SHOTS, 'mobile_gameplay_640x360.png'))
    m_dropped = mpage.evaluate('() => __WT.game.blocksDropped')
    check(m_dropped >= 2, f'Touch tap drops blocks cleanly on 640x360 mobile (dropped={m_dropped})')

    # Mobile results screenshot
    mpage.evaluate('() => { __WT.setManual(true); beginCollapse(__WT.game, "hearts"); __WT.step(200); __WT.render(); }')
    mpage.screenshot(path=os.path.join(SHOTS, 'mobile_results_640x360.png'))
    m_res_fit = mpage.evaluate("""() => {
      const r = document.querySelector('#scrResults .results-card').getBoundingClientRect();
      return { ok: r.top >= 0 && r.bottom <= window.innerHeight + 2 && r.right <= window.innerWidth + 2, rect: [r.left, r.top, r.right, r.bottom] };
    }""")
    check(m_res_fit['ok'], f'Mobile 640x360 Results card fits cleanly: {m_res_fit}')
    mctx.close()

    # Portrait 360x640 touch -> must show #rotate overlay!
    pctx = browser.new_context(viewport={'width': 360, 'height': 640}, has_touch=True, is_mobile=True)
    ppage = pctx.new_page()
    ppage.goto('file://' + MAIN_HTML)
    ppage.wait_for_function('() => window.__WT')
    rot_disp = ppage.evaluate('() => getComputedStyle(document.getElementById("rotate")).display')
    ppage.screenshot(path=os.path.join(SHOTS, 'mobile_portrait_360x640.png'))
    check(rot_disp == 'grid', f'Portrait 360x640 touch shows rotate-phone overlay (display={rot_disp})')
    pctx.close()

    # ================================================================
    # 4. PORTAL ADAPTER TESTS: Poki Mock, CrazyGames Mock & Ad-Block
    # ================================================================
    # 4a. Mocked Poki SDK
    poki_ctx = browser.new_context(viewport={'width': 1100, 'height': 720})
    poki_pg = poki_ctx.new_page()
    poki_pg.add_init_script("""(() => {
      window.__poki = { log: [], rewardOk: true };
      window.PokiSDK = {
        init: () => { __poki.log.push('init'); return Promise.resolve(); },
        gameLoadingFinished: () => __poki.log.push('loaded'),
        gameplayStart: () => __poki.log.push('start'),
        gameplayStop: () => __poki.log.push('stop'),
        commercialBreak: cb => { __poki.log.push('break'); if (cb) cb(); return new Promise(r => setTimeout(r, 40)); },
        rewardedBreak: cb => { __poki.log.push('reward'); if (cb) cb(); return new Promise(r => setTimeout(() => r(__poki.rewardOk), 40)); }
      };
    })();""")
    poki_pg.goto('file://' + MAIN_HTML)
    poki_pg.wait_for_function('() => window.__WT && window.__WT.game.state === "home"')
    poki_pg.click('#btnPlay')
    poki_pg.wait_for_function('() => __WT.game.state === "run"')
    # Trigger a drop then collapse -> should open Revive modal with equally-sized No Thanks + pink 🎬 button!
    poki_pg.evaluate("""() => {
      __WT.setManual(true);
      __WT.drop();
      __WT.step(140);
      beginCollapse(__WT.game, 'hearts');
      __WT.step(200);
    }""")
    rev = poki_pg.evaluate("""() => {
      const a = document.getElementById('btnReviveAd').getBoundingClientRect();
      const b = document.getElementById('btnReviveNo').getBoundingClientRect();
      return { st: __WT.game.state, wa: a.width, wb: b.width, ha: a.height, hb: b.height };
    }""")
    check(rev['st'] == 'revive' and rev['wb'] >= rev['wa'] - 1, f'Poki Revive modal shows with equally sized No Thanks: {rev}')
    poki_pg.click('#btnReviveAd')
    poki_pg.wait_for_function('() => __WT.game.state === "run"')
    check(poki_pg.evaluate('() => __WT.game.hearts === 1 && __WT.game.adRevived'), 'Poki rewarded +1 Heart restores tower & grants 1 heart once')
    # Second collapse goes straight to Results with 🎬 2x Coins
    poki_pg.evaluate('() => { beginCollapse(__WT.game, "hearts"); __WT.step(200); }')
    before_c = poki_pg.evaluate('() => ({ coins: __WT.game.save.coins, earned: __WT.game.coinsEarned, btnHidden: document.getElementById("btnResDouble").hidden })')
    poki_pg.click('#btnResDouble')
    poki_pg.wait_for_function('() => __WT.game.adDoubled')
    after_c = poki_pg.evaluate('() => ({ coins: __WT.game.save.coins, log: __poki.log.join(" ") })')
    check(not before_c['btnHidden'] and after_c['coins'] == before_c['coins'] + before_c['earned'], f"Poki 2x Coins works & lifecycle logged: {after_c['log']}")
    poki_ctx.close()

    # 4b. Mocked CrazyGames SDK v3
    cg_ctx = browser.new_context(viewport={'width': 1100, 'height': 720})
    cg_pg = cg_ctx.new_page()
    cg_pg.add_init_script("""(() => {
      window.__cg = { log: [], store: {}, listener: null };
      window.CrazyGames = { SDK: {
        environment: 'local',
        init: () => { __cg.log.push('init'); return Promise.resolve(); },
        game: {
          settings: { muteAudio: false },
          loadingStart: () => __cg.log.push('loadStart'),
          loadingStop: () => __cg.log.push('loadStop'),
          gameplayStart: () => __cg.log.push('start'),
          gameplayStop: () => __cg.log.push('stop'),
          happytime: () => __cg.log.push('happy'),
          addSettingsChangeListener: fn => { __cg.listener = fn; }
        },
        data: {
          getItem: k => (__cg.store[k] ?? null),
          setItem: (k, v) => { __cg.store[k] = String(v); },
          removeItem: k => { delete __cg.store[k]; }
        },
        ad: {
          hasAdblock: () => Promise.resolve(false),
          requestAd: (type, cb) => {
            __cg.log.push('ad:' + type);
            setTimeout(() => { cb.adStarted(); setTimeout(() => cb.adFinished(), 30); }, 20);
          }
        }
      }};
    })();""")
    cg_pg.goto('file://' + MAIN_HTML)
    cg_pg.wait_for_function('() => window.__WT && window.__WT.game.state === "home"')
    cg_pg.click('#btnPlay')
    cg_pg.wait_for_function('() => __WT.game.state === "run"')
    # Pause -> Resume must NOT trigger midgame ad on CrazyGames!
    cg_pg.click('#btnHudPause')
    cg_pg.click('#btnResume')
    cg_pg.wait_for_timeout(100)
    cg_log = cg_pg.evaluate("""() => {
      __cg.listener({ muteAudio: true });
      return { log: __cg.log.join(' '), mute: PORTAL.mute, kind: PORTAL.kind, hasData: !!PORTAL.data };
    }""")
    check(cg_log['kind'] == 'crazy' and cg_log['mute'] and cg_log['hasData'] and cg_log['log'].count('ad:midgame') == 1, f'CrazyGames SDK v3 lifecycle, Data module & muteAudio verified: {cg_log}')
    cg_ctx.close()

    # 4c. Poki build behind ad-blocker (poki.com blocked -> plays cleanly with no errors!)
    blk_ctx = browser.new_context(viewport={'width': 1100, 'height': 720})
    blk_pg = blk_ctx.new_page()
    blk_errs = []
    blk_pg.on('pageerror', lambda e: blk_errs.append(str(e)))
    blk_pg.route('**/*poki.com/**', lambda r: r.abort())
    blk_pg.goto('file://' + POKI_HTML)
    blk_pg.wait_for_function('() => window.__WT && window.__WT.game.state === "home"')
    blk_pg.click('#btnPlay')
    blk_pg.wait_for_function('() => __WT.game.state === "run"')
    check(len(blk_errs) == 0 and blk_pg.evaluate('() => !portalAds()'), f'Poki build works cleanly with SDK blocked (errors={blk_errs})')
    blk_ctx.close()

    browser.close()

print(f'\nTOTAL FAILURES: {fails}')
sys.exit(1 if fails else 0)
