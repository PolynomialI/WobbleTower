import os, sys, json
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HTML = 'file://' + os.path.join(ROOT, 'dist', 'wobble-tower.html')
SHOTS = os.path.join(ROOT, 'test', 'shots')
os.makedirs(SHOTS, exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True)
    page = browser.new_page(viewport={'width': 1100, 'height': 720})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)

    page.goto(HTML)
    page.wait_for_function('() => window.__WT && window.__WT.game')

    # 1. Test stacking 18 centered blocks in manual deterministic mode
    res = page.evaluate("""() => {
      __WT.setManual(true);
      __WT.start(1337);
      const log = [];
      for (let b = 0; b < 18; b++) {
        // Wait until dropper holds a block and passes near current tower top center
        let targetX = 0;
        const w = __WT.game.world;
        const top = getTowerTop(w);
        if (top.block) targetX = top.block.cx;
        let dropped = false;
        for (let t = 0; t < 480; t++) {
          const dr = __WT.game.dropper;
          if (dr.holding && dr.cooldown <= 0) {
            const predX = dr.x + dr.vx * 0.10 * 0.45;
            if (Math.abs(predX - targetX) < 6) {
              __WT.drop();
              dropped = true;
              break;
            }
          }
          __WT.step(1);
        }
        if (!dropped) {
          __WT.drop();
        }
        // Let block fall and settle (1.4s = 168 ticks)
        __WT.step(168);
        const snap = __WT.snapshot();
        log.push(snap);
        if (snap.state !== 'run') break;
      }
      __WT.render();
      // Check for NaNs across all active & trunk vertices
      let nans = 0;
      for (const b of __WT.game.world.blocks) {
        for (let i = 0; i < b.n; i++) {
          if (!Number.isFinite(b.px[i]) || !Number.isFinite(b.py[i])) nans++;
        }
      }
      for (const tb of __WT.game.world.trunk.blocks) {
        for (let i = 0; i < tb.n; i++) {
          if (!Number.isFinite(tb.wx[i]) || !Number.isFinite(tb.wy[i])) nans++;
        }
      }
      // Check resting overlap / jitter: measure max vertex speed across settled blocks
      let maxSpeed = 0;
      for (const b of __WT.game.world.blocks) {
        for (let i = 0; i < b.n; i++) {
          const sp = Math.hypot(b.vx[i], b.vy[i]);
          if (sp > maxSpeed) maxSpeed = sp;
        }
      }
      return { log, nans, maxSpeed: +maxSpeed.toFixed(2) };
    }""")
    page.screenshot(path=os.path.join(SHOTS, 'slice_18blocks.png'))
    print('=== 18-BLOCK CENTERED STACK ===')
    for i, s in enumerate(res['log']):
        print(f"Drop {i+1:2d}: state={s['state']} h={s['heightM']}m stacked={s['blocksStacked']} soft={s['softCount']} trunk={s['trunkCount']} bonds={s['bonds']} ang={s['trunkAngleDeg']}° perf={s['perfects']} lock={s['gelLocks']} hearts={s['hearts']}")
    print(f"NaNs: {res['nans']}, maxRestSpeed: {res['maxSpeed']} px/s")

    # 2. Test intentional off-center leaning -> topple & camera pullback
    topple_res = page.evaluate("""() => {
      __WT.start(2026);
      const log = [];
      for (let b = 0; b < 14; b++) {
        const w = __WT.game.world;
        const top = getTowerTop(w);
        // Deliberately stack progressively further right after block 3 to induce dramatic lean/topple
        const targetX = b < 3 ? 0 : (top.block ? top.block.cx + 26 : 26);
        for (let t = 0; t < 480; t++) {
          const dr = __WT.game.dropper;
          if (dr.holding && dr.cooldown <= 0 && Math.abs(dr.x - targetX) < 9) {
            __WT.drop();
            break;
          }
          __WT.step(1);
        }
        __WT.step(150);
        const s = __WT.snapshot();
        log.push(s);
        if (s.state !== 'run') break;
      }
      // Advance a bit into collapse for dramatic screenshot
      if (__WT.game.state === 'collapse') __WT.step(80);
      __WT.render();
      return { log, final: __WT.snapshot(), cam: __WT.game.cam };
    }""")
    page.screenshot(path=os.path.join(SHOTS, 'slice_topple.png'))
    print('\n=== OFF-CENTER TOPPLE TEST ===')
    for i, s in enumerate(topple_res['log']):
        print(f"Drop {i+1:2d}: state={s['state']} h={s['heightM']}m peak={s['peakHeightM']}m stacked={s['blocksStacked']} ang={s['trunkAngleDeg']}° hearts={s['hearts']} fail={s['failReason']}")
    print('Final:', topple_res['final'], 'Cam zoom:', round(topple_res['cam']['zoom'], 3))
    print('Errors:', errors)
    browser.close()
    sys.exit(1 if errors or res['nans'] > 0 else 0)
