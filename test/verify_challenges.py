import os, sys, json
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAIN_HTML = os.path.join(ROOT, 'dist', 'wobble-tower.html')

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True)
    page = browser.new_page(viewport={'width': 1100, 'height': 720})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto('file://' + MAIN_HTML)
    page.wait_for_function('() => window.__WT && window.__WT.game')

    results = page.evaluate("""() => {
      __WT.setManual(true);
      const out = [];
      for (const ch of CHALLENGES) {
        let best = null;
        // Allow up to 3 small timing-lead variations (realistic skilled player adapting to wind/moving tray)
        const leads = [0.46, 0.52, 0.40];
        for (const lead of leads) {
          __WT.start({ mode: 'challenge', challengeId: ch.id });
          for (let d = 0; d < 42 && __WT.game.state === 'run'; d++) {
            const w = __WT.game.world;
            const top = getTowerTop(w, true);
            const curTopX = top.block ? top.block.cx : w.platformX;
            // Skilled player waits for dropper to pass over predicted landing spot (countering wind & moving tray)
            let dropped = false;
            for (let t = 0; t < 600 && __WT.game.state === 'run'; t++) {
              const dr = __WT.game.dropper;
              if (dr.holding && dr.cooldown <= 0) {
                const mat = SPECIALS[dr.holding.special];
                const fallT = lead / Math.sqrt(mat.gravScale);
                const windDrift = 0.5 * (w.windForce * 0.50 * mat.swayBoost / mat.mass) * fallT * fallT;
                const predLandX = dr.x + dr.vx * 0.10 * fallT + windDrift;
                const liveTop = getTowerTop(w, true);
                const targetX = liveTop.block
                  ? liveTop.block.cx + w.platformVx * fallT * 0.92
                  : w.platformX + w.platformVx * fallT;
                if (Math.abs(predLandX - targetX) < 7.5) {
                  __WT.drop();
                  dropped = true;
                  break;
                }
              }
              __WT.step(1);
            }
            if (!dropped && __WT.game.state === 'run') __WT.drop();
            // Let block land & settle (up to 1.55s)
            for (let s = 0; s < 186 && __WT.game.state === 'run'; s++) __WT.step(1);
          }
          // Finish win_anim / collapse
          for (let f = 0; f < 220 && (__WT.game.state === 'win_anim' || __WT.game.state === 'collapse'); f++) __WT.step(1);
          const sn = __WT.snapshot();
          if (!best || (sn.won && !best.won) || (sn.won === best.won && sn.starsEarned > best.starsEarned) || (!best.won && sn.peakHeightM > best.peakHeightM)) {
            best = { id: ch.id, name: ch.name, goal: ch.targetHeight, maxB: ch.maxBlocks, ...sn };
          }
          if (sn.won && sn.starsEarned >= 2) break;
        }
        out.push(best);
      }
      return out;
    }""")

    won_count = 0
    for r in results:
        status = f"WIN ({r['starsEarned']}★)" if r['won'] else f"FAIL ({r['failReason']})"
        if r['won']: won_count += 1
        print(f"L{r['id']:02d} {r['name']:16s} goal={r['goal']:2d}m maxB={r['maxB']:2d} -> {status:11s} peak={r['peakHeightM']:4.1f}m dropped={r['blocksDropped']:2d} hearts={r['hearts']} perf={r['perfects']}")

    print(f"\nSOLVABLE CHALLENGES: {won_count} / {len(results)} | Errors: {errors}")
    browser.close()
    sys.exit(0 if won_count == len(results) and not errors else 1)
