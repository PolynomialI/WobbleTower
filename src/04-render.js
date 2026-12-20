// ============================================================
// Glossy Translucent Jelly Canvas 2D Renderer
// Height-evolving worlds (Kitchen Counter -> Clouds -> Space),
// visual sprinkle wind cues, glossy bridges, specials & blinking dropper
// ============================================================

// Pre-allocated scratch buffers (zero per-frame heap allocations in hot loop)
const _heldX = new Float64Array(16);
const _heldY = new Float64Array(16);

// Static starfield & cloud seeds (deterministic, allocated once)
const _STARS = (() => {
  const r = createRng(88421);
  const out = [];
  for (let i = 0; i < 65; i++) {
    out.push({ x: r.next(), y: r.next(), s: r.range(1.1, 2.8), p: r.range(0, 6.28) });
  }
  return out;
})();

const _CLOUDS = (() => {
  const r = createRng(55109);
  const out = [];
  for (let i = 0; i < 14; i++) {
    out.push({ x: r.next(), y: r.range(0.08, 0.88), w: r.range(85, 175), sp: r.range(4, 13), layer: i % 2 });
  }
  return out;
})();

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpRgb(a, b, t) {
  return [
    Math.round(lerp(a[0], b[0], t)),
    Math.round(lerp(a[1], b[1], t)),
    Math.round(lerp(a[2], b[2], t))
  ];
}

