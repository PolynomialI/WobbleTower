// ============================================================
// Volumetric Glossy Jelly Canvas 2D Renderer (v2 Polish)
// Rich height-evolving worlds (Sunlit Kitchen -> Layered Clouds -> Aurora Space),
// volumetric translucent jelly with bottom caustics & bevels, metaball gel webs,
// subtle cast alignment shadow, expressive dropper blob, and zero-alloc hot loop.
// ============================================================

const _heldX = new Float64Array(16);
const _heldY = new Float64Array(16);

const _STARS = (() => {
  const r = createRng(88421);
  const out = [];
  for (let i = 0; i < 72; i++) {
    out.push({ x: r.next(), y: r.next(), s: r.range(1.1, 2.9), p: r.range(0, 6.28), cross: i % 5 === 0 });
  }
  return out;
})();

const _CLOUDS = (() => {
  const r = createRng(55109);
  const out = [];
  for (let i = 0; i < 14; i++) {
    out.push({ x: r.next(), y: r.range(0.08, 0.88), w: r.range(92, 185), sp: r.range(4, 14), layer: i % 2 });
  }
  return out;
})();

const _BALLOONS = [
  { x: 0.14, y: 0.34, col: '#ff7eb3', stripe: '#fff0f6', r: 16, sp: 0.45 },
  { x: 0.84, y: 0.52, col: '#ffd24d', stripe: '#fff8d6', r: 13, sp: 0.35 },
  { x: 0.24, y: 0.68, col: '#5be0a8', stripe: '#e0fff2', r: 11, sp: 0.52 }
];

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
function rgbStr(c) { return `rgb(${c[0]},${c[1]},${c[2]})`; }
function lerpColor(hexA, hexB, t) { return rgbStr(lerpRgb(hexToRgb(hexA), hexToRgb(hexB), t)); }

