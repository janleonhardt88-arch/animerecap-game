'use strict';
/* Fusehold art: everything is drawn in code. Terrain prerender, map sprites, the hold scene. */
(function (F) {
  const TS = 32; F.TS = TS;
  const TAU = Math.PI * 2;
  const iconCache = {};
  F.icon = t => iconCache[t] || (iconCache[t] = new Path2D(F.ICON[t]));
  F.mix = function (hex, amt) {
    const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    if (amt < 0) { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; } else { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  };
  function tri(c, ax, ay, bx, by, cx, cy) { c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.lineTo(cx, cy); c.closePath(); c.fill(); }
  function ell(c, x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill(); }
  F.drawIcon = function (c, type, x, y, r, col) { c.save(); c.translate(x - r, y - r); c.scale(r / 12, r / 12); c.fillStyle = col; c.fill(F.icon(type)); c.restore(); };

  /* ---------- terrain ---------- */
  const BASE = ['#2a6a8c', '#dcc890', '#6cab50', '#4d8c3c', '#56704a', '#95a05c', '#8a857a', '#9a958c'];
  F.renderTerrain = function (W) {
    const N = F.N, rnd = F.rng(W.seed + 99);
    // 4 color samples per tile, upscaled with smoothing so biomes blend softly
    const tiny = document.createElement('canvas'); tiny.width = tiny.height = N * 4;
    const tc = tiny.getContext('2d'), img = tc.createImageData(N * 4, N * 4);
    for (let y = 0; y < N * 4; y++) for (let x = 0; x < N * 4; x++) {
      const k = (y >> 2) * N + (x >> 2), t = W.terr[k], v = W.hgt[k];
      let j = (rnd() - 0.5) * 0.12;
      if (t === 0) j = Math.max(-0.55, (v - 0.3) * 1.1) + (v > 0.24 ? 0.12 : 0) + (rnd() - 0.5) * 0.04;
      const n = parseInt(BASE[t].slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
      if (j < 0) { r *= 1 + j; g *= 1 + j; b *= 1 + j; } else { r += (255 - r) * j; g += (255 - g) * j; b += (255 - b) * j; }
      const o = (y * N * 4 + x) * 4; img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
    tc.putImageData(img, 0, 0);
    const cv = document.createElement('canvas'); cv.width = cv.height = N * TS;
    const c = cv.getContext('2d'); c.imageSmoothingEnabled = true; c.drawImage(tiny, 0, 0, N * TS, N * TS);
    // coast foam
    c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 1.5;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (W.terr[y * N + x] !== 0) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N || W.terr[ny * N + nx] === 0) continue;
        const px = x * TS + 16 + dx * 13, py = y * TS + 16 + dy * 13;
        c.beginPath(); if (dx) { c.moveTo(px, py - 12); c.quadraticCurveTo(px - dx * 3, py, px, py + 12); } else { c.moveTo(px - 12, py); c.quadraticCurveTo(px, py - dy * 3, px + 12, py); } c.stroke();
      }
    }
    // decorations, row by row so things further down overlap things above
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = y * N + x, t = W.terr[k], px = x * TS, py = y * TS, v = W.hgt[k];
      if (t === 0) {
        if (rnd() < 0.3) { c.strokeStyle = 'rgba(255,255,255,.13)'; c.lineWidth = 1.2; const wx = px + rnd() * 18, wy = py + 6 + rnd() * 22; c.beginPath(); c.moveTo(wx, wy); c.quadraticCurveTo(wx + 5, wy - 3, wx + 10, wy); c.stroke(); }
      } else if (t === 1) {
        c.fillStyle = 'rgba(120,96,50,.25)'; for (let i = 0; i < 4; i++) c.fillRect(px + rnd() * 30, py + rnd() * 30, 1.5, 1.5);
      } else if (t === 2) {
        c.strokeStyle = 'rgba(40,90,30,.5)'; c.lineWidth = 1;
        for (let i = 0; i < 4; i++) { const gx = px + 3 + rnd() * 26, gy = py + 5 + rnd() * 24; c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx - 1.5, gy - 4); c.moveTo(gx, gy); c.lineTo(gx + 1.5, gy - 4); c.stroke(); }
        if (rnd() < 0.25) { c.fillStyle = ['#f3e27a', '#f2f2f2', '#e98ab0'][Math.floor(rnd() * 3)]; for (let i = 0; i < 3; i++) c.fillRect(px + rnd() * 28, py + rnd() * 28, 2, 2); }
      } else if (t === 3) {
        const pts = []; for (let i = 0; i < 4; i++) pts.push([px + 4 + rnd() * 24, py + 10 + rnd() * 20]);
        pts.sort((a, b) => a[1] - b[1]);
        for (const [tx, ty] of pts) rnd() < 0.6 ? pine(c, tx, ty, 8 + rnd() * 4) : oak(c, tx, ty, 6 + rnd() * 3);
      } else if (t === 4) {
        c.fillStyle = 'rgba(52,96,98,.8)'; ell(c, px + 8 + rnd() * 16, py + 10 + rnd() * 14, 6 + rnd() * 4, 3 + rnd() * 2);
        c.strokeStyle = '#7d8f4a'; c.lineWidth = 1; for (let i = 0; i < 5; i++) { const rx = px + rnd() * 30, ry = py + rnd() * 30; c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx + (rnd() - 0.5) * 2, ry - 6); c.stroke(); }
      } else if (t === 5) {
        for (let i = 0; i < 2; i++) { const hx = px + 8 + rnd() * 16, hy = py + 14 + rnd() * 12, hw = 10 + rnd() * 6;
          c.fillStyle = F.mix('#95a05c', 0.12); c.beginPath(); c.ellipse(hx, hy, hw, hw * 0.6, 0, Math.PI, 0); c.fill();
          c.fillStyle = F.mix('#95a05c', -0.18); c.beginPath(); c.ellipse(hx + 2, hy, hw * 0.7, hw * 0.45, 0, Math.PI * 1.5, 0); c.lineTo(hx + 2, hy); c.fill(); }
      } else {
        const big = t === 7, n = big ? 1 : 1 + (rnd() < 0.5 ? 1 : 0);
        for (let i = 0; i < n; i++) mountain(c, px + 16 + (rnd() - 0.5) * 14, py + 26 + rnd() * 4, (big ? 40 : 30) + rnd() * 8, (big ? 38 : 26) + rnd() * 8, big || v > 0.74);
      }
    }
    return cv;
  };
  function pine(c, x, y, s) {
    c.fillStyle = 'rgba(0,0,0,.22)'; ell(c, x + 2, y + 1, s * 0.6, s * 0.25);
    c.fillStyle = '#5a3d22'; c.fillRect(x - 1, y - s * 0.35, 2, s * 0.35);
    c.fillStyle = '#285f2b'; tri(c, x, y - s * 1.7, x + s * 0.65, y - s * 0.3, x - s * 0.65, y - s * 0.3);
    c.fillStyle = '#3a8037'; tri(c, x, y - s * 1.7, x - s * 0.65, y - s * 0.3, x - s * 0.05, y - s * 0.3);
  }
  function oak(c, x, y, s) {
    c.fillStyle = 'rgba(0,0,0,.22)'; ell(c, x + 2, y + 1, s * 0.8, s * 0.3);
    c.fillStyle = '#5a3d22'; c.fillRect(x - 1, y - s * 0.8, 2, s * 0.8);
    c.fillStyle = '#2f6e2c'; ell(c, x, y - s * 1.3, s, s * 0.85);
    c.fillStyle = '#459040'; ell(c, x - s * 0.3, y - s * 1.5, s * 0.55, s * 0.45);
  }
  function mountain(c, x, y, w, h, snow) {
    c.fillStyle = 'rgba(0,0,0,.2)'; ell(c, x + 3, y, w * 0.55, 4);
    c.fillStyle = '#625d55'; tri(c, x - w / 2, y, x, y - h, x + w / 2, y);
    c.fillStyle = '#948e82'; tri(c, x - w / 2, y, x, y - h, x - w * 0.06, y);
    if (snow) {
      c.fillStyle = '#eef1f4'; c.beginPath(); c.moveTo(x, y - h); c.lineTo(x + w * 0.17, y - h * 0.66); c.lineTo(x + w * 0.05, y - h * 0.7); c.lineTo(x - w * 0.04, y - h * 0.62); c.lineTo(x - w * 0.18, y - h * 0.68); c.closePath(); c.fill();
    }
  }

  /* ---------- map sprites (world pixel coordinates) ---------- */
  F.drawHold = function (c, x, y, rank, col, shield) {
    const s = 9 + rank * 1.4;
    c.fillStyle = 'rgba(0,0,0,.35)'; ell(c, x, y + 3, s * 1.35, s * 0.45);
    const ww = s * 2, wh = s * 0.6;
    c.fillStyle = '#cfc6b4'; c.fillRect(x - ww / 2, y - wh, ww, wh);
    c.fillStyle = 'rgba(0,0,0,.14)'; c.fillRect(x, y - wh, ww / 2, wh);
    c.fillStyle = '#cfc6b4'; for (let i = 0; i < 6; i++) c.fillRect(x - ww / 2 + i * ww / 6 + 0.5, y - wh - 2.5, ww / 6 - 2, 2.5);
    const tw = s * 0.5, th = s * 1.05;
    for (const sx of [-1, 1]) {
      const tx = x + sx * (ww / 2 - tw / 2);
      c.fillStyle = '#ddd5c3'; c.fillRect(tx - tw / 2, y - th, tw, th);
      c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(tx, y - th, tw / 2, th);
      c.fillStyle = F.mix(col, -0.25); tri(c, tx - tw / 2 - 1, y - th, tx, y - th - tw * 1.1, tx + tw / 2 + 1, y - th);
    }
    const kw = s * 0.75, kh = s * (1.2 + rank * 0.1);
    c.fillStyle = '#e8e1d1'; c.fillRect(x - kw / 2, y - kh, kw, kh);
    c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(x, y - kh, kw / 2, kh);
    c.fillStyle = col; tri(c, x - kw / 2 - 2, y - kh, x, y - kh - kw * 0.9, x + kw / 2 + 2, y - kh);
    c.fillStyle = '#3d2f22'; c.fillRect(x - 2, y - 6, 4, 6);
    const fy = y - kh - kw * 0.9;
    c.strokeStyle = '#2a2a2a'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, fy); c.lineTo(x, fy - 9); c.stroke();
    c.fillStyle = col; c.fillRect(x, fy - 9, 7, 4.5);
    if (shield) { c.strokeStyle = 'rgba(140,200,255,.7)'; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y - s * 0.6, s * 1.6, s * 1.3, 0, 0, TAU); c.stroke(); }
  };
  F.drawLair = function (c, x, y, tier, type, empty, t) {
    const s = 8 + tier * 1.3;
    c.fillStyle = 'rgba(0,0,0,.3)'; ell(c, x, y + 2, s * 1.3, s * 0.4);
    c.strokeStyle = F.TCOL[tier]; c.lineWidth = 2; c.globalAlpha = empty ? 0.35 : 0.9;
    c.beginPath(); c.ellipse(x, y + 1, s * 1.45, s * 0.5, 0, 0, TAU); c.stroke(); c.globalAlpha = 1;
    c.fillStyle = empty ? '#6e6a63' : '#7c6a52'; c.beginPath(); c.ellipse(x, y, s * 1.15, s * 0.95, 0, Math.PI, 0); c.fill();
    c.fillStyle = empty ? '#5c5953' : '#665641'; c.beginPath(); c.ellipse(x + s * 0.4, y, s * 0.55, s * 0.7, 0, Math.PI, 0); c.fill();
    c.fillStyle = '#16110c'; c.beginPath(); c.ellipse(x - s * 0.1, y, s * 0.42, s * 0.55, 0, Math.PI, 0); c.fill();
    if (!empty) { const glow = 0.6 + 0.4 * Math.sin(t / 300 + x); c.fillStyle = 'rgba(255,80,60,' + glow + ')'; c.fillRect(x - s * 0.25, y - s * 0.3, 1.6, 1.6); c.fillRect(x + s * 0.02, y - s * 0.3, 1.6, 1.6); }
    c.fillStyle = 'rgba(17,22,31,.85)'; ell(c, x, y - s * 1.35, 6.5, 6.5);
    F.drawIcon(c, type, x, y - s * 1.35, 4.5, empty ? '#8a8f98' : F.TCOL[tier]);
  };
  F.drawNode = function (c, x, y, res, ownerCol) {
    c.fillStyle = 'rgba(0,0,0,.3)'; ell(c, x, y + 2, 11, 4);
    if (res === 'wood') {
      for (const [dx, dy] of [[-5, 0], [5, 0], [0, -6]]) { c.fillStyle = '#7a5230'; ell(c, x + dx, y + dy - 3, 5, 5); c.fillStyle = '#c99a62'; ell(c, x + dx, y + dy - 3, 3, 3); c.fillStyle = '#7a5230'; ell(c, x + dx, y + dy - 3, 1, 1); }
    } else if (res === 'stone') {
      c.fillStyle = '#9b978e'; c.fillRect(x - 10, y - 8, 9, 8); c.fillRect(x + 1, y - 8, 9, 8); c.fillStyle = '#b8b4aa'; c.fillRect(x - 5, y - 15, 10, 7);
      c.fillStyle = 'rgba(0,0,0,.15)'; c.fillRect(x - 1, y - 8, 1, 8);
    } else if (res === 'iron') {
      c.fillStyle = '#4c4a4f'; c.beginPath(); c.moveTo(x - 11, y); c.lineTo(x - 6, y - 11); c.lineTo(x + 4, y - 13); c.lineTo(x + 11, y); c.closePath(); c.fill();
      c.fillStyle = '#d9773b'; c.fillRect(x - 4, y - 7, 2.5, 2.5); c.fillRect(x + 3, y - 9, 2, 2); c.fillRect(x, y - 4, 2, 2);
    } else {
      for (const [dx, dy, r] of [[-5, -3, 4], [4, -3, 4.5], [0, -8, 4]]) { c.fillStyle = '#c9952a'; ell(c, x + dx, y + dy, r, r * 0.8); c.fillStyle = '#ffe27a'; ell(c, x + dx - 1, y + dy - 1, r * 0.45, r * 0.35); }
    }
    if (ownerCol) {
      c.strokeStyle = '#2a2a2a'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 9, y); c.lineTo(x + 9, y - 18); c.stroke();
      c.fillStyle = ownerCol; c.fillRect(x + 9, y - 18, 7, 5);
    }
  };
  F.drawParty = function (c, x, y, col, type, n, t, hostile) {
    const bob = Math.sin(t / 160 + x * 3) * 1.2;
    c.fillStyle = 'rgba(0,0,0,.3)'; ell(c, x, y + 4, 7, 2.5);
    if (hostile) {
      c.fillStyle = col; c.beginPath();
      for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, r = i % 2 ? 5 : 9; c.lineTo(x + Math.cos(a) * r, y - 6 + bob + Math.sin(a) * r); }
      c.closePath(); c.fill();
    } else {
      c.fillStyle = '#fff'; ell(c, x, y - 6 + bob, 8, 8);
      c.fillStyle = col; ell(c, x, y - 6 + bob, 6.5, 6.5);
    }
    F.drawIcon(c, type, x, y - 6 + bob, 4.2, '#11161f');
  };

  /* ---------- the hold scene ---------- */
  F.HOLDSLOTS = {
    hall: [0, -0.05], barracks: [-0.6, -0.25], houses: [-0.42, 0.45], totem: [0.02, -0.62], training: [0.6, 0.42],
    forge: [0.66, -0.2], alchemy: [0.34, -0.55], tavern: [0.08, 0.66], market: [-0.74, 0.16], lookout: [-0.34, -0.6]
  };
  function house(c, x, y, w, h, wall, roof) {
    const d = w * 0.35;
    c.fillStyle = F.mix(wall, -0.28); c.beginPath(); c.moveTo(x + w / 2, y); c.lineTo(x + w / 2 + d, y - d * 0.5); c.lineTo(x + w / 2 + d, y - d * 0.5 - h); c.lineTo(x + w / 2, y - h); c.closePath(); c.fill();
    c.fillStyle = wall; c.fillRect(x - w / 2, y - h, w, h);
    const ry = y - h, peak = w * 0.5;
    c.fillStyle = F.mix(roof, -0.2); c.beginPath(); c.moveTo(x, ry - peak); c.lineTo(x + w / 2 + 1, ry); c.lineTo(x + w / 2 + d + 1, ry - d * 0.5); c.lineTo(x + d, ry - peak - d * 0.5); c.closePath(); c.fill();
    c.fillStyle = roof; tri(c, x - w / 2 - 2, ry, x, ry - peak, x + w / 2 + 2, ry);
    c.fillStyle = '#3a2c20'; c.fillRect(x - w * 0.1, y - h * 0.55, w * 0.2, h * 0.55);
  }
  function smoke(c, x, y, t) {
    for (let i = 0; i < 3; i++) { const p = ((t / 1400) + i / 3) % 1; c.fillStyle = 'rgba(210,210,210,' + (0.5 * (1 - p)) + ')'; ell(c, x + Math.sin(p * 6 + i) * 3, y - p * 22, 2.5 + p * 4, 2.5 + p * 4); }
  }
  function badge(c, x, y, lvl) {
    c.fillStyle = 'rgba(17,22,31,.85)'; ell(c, x, y, 7, 7);
    c.fillStyle = '#f2c14e'; c.font = '700 9px "Chakra Petch",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(lvl, x, y + 0.5);
  }
  function drawBuilding(c, k, x, y, lvl, sc, t) {
    const g = 1 + Math.min(lvl, 12) * 0.05;
    if (k === 'barracks') { house(c, x, y, 40 * sc * g, 15 * sc * g, '#c9b89a', '#9c3b2f'); return 28 * sc * g; }
    if (k === 'houses') { house(c, x - 10 * sc, y - 4 * sc, 18 * sc * g, 12 * sc * g, '#e2d3b5', '#b5652d'); house(c, x + 9 * sc, y + 3 * sc, 18 * sc * g, 12 * sc * g, '#d8c6a2', '#a5552a'); return 24 * sc * g; }
    if (k === 'totem') {
      const h = (30 + lvl * 3) * sc;
      c.fillStyle = '#6b4a2e'; c.fillRect(x - 3 * sc, y - h, 6 * sc, h); c.fillStyle = '#8a6440'; c.fillRect(x - 3 * sc, y - h, 3 * sc, h);
      c.fillStyle = '#f2c14e'; tri(c, x - 12 * sc, y - h + 6 * sc, x, y - h - 4 * sc, x + 12 * sc, y - h + 6 * sc);
      c.fillStyle = '#c2453a'; for (let i = 1; i < 4; i++) c.fillRect(x - 4 * sc, y - h * i / 4, 8 * sc, 2 * sc);
      return h;
    }
    if (k === 'training') {
      c.strokeStyle = '#8a6440'; c.lineWidth = 2; c.strokeRect(x - 18 * sc, y - 10 * sc, 36 * sc, 14 * sc);
      c.fillStyle = '#c9a96e'; c.fillRect(x - 17 * sc, y - 9 * sc, 34 * sc, 12 * sc);
      c.fillStyle = '#6b4a2e'; c.fillRect(x - 1, y - 16 * sc, 2, 14 * sc); c.fillRect(x - 6 * sc, y - 12 * sc, 12 * sc, 2);
      c.fillStyle = '#d9c9a0'; ell(c, x, y - 17 * sc, 3 * sc, 3 * sc);
      return 18 * sc;
    }
    if (k === 'forge') { house(c, x, y, 28 * sc * g, 14 * sc * g, '#7d7468', '#4d4d55'); const cx = x + 8 * sc, cy = y - 14 * sc * g - 12 * sc; c.fillStyle = '#5c544b'; c.fillRect(cx - 3 * sc, cy, 6 * sc, 14 * sc); smoke(c, cx, cy, t); c.fillStyle = 'rgba(255,140,50,.85)'; c.fillRect(x - 3 * sc, y - 6 * sc, 6 * sc, 3 * sc); return 30 * sc; }
    if (k === 'alchemy') {
      const w = 16 * sc * g, h = 22 * sc * g;
      c.fillStyle = '#b9ab92'; c.fillRect(x - w / 2, y - h, w, h); c.fillStyle = 'rgba(0,0,0,.15)'; c.fillRect(x, y - h, w / 2, h);
      c.fillStyle = '#7a4fc0'; c.beginPath(); c.ellipse(x, y - h, w * 0.6, w * 0.65, 0, Math.PI, 0); c.fill();
      c.fillStyle = 'rgba(160,255,200,' + (0.5 + 0.3 * Math.sin(t / 400)) + ')'; c.fillRect(x - 2 * sc, y - h * 0.6, 4 * sc, 4 * sc);
      return h + w * 0.6;
    }
    if (k === 'tavern') { house(c, x, y, 30 * sc * g, 15 * sc * g, '#d6c29c', '#7a4a2a'); c.fillStyle = '#6b4a2e'; c.fillRect(x - 21 * sc, y - 15 * sc, 2, 10 * sc); c.fillStyle = '#f2c14e'; c.fillRect(x - 25 * sc, y - 12 * sc, 8 * sc, 6 * sc); return 26 * sc; }
    if (k === 'market') {
      for (let i = 0; i < 2; i++) { const sx = x - 10 * sc + i * 20 * sc, sy = y + i * 4 * sc;
        c.fillStyle = '#8a6440'; c.fillRect(sx - 8 * sc, sy - 8 * sc, 16 * sc, 8 * sc);
        for (let j = 0; j < 4; j++) { c.fillStyle = j % 2 ? '#f4f0e6' : (i ? '#3fb6a8' : '#d9473f'); c.fillRect(sx - 9 * sc + j * 4.5 * sc, sy - 14 * sc, 4.5 * sc, 6 * sc); } }
      return 20 * sc;
    }
    if (k === 'lookout') {
      const h = (34 + lvl * 2) * sc;
      c.strokeStyle = '#6b4a2e'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 7 * sc, y); c.lineTo(x - 3 * sc, y - h); c.moveTo(x + 7 * sc, y); c.lineTo(x + 3 * sc, y - h); c.moveTo(x - 6 * sc, y - h * 0.4); c.lineTo(x + 5 * sc, y - h * 0.7); c.stroke();
      c.fillStyle = '#8a6440'; c.fillRect(x - 7 * sc, y - h - 6 * sc, 14 * sc, 6 * sc); c.fillStyle = '#9c3b2f'; tri(c, x - 9 * sc, y - h - 6 * sc, x, y - h - 14 * sc, x + 9 * sc, y - h - 6 * sc);
      return h + 14 * sc;
    }
    return 20;
  }
  F.drawHoldScene = function (c, w, h, S, t, selKey) {
    const hits = [];
    const light = 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, Math.max(0, S.t / F.DAY)));
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, F.mix('#5d8f4a', -0.35 + light * 0.3)); sky.addColorStop(1, F.mix('#7aa856', -0.4 + light * 0.35));
    c.fillStyle = sky; c.fillRect(0, 0, w, h);
    const X = w / 2, Y = h * 0.56, Rx = Math.min(w * 0.46, h * 0.95), Ry = Rx * 0.42, sc = Math.max(0.75, Math.min(1.35, w / 420));
    // packed earth inside the walls
    c.fillStyle = 'rgba(160,130,80,.35)'; ell(c, X, Y, Rx * (0.62 + 0.05 * S.b.hall), Ry * (0.62 + 0.05 * S.b.hall));
    // back half of the wall ring
    const wallH = S.b.walls ? (4 + S.b.walls * 1.6) * sc : 0;
    function wallArc(a0, a1) {
      if (!S.b.walls) { c.strokeStyle = 'rgba(110,80,50,.6)'; c.setLineDash([6, 5]); c.lineWidth = 2; c.beginPath(); c.ellipse(X, Y, Rx * 0.98, Ry * 0.98, 0, a0, a1); c.stroke(); c.setLineDash([]); return; }
      for (let a = a0; a < a1; a += 0.06) {
        const x1 = X + Math.cos(a) * Rx, y1 = Y + Math.sin(a) * Ry, x2 = X + Math.cos(a + 0.06) * Rx, y2 = Y + Math.sin(a + 0.06) * Ry;
        c.fillStyle = Math.sin(a) > 0 ? '#b7ae9c' : '#9d9483';
        c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.lineTo(x2, y2 - wallH); c.lineTo(x1, y1 - wallH); c.closePath(); c.fill();
        c.fillStyle = '#cfc6b4'; c.fillRect(x1 - 1, y1 - wallH - 2, 3, 2);
      }
    }
    wallArc(Math.PI, Math.PI * 2);
    const items = [];
    for (const k in F.HOLDSLOTS) { const [u, v] = F.HOLDSLOTS[k]; items.push({ k, x: X + u * Rx * 0.85, y: Y + v * Ry * 0.85 }); }
    const nt = Math.min(12, S.b.towers);
    for (let i = 0; i < nt; i++) { const a = Math.PI + (i + 0.5) / nt * Math.PI * 2; items.push({ k: 'towers', tower: true, x: X + Math.cos(a) * Rx, y: Y + Math.sin(a) * Ry }); }
    // garrison as wandering dots
    const dots = [];
    let left = 70;
    for (let ti = 6; ti >= 0 && left > 0; ti--) for (const ty of F.TYPES) { let n = Math.min(S.troops[ty][ti], ti >= 4 ? 8 : 20, left); left -= n; while (n-- > 0) dots.push(ti); }
    dots.forEach((ti, i) => { const a = i * 2.39996 + t / (9000 + (i % 7) * 900), r = 0.25 + ((i * 37) % 50) / 100; items.push({ dot: ti, x: X + Math.cos(a) * Rx * r * 0.7, y: Y + Math.sin(a) * Ry * r * 0.7 }); });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) {
      if (it.dot !== undefined) { c.fillStyle = 'rgba(0,0,0,.25)'; ell(c, it.x, it.y + 1, 2.5, 1); c.fillStyle = F.TCOL[it.dot]; ell(c, it.x, it.y - 2, 1.8 + it.dot * 0.4, 1.8 + it.dot * 0.4); continue; }
      if (it.tower) {
        if (it.y < Y) continue;
        const th = 18 * sc; c.fillStyle = '#ddd5c3'; c.fillRect(it.x - 4 * sc, it.y - th, 8 * sc, th); c.fillStyle = '#9c3b2f'; tri(c, it.x - 6 * sc, it.y - th, it.x, it.y - th - 8 * sc, it.x + 6 * sc, it.y - th);
        continue;
      }
      if (it.k === 'hall') {
        const r = S.b.hall, kw = (22 + r * 4) * sc, kh = (18 + r * 5) * sc;
        c.fillStyle = 'rgba(0,0,0,.25)'; ell(c, it.x, it.y + 2, kw * 0.8, kw * 0.25);
        house(c, it.x, it.y, kw, kh, r >= 4 ? '#e3dccb' : '#b8946a', r >= 4 ? '#3f6fb0' : '#7a5230');
        const cy = it.y - kh - kw * 0.5 - 16 * sc + Math.sin(t / 500) * 2;
        c.fillStyle = 'rgba(242,193,78,.25)'; ell(c, it.x, cy, 14 * sc, 14 * sc);
        c.fillStyle = '#f2c14e'; c.beginPath(); c.moveTo(it.x, cy - 10 * sc); c.lineTo(it.x + 6 * sc, cy); c.lineTo(it.x, cy + 8 * sc); c.lineTo(it.x - 6 * sc, cy); c.closePath(); c.fill();
        c.fillStyle = 'rgba(255,255,255,.65)'; tri(c, it.x, cy - 10 * sc, it.x + 2.5 * sc, cy, it.x, cy + 1);
        hits.push({ k: 'hall', x: it.x, y: it.y - kh / 2, r: kw * 0.7 });
        continue;
      }
      const lvl = S.b[it.k];
      if (!lvl) {
        c.strokeStyle = it.k === selKey ? '#f2c14e' : 'rgba(40,30,20,.45)'; c.setLineDash([4, 3]); c.lineWidth = 1.5;
        c.beginPath(); c.ellipse(it.x, it.y, 16 * sc, 6 * sc, 0, 0, TAU); c.stroke(); c.setLineDash([]);
        c.fillStyle = it.k === selKey ? '#f2c14e' : 'rgba(40,30,20,.55)'; c.fillRect(it.x - 4, it.y - 1, 8, 2); c.fillRect(it.x - 1, it.y - 4, 2, 8);
        hits.push({ k: it.k, x: it.x, y: it.y - 4, r: 20 * sc });
        continue;
      }
      c.fillStyle = 'rgba(0,0,0,.22)'; ell(c, it.x, it.y + 1, 18 * sc, 5 * sc);
      const top = drawBuilding(c, it.k, it.x, it.y, lvl, sc, t);
      if (it.k === selKey) { c.strokeStyle = '#f2c14e'; c.lineWidth = 2; c.beginPath(); c.ellipse(it.x, it.y + 1, 22 * sc, 7 * sc, 0, 0, TAU); c.stroke(); }
      badge(c, it.x + 14 * sc, it.y - top - 2, lvl);
      hits.push({ k: it.k, x: it.x, y: it.y - top / 2, r: Math.max(20 * sc, top * 0.6) });
    }
    wallArc(0, Math.PI);
    for (const it of items) if (it.tower && it.y >= Y) {
      const th = 18 * sc; c.fillStyle = '#ddd5c3'; c.fillRect(it.x - 4 * sc, it.y - th, 8 * sc, th); c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(it.x, it.y - th, 4 * sc, th);
      c.fillStyle = '#9c3b2f'; tri(c, it.x - 6 * sc, it.y - th, it.x, it.y - th - 8 * sc, it.x + 6 * sc, it.y - th);
    }
    if (light < 0.75) { c.fillStyle = 'rgba(12,18,40,' + (0.55 * (0.75 - light)) + ')'; c.fillRect(0, 0, w, h); }
    return hits;
  };
})(FH);