function rgbStr(c) {
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function lerpColor(hexA, hexB, t) {
  return rgbStr(lerpRgb(hexToRgb(hexA), hexToRgb(hexB), t));
}

function fillCircle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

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

function drawBackground(ctx, w, h, game, toX, toY, baseScale) {
  const worldPack = getWorldById(game.save.world);
  const altM = Math.max(0, game.cam.y / PX_PER_METER);
  const tCloud = smoothstep(14, 34, altM);
  const tSpace = smoothstep(50, 78, altM);

  // Sky gradient smoothly blending Kitchen -> Clouds -> Space via RGB arrays
  let topRgb = lerpRgb(hexToRgb(worldPack.kitchenTop), hexToRgb(worldPack.cloudTop), tCloud);
  let botRgb = lerpRgb(hexToRgb(worldPack.kitchenBot), hexToRgb(worldPack.cloudBot), tCloud);
  topRgb = lerpRgb(topRgb, hexToRgb(worldPack.spaceTop), tSpace);
  botRgb = lerpRgb(botRgb, hexToRgb(worldPack.spaceBot), tSpace);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, rgbStr(topRgb));
  grad.addColorStop(1, rgbStr(botRgb));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tickT = (game.world.tick + game.homeTimer * 120) * PHYS_DT;

  // --- ZONE 3: SPACE (stars, nebula & pastel ringed planet) ---
  if (tSpace > 0.02) {
    ctx.save();
    ctx.globalAlpha = tSpace;
    const neb = ctx.createRadialGradient(w * 0.72, h * 0.30, 10, w * 0.72, h * 0.30, Math.max(w, h) * 0.48);
    neb.addColorStop(0, worldPack.nebula);
    neb.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = worldPack.starTint;
    for (let i = 0; i < _STARS.length; i++) {
      const st = _STARS[i];
      const tw = 0.45 + 0.55 * Math.sin(tickT * 2.2 + st.p);
      ctx.globalAlpha = tSpace * tw;
      const sx = st.x * w;
      const sy = ((st.y * h + altM * 2.4) % h + h) % h;
      fillCircle(ctx, sx, sy, st.s);
    }

    // Ringed pastel planet
    ctx.globalAlpha = tSpace * 0.92;
    const px = w * 0.18, py = h * 0.28;
    ctx.strokeStyle = 'rgba(255, 224, 150, 0.7)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(px, py, 56, 15, -0.28, 0, Math.PI * 2);
    ctx.stroke();
    const pGrad = ctx.createRadialGradient(px - 10, py - 10, 4, px, py, 30);
    pGrad.addColorStop(0, '#ffd4e8');
    pGrad.addColorStop(1, '#9c6eff');
    ctx.fillStyle = pGrad;
    fillCircle(ctx, px, py, 28);
    ctx.restore();
  }

  // --- ZONE 2: CLOUDS (seamless single-silhouette parallax clouds) ---
  const cloudVis = tCloud * (1 - tSpace * 0.92);
  if (cloudVis > 0.02) {
    ctx.save();
    ctx.globalAlpha = cloudVis;
    ctx.fillStyle = worldPack.cloudTint;
    for (let i = 0; i < _CLOUDS.length; i++) {
      const cl = _CLOUDS[i];
      const cx = (((cl.x * (w + 260) + tickT * cl.sp) % (w + 260)) + (w + 260)) % (w + 260) - 130;
      const cy = ((cl.y * h + altM * (cl.layer ? 8 : 4.5)) % (h + 140)) - 70;
      const cw = cl.w * (cl.layer ? 0.75 : 1.0);
      const ch = cw * 0.34;
      ctx.beginPath();
      ctx.moveTo(cx - cw * 0.42, cy + ch * 0.35);
      ctx.bezierCurveTo(cx - cw * 0.54, cy + ch * 0.35, cx - cw * 0.52, cy - ch * 0.25, cx - cw * 0.26, cy - ch * 0.22);
      ctx.bezierCurveTo(cx - cw * 0.18, cy - ch * 0.78, cx + cw * 0.20, cy - ch * 0.78, cx + cw * 0.27, cy - ch * 0.20);
      ctx.bezierCurveTo(cx + cw * 0.54, cy - ch * 0.22, cx + cw * 0.54, cy + ch * 0.35, cx + cw * 0.40, cy + ch * 0.35);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // --- ZONE 1: KITCHEN COUNTER (tiled backsplash + shelf + tabletop at ground) ---
  const kitchenVis = 1 - tCloud;
  if (kitchenVis > 0.02) {
    ctx.save();
    ctx.globalAlpha = kitchenVis;
    const groundY = toY(0);
    const tileSz = Math.max(24, 48 * baseScale);
    ctx.strokeStyle = worldPack.tile;
    ctx.lineWidth = 1.5;
    const tileBot = Math.min(h, groundY + 40 * baseScale);
    const offX = ((toX(0) % tileSz) + tileSz) % tileSz;
    const offY = ((groundY % tileSz) + tileSz) % tileSz;
    ctx.beginPath();
    for (let x = offX - tileSz; x < w + tileSz; x += tileSz) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, tileBot);
    }
    for (let y = offY; y < tileBot; y += tileSz) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    // Kitchen wall shelf with cute pastel silhouette jars (background depth)
    const shelfY = toY(190);
    if (shelfY > -40 && shelfY < h + 40) {
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.beginPath();
      ctx.roundRect(toX(-340), shelfY, 175 * baseScale, 10 * baseScale, 5 * baseScale);
      ctx.roundRect(toX(165), shelfY + 24 * baseScale, 175 * baseScale, 10 * baseScale, 5 * baseScale);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 130, 175, 0.35)';
      ctx.beginPath();
      ctx.roundRect(toX(-315), shelfY - 42 * baseScale, 28 * baseScale, 42 * baseScale, 8 * baseScale);
      ctx.fill();
      ctx.fillStyle = 'rgba(80, 210, 175, 0.35)';
      ctx.beginPath();
      ctx.roundRect(toX(-276), shelfY - 30 * baseScale, 24 * baseScale, 30 * baseScale, 7 * baseScale);
      ctx.fill();
    }

    // Warm tabletop band below ground level
    if (groundY < h + 60) {
      const cGrad = ctx.createLinearGradient(0, groundY + 18 * baseScale, 0, h);
      cGrad.addColorStop(0, worldPack.counter);
      cGrad.addColorStop(1, lerpColor(worldPack.counter, '#000000', 0.14));
      ctx.fillStyle = cGrad;
      ctx.fillRect(0, groundY + 18 * baseScale, w, Math.max(0, h - groundY));
      ctx.fillStyle = 'rgba(255,255,255,0.52)';
      ctx.fillRect(0, groundY + 18 * baseScale, w, 4 * baseScale);
    }
    ctx.restore();
  }
}