function fillCircle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawSparkleStar(ctx, x, y, r, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.34;
    const a = (i * Math.PI) / 4;
    const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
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
  const worldPack = getActiveWorld(game);
  const altM = Math.max(0, game.cam.y / PX_PER_METER);
  const tCloud = smoothstep(14, 34, altM);
  const tSpace = smoothstep(50, 78, altM);

  let topRgb = lerpRgb(hexToRgb(worldPack.kitchenTop), hexToRgb(worldPack.cloudTop), tCloud);
  let botRgb = lerpRgb(hexToRgb(worldPack.kitchenBot), hexToRgb(worldPack.cloudBot), tCloud);
  topRgb = lerpRgb(topRgb, hexToRgb(worldPack.spaceTop), tSpace);
  botRgb = lerpRgb(botRgb, hexToRgb(worldPack.spaceBot), tSpace);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, rgbStr(topRgb));
  grad.addColorStop(1, rgbStr(botRgb));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Project Gel signature luminous center-stage sky halo!
  if (tSpace < 0.85) {
    ctx.save();
    ctx.globalAlpha = (1 - tSpace) * 0.42;
    const halo = ctx.createRadialGradient(w * 0.34, h * 0.44, 18, w * 0.34, h * 0.44, Math.max(w, h) * 0.56);
    halo.addColorStop(0, '#c8f0ff');
    halo.addColorStop(0.45, 'rgba(124, 200, 255, 0.35)');
    halo.addColorStop(1, 'rgba(20, 98, 208, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  const tickT = (game.world.tick + game.homeTimer * 120) * PHYS_DT;

  // --- ZONE 3: DEEP SPACE (aurora curtains, twinkling cross-stars, crescent moon, banded ringed planet, shooting star) ---
  if (tSpace > 0.02) {
    ctx.save();
    ctx.globalAlpha = tSpace;

    // Soft glowing nebula & shimmering aurora ribbon
    const neb = ctx.createRadialGradient(w * 0.74, h * 0.30, 12, w * 0.74, h * 0.30, Math.max(w, h) * 0.52);
    neb.addColorStop(0, worldPack.nebula);
    neb.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, w, h);

    // Silky curved waving aurora curtain (soft vertical fade, zero polygonal edges)
    ctx.save();
    ctx.globalAlpha = tSpace * 0.28;
    const aurH = ctx.createLinearGradient(0, h * 0.08, 0, h * 0.46);
    aurH.addColorStop(0, 'rgba(94, 252, 232, 0)');
    aurH.addColorStop(0.35, '#5efce8');
    aurH.addColorStop(0.65, '#a875ff');
    aurH.addColorStop(1, 'rgba(255, 126, 195, 0)');
    ctx.fillStyle = aurH;
    const steps = 24;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.16);
    for (let i = 0; i <= steps; i++) {
      const x = (w * i) / steps;
      const y = h * 0.14 + Math.sin(x * 0.0055 + tickT * 0.55) * 26 + Math.cos(x * 0.011 - tickT * 0.35) * 10;
      ctx.lineTo(x, y);
    }
    for (let i = steps; i >= 0; i--) {
      const x = (w * i) / steps;
      const y = h * 0.39 + Math.sin(x * 0.0055 + tickT * 0.55 + 1.1) * 22 + Math.cos(x * 0.009 + tickT * 0.4) * 10;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Twinkling starfield + 4-point cross-stars
    ctx.fillStyle = worldPack.starTint;
    for (let i = 0; i < _STARS.length; i++) {
      const st = _STARS[i];
      const tw = 0.38 + 0.62 * Math.sin(tickT * 2.4 + st.p);
      ctx.globalAlpha = tSpace * tw;
      const sx = st.x * w;
      const sy = ((st.y * h + altM * 2.4) % h + h) % h;
      if (st.cross) drawSparkleStar(ctx, sx, sy, st.s * 2.2, 0);
      else fillCircle(ctx, sx, sy, st.s);
    }

    // Periodic shooting star
    const shootPhase = (tickT * 0.22) % 1;
    if (shootPhase < 0.18) {
      const stT = shootPhase / 0.18;
      const sx = lerp(w * 0.85, w * 0.38, stT);
      const sy = lerp(h * 0.10, h * 0.34, stT);
      ctx.globalAlpha = tSpace * Math.sin(stT * Math.PI) * 0.85;
      const sg = ctx.createLinearGradient(sx, sy, sx + 75, sy - 38);
      sg.addColorStop(0, '#ffffff');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = sg;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 75, sy - 38);
      ctx.stroke();
    }

    // Glowing pastel ringed planet with surface bands & tiny moon
    ctx.globalAlpha = tSpace * 0.95;
    const px = w * 0.17, py = h * 0.26;
    // Back ring half
    ctx.strokeStyle = 'rgba(255, 224, 152, 0.72)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(px, py, 60, 16, -0.26, Math.PI, Math.PI * 2);
    ctx.stroke();
    // Planet sphere
    const pGrad = ctx.createRadialGradient(px - 11, py - 11, 4, px, py, 34);
    pGrad.addColorStop(0, '#ffe1f0');
    pGrad.addColorStop(0.55, '#b685ff');
    pGrad.addColorStop(1, '#5834a8');
    ctx.fillStyle = pGrad;
    fillCircle(ctx, px, py, 30);
    // Subtle surface stripe clipped inside planet
    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, 30, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 240, 210, 0.22)';
    ctx.rotate(-0.26);
    ctx.fillRect(px - 45, py - 8, 90, 9);
    ctx.fillRect(px - 45, py + 7, 90, 5);
    ctx.restore();
    // Front ring half
    ctx.strokeStyle = 'rgba(255, 234, 174, 0.88)';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.ellipse(px, py, 60, 16, -0.26, 0, Math.PI);
    ctx.stroke();
    // Tiny orbiting moon
    const moonA = tickT * 0.5;
    const mx = px + Math.cos(moonA) * 74, my = py + Math.sin(moonA) * 20;
    ctx.fillStyle = '#fff3c4';
    fillCircle(ctx, mx, my, 5.5);

    ctx.restore();
  }

  // --- ZONE 2: LAYERED CLOUDS (shaded undersides + distant pastel jelly hot-air balloons!) ---
  const cloudVis = tCloud * Math.max(0, 1 - tSpace * 1.15);
  if (cloudVis > 0.02) {
    ctx.save();
    // Distant drifting hot-air balloons
    ctx.globalAlpha = cloudVis * 0.72;
    for (let i = 0; i < _BALLOONS.length; i++) {
      const bl = _BALLOONS[i];
      const bx = bl.x * w + Math.sin(tickT * bl.sp + i * 2) * 24;
      const by = ((bl.y * h + altM * 3.5) % (h + 120)) - 40;
      ctx.fillStyle = bl.col;
      fillCircle(ctx, bx, by, bl.r);
      ctx.fillStyle = bl.stripe;
      ctx.beginPath();
      ctx.ellipse(bx, by, bl.r * 0.45, bl.r * 0.96, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(80, 60, 100, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(bx - 4, by + bl.r * 0.9); ctx.lineTo(bx - 3, by + bl.r + 7);
      ctx.moveTo(bx + 4, by + bl.r * 0.9); ctx.lineTo(bx + 3, by + bl.r + 7);
      ctx.stroke();
      ctx.fillStyle = '#b57b4a';
      ctx.fillRect(bx - 4.5, by + bl.r + 7, 9, 6);
    }

    // Seamless puffy clouds with gentle warm underside shadow
    for (let i = 0; i < _CLOUDS.length; i++) {
      const cl = _CLOUDS[i];
      const cx = (((cl.x * (w + 260) + tickT * cl.sp) % (w + 260)) + (w + 260)) % (w + 260) - 130;
      const cy = ((cl.y * h + altM * (cl.layer ? 8 : 4.5)) % (h + 140)) - 70;
      const cw = cl.w * (cl.layer ? 0.75 : 1.0);
      const ch = cw * 0.34;
      const cg = ctx.createLinearGradient(cx, cy - ch * 0.7, cx, cy + ch * 0.4);
      cg.addColorStop(0, worldPack.cloudTint);
      cg.addColorStop(1, 'rgba(180, 212, 245, 0.65)');
      ctx.globalAlpha = cloudVis * (cl.layer ? 0.65 : 0.95);
      ctx.fillStyle = cg;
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

  // --- ZONE 1: SUNLIT PASTEL KITCHEN COUNTER ---
  const kitchenVis = 1 - tCloud;
  if (kitchenVis > 0.02) {
    ctx.save();
    ctx.globalAlpha = kitchenVis;
    const groundY = toY(0);

    // Subtle ceramic subway tile pattern
    const tileW = Math.max(36, 62 * baseScale);
    const tileH = Math.max(20, 34 * baseScale);
    ctx.strokeStyle = worldPack.tile;
    ctx.lineWidth = 1.4;
    const tileBot = Math.min(h, groundY + 36 * baseScale);
    const baseOffX = ((toX(0) % tileW) + tileW) % tileW;
    const baseOffY = ((groundY % tileH) + tileH) % tileH;
    ctx.beginPath();
    let rowIdx = 0;
    for (let y = baseOffY - tileH; y < tileBot; y += tileH, rowIdx++) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      const stagger = (rowIdx % 2) * (tileW * 0.5);
      for (let x = baseOffX - tileW + stagger; x < w + tileW; x += tileW) {
        ctx.moveTo(x, y);
        ctx.lineTo(x, Math.min(tileBot, y + tileH));
      }
    }
    ctx.stroke();

    // Warm diagonal sunlit kitchen window rays!
    ctx.save();
    ctx.globalAlpha = kitchenVis * 0.16;
    const rayG = ctx.createLinearGradient(0, 0, w * 0.5, h * 0.85);
    rayG.addColorStop(0, '#ffffff');
    rayG.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rayG;
    ctx.beginPath();
    ctx.moveTo(w * 0.06, 0); ctx.lineTo(w * 0.22, 0);
    ctx.lineTo(w * 0.44, h); ctx.lineTo(w * 0.24, h);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(w * 0.29, 0); ctx.lineTo(w * 0.38, 0);
    ctx.lineTo(w * 0.60, h); ctx.lineTo(w * 0.49, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Kitchen wall shelf with lidded glass jam jars & cute potted plant
    const shelfY = toY(190);
    if (shelfY > -70 && shelfY < h + 60) {
      // Shelf brackets & plank
      const slx = toX(-350), sw = 188 * baseScale, sh = 11 * baseScale;
      ctx.fillStyle = 'rgba(130, 100, 80, 0.18)';
      ctx.beginPath();
      ctx.roundRect(slx, shelfY + 4 * baseScale, sw, sh, 5 * baseScale);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.beginPath();
      ctx.roundRect(slx, shelfY, sw, sh, 5 * baseScale);
      ctx.fill();

      // Strawberry jam jar (with gold lid & specular highlight)
      const j1x = toX(-324), j1w = 30 * baseScale, j1h = 40 * baseScale;
      ctx.fillStyle = 'rgba(255, 115, 158, 0.42)';
      ctx.beginPath();
      ctx.roundRect(j1x, shelfY - j1h, j1w, j1h, 8 * baseScale);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 210, 115, 0.65)';
      ctx.beginPath();
      ctx.roundRect(j1x + 3 * baseScale, shelfY - j1h - 6 * baseScale, j1w - 6 * baseScale, 7 * baseScale, 3 * baseScale);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(j1x + 5 * baseScale, shelfY - j1h + 6 * baseScale, 4 * baseScale, j1h - 14 * baseScale);

      // Mint honey jar
      const j2x = toX(-284), j2w = 26 * baseScale, j2h = 31 * baseScale;
      ctx.fillStyle = 'rgba(95, 215, 175, 0.42)';
      ctx.beginPath();
      ctx.roundRect(j2x, shelfY - j2h, j2w, j2h, 7 * baseScale);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 210, 115, 0.65)';
      ctx.beginPath();
      ctx.roundRect(j2x + 3 * baseScale, shelfY - j2h - 5 * baseScale, j2w - 6 * baseScale, 6 * baseScale, 3 * baseScale);
      ctx.fill();

      // Mini potted herb on shelf
      const px0 = toX(-234);
      ctx.fillStyle = 'rgba(110, 205, 130, 0.52)';
      fillCircle(ctx, px0 - 6 * baseScale, shelfY - 26 * baseScale, 8 * baseScale);
      fillCircle(ctx, px0 + 6 * baseScale, shelfY - 28 * baseScale, 8 * baseScale);
      fillCircle(ctx, px0, shelfY - 33 * baseScale, 9 * baseScale);
      ctx.fillStyle = 'rgba(235, 145, 110, 0.55)';
      ctx.beginPath();
      ctx.roundRect(px0 - 11 * baseScale, shelfY - 20 * baseScale, 22 * baseScale, 20 * baseScale, 4 * baseScale);
      ctx.fill();

      // Right shelf with pastel ceramic bowl & cupcake cloche
      const srx = toX(165), sry = shelfY + 26 * baseScale;
      ctx.fillStyle = 'rgba(130, 100, 80, 0.16)';
      ctx.beginPath();
      ctx.roundRect(srx, sry + 4 * baseScale, 175 * baseScale, sh, 5 * baseScale);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.beginPath();
      ctx.roundRect(srx, sry, 175 * baseScale, sh, 5 * baseScale);
      ctx.fill();
      // Frosted cupcake + glass cloche
      const cx0 = toX(218);
      ctx.fillStyle = 'rgba(255, 195, 110, 0.52)';
      ctx.beginPath();
      ctx.roundRect(cx0 - 12 * baseScale, sry - 15 * baseScale, 24 * baseScale, 15 * baseScale, 4 * baseScale);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 128, 175, 0.50)';
      fillCircle(ctx, cx0, sry - 17 * baseScale, 11 * baseScale);
      ctx.fillStyle = 'rgba(255, 70, 110, 0.55)';
      fillCircle(ctx, cx0, sry - 26 * baseScale, 3.4 * baseScale);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 2 * baseScale;
      ctx.beginPath();
      ctx.arc(cx0, sry - 6 * baseScale, 22 * baseScale, Math.PI, 0);
      ctx.stroke();
      // Pastel ceramic bowl
      const bx0 = toX(282);
      ctx.fillStyle = 'rgba(115, 195, 250, 0.45)';
      ctx.beginPath();
      ctx.arc(bx0, sry - 16 * baseScale, 16 * baseScale, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
    }

    // Rich wood/pastel kitchen counter tabletop below ground
    if (groundY < h + 60) {
      const topY = groundY + 18 * baseScale;
      const cGrad = ctx.createLinearGradient(0, topY, 0, h);
      cGrad.addColorStop(0, worldPack.counter);
      cGrad.addColorStop(0.22, lerpColor(worldPack.counter, '#000000', 0.08));
      cGrad.addColorStop(1, lerpColor(worldPack.counter, '#000000', 0.22));
      ctx.fillStyle = cGrad;
      ctx.fillRect(0, topY, w, Math.max(0, h - topY));
      // Countertop bevel gleam
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      ctx.fillRect(0, topY, w, 5 * baseScale);
      ctx.fillStyle = 'rgba(80, 45, 20, 0.14)';
      ctx.fillRect(0, topY + 16 * baseScale, w, 3 * baseScale);
    }
    ctx.restore();
  }
}

function drawHeightGuides(ctx, w, h, game, toY, baseScale) {
  if (game.state === 'home') return;
  const wp = getActiveWorld(game);
  const brightBackdrop = wp.id === 'sunset' || wp.id === 'candy';
  const darkSky = smoothstep(42, 68, Math.max(0, game.cam.y / PX_PER_METER)) > 0.5 || !brightBackdrop;
  ctx.save();
  ctx.strokeStyle = darkSky ? 'rgba(255,255,255,0.14)' : 'rgba(23, 73, 143, 0.11)';
  ctx.fillStyle = darkSky ? 'rgba(255,255,255,0.68)' : 'rgba(23, 73, 143, 0.46)';
  ctx.font = '700 13px Fredoka, sans-serif';
  const maxM = Math.ceil((game.cam.y + 700) / PX_PER_METER);
  for (let m = 5; m <= maxM; m += 5) {
    const sy = toY(m * PX_PER_METER);
    if (sy < -16 || sy > h + 16) continue;
    ctx.beginPath();
    ctx.moveTo(0, sy);
    ctx.lineTo(w, sy);
    ctx.stroke();
    if (sy > 76) ctx.fillText(`${m}m`, 12, sy - 4);
  }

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

  const theme = getActiveTheme(game);
  ctx.save();

  ctx.globalAlpha = alpha * 0.92;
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
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.roundRect(-L * 0.32, -R * 0.6, L * 0.5, R * 0.7, R * 0.4);
    ctx.fill();
    ctx.restore();
  }

  if (game.state !== 'home' && windMag > 45) {
    const dir = Math.sign(game.world.windForce || game.world.windTarget) || 1;
    const t = game.world.tick * PHYS_DT;
    ctx.globalAlpha = smoothstep(45, 160, windMag) * 0.38;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, 3.2 * baseScale);
    ctx.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      const rx = (((t * 215 * dir + k * 290) % (w + 240)) + (w + 240)) % (w + 240) - 120;
      const ry = h * (0.20 + k * 0.17) + Math.sin(t * 2.5 + k) * 14;
      const len = 74 + (k % 2) * 35;
      ctx.beginPath();
      ctx.moveTo(rx - len * 0.5 * dir, ry);
      ctx.quadraticCurveTo(rx, ry - 13, rx + len * 0.5 * dir, ry - 4);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function getBlockPalette(theme, colorIdx, specialId) {
  const base = theme.colors[colorIdx % theme.colors.length];
  if (specialId === 'heavy') {
    return { base: '#3d2a54', hi: '#9c82bd', deep: '#1b0f2a', glow: '#cbb0eb' };
  }
  if (specialId === 'slippery') {
    return { base: '#62e4ff', hi: '#e8fcff', deep: '#1791bf', glow: '#ffffff' };
  }
  if (specialId === 'sticky') {
    return { base: '#ffaa14', hi: '#ffef99', deep: '#b85c00', glow: '#fff6c4' };
  }
  return base;
}

function drawGlossyBlock(ctx, px, py, n, cx, cy, angle, colorIdx, specialId, theme, gelLocked, squashFlash, toX, toY, scale, tick) {
  const pal = getBlockPalette(theme, colorIdx, specialId);
  const scx = toX(cx), scy = toY(cy);

  ctx.save();

  // 1. Project Gel cool-indigo soft contact shadow underneath
  ctx.save();
  ctx.translate(0, 5 * scale);
  traceSmoothClosedPoly(ctx, px, py, n, toX, toY);
  ctx.fillStyle = 'rgba(14, 42, 118, 0.22)';
  ctx.fill();
  ctx.restore();

  // 2. Main translucent goo body gradient (Project Gel wrapped light + cool-indigo bottom wrap)
  traceSmoothClosedPoly(ctx, px, py, n, toX, toY);
  const bodyAlpha = specialId === 'balloon' ? 0.78 : (theme.style === 'mochi' ? 0.96 : 0.92);
  ctx.save();
  ctx.globalAlpha = bodyAlpha;
  const g = ctx.createLinearGradient(scx - 14 * scale, scy - 46 * scale, scx + 14 * scale, scy + 46 * scale);
  g.addColorStop(0, pal.hi);
  g.addColorStop(0.24, pal.base);
  g.addColorStop(0.80, pal.deep);
  g.addColorStop(1, pal.base); // subsurface caustic bounce!
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();

  // 3. Volumetric Project Gel gooShade interior clipped to live deformed silhouette
  ctx.save();
  traceSmoothClosedPoly(ctx, px, py, n, toX, toY);
  ctx.clip();

  if (scale >= 0.40) {
    // Cool-indigo wrapped inner rim depth (Project Gel shadowTint)
    ctx.strokeStyle = pal.deep;
    ctx.globalAlpha = 0.36;
    ctx.lineWidth = Math.max(4, 11 * scale);
    ctx.stroke();

    // Inner bright Fresnel halo (Project Gel uGooRim)
    ctx.strokeStyle = pal.glow;
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = Math.max(2, 4.5 * scale);
    ctx.stroke();

    // Luminous subsurface translucent core (Project Gel thin-scatter glow)
    const ig = ctx.createRadialGradient(scx, scy + 14 * scale, 2, scx, scy + 10 * scale, 52 * scale);
    ig.addColorStop(0, pal.glow);
    ig.addColorStop(0.65, pal.hi);
    ig.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = theme.style === 'mochi' ? 0.30 : (0.48 + squashFlash * 0.24);
    ctx.fillStyle = ig;
    ctx.fillRect(scx - 95 * scale, scy - 95 * scale, 190 * scale, 190 * scale);
    ctx.globalAlpha = 1;
  }

  // Local rotated coordinates for theme garnishes, specials & glossy bevel reflections
  ctx.translate(scx, scy);
  ctx.rotate(-angle);

  // Handcrafted Gel / Dessert Theme details
  if (theme.style === 'pudding' && specialId === 'normal') {
    ctx.fillStyle = theme.capColor;
    ctx.fillRect(-85 * scale, -78 * scale, 170 * scale, 54 * scale);
    fillCircle(ctx, -34 * scale, -23 * scale, 9 * scale);
    fillCircle(ctx, -10 * scale, -18 * scale, 11 * scale);
    fillCircle(ctx, 16 * scale, -22 * scale, 9.5 * scale);
    fillCircle(ctx, 38 * scale, -20 * scale, 8 * scale);
    ctx.fillStyle = 'rgba(255, 220, 175, 0.38)';
    ctx.beginPath();
    ctx.ellipse(-14 * scale, -27 * scale, 18 * scale, 3.8 * scale, -0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (theme.style === 'mochi' && specialId === 'normal') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, -14 * scale, 32 * scale, 13 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    fillCircle(ctx, -16 * scale, 6 * scale, 2.2 * scale);
    fillCircle(ctx, 18 * scale, 10 * scale, 2.0 * scale);
    fillCircle(ctx, 6 * scale, -4 * scale, 1.8 * scale);
  } else if (theme.style === 'gummy' && specialId === 'normal') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    const pts = [[-22, -10], [18, -14], [-8, 12], [24, 8], [-28, 10], [4, -4], [12, 16]];
    for (let i = 0; i < pts.length; i++) {
      drawSparkleStar(ctx, pts[i][0] * scale, pts[i][1] * scale, 3.6 * scale, i * 0.5);
    }
  } else if (specialId === 'normal' && scale >= 0.40) {
    // Classic Project Gel translucent suspended micro-bubbles
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    fillCircle(ctx, -17 * scale, 10 * scale, 4.4 * scale);
    fillCircle(ctx, 15 * scale, 14 * scale, 3.0 * scale);
    fillCircle(ctx, 21 * scale, -2 * scale, 3.5 * scale);
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    fillCircle(ctx, -18.5 * scale, 8.5 * scale, 1.5 * scale);
  }

  // Distinct Special Material Craftsmanship
  if (specialId === 'heavy') {
    ctx.strokeStyle = 'rgba(255, 224, 150, 0.82)';
    ctx.lineWidth = 2.6 * scale;
    ctx.beginPath();
    ctx.arc(0, 2 * scale, 13 * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 224, 150, 0.90)';
    fillCircle(ctx, 0, 2 * scale, 5.2 * scale);
  } else if (specialId === 'bouncy') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.lineWidth = 3.2 * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-16 * scale, 8 * scale);
    ctx.lineTo(-8 * scale, -7 * scale);
    ctx.lineTo(0, 8 * scale);
    ctx.lineTo(8 * scale, -7 * scale);
    ctx.lineTo(16 * scale, 8 * scale);
    ctx.stroke();
  } else if (specialId === 'sticky') {
    ctx.fillStyle = 'rgba(255, 248, 185, 0.80)';
    fillCircle(ctx, -17 * scale, 7 * scale, 5.8 * scale);
    fillCircle(ctx, 16 * scale, -4 * scale, 6.8 * scale);
    fillCircle(ctx, 2 * scale, 12 * scale, 4.6 * scale);
    ctx.fillStyle = 'rgba(255,255,255,0.90)';
    fillCircle(ctx, 14 * scale, -6 * scale, 2.2 * scale);
  } else if (specialId === 'slippery') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.50)';
    ctx.rotate(-0.45);
    ctx.fillRect(-58 * scale, -8 * scale, 116 * scale, 8 * scale);
    ctx.fillRect(-58 * scale, 9 * scale, 116 * scale, 4.5 * scale);
    ctx.rotate(0.45);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    drawSparkleStar(ctx, 0, 1 * scale, 9 * scale, 0);
  } else if (specialId === 'balloon') {
    const bob = Math.sin(tick * 0.06 + cx) * 3.2 * scale;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    fillCircle(ctx, -13 * scale, -1 * scale + bob, 6.4 * scale);
    fillCircle(ctx, 11 * scale, 7 * scale - bob, 5.0 * scale);
    fillCircle(ctx, 2 * scale, -12 * scale + bob * 0.7, 4.0 * scale);
  }

  // Project Gel gooShade twin wet specular highlights (sharp primary top-left + secondary shoulder gleam!)
  if (theme.style !== 'mochi') {
    ctx.fillStyle = `rgba(255, 255, 255, ${0.72 + squashFlash * 0.22})`;
    ctx.beginPath();
    ctx.ellipse(-15 * scale, -15 * scale, 16 * scale, 4.6 * scale, -0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    fillCircle(ctx, -28 * scale, -9 * scale, 3.1 * scale);
    // Secondary wet shoulder highlight (L2 in gooShade)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
    ctx.beginPath();
    ctx.ellipse(18 * scale, 13 * scale, 10 * scale, 2.8 * scale, -0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 4. Luminous Fresnel outer rim (cyan glow on Gel Lock, soft glowing rim on normal gel)
  traceSmoothClosedPoly(ctx, px, py, n, toX, toY);
  if (gelLocked) {
    ctx.lineWidth = Math.max(2.6, 4.8 * scale);
    ctx.strokeStyle = '#8ef3ff';
    ctx.stroke();
  } else if (specialId === 'bouncy') {
    ctx.lineWidth = Math.max(2.2, 3.6 * scale);
    ctx.strokeStyle = '#d8ff70';
    ctx.stroke();
  } else if (specialId === 'sticky') {
    ctx.lineWidth = Math.max(2.2, 3.6 * scale);
    ctx.strokeStyle = '#fff099';
    ctx.stroke();
  } else {
    ctx.lineWidth = Math.max(1.4, 2.2 * scale);
    ctx.strokeStyle = pal.glow;
    ctx.globalAlpha = 0.85;
    ctx.stroke();
  }

  ctx.restore();
}

// Smooth glossy liquid goo bridges tucked cleanly between bonded jelly faces
function drawGelBonds(ctx, world, theme, toX, toY, scale) {
  for (let i = 0; i < world.bonds.length; i++) {
    const bond = world.bonds[i];
    const a = getBlockById(world, bond.aId);
    const b = bond.bIsTrunk ? getTrunkBlockById(world, bond.bId) : getBlockById(world, bond.bId);
    if (!a || !b) continue;
    // Tuck anchors slightly inward toward each block center so bridges sit cleanly along seams
    const awx = lerp(a.px[bond.ai], a.cx, 0.16);
    const awy = lerp(a.py[bond.ai], a.cy, 0.16);
    const bRawX = bond.bIsTrunk ? b.wx[bond.bi] : b.px[bond.bi];
    const bRawY = bond.bIsTrunk ? b.wy[bond.bi] : b.py[bond.bi];
    const bwx = lerp(bRawX, b.cx, 0.16);
    const bwy = lerp(bRawY, b.cy, 0.16);

    const ax = toX(awx), ay = toY(awy);
    const bx = toX(bwx), by = toY(bwy);
    const d = Math.hypot(bx - ax, by - ay);
    if (d < 1.5) continue;

    const pal = bond.sticky
      ? { base: '#ffaa14', hi: '#fff4a8' }
      : theme.colors[bond.colorIdx % theme.colors.length];

    const thick = clamp((10.5 - d * 0.12) * scale, 3.0 * scale, 9.0 * scale);

    ctx.save();
    ctx.lineCap = 'round';
    // Translucent outer liquid sheen
    ctx.strokeStyle = pal.base;
    ctx.globalAlpha = 0.88;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();

    // Soft bright jelly core specular highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.76)';
    ctx.lineWidth = Math.max(1.4, thick * 0.34);
    ctx.beginPath();
    ctx.moveTo(ax - 1.2 * scale, ay);
    ctx.lineTo(bx - 1.2 * scale, by);
    ctx.stroke();
    ctx.restore();
  }
}

// Subtle overhead ambient cast shadow directly beneath held/falling block on top of tower
function drawCastLandingShadow(ctx, game, toX, toY, scale) {
  if (game.state !== 'run') return;
  const dr = game.dropper;
  const spec = dr.holding;
  if (!spec) return;
  const top = getTowerTop(game.world, false);
  const surfY = top.block ? top.block.maxY : 0;
  const surfMinX = top.block ? top.block.minX : (game.world.platformX - PLAT_HALF);
  const surfMaxX = top.block ? top.block.maxX : (game.world.platformX + PLAT_HALF);
  const bw = (SHAPES[spec.shape].w * (spec.rotSteps % 2 ? 0.55 : 0.85)) * 0.5;
  const left = Math.max(surfMinX + 4, dr.x - bw);
  const right = Math.min(surfMaxX - 4, dr.x + bw);
  if (right <= left + 4) return;

  const dist = Math.max(40, dr.y - surfY);
  const alpha = clamp(0.24 - dist * 0.00045, 0.06, 0.22);
  ctx.save();
  ctx.fillStyle = `rgba(16, 52, 112, ${alpha.toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(toX((left + right) * 0.5), toY(surfY), ((right - left) * 0.5) * scale, Math.max(2.5, 4.5 * scale), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function getHeroSkinPalette(skin, tick) {
  let body = skin.body || '#18d2ff';
  let hi = skin.hi || '#9ef7ff';
  let deep = skin.deep || '#0b68d4';
  let accent = skin.accent || '#7b55f5';
  let rim = skin.rim || '#8ef3ff';
  if (skin.hat === 'rainbow') {
    const hue = (tick * 1.4) % 360;
    body = `hsl(${hue}, 92%, 60%)`;
    deep = `hsl(${(hue + 38) % 360}, 85%, 42%)`;
    hi = `hsl(${(hue + 320) % 360}, 100%, 88%)`;
    accent = `hsl(${(hue + 140) % 360}, 92%, 62%)`;
    rim = '#ffffff';
  }
  return { body, hi, deep, accent, rim };
}

// Helper to map a spring joint (local world px, +y up) through Project Gel volume-preserving squash (isq, sq)
function rigJointPt(rig, sp, ox, oy, scale) {
  const sq = rig.sq;
  const isq = 1 / Math.sqrt(Math.max(0.4, sq));
  return {
    x: ox + sp.x * isq * scale,
    y: oy - sp.y * sq * scale
  };
}

// Draw a tapered glossy goo capsule (arm or leg) with Fresnel highlight
function drawGooCapsule(ctx, ax, ay, bx, by, rA, rB, pal, scale) {
  const dx = bx - ax, dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  ctx.save();
  const g = ctx.createLinearGradient(ax - nx * rA, ay - ny * rA, ax + nx * rA, ay + ny * rA);
  g.addColorStop(0, pal.hi);
  g.addColorStop(0.45, pal.body);
  g.addColorStop(1, pal.deep);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(ax + nx * rA, ay + ny * rA);
  ctx.lineTo(bx + nx * rB, by + ny * rB);
  ctx.arc(bx, by, rB, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
  ctx.lineTo(ax - nx * rA, ay - ny * rA);
  ctx.arc(ax, ay, rA, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = pal.rim;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = Math.max(1.1, 1.8 * scale);
  ctx.stroke();
  ctx.restore();
}

// Dangling Project Gel Hero legs (drawn BEHIND the held jelly block for true depth overlap!)
function drawHeroLegs(ctx, dr, skin, tick, toX, toY, scale) {
  const rig = dr.rig;
  if (!rig) return;
  const ox = toX(dr.x), oy = toY(dr.y + dr.recoilY);
  const pal = getHeroSkinPalette(skin, tick);
  const pel = rigJointPt(rig, rig.pelvis, ox, oy, scale);
  const fL = rigJointPt(rig, rig.footL, ox, oy, scale);
  const fR = rigJointPt(rig, rig.footR, ox, oy, scale);
  drawGooCapsule(ctx, pel.x - 8 * scale, pel.y + 4 * scale, fL.x, fL.y, 7.5 * scale, 6.2 * scale, pal, scale);
  drawGooCapsule(ctx, pel.x + 8 * scale, pel.y + 4 * scale, fR.x, fR.y, 7.5 * scale, 6.2 * scale, pal, scale);
}

// Draw one seamless tapered curved jelly arm along quadratic Bezier (sh -> el -> fi) with zero elbow seam!
function drawSeamlessGooArm(ctx, sh, el, fi, rStart, rEnd, pal, scale) {
  const steps = 10;
  const lx = [], ly = [], rx = [], ry = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const x = mt * mt * sh.x + 2 * mt * t * el.x + t * t * fi.x;
    const y = mt * mt * sh.y + 2 * mt * t * el.y + t * t * fi.y;
    let tx = 2 * mt * (el.x - sh.x) + 2 * t * (fi.x - el.x);
    let ty = 2 * mt * (el.y - sh.y) + 2 * t * (fi.y - el.y);
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    const nx = -ty, ny = tx;
    const r = lerp(rStart, rEnd, t);
    lx.push(x + nx * r); ly.push(y + ny * r);
    rx.push(x - nx * r); ry.push(y - ny * r);
  }
  ctx.save();
  const g = ctx.createLinearGradient(sh.x, sh.y - rStart, fi.x, fi.y + rEnd);
  g.addColorStop(0, pal.hi);
  g.addColorStop(0.42, pal.body);
  g.addColorStop(1, pal.deep);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(lx[0], ly[0]);
  for (let i = 1; i <= steps; i++) ctx.lineTo(lx[i], ly[i]);
  for (let i = steps; i >= 0; i--) ctx.lineTo(rx[i], ry[i]);
  ctx.closePath();
  ctx.fill();

  // Soft glossy Fresnel upper-edge highlight along arm curve
  ctx.strokeStyle = pal.rim;
  ctx.globalAlpha = 0.70;
  ctx.lineWidth = Math.max(1.2, 2.0 * scale);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(lx[1], ly[1]);
  for (let i = 2; i < steps; i++) ctx.lineTo(lx[i], ly[i]);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(rx[1], ry[1]);
  for (let i = 2; i < steps; i++) ctx.lineTo(rx[i], ry[i]);
  ctx.stroke();
  ctx.restore();
}

// Authentic Project Gel Spring-Rigged Hero Blob (round head, soft neck, broad shoulders, seamless curved arms, glowing accent fists, Classic Face)
function drawDropperBlob(ctx, dr, skin, tick, toX, toY, scale) {
  const rig = dr.rig;
  const ox = toX(dr.x), oy = toY(dr.y + dr.recoilY);
  const pal = getHeroSkinPalette(skin, tick);

  const sq = rig ? rig.sq : 1;
  const isq = 1 / Math.sqrt(Math.max(0.4, sq));
  const pel = rig ? rigJointPt(rig, rig.pelvis, ox, oy, scale) : { x: ox, y: oy - 2 * scale };
  const ch  = rig ? rigJointPt(rig, rig.chest, ox, oy, scale)  : { x: ox, y: oy - 14 * scale };
  const hd  = rig ? rigJointPt(rig, rig.head, ox, oy, scale)   : { x: ox, y: oy - 32 * scale };
  const shL = rig ? rigJointPt(rig, rig.shL, ox, oy, scale)    : { x: ox - 17 * scale, y: oy - 15 * scale };
  const shR = rig ? rigJointPt(rig, rig.shR, ox, oy, scale)    : { x: ox + 17 * scale, y: oy - 15 * scale };
  const elL = rig ? rigJointPt(rig, rig.elL, ox, oy, scale)    : { x: ox - 32 * scale, y: oy - 4 * scale };
  const elR = rig ? rigJointPt(rig, rig.elR, ox, oy, scale)    : { x: ox + 32 * scale, y: oy - 4 * scale };
  const fiL = rig ? rigJointPt(rig, rig.fiL, ox, oy, scale)    : { x: ox - 32 * scale, y: oy + 19 * scale };
  const fiR = rig ? rigJointPt(rig, rig.fiR, ox, oy, scale)    : { x: ox + 32 * scale, y: oy + 19 * scale };

  ctx.save();

  // 1. Seamless curved elastic goo arms emerging smoothly from broad shoulders (zero elbow notch!)
  for (const [sh, el, fi] of [[shL, elL, fiL], [shR, elR, fiR]]) {
    const root = { x: lerp(ch.x, sh.x, 0.72), y: lerp(ch.y - 2 * scale, sh.y, 0.75) };
    const armLen = Math.hypot(fi.x - root.x, fi.y - root.y) / Math.max(0.25, scale);
    const thin = clamp(Math.sqrt(38 / Math.max(armLen, 22)), 0.68, 1.0);
    drawSeamlessGooArm(ctx, root, el, fi, 10.6 * scale, 7.4 * thin * scale, pal, scale);
  }

  // 2. Iconic Project Gel round-headed, soft-necked, broad-shouldered jelly silhouette (matches pg_home.png!)
  const headR = 17.4 * scale;
  const neckW = 14.6 * isq * scale;
  const chestRx = 23.2 * isq * scale;
  const pelR = 15.8 * isq * scale;
  const neckY = lerp(hd.y + headR * 0.56, ch.y - 6 * scale, 0.45);

  // Soft indigo ambient body shadow
  ctx.save();
  ctx.fillStyle = 'rgba(11, 52, 138, 0.20)';
  fillCircle(ctx, ch.x, ch.y + 4 * scale, chestRx * 0.96);
  ctx.restore();

  // Unified goo silhouette gradient (Project Gel gooShade: bright cyan hi -> electric base -> cool cobalt deep -> bounce!)
  const bodyG = ctx.createRadialGradient(hd.x - 6 * scale, hd.y - 8 * scale, 3 * scale, ch.x, ch.y + 6 * scale, 45 * scale);
  bodyG.addColorStop(0, pal.hi);
  bodyG.addColorStop(0.40, pal.body);
  bodyG.addColorStop(0.84, pal.deep);
  bodyG.addColorStop(1, pal.body);

  ctx.fillStyle = bodyG;
  ctx.beginPath();
  // Round domed head crown -> right cheek -> soft neck -> broad sloping right shoulder -> plump belly -> pelvis -> mirror left
  ctx.moveTo(hd.x, hd.y - headR);
  ctx.bezierCurveTo(hd.x + headR * 0.62, hd.y - headR, hd.x + headR * 1.02, hd.y - headR * 0.52, hd.x + headR * 0.94, hd.y + headR * 0.16);
  ctx.bezierCurveTo(hd.x + headR * 0.88, neckY - 2 * scale, hd.x + neckW, neckY + 2 * scale, ch.x + chestRx, ch.y - 2 * scale);
  ctx.bezierCurveTo(ch.x + chestRx * 1.06, ch.y + 10 * scale, pel.x + pelR * 0.92, pel.y + pelR * 0.92, pel.x, pel.y + pelR * 0.84);
  ctx.bezierCurveTo(pel.x - pelR * 0.92, pel.y + pelR * 0.92, ch.x - chestRx * 1.06, ch.y + 10 * scale, ch.x - chestRx, ch.y - 2 * scale);
  ctx.bezierCurveTo(hd.x - neckW, neckY + 2 * scale, hd.x - headR * 0.88, neckY - 2 * scale, hd.x - headR * 0.94, hd.y + headR * 0.16);
  ctx.bezierCurveTo(hd.x - headR * 1.02, hd.y - headR * 0.52, hd.x - headR * 0.62, hd.y - headR, hd.x, hd.y - headR);
  ctx.closePath();
  ctx.fill();

  // Luminous Project Gel cyan/pastel Fresnel rim halo + subsurface translucency
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = pal.rim;
  ctx.globalAlpha = 0.74;
  ctx.lineWidth = Math.max(2.6, 5.4 * scale);
  ctx.stroke();

  const coreG = ctx.createRadialGradient(ch.x, ch.y + 3 * scale, 2, ch.x, ch.y + 2 * scale, 24 * scale);
  coreG.addColorStop(0, pal.rim);
  coreG.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = 0.36;
  ctx.fillStyle = coreG;
  fillCircle(ctx, ch.x, ch.y + 2 * scale, 24 * scale);
  ctx.globalAlpha = 1;

  // Twin wet specular highlights (forehead glossy bean + right shoulder wet gleam, exact gooShade look!)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
  ctx.beginPath();
  ctx.ellipse(hd.x - 5.8 * scale, hd.y - 9.2 * scale, 6.4 * scale, 3.0 * scale, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.beginPath();
  ctx.ellipse(ch.x + 11 * scale, ch.y - 4 * scale, 6.4 * scale, 3.1 * scale, 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp outer Fresnel edge highlight
  ctx.strokeStyle = pal.rim;
  ctx.globalAlpha = 0.88;
  ctx.lineWidth = Math.max(1.4, 2.2 * scale);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // 3. Project Gel's iconic plump bulbous glowing ACCENT FISTS (violet #7b55f5 on Classic!) cradling the block!
  const fistR = (dr.holding ? 11.4 : 12.2) * scale;
  for (const fi of [fiL, fiR]) {
    const fg = ctx.createRadialGradient(fi.x - 3.2 * scale, fi.y - 3.8 * scale, 1.6 * scale, fi.x, fi.y, fistR * 1.15);
    fg.addColorStop(0, '#f4ecff');
    fg.addColorStop(0.30, pal.accent);
    fg.addColorStop(1, pal.deep);
    ctx.fillStyle = fg;
    fillCircle(ctx, fi.x, fi.y, fistR);
    ctx.strokeStyle = pal.rim;
    ctx.globalAlpha = 0.68;
    ctx.lineWidth = Math.max(1.2, 1.9 * scale);
    ctx.beginPath();
    ctx.arc(fi.x, fi.y, fistR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Wet fist highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.beginPath();
    ctx.ellipse(fi.x - 3.4 * scale, fi.y - 4.0 * scale, 3.6 * scale, 2.1 * scale, -0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Skin Hats & Accessories anchored to live spring-driven head joint!
  ctx.save();
  ctx.translate(hd.x, hd.y);
  ctx.rotate(dr.tilt * 0.25);
  if (skin.hat === 'chef') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#cfe0f5';
    ctx.lineWidth = 1.6 * scale;
    fillCircle(ctx, -8 * scale, -21 * scale, 8 * scale);
    fillCircle(ctx, 0, -24 * scale, 10 * scale);
    fillCircle(ctx, 8 * scale, -21 * scale, 8 * scale);
    ctx.fillRect(-12 * scale, -18 * scale, 24 * scale, 7 * scale);
    ctx.strokeRect(-12 * scale, -18 * scale, 24 * scale, 7 * scale);
  } else if (skin.hat === 'crown') {
    ctx.fillStyle = '#ffc21f';
    ctx.strokeStyle = '#b86c00';
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(-11 * scale, -13 * scale);
    ctx.lineTo(-13 * scale, -25 * scale);
    ctx.lineTo(-4.5 * scale, -19 * scale);
    ctx.lineTo(0, -29 * scale);
    ctx.lineTo(4.5 * scale, -19 * scale);
    ctx.lineTo(13 * scale, -25 * scale);
    ctx.lineTo(11 * scale, -13 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff4fa8';
    fillCircle(ctx, 0, -18 * scale, 2.3 * scale);
  } else if (skin.hat === 'cat') {
    for (const side of [-1, 1]) {
      ctx.fillStyle = pal.body;
      ctx.strokeStyle = pal.rim;
      ctx.lineWidth = 1.8 * scale;
      ctx.beginPath();
      ctx.moveTo(side * 6 * scale, -12 * scale);
      ctx.lineTo(side * 15 * scale, -26 * scale);
      ctx.lineTo(side * 17 * scale, -7 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffb5cf';
      ctx.beginPath();
      ctx.moveTo(side * 8.5 * scale, -12 * scale);
      ctx.lineTo(side * 14.5 * scale, -21 * scale);
      ctx.lineTo(side * 14.5 * scale, -9 * scale);
      ctx.closePath();
      ctx.fill();
    }
  } else if (skin.hat === 'astro') {
    ctx.strokeStyle = 'rgba(215, 245, 255, 0.94)';
    ctx.fillStyle = 'rgba(215, 245, 255, 0.16)';
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    ctx.arc(0, 0, 21.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ffe066';
    ctx.beginPath();
    ctx.moveTo(0, -21.5 * scale);
    ctx.lineTo(0, -29 * scale);
    ctx.stroke();
    ctx.fillStyle = '#ff4fa8';
    fillCircle(ctx, 0, -30 * scale, 3.6 * scale);
  } else if (skin.hat === 'rainbow') {
    ctx.fillStyle = '#ffffff';
    drawSparkleStar(ctx, -18 * scale, -18 * scale, 5 * scale, tick * 0.05);
    drawSparkleStar(ctx, 19 * scale, -15 * scale, 4.2 * scale, -tick * 0.06);
  }

  // 5. Authentic Project Gel Classic Face (#1c1626 tall vertical oval eyes + crisp white glints + cute smile!)
  const ink = '#1c1626';
  const lookX = clamp(dr.vx / 240, -1, 1) * 2.6 * scale;
  const lookY = dr.lookY * 2.2 * scale;
  const isHurt = rig && rig.hurtTimer > 0;
  const isHappy = !isHurt && dr.happyTimer > 0;
  const isSleep = !isHurt && !isHappy && rig && rig.sleep > 0.5;
  const isWorry = !isHurt && !isHappy && !isSleep && dr.worry > 0.45;

  for (const side of [-1, 1]) {
    const ex = side * 6.4 * scale + lookX;
    const ey = -1.5 * scale + lookY * 0.35;
    if (isHurt) {
      // Classic Project Gel wince (> <)
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.3 * scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - side * 3.2 * scale, ey - 2.6 * scale);
      ctx.lineTo(ex + side * 2.4 * scale, ey);
      ctx.lineTo(ex - side * 3.2 * scale, ey + 2.6 * scale);
      ctx.stroke();
    } else if (isHappy) {
      // Happy grin ^ ^
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.4 * scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex, ey + 1.8 * scale, 3.6 * scale, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    } else if (isSleep || dr.blinking > 0) {
      // Blink / sleepy closed curve
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2 * scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex, ey - 0.5 * scale, 3.2 * scale, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    } else {
      // Signature Project Gel dark glossy vertical oval eye (10g-face.js: rx=0.10, ry=0.155) + white glint!
      const rx = (isWorry ? 3.4 : 2.9) * scale;
      const ry = (isWorry ? 4.9 : 4.4) * scale;
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      fillCircle(ctx, ex - 0.9 * scale, ey - 1.5 * scale, 1.25 * scale);
    }
  }

  // Mouth (exact Project Gel Classic curved smile / O-worry / sleepy breathing bubble)
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.0 * scale;
  ctx.lineCap = 'round';
  if (isWorry) {
    ctx.fillStyle = '#5a0f1c';
    ctx.beginPath();
    ctx.ellipse(lookX * 0.5, 5.2 * scale, 2.3 * scale, 3.0 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    // Animated blue nervous sweat drop!
    const swY = -10 * scale + ((tick * 0.22) % 9) * scale;
    ctx.fillStyle = '#8ef3ff';
    ctx.beginPath();
    ctx.moveTo(16 * scale, swY - 4.5 * scale);
    ctx.quadraticCurveTo(19.5 * scale, swY + 1.5 * scale, 16 * scale, swY + 3.5 * scale);
    ctx.quadraticCurveTo(12.5 * scale, swY + 1.5 * scale, 16 * scale, swY - 4.5 * scale);
    ctx.fill();
  } else if (isSleep) {
    const bubR = (2.8 + Math.sin(tick * 0.05) * 1.6) * scale;
    ctx.fillStyle = 'rgba(200, 245, 255, 0.65)';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2 * scale;
    ctx.beginPath();
    ctx.arc(lookX * 0.5 + 3 * scale, 5.5 * scale, bubR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(lookX * 0.5, 2.8 * scale, 3.8 * scale, 0.16 * Math.PI, 0.84 * Math.PI);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

function drawNextBubble(ctx, dr, theme, toX, toY, scale) {
  if (!dr.next) return;
  const dx = toX(dr.x), dy = toY(dr.y + dr.recoilY);
  const bx = dx + 60 * scale, by = dy - 38 * scale;
  const r = 23 * scale;

  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
  fillCircle(ctx, dx + 28 * scale, dy - 26 * scale, 4 * scale);
  fillCircle(ctx, dx + 38 * scale, dy - 31 * scale, 5.5 * scale);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  fillCircle(ctx, bx, by, r);
  ctx.strokeStyle = '#8ec4fa';
  ctx.lineWidth = 2.4 * scale;
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.stroke();

  const nSpec = dr.next;
  const nRing = rotateRing(SHAPES[nSpec.shape].ring, nSpec.rotSteps);
  const nn = nRing.length >> 1;
  const pal = getBlockPalette(theme, nSpec.colorIdx, nSpec.special);
  const s = 0.28 * scale;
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
  ctx.lineWidth = 1.6;
  ctx.stroke();

  if (nSpec.special !== 'normal') {
    const dotCol = { heavy: '#ffe096', bouncy: '#c8ff4d', sticky: '#ffea75', slippery: '#ffffff', balloon: '#ffd4f5' }[nSpec.special] || '#fff';
    ctx.fillStyle = dotCol;
    fillCircle(ctx, bx, by, 4 * scale);
  }
  ctx.restore();
}

function drawFirstDropHand(ctx, game, toX, toY, scale) {
  if (!game.firstDropHint || game.state !== 'run' || !game.dropper.holding) return;
  const pulse = 0.5 + 0.5 * Math.sin(game.hintPulse);
  const hx = toX(game.dropper.x);
  const hy = toY(game.dropper.y - 115) + pulse * 10 * scale;

  ctx.save();
  ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - pulse) * 0.92})`;
  ctx.lineWidth = 3.2 * scale;
  ctx.beginPath();
  ctx.arc(hx, hy - 14 * scale, (14 + pulse * 26) * scale, 0, Math.PI * 2);
  ctx.stroke();

  ctx.translate(hx, hy);
  ctx.scale(scale * (0.95 + (1 - pulse) * 0.08), scale * (0.95 + (1 - pulse) * 0.08));
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#17498f';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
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
  const theme = getActiveTheme(game);
  const skin = getActiveSkin(game);
  const tick = world.tick;

  // 1. Height-evolving background
  drawBackground(ctx, w, h, game, toX, toY, baseScale);

  // 2. Meter guides + Best/Target flag
  drawHeightGuides(ctx, w, h, game, toY, baseScale);

  // 3. Visual-only wind sprinkles & breeze ribbons
  drawWindVisuals(ctx, w, h, game, toX, toY, baseScale);

  // 4. Scalloped Porcelain Cake-Stand Pedestal (or Moving Tray)
  const platL = toX(world.platformX - PLAT_HALF);
  const platT = toY(0);
  const platW = PLAT_HALF * 2 * baseScale;
  const platH = PLAT_THICK * baseScale;
  const platCx = toX(world.platformX);

  if (world.platformAmp > 0) {
    const railL = toX(-world.platformAmp - PLAT_HALF * 0.6);
    const railW = (world.platformAmp * 2 + PLAT_HALF * 1.2) * baseScale;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.beginPath();
    ctx.roundRect(railL, platT + platH * 0.55, railW, 9 * baseScale, 4.5 * baseScale);
    ctx.fill();
  } else {
    // Porcelain cake-stand pedestal base stem
    const stemGrad = ctx.createLinearGradient(platCx - 38 * baseScale, platT, platCx + 38 * baseScale, platT);
    stemGrad.addColorStop(0, '#96bae3');
    stemGrad.addColorStop(0.4, '#eef7ff');
    stemGrad.addColorStop(1, '#79a2d4');
    ctx.fillStyle = stemGrad;
    ctx.beginPath();
    ctx.moveTo(platCx - 24 * baseScale, platT + platH - 2);
    ctx.lineTo(platCx + 24 * baseScale, platT + platH - 2);
    ctx.lineTo(platCx + 42 * baseScale, platT + platH + 34 * baseScale);
    ctx.lineTo(platCx - 42 * baseScale, platT + platH + 34 * baseScale);
    ctx.closePath();
    ctx.fill();
  }

  // Pedestal plate shadow
  ctx.fillStyle = 'rgba(15, 42, 92, 0.18)';
  ctx.beginPath();
  ctx.roundRect(platL + 3 * baseScale, platT + 6 * baseScale, platW, platH, 12 * baseScale);
  ctx.fill();

  const pGrad = ctx.createLinearGradient(platL, platT, platL, platT + platH);
  pGrad.addColorStop(0, '#ffffff');
  pGrad.addColorStop(0.38, '#dceeff');
  pGrad.addColorStop(1, '#84aee0');
  ctx.fillStyle = pGrad;
  ctx.beginPath();
  ctx.roundRect(platL, platT, platW, platH, 12 * baseScale);
  ctx.fill();
  ctx.strokeStyle = '#4c79b5';
  ctx.lineWidth = 2.5 * baseScale;
  ctx.stroke();

  // Center alignment cherry-pink pill on platform
  ctx.fillStyle = '#ff6399';
  ctx.beginPath();
  ctx.roundRect(platCx - 16 * baseScale, platT + 3.5 * baseScale, 32 * baseScale, 5 * baseScale, 2.5 * baseScale);
  ctx.fill();

  // 5. Frozen trunk blocks (viewport-culled)
  const trBlocks = world.trunk.blocks;
  for (let i = 0; i < trBlocks.length; i++) {
    const tb = trBlocks[i];
    if (toY(tb.minY) < -80 || toY(tb.maxY) > h + 80) continue;
    drawGlossyBlock(ctx, tb.wx, tb.wy, tb.n, tb.cx, tb.cy, world.trunk.angle, tb.colorIdx, tb.specialId, theme, false, 0, toX, toY, baseScale, tick);
  }

  // 6. Active soft-body blocks
  const blocks = world.blocks;
  const gelLock = world.gelLockTimer > 0 || world.gelLockDrops > 0;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    drawGlossyBlock(ctx, b.px, b.py, b.n, b.cx, b.cy, b.angle, b.colorIdx, b.specialId, theme, gelLock && !b.falling, b.squashFlash, toX, toY, baseScale, tick);
  }

  // 7. Glossy curved metaball gel bridges
  drawGelBonds(ctx, world, theme, toX, toY, baseScale);

  // 8. Subtle cast landing shadow on top of stack
  drawCastLandingShadow(ctx, game, toX, toY, baseScale);

  // 9. Project Gel Hero Blob (legs behind held block, torso + elastic arms + glowing fists cradling front!)
  if (game.state === 'run' || game.state === 'home') {
    const dr = game.dropper;
    drawHeroLegs(ctx, dr, skin, tick, toX, toY, baseScale);
    if (dr.holding) {
      const spec = dr.holding;
      const ring = rotateRing(SHAPES[spec.shape].ring, spec.rotSteps);
      const n = ring.length >> 1;
      const halfH = getHeldBlockHalfH(spec);
      const ct = Math.cos(dr.tilt * 0.14), st = Math.sin(dr.tilt * 0.14);
      const heldCy = dr.y + dr.recoilY - 22 - halfH;
      for (let i = 0; i < n; i++) {
        const rx = ring[i * 2], ry = ring[i * 2 + 1];
        _heldX[i] = dr.x + rx * ct - ry * st;
        _heldY[i] = heldCy + rx * st + ry * ct;
      }
      drawGlossyBlock(ctx, _heldX, _heldY, n, dr.x, heldCy, dr.tilt * 0.14, spec.colorIdx, spec.special, theme, false, 0, toX, toY, baseScale, tick);
    }
    drawDropperBlob(ctx, dr, skin, tick, toX, toY, baseScale);
    if (game.state === 'run') {
      drawNextBubble(ctx, dr, theme, toX, toY, baseScale);
      drawFirstDropHand(ctx, game, toX, toY, baseScale);
    }
  }

  // 10. Perfect splash rings, goo & star confetti particles, floating popups
  for (let i = 0; i < game.rings.length; i++) {
    const r = game.rings[i];
    ctx.globalAlpha = clamp(r.life / r.maxLife, 0, 1);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = Math.max(2, 4.8 * baseScale);
    ctx.beginPath();
    ctx.arc(toX(r.x), toY(r.y), r.r * baseScale, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < game.particles.length; i++) {
    const p = game.particles[i];
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    if (p.star) {
      drawSparkleStar(ctx, toX(p.x), toY(p.y), p.r * baseScale * 1.4, p.life * 7);
    } else {
      fillCircle(ctx, toX(p.x), toY(p.y), p.r * baseScale);
    }
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < game.popups.length; i++) {
    const pop = game.popups[i];
    const a = clamp(pop.life / pop.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `700 ${Math.round(23 * pop.scale * baseScale)}px Fredoka, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4.5 * baseScale;
    ctx.strokeStyle = '#17498f';
    ctx.strokeText(pop.text, toX(pop.x), toY(pop.y));
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, toX(pop.x), toY(pop.y));
    ctx.restore();
  }

  // Non-blocking sleek level intro toast pill (auto-fades in 2s)
  if (game.state === 'run' && game.toastTimer > 0 && game.toastText) {
    ctx.save();
    ctx.globalAlpha = clamp(game.toastTimer * 1.6, 0, 0.94);
    ctx.font = '700 16px Fredoka, sans-serif';
    const tw = ctx.measureText(game.toastText).width + 32;
    const tx = (w - tw) * 0.5, ty = 78;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(tx, ty, tw, 34, 17);
    ctx.fill();
    ctx.strokeStyle = '#9cc6f5';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#17498f';
    ctx.textAlign = 'center';
    ctx.fillText(game.toastText, w * 0.5, ty + 22);
    ctx.restore();
  }

  ctx.restore();
}
