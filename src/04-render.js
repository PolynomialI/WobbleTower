// ============================================================
// Vertical-Slice Canvas 2D Renderer (Plain Clean Colors for Physics Tuning)
// ============================================================
function traceSmoothClosedPoly(ctx, px, py, n, toX, toY) {
  if (n < 3) return;
  const x0 = (toX(px[n - 1]) + toX(px[0])) * 0.5;
  const y0 = (toY(py[n - 1]) + toY(py[0])) * 0.5;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const cx = toX(px[i]), cy = toY(py[i]);
    const mx = (cx + toX(px[j])) * 0.5;
    const my = (cy + toY(py[j])) * 0.5;
    ctx.quadraticCurveTo(cx, cy, mx, my);
  }
  ctx.closePath();
}

function renderGame(ctx, canvas, game) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  ctx.save();
  ctx.scale(dpr, dpr);

  // Base vertical scale fits ~640 world px nicely so 6-7 blocks + dropper stay in view
  const baseScale = Math.min(w / 760, h / 620) * game.cam.zoom;
  const shakeX = game.cam.shake > 0 ? Math.sin(game.world.tick * 1.7) * game.cam.shake : 0;
  const shakeY = game.cam.shake > 0 ? Math.cos(game.world.tick * 2.3) * game.cam.shake : 0;
  const originX = w * 0.5 - game.cam.x * baseScale + shakeX;
  const originY = h * 0.58 + game.cam.y * baseScale + shakeY;

  const toX = wx => originX + wx * baseScale;
  const toY = wy => originY - wy * baseScale;

  // Plain clean gradient sky for vertical slice
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#bfe6ff');
  bg.addColorStop(1, '#eef8ff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle meter markers on left edge
  ctx.strokeStyle = 'rgba(23, 73, 143, 0.10)';
  ctx.fillStyle = 'rgba(23, 73, 143, 0.35)';
  ctx.font = '700 12px Fredoka, sans-serif';
  const maxGuideM = Math.ceil((game.cam.y + 600) / PX_PER_METER);
  for (let m = 5; m <= maxGuideM; m += 5) {
    const sy = toY(m * PX_PER_METER);
    if (sy < -20 || sy > h + 20) continue;
    ctx.beginPath();
    ctx.moveTo(0, sy);
    ctx.lineTo(w, sy);
    ctx.stroke();
    ctx.fillText(`${m}m`, 12, sy - 4);
  }

  const world = game.world;

  // Platform / pedestal
  const platL = toX(world.platformX - PLAT_HALF);
  const platT = toY(0);
  const platW = PLAT_HALF * 2 * baseScale;
  const platH = PLAT_THICK * baseScale;
  ctx.fillStyle = '#3c5a8a';
  ctx.beginPath();
  ctx.roundRect(platL, platT, platW, platH, 10 * baseScale);
  ctx.fill();
  ctx.fillStyle = '#6c91c9';
  ctx.fillRect(platL + 8 * baseScale, platT + 3 * baseScale, platW - 16 * baseScale, 5 * baseScale);

  // Frozen trunk blocks (viewport-culled)
  const trBlocks = world.trunk.blocks;
  for (let i = 0; i < trBlocks.length; i++) {
    const tb = trBlocks[i];
    if (toY(tb.minY) < -60 || toY(tb.maxY) > h + 60) continue;
    drawPlainBlock(ctx, tb.wx, tb.wy, tb.n, SLICE_COLORS[tb.colorIdx % SLICE_COLORS.length], false, toX, toY, baseScale);
  }

  // Active soft-body blocks
  const blocks = world.blocks;
  const gelLock = world.gelLockTimer > 0 || world.gelLockDrops > 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    drawPlainBlock(ctx, b.px, b.py, b.n, SLICE_COLORS[b.colorIdx % SLICE_COLORS.length], gelLock && !b.falling, toX, toY, baseScale);
  }

  // Gel bonds (glossy connecting bridges between same-color blocks)
  for (let i = 0; i < world.bonds.length; i++) {
    const bond = world.bonds[i];
    const a = getBlockById(world, bond.aId);
    const b = bond.bIsTrunk ? getTrunkBlockById(world, bond.bId) : getBlockById(world, bond.bId);
    if (!a || !b) continue;
    const ax = toX(a.px[bond.ai]), ay = toY(a.py[bond.ai]);
    const bx = toX(bond.bIsTrunk ? b.wx[bond.bi] : b.px[bond.bi]);
    const by = toY(bond.bIsTrunk ? b.wy[bond.bi] : b.py[bond.bi]);
    ctx.strokeStyle = SLICE_COLORS[bond.colorIdx % SLICE_COLORS.length];
    ctx.lineWidth = Math.max(4, 9 * baseScale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = Math.max(1.5, 3 * baseScale);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }

  // Dropper blob + held block + next preview bubble
  if (game.state === 'run') {
    const dr = game.dropper;
    const dx = toX(dr.x), dy = toY(dr.y);

    // Held block positioned cleanly below dropper
    if (dr.holding) {
      const spec = dr.holding;
      const ring = rotateRing(SHAPES[spec.shape].ring, spec.rotSteps);
      const n = ring.length >> 1;
      const halfH = getHeldBlockHalfH(spec);
      const px = new Float64Array(n), py = new Float64Array(n);
      const ct = Math.cos(dr.tilt * 0.14), st = Math.sin(dr.tilt * 0.14);
      for (let i = 0; i < n; i++) {
        const rx = ring[i * 2], ry = ring[i * 2 + 1];
        px[i] = dr.x + rx * ct - ry * st;
        py[i] = dr.y - 22 - halfH + rx * st + ry * ct;
      }
      drawPlainBlock(ctx, px, py, n, SLICE_COLORS[spec.colorIdx % SLICE_COLORS.length], false, toX, toY, baseScale);
    }

    // Cheerful dropper blob
    const br = 24 * baseScale;
    ctx.fillStyle = '#2ec4ff';
    ctx.beginPath();
    ctx.ellipse(dx, dy + 2 * baseScale, br * 1.15, br * 0.92, dr.tilt * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.5 * baseScale;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Eyes (blink!)
    const eyeOffX = clamp(dr.vx / 220, -1, 1) * 3 * baseScale;
    for (const side of [-1, 1]) {
      const ex = dx + side * 8 * baseScale + eyeOffX;
      const ey = dy + 1 * baseScale;
      ctx.fillStyle = '#153a6e';
      if (dr.blinking > 0) {
        ctx.fillRect(ex - 4 * baseScale, ey, 8 * baseScale, 2 * baseScale);
      } else {
        ctx.beginPath();
        ctx.arc(ex, ey, 3.6 * baseScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex - 1 * baseScale, ey - 1.2 * baseScale, 1.3 * baseScale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Next-block preview bubble
    if (dr.next) {
      const bx = dx + 56 * baseScale, by = dy - 14 * baseScale;
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.beginPath();
      ctx.arc(bx, by, 20 * baseScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#9cc9f7';
      ctx.lineWidth = 2;
      ctx.stroke();

      const nSpec = dr.next;
      const nRing = rotateRing(SHAPES[nSpec.shape].ring, nSpec.rotSteps);
      const nn = nRing.length >> 1;
      ctx.fillStyle = SLICE_COLORS[nSpec.colorIdx % SLICE_COLORS.length];
      ctx.beginPath();
      for (let i = 0; i < nn; i++) {
        const vx = bx + nRing[i * 2] * 0.22 * baseScale;
        const vy = by - nRing[i * 2 + 1] * 0.22 * baseScale;
        if (i === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  // Rings & particles
  for (let i = 0; i < game.rings.length; i++) {
    const r = game.rings[i];
    ctx.globalAlpha = clamp(r.life / r.maxLife, 0, 1);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 4 * baseScale;
    ctx.beginPath();
    ctx.arc(toX(r.x), toY(r.y), r.r * baseScale, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < game.particles.length; i++) {
    const p = game.particles[i];
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(toX(p.x), toY(p.y), p.r * baseScale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Minimal slice HUD strip
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.roundRect(14, 14, 240, 40, 14);
  ctx.fill();
  ctx.fillStyle = '#17498f';
  ctx.font = '700 18px Fredoka, sans-serif';
  ctx.fillText(`${game.heightM.toFixed(1)}m   ❤ ${game.hearts}   ★ ${game.perfectStreak}`, 28, 40);

  if (game.state === 'results') {
    ctx.fillStyle = 'rgba(15, 45, 95, 0.45)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(w * 0.5 - 150, h * 0.5 - 80, 300, 160, 22);
    ctx.fill();
    ctx.fillStyle = '#17498f';
    ctx.textAlign = 'center';
    ctx.font = '700 28px Fredoka, sans-serif';
    ctx.fillText(`Height: ${game.peakHeightM.toFixed(1)}m`, w * 0.5, h * 0.5 - 22);
    ctx.font = '600 18px Fredoka, sans-serif';
    ctx.fillText(`Stacked: ${game.blocksStacked} | Reason: ${game.failReason}`, w * 0.5, h * 0.5 + 12);
    ctx.fillStyle = '#2f8bff';
    ctx.fillText('Tap / Space to Retry', w * 0.5, h * 0.5 + 52);
    ctx.textAlign = 'left';
  }

  ctx.restore();
}

function drawPlainBlock(ctx, px, py, n, color, gelLocked, toX, toY, scale) {
  traceSmoothClosedPoly(ctx, px, py, n, toX, toY);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = Math.max(2, (gelLocked ? 4 : 2.5) * scale);
  ctx.strokeStyle = gelLocked ? '#7ef9ff' : 'rgba(255,255,255,0.75)';
  ctx.stroke();
}