function drawHeightGuides(ctx, w, h, game, toY, baseScale) {
  const darkSky = smoothstep(48, 72, Math.max(0, game.cam.y / PX_PER_METER)) > 0.5;
  ctx.save();
  ctx.strokeStyle = darkSky ? 'rgba(255,255,255,0.10)' : 'rgba(23, 73, 143, 0.09)';
  ctx.fillStyle = darkSky ? 'rgba(255,255,255,0.42)' : 'rgba(23, 73, 143, 0.36)';
  ctx.font = '700 12px Fredoka, sans-serif';
  const maxM = Math.ceil((game.cam.y + 700) / PX_PER_METER);
  for (let m = 5; m <= maxM; m += 5) {
    const sy = toY(m * PX_PER_METER);
    if (sy < -16 || sy > h + 16) continue;
    ctx.beginPath();
    ctx.moveTo(0, sy);
    ctx.lineTo(w, sy);
    ctx.stroke();
    ctx.fillText(`${m}m`, 10, sy - 4);
  }

  // Best-height flag (Endless / Daily) or Finish-height line (Challenge)
  const targetM = getCurrentBestTargetM(game);
  if (game.state !== 'home' && targetM > 0) {
    const sy = toY(targetM * PX_PER_METER);
    if (sy > -20 && sy < h + 20) {
      const isChal = game.mode === 'challenge';
      const flagCol = isChal ? '#2fd47e' : '#ff9f1c';
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = flagCol;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Flag badge on the left/right edge, clamped inside screen
      const label = isChal ? `🏁 ${targetM}m` : `🏆 ${targetM}m`;
      ctx.font = '700 14px Fredoka, sans-serif';
      const tw = ctx.measureText(label).width + 20;
      const fx = game.state === 'results' ? 14 : (w - tw - 12);
      const fy = clamp(sy, 22, h - 22);
      ctx.fillStyle = flagCol;
      ctx.beginPath();
      ctx.roundRect(fx, fy - 13, tw, 26, 13);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(label, fx + 10, fy + 5);
    }
  }
  ctx.restore();
}

