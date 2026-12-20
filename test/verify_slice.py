import os, sys, json
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HTML = 'file://' + os.path.join(ROOT, 'dist', 'wobble-tower.html')

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True)
    page = browser.new_page(viewport={'width': 1100, 'height': 720})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)

    page.goto(HTML)
    page.wait_for_function('() => window.__WT && window.__WT.game')

    # 1. Bit-for-bit determinism check
    det = page.evaluate("""() => {
      __WT.setManual(true);
      const runSeq = () => {
        __WT.start(424242);
        const dropTicks = [5, 190, 385, 575, 770, 960, 1155, 1340, 1545, 1730, 1925, 2110];
        let di = 0;
        for (let t = 0; t < 2400; t++) {
          if (di < dropTicks.length && t === dropTicks[di]) {
            __WT.drop();
            di++;
          }
          __WT.step(1);
        }
        const w = __WT.game.world;
        const pts = [];
        for (const tb of w.trunk.blocks) {
          for (let i = 0; i < tb.n; i++) pts.push(tb.wx[i], tb.wy[i]);
        }
        for (const b of w.blocks) {
          for (let i = 0; i < b.n; i++) pts.push(b.px[i], b.py[i]);
        }
        return { snap: __WT.snapshot(), pts };
      };
      const a = runSeq();
      const b = runSeq();
      let maxDiff = 0;
      const sameLen = a.pts.length === b.pts.length;
      if (sameLen) {
        for (let i = 0; i < a.pts.length; i++) {
          const d = Math.abs(a.pts[i] - b.pts[i]);
          if (d > maxDiff) maxDiff = d;
        }
      }
      return { sameLen, count: a.pts.length, maxDiff, snapA: a.snap, snapB: b.snap };
    }""")
    print('=== DETERMINISM CHECK ===')
    print(f"Matched vertex count={det['count']} (sameLen={det['sameLen']}), maxDiff={det['maxDiff']}")
    assert det['sameLen'] and det['maxDiff'] == 0, f"Determinism failed: {det}"

    # 2. 50-run noisy-timing bot (average player: ~±75ms timing jitter)
    bot = page.evaluate("""() => {
      __WT.setManual(true);
      const botRng = createRng(99999);
      const heights = [];
      const blocks = [];
      const reasons = { hearts: 0, topple: 0, cap: 0 };

      for (let run = 0; run < 50; run++) {
        __WT.start(1000 + run * 7919);
        // Box-Muller Gaussian timing jitter in ticks (1 tick = 8.33ms -> sigma=9 ticks = 75ms)
        const gauss = () => {
          const u1 = Math.max(1e-7, botRng.next());
          const u2 = botRng.next();
          return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        };
        for (let d = 0; d < 40 && __WT.game.state === 'run'; d++) {
          const top = getTowerTop(__WT.game.world, true);
          const targetX = top.block ? top.block.cx : 0;
          // Human-like timing offset (delay/early by Gaussian ticks)
          const jitterTicks = Math.round(gauss() * 8.5);
          let waitAfterCross = -1;
          for (let t = 0; t < 480 && __WT.game.state === 'run'; t++) {
            const dr = __WT.game.dropper;
            if (waitAfterCross >= 0) {
              if (waitAfterCross === 0) { __WT.drop(); break; }
              waitAfterCross--;
            } else if (dr.holding && dr.cooldown <= 0) {
              const predX = dr.x + dr.vx * 0.10 * 0.42;
              if (Math.abs(predX - targetX) < 8) {
                if (jitterTicks <= 0) { __WT.drop(); break; }
                waitAfterCross = jitterTicks;
              }
            }
            __WT.step(1);
          }
          // Step until landed or settled (up to 1.35s)
          for (let s = 0; s < 162 && __WT.game.state === 'run'; s++) {
            __WT.step(1);
          }
        }
        const snap = __WT.snapshot();
        heights.push(snap.peakHeightM);
        blocks.push(snap.blocksStacked);
        if (snap.failReason === 'hearts') reasons.hearts++;
        else if (snap.failReason === 'topple') reasons.topple++;
        else reasons.cap++;
      }
      heights.sort((a, b) => a - b);
      const mean = heights.reduce((s, v) => s + v, 0) / heights.length;
      return {
        runs: heights.length,
        min: heights[0],
        p25: heights[Math.floor(heights.length * 0.25)],
        median: heights[Math.floor(heights.length * 0.5)],
        mean: +mean.toFixed(1),
        p75: heights[Math.floor(heights.length * 0.75)],
        max: heights[heights.length - 1],
        reasons
      };
    }""")
    print('\n=== 50-RUN NOISY-TIMING BOT (sigma=71ms) ===')
    print(json.dumps(bot, indent=2))

    # 3. 55-block tall tower frame-time benchmark
    perf = page.evaluate("""() => {
      __WT.setManual(true);
      __WT.start(777);
      // Force safe cubes/bars to cleanly construct a 55+ block tower and benchmark live frame time
      let stacked = 0;
      for (let i = 0; i < 60 && __WT.game.state === 'run'; i++) {
        const w = __WT.game.world;
        const top = getTowerTop(w, true);
        const tx = top.block ? top.block.cx : 0;
        const dr = __WT.game.dropper;
        // Override held shape to cube/bar so we deterministically reach 55+ blocks
        if (dr.holding) {
          dr.holding.shape = (i % 3 === 0) ? 'bar' : 'cube';
          dr.holding.rotSteps = 0;
          dr.holding.colorIdx = i % 2; // encourage gel bonds
        }
        dr.x = tx;
        dr.vx = 0;
        dr.cooldown = 0;
        __WT.drop();
        __WT.step(120);
        stacked = getTotalSettledCount(w);
      }
      const before = __WT.snapshot();
      // Measure 120 full frames (each frame = 2 physics ticks at 120Hz + 1 full Canvas 2D render)
      const frameTimes = [];
      for (let f = 0; f < 120; f++) {
        const t0 = performance.now();
        __WT.step(2);
        __WT.render();
        frameTimes.push(performance.now() - t0);
      }
      frameTimes.sort((a, b) => a - b);
      const avg = frameTimes.reduce((s, v) => s + v, 0) / frameTimes.length;
      return {
        before,
        avgMs: +avg.toFixed(3),
        p95Ms: +frameTimes[Math.floor(frameTimes.length * 0.95)].toFixed(3),
        maxMs: +frameTimes[frameTimes.length - 1].toFixed(3)
      };
    }""")
    print('\n=== 55-BLOCK TALL TOWER BENCHMARK ===')
    print(json.dumps(perf, indent=2))
    print('Errors:', errors)
    browser.close()
    sys.exit(1 if errors else 0)