function drawWindVisuals(ctx, w, h, game, toX, toY, baseScale) {
  const windMag = Math.abs(game.world.windForce * 0.65 + game.world.windTarget * 0.35);
  const alpha = game.state === 'home' ? 0.25 : smoothstep(14, 75, windMag);
  if (alpha <= 0.02) return;

  const theme = getThemeById(game.save.theme);
  ctx.save();

  // Drifting colorful sprinkles (visual-only wind indicator!)
  ctx.globalAlpha = alpha * 0.9;
  for (let i = 0; i < game.sprinkles.length; i++) {
    const sp = game.sprinkles[i];
    const sx = toX(sp.x), sy = toY(sp.y);
    if (sx < -30 || sx > w + 30 || sy < -30 || sy > h + 30) continue;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(sp.rot);
    ctx.fillStyle = theme.colors[sp.colorIdx % theme.colors.length].base;
    const L = sp.len * baseScale;
    const R = 3.2 * baseScale;
    ctx.beginPath();
    ctx.roundRect(-L * 0.5, -R, L, R * 2, R);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.roundRect(-L * 0.32, -R * 0.6, L * 0.5, R * 0.7, R * 0.4);
    ctx.fill();
    ctx.restore();
  }

  // Subtle curved breeze ribbons when gust is noticeable
  if (game.state !== 'home' && windMag > 45) {
    const dir = Math.sign(game.world.windForce || game.world.windTarget) || 1;
    const t = game.world.tick * PHYS_DT;
    ctx.globalAlpha = smoothstep(45, 160, windMag) * 0.36;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, 3.2 * baseScale);
    ctx.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      const rx = (((t * 210 * dir + k * 290) % (w + 240)) + (w + 240)) % (w + 240) - 120;
      const ry = h * (0.20 + k * 0.17) + Math.sin(t * 2.5 + k) * 14;
      const len = 70 + (k % 2) * 35;
      ctx.beginPath();
      ctx.moveTo(rx - len * 0.5 * dir, ry);
      ctx.quadraticCurveTo(rx, ry - 12, rx + len * 0.5 * dir, ry - 4);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function getBlockPalette(theme, colorIdx, specialId) {
  const base = theme.colors[colorIdx % theme.colors.length];
  if (specialId === 'heavy') {
    return { base: '#3e2d52', hi: '#8c74ab', deep: '#1e122c', glow: '#b89ed6' };
  }
  if (specialId === 'slippery') {
    return { base: '#6fe6ff', hi: '#e3fbff', deep: '#2199c4', glow: '#ffffff' };
  }
  if (specialId === 'sticky') {
    return { base: '#ffaa1d', hi: '#ffea8a', deep: '#b86200', glow: '#fff4b8' };
  }
  return base;
}

function drawGlossyBlock(ctx, px, py, n, cx, cy, angle, colorIdx, specialId, theme, gelLocked, toX, toY, scale, tick) {
  const pal = getBlockPalette(theme, colorIdx, specialId);
  const scx = toX(cx), scy = toY(cy);

  ctx.save();

  // 1. Soft shadow offset slightly downward
  ctx.save();
  ctx.translate(0, 4 * scale);
  traceSmoothClosedPoly(ctx, px, py, n, toX, toY);
  ctx.fillStyle = 'rgba(15, 42, 92, 0.16)';
  ctx.fill();
  ctx.restore();

  // 2. Main translucent jelly body
  traceSmoothClosedPoly(ctx, px, py, n, toX, toY);
  const bodyAlpha = specialId === 'balloon' ? 0.78 : (theme.style === 'mochi' ? 0.96 : 0.90);
  ctx.save();
  ctx.globalAlpha = bodyAlpha;
  const g = ctx.createLinearGradient(scx, scy - 45 * scale, scx, scy + 45 * scale);
  g.addColorStop(0, pal.hi);
  g.addColorStop(0.32, pal.base);
  g.addColorStop(1, pal.deep);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();

  // 3. Clip inside the jelly shape for inner glow, theme textures, specials & glossy specular!
  ctx.save();
  traceSmoothClosedPoly(ctx, px, py, n, toX, toY);
  ctx.clip();

  // Subsurface inner jelly glow near bottom-center (skip extra radial gradient on tiny far-zoomed blocks)
  if (scale >= 0.45) {
    const ig = ctx.createRadialGradient(scx, scy + 12 * scale, 2, scx, scy + 8 * scale, 48 * scale);
    ig.addColorStop(0, pal.glow);
    ig.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = theme.style === 'mochi' ? 0.30 : 0.44;
    ctx.fillStyle = ig;
    ctx.fillRect(scx - 90 * scale, scy - 90 * scale, 180 * scale, 180 * scale);
    ctx.globalAlpha = 1;
  }

  // Local rotated space for theme details & specular highlight
  ctx.translate(scx, scy);
  ctx.rotate(-angle);

  // Theme details
  if (theme.style === 'pudding' && specialId === 'normal') {
    // Glossy caramel syrup cap across top edge with separate rounded drips
    ctx.fillStyle = theme.capColor;
    ctx.fillRect(-80 * scale, -75 * scale, 160 * scale, 52 * scale);
    fillCircle(ctx, -24 * scale, -22 * scale, 8 * scale);
    fillCircle(ctx, 4 * scale, -18 * scale, 10 * scale);
    fillCircle(ctx, 30 * scale, -22 * scale, 7.5 * scale);
  } else if (theme.style === 'mochi' && specialId === 'normal') {
    // Soft powdery blush oval
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0, -14 * scale, 30 * scale, 12 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (theme.style === 'gummy' && specialId === 'normal') {
    // Sparkling sugar crystals
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    const pts = [[-22, -10], [18, -14], [-8, 12], [24, 8], [-28, 10], [4, -4]];
    for (const [sx, sy] of pts) {
      ctx.fillRect(sx * scale, sy * scale, 3 * scale, 3 * scale);
    }
  } else if (specialId === 'normal' && scale >= 0.45) {
    // Classic Jelly: separate clean translucent suspended air bubbles
    ctx.fillStyle = 'rgba(255,255,255,0.36)';
    fillCircle(ctx, -16 * scale, 9 * scale, 4.2 * scale);
    fillCircle(ctx, 14 * scale, 13 * scale, 2.8 * scale);
    fillCircle(ctx, 20 * scale, -2 * scale, 3.2 * scale);
  }

  // Special material visual signatures (100% readable without text!)
  if (specialId === 'heavy') {
    ctx.strokeStyle = 'rgba(255, 224, 150, 0.72)';
    ctx.lineWidth = 2.6 * scale;
    ctx.beginPath();
    ctx.arc(0, 2 * scale, 12 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 224, 150, 0.78)';
    fillCircle(ctx, 0, 2 * scale, 5 * scale);
  } else if (specialId === 'bouncy') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 3 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-14 * scale, 8 * scale);
    ctx.lineTo(-7 * scale, -6 * scale);
    ctx.lineTo(0, 8 * scale);
    ctx.lineTo(7 * scale, -6 * scale);
    ctx.lineTo(14 * scale, 8 * scale);
    ctx.stroke();
  } else if (specialId === 'sticky') {
    ctx.fillStyle = 'rgba(255, 246, 175, 0.72)';
    fillCircle(ctx, -16 * scale, 6 * scale, 5.5 * scale);
    fillCircle(ctx, 15 * scale, -4 * scale, 6.5 * scale);
    fillCircle(ctx, 2 * scale, 12 * scale, 4.5 * scale);
  } else if (specialId === 'slippery') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
    ctx.rotate(-0.45);
    ctx.fillRect(-55 * scale, -6 * scale, 110 * scale, 7 * scale);
    ctx.fillRect(-55 * scale, 10 * scale, 110 * scale, 4 * scale);
    ctx.rotate(0.45);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(-7 * scale, 0); ctx.lineTo(7 * scale, 0);
    ctx.moveTo(0, -7 * scale); ctx.lineTo(0, 7 * scale);
    ctx.stroke();
  } else if (specialId === 'balloon') {
    const bob = Math.sin(tick * 0.06 + cx) * 3 * scale;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    fillCircle(ctx, -12 * scale, -2 * scale + bob, 6.2 * scale);
    fillCircle(ctx, 10 * scale, 6 * scale - bob, 4.8 * scale);
    fillCircle(ctx, 2 * scale, -12 * scale + bob * 0.7, 3.8 * scale);
  }

  // Glossy specular top-left jelly highlight pill
  if (theme.style !== 'mochi') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
    ctx.beginPath();
    ctx.ellipse(-15 * scale, -15 * scale, 15 * scale, 5.2 * scale, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    fillCircle(ctx, -26 * scale, -10 * scale, 3 * scale);
  }
  ctx.restore();

  // 4. Outer crisp glossy outline (glows bright cyan-gold during Gel Lock!)
  traceSmoothClosedPoly(ctx, px, py, n, toX, toY);
  if (gelLocked) {
    ctx.lineWidth = Math.max(2.5, 4.5 * scale);
    ctx.strokeStyle = '#7efaff';
    ctx.stroke();
  } else if (specialId === 'bouncy') {
    ctx.lineWidth = Math.max(2.2, 3.6 * scale);
    ctx.strokeStyle = '#d4ff66';
    ctx.stroke();
  } else if (specialId === 'sticky') {
    ctx.lineWidth = Math.max(2.2, 3.6 * scale);
    ctx.strokeStyle = '#fff099';
    ctx.stroke();
  } else {
    ctx.lineWidth = Math.max(1.8, 2.8 * scale);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.stroke();
  }

  ctx.restore();
}

function drawGelBonds(ctx, world, theme, toX, toY, scale) {
  for (let i = 0; i < world.bonds.length; i++) {
    const bond = world.bonds[i];
    const a = getBlockById(world, bond.aId);
    const b = bond.bIsTrunk ? getTrunkBlockById(world, bond.bId) : getBlockById(world, bond.bId);
    if (!a || !b) continue;
    const ax = toX(a.px[bond.ai]), ay = toY(a.py[bond.ai]);
    const bx = toX(bond.bIsTrunk ? b.wx[bond.bi] : b.px[bond.bi]);
    const by = toY(bond.bIsTrunk ? b.wy[bond.bi] : b.py[bond.bi]);
    const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5;
    const dx = bx - ax, dy = by - ay;
    const d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d, ny = dx / d;

    const pal = bond.sticky
      ? { base: '#ffaa1d', hi: '#fff2a6' }
      : theme.colors[bond.colorIdx % theme.colors.length];

    const endR = Math.max(4, 8 * scale);
    const waist = Math.max(2.5, 5.2 * scale);

    // Pinched glossy jelly bridge silhouette
    ctx.save();
    ctx.fillStyle = pal.base;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.moveTo(ax + nx * endR, ay + ny * endR);
    ctx.quadraticCurveTo(mx + nx * waist * 0.4, my + ny * waist * 0.4, bx + nx * endR, by + ny * endR);
    ctx.lineTo(bx - nx * endR, by - ny * endR);
    ctx.quadraticCurveTo(mx - nx * waist * 0.4, my - ny * waist * 0.4, ax - nx * endR, ay - ny * endR);
    ctx.closePath();
    ctx.fill();

    // Glossy specular sheen along bridge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = Math.max(1.5, 2.4 * scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ax + nx * endR * 0.35, ay + ny * endR * 0.35);
    ctx.lineTo(bx + nx * endR * 0.35, by + ny * endR * 0.35);
    ctx.stroke();
    ctx.restore();
  }
}

function drawDropperBlob(ctx, dr, skin, tick, toX, toY, scale) {
  const dx = toX(dr.x), dy = toY(dr.y);
  const br = 24 * scale;

  ctx.save();
  ctx.translate(dx, dy);
  ctx.rotate(dr.tilt * 0.28);

  // Rainbow skin animates smoothly
  let bodyCol = skin.body;
  let deepCol = skin.deep;
  let hiCol = skin.hi;
  if (skin.hat === 'rainbow') {
    const hue = (tick * 1.4) % 360;
    bodyCol = `hsl(${hue}, 92%, 62%)`;
    deepCol = `hsl(${(hue + 35) % 360}, 85%, 44%)`;
    hiCol = `hsl(${(hue + 320) % 360}, 100%, 88%)`;
  }

  // Tiny cute jelly hands holding the block underneath
  if (dr.holding) {
    ctx.fillStyle = bodyCol;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 16 * scale, 18 * scale, 7 * scale, 6 * scale, side * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 * scale;
      ctx.stroke();
    }
  }

  // Squishy blob body
  const breathe = 1 + Math.sin(tick * 0.08) * 0.035;
  const g = ctx.createRadialGradient(-7 * scale, -8 * scale, 3 * scale, 0, 2 * scale, br * 1.3);
  g.addColorStop(0, hiCol);
  g.addColorStop(0.45, bodyCol);
  g.addColorStop(1, deepCol);

  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, br * 1.18 * breathe, br * 0.94 / breathe, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2.8 * scale;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  // Glossy specular shine on forehead
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.beginPath();
  ctx.ellipse(-9 * scale, -10 * scale, 7.5 * scale, 3.5 * scale, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // Skin hats & accessories!
  if (skin.hat === 'chef') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#cfe0f5';
    ctx.lineWidth = 1.8 * scale;
    fillCircle(ctx, -8 * scale, -25 * scale, 9 * scale);
    fillCircle(ctx, 0, -28 * scale, 11 * scale);
    fillCircle(ctx, 8 * scale, -25 * scale, 9 * scale);
    ctx.fillRect(-13 * scale, -23 * scale, 26 * scale, 8 * scale);
    ctx.strokeRect(-13 * scale, -23 * scale, 26 * scale, 8 * scale);
  } else if (skin.hat === 'crown') {
    ctx.fillStyle = '#ffc824';
    ctx.strokeStyle = '#b86c00';
    ctx.lineWidth = 1.8 * scale;
    ctx.beginPath();
    ctx.moveTo(-12 * scale, -17 * scale);
    ctx.lineTo(-14 * scale, -30 * scale);
    ctx.lineTo(-5 * scale, -23 * scale);
    ctx.lineTo(0, -33 * scale);
    ctx.lineTo(5 * scale, -23 * scale);
    ctx.lineTo(14 * scale, -30 * scale);
    ctx.lineTo(12 * scale, -17 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (skin.hat === 'cat') {
    ctx.fillStyle = bodyCol;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2 * scale;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 8 * scale, -17 * scale);
      ctx.lineTo(side * 19 * scale, -31 * scale);
      ctx.lineTo(side * 22 * scale, -12 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (skin.hat === 'astro') {
    ctx.strokeStyle = 'rgba(215, 245, 255, 0.9)';
    ctx.fillStyle = 'rgba(215, 245, 255, 0.16)';
    ctx.lineWidth = 2.6 * scale;
    ctx.beginPath();
    ctx.arc(0, -1 * scale, br * 1.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ffe066';
    ctx.beginPath();
    ctx.moveTo(0, -br * 1.38);
    ctx.lineTo(0, -br * 1.75);
    ctx.stroke();
    ctx.fillStyle = '#ff5e8a';
    ctx.beginPath();
    ctx.arc(0, -br * 1.8, 3.8 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Expressive eyes (look in travel direction, blink, widen when tower wobbles hard!)
  const lookX = clamp(dr.vx / 220, -1, 1) * 3.5 * scale;
  const eyeR = (dr.worry > 0.45 ? 4.8 : 4.1) * scale;
  for (const side of [-1, 1]) {
    const ex = side * 9 * scale + lookX;
    const ey = 0.5 * scale;
    if (dr.blinking > 0) {
      ctx.strokeStyle = '#14325c';
      ctx.lineWidth = 2.4 * scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 4 * scale, ey);
      ctx.lineTo(ex + 4 * scale, ey);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, ey, eyeR * 1.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#14325c';
      ctx.beginPath();
      ctx.arc(ex + lookX * 0.25, ey, eyeR * 0.88, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 1.3 * scale, ey - 1.5 * scale, 1.5 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Cheerful smile OR "holding breath" little O mouth when tower leans!
  ctx.strokeStyle = '#14325c';
  ctx.lineWidth = 2 * scale;
  ctx.lineCap = 'round';
  if (dr.worry > 0.45) {
    ctx.beginPath();
    ctx.arc(lookX * 0.5, 8.5 * scale, 3 * scale, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(lookX * 0.5, 6.5 * scale, 4.2 * scale, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }

  // Rosy cheeks
  ctx.fillStyle = 'rgba(255, 110, 155, 0.42)';
  ctx.beginPath();
  ctx.ellipse(-16 * scale, 5 * scale, 4.2 * scale, 2.6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(16 * scale, 5 * scale, 4.2 * scale, 2.6 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawNextBubble(ctx, dr, theme, toX, toY, scale) {
  if (!dr.next) return;
  const dx = toX(dr.x), dy = toY(dr.y);
  const bx = dx + 60 * scale, by = dy - 16 * scale;
  const r = 23 * scale;

  ctx.save();
  // Little thought-bubble connector dots
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  fillCircle(ctx, dx + 32 * scale, dy - 4 * scale, 4 * scale);
  fillCircle(ctx, dx + 41 * scale, dy - 9 * scale, 5.5 * scale);

  // Main bubble
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8ec4fa';
  ctx.lineWidth = 2.4 * scale;
  ctx.stroke();

  // Mini preview of next shape + rotation + color/special
  const nSpec = dr.next;
  const nRing = rotateRing(SHAPES[nSpec.shape].ring, nSpec.rotSteps);
  const nn = nRing.length >> 1;
  const pal = getBlockPalette(theme, nSpec.colorIdx, nSpec.special);
  const s = 0.23 * scale;
  ctx.fillStyle = pal.base;
  ctx.beginPath();
  for (let i = 0; i < nn; i++) {
    const vx = bx + nRing[i * 2] * s;
    const vy = by - nRing[i * 2 + 1] * s;
    if (i === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Tiny special badge dot in bubble if special
  if (nSpec.special !== 'normal') {
    const dotCol = { heavy: '#ffe096', bouncy: '#c8ff4d', sticky: '#ffea75', slippery: '#ffffff', balloon: '#ffd4f5' }[nSpec.special] || '#fff';
    ctx.fillStyle = dotCol;
    ctx.beginPath();
    ctx.arc(bx, by, 4 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFirstDropHand(ctx, game, toX, toY, scale) {
  if (!game.firstDropHint || game.state !== 'run' || !game.dropper.holding) return;
  const pulse = 0.5 + 0.5 * Math.sin(game.hintPulse);
  const hx = toX(game.dropper.x);
  const hy = toY(game.dropper.y - 110) + pulse * 10 * scale;

  ctx.save();
  // Expanding tap ripple ring
  ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - pulse) * 0.9})`;
  ctx.lineWidth = 3 * scale;
  ctx.beginPath();
  ctx.arc(hx, hy - 14 * scale, (14 + pulse * 24) * scale, 0, Math.PI * 2);
  ctx.stroke();

  // Clean vector pointing-hand icon (no text needed!)
  ctx.translate(hx, hy);
  ctx.scale(scale * (0.95 + (1 - pulse) * 0.08), scale * (0.95 + (1 - pulse) * 0.08));
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#17498f';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  // Index finger + rounded palm silhouette
  ctx.roundRect(-6, -24, 12, 26, 6);
  ctx.roundRect(-14, -4, 30, 24, 10);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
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

  const baseScale = Math.min(w / 760, h / 620) * game.cam.zoom;
  const shakeX = game.cam.shake > 0 ? Math.sin(game.world.tick * 1.7) * game.cam.shake : 0;
  const shakeY = game.cam.shake > 0 ? Math.cos(game.world.tick * 2.3) * game.cam.shake : 0;
  const originX = w * 0.5 - game.cam.x * baseScale + shakeX;
  const originY = h * 0.58 + game.cam.y * baseScale + shakeY;

  const toX = wx => originX + wx * baseScale;
  const toY = wy => originY - wy * baseScale;

  const world = game.world;
  const theme = getThemeById(game.save.theme);
  const skin = getSkinById(game.save.skin);
  const tick = world.tick;

  // 1. Height-evolving background
  drawBackground(ctx, w, h, game, toX, toY, baseScale);

  // 2. Meter guides + Best/Target flag
  drawHeightGuides(ctx, w, h, game, toY, baseScale);

  // 3. Drifting sprinkle wind cues (behind blocks)
  drawWindVisuals(ctx, w, h, game, toX, toY, baseScale);

  // 4. Glossy dessert pedestal / moving tray
  const platL = toX(world.platformX - PLAT_HALF);
  const platT = toY(0);
  const platW = PLAT_HALF * 2 * baseScale;
  const platH = PLAT_THICK * baseScale;

  // Moving-tray track rail when platform moves
  if (world.platformAmp > 0) {
    const railL = toX(-world.platformAmp - PLAT_HALF * 0.6);
    const railW = (world.platformAmp * 2 + PLAT_HALF * 1.2) * baseScale;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath();
    ctx.roundRect(railL, platT + platH * 0.55, railW, 8 * baseScale, 4 * baseScale);
    ctx.fill();
  }

  // Cake-stand pedestal stem & plate
  ctx.fillStyle = 'rgba(15, 42, 92, 0.18)';
  ctx.beginPath();
  ctx.roundRect(platL + 4 * baseScale, platT + 6 * baseScale, platW, platH, 12 * baseScale);
  ctx.fill();

  const pGrad = ctx.createLinearGradient(platL, platT, platL, platT + platH);
  pGrad.addColorStop(0, '#ffffff');
  pGrad.addColorStop(0.35, '#d6ebff');
  pGrad.addColorStop(1, '#7ea8dc');
  ctx.fillStyle = pGrad;
  ctx.beginPath();
  ctx.roundRect(platL, platT, platW, platH, 12 * baseScale);
  ctx.fill();
  ctx.strokeStyle = '#4c79b5';
  ctx.lineWidth = 2.5 * baseScale;
  ctx.stroke();

  // Center target tick on platform
  ctx.fillStyle = '#ff6b9d';
  ctx.beginPath();
  ctx.roundRect(toX(world.platformX) - 14 * baseScale, platT + 3 * baseScale, 28 * baseScale, 5 * baseScale, 3 * baseScale);
  ctx.fill();

  // 5. Frozen trunk blocks (viewport-culled)
  const trBlocks = world.trunk.blocks;
  for (let i = 0; i < trBlocks.length; i++) {
    const tb = trBlocks[i];
    if (toY(tb.minY) < -80 || toY(tb.maxY) > h + 80) continue;
    drawGlossyBlock(ctx, tb.wx, tb.wy, tb.n, tb.cx, tb.cy, world.trunk.angle, tb.colorIdx, tb.specialId, theme, false, toX, toY, baseScale, tick);
  }

  // 6. Active soft-body blocks
  const blocks = world.blocks;
  const gelLock = world.gelLockTimer > 0 || world.gelLockDrops > 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    drawGlossyBlock(ctx, b.px, b.py, b.n, b.cx, b.cy, b.angle, b.colorIdx, b.specialId, theme, gelLock && !b.falling, toX, toY, baseScale, tick);
  }

  // 7. Glossy gel bridges
  drawGelBonds(ctx, world, theme, toX, toY, baseScale);

  // 8. Dropper blob + held block + next preview bubble (shown in run & home showcase)
  if (game.state === 'run' || game.state === 'home') {
    const dr = game.dropper;
    if (dr.holding) {
      const spec = dr.holding;
      const ring = rotateRing(SHAPES[spec.shape].ring, spec.rotSteps);
      const n = ring.length >> 1;
      const halfH = getHeldBlockHalfH(spec);
      const ct = Math.cos(dr.tilt * 0.14), st = Math.sin(dr.tilt * 0.14);
      const heldCy = dr.y - 22 - halfH;
      for (let i = 0; i < n; i++) {
        const rx = ring[i * 2], ry = ring[i * 2 + 1];
        _heldX[i] = dr.x + rx * ct - ry * st;
        _heldY[i] = heldCy + rx * st + ry * ct;
      }
      drawGlossyBlock(ctx, _heldX, _heldY, n, dr.x, heldCy, dr.tilt * 0.14, spec.colorIdx, spec.special, theme, false, toX, toY, baseScale, tick);
    }
    drawDropperBlob(ctx, dr, skin, tick, toX, toY, baseScale);
    if (game.state === 'run') {
      drawNextBubble(ctx, dr, theme, toX, toY, baseScale);
      drawFirstDropHand(ctx, game, toX, toY, baseScale);
    }
  }

  // 9. Perfect splash rings, goo particles & floating icon popups
  for (let i = 0; i < game.rings.length; i++) {
    const r = game.rings[i];
    ctx.globalAlpha = clamp(r.life / r.maxLife, 0, 1);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = Math.max(2, 4.5 * baseScale);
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

  for (let i = 0; i < game.popups.length; i++) {
    const pop = game.popups[i];
    const a = clamp(pop.life / pop.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `700 ${Math.round(22 * pop.scale * baseScale)}px Fredoka, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4 * baseScale;
    ctx.strokeStyle = '#17498f';
    ctx.strokeText(pop.text, toX(pop.x), toY(pop.y));
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, toX(pop.x), toY(pop.y));
    ctx.restore();
  }

  ctx.restore();
}
