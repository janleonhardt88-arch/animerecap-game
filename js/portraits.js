'use strict';
/* Fusehold module: portraits & story scene backdrops.
   Painterly anime-fantasy Canvas 2D art. Safe to load in Node (no DOM at top level). */
(function (F) {
  const TAU = Math.PI * 2;
  const INK = '#221719';
  const INK_WARM = '#342120';
  const MOODS = { neutral: 1, happy: 1, angry: 1, shock: 1 };
  const STARTERS = { heavy: 1, archer: 1, swift: 1, flyer: 1 };

  const portraitCache = {};
  const sceneCache = {};
  let paperTile = null;

  /* ---------- pure helpers (no DOM) ---------- */
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function hexRGB(hex) {
    if (!hex || hex[0] !== '#') return [140, 140, 150];
    let s = hex.slice(1);
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    const n = parseInt(s, 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(hex, a) {
    const [r, g, b] = hexRGB(hex);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }
  function mixHex(hex, amt) {
    let [r, g, b] = hexRGB(hex);
    if (amt < 0) { const k = Math.max(0, 1 + amt); r *= k; g *= k; b *= k; }
    else { const k = Math.min(1, amt); r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  }
  function rng(seed) {
    if (F && typeof F.rng === 'function') return F.rng(seed);
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function currentStarter() {
    try {
      const s = typeof F.state === 'function' ? F.state() : null;
      if (s && s.starter && STARTERS[s.starter]) return s.starter;
    } catch (e) { /* ignore */ }
    return 'swift';
  }
  function normMood(m) { return (m && MOODS[m]) ? m : 'neutral'; }

  /* ---------- canvas primitives ---------- */
  function ell(c, x, y, rx, ry, rot) {
    c.beginPath();
    c.ellipse(x, y, Math.max(0.05, rx), Math.max(0.05, ry), rot || 0, 0, TAU);
    c.fill();
  }
  function strokeEll(c, x, y, rx, ry, rot) {
    c.beginPath();
    c.ellipse(x, y, Math.max(0.05, rx), Math.max(0.05, ry), rot || 0, 0, TAU);
    c.stroke();
  }
  function poly(c, pts, close) {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    if (close !== false) c.closePath();
  }
  function rrect(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }
  function getPaperPattern(ctx) {
    if (typeof document === 'undefined') return null;
    if (!paperTile) {
      const sz = 96, cv = document.createElement('canvas');
      cv.width = cv.height = sz;
      const g = cv.getContext('2d'), img = g.createImageData(sz, sz), d = img.data;
      const r = rng(42917);
      for (let y = 0; y < sz; y++) {
        for (let x = 0; x < sz; x++) {
          const wv = Math.sin((x + y) * 0.35) * 7 + Math.sin((x - y * 0.65) * 0.24) * 5;
          const v = clamp(128 + wv + (r() - 0.5) * 30, 0, 255);
          const o = (y * sz + x) * 4;
          d[o] = v; d[o + 1] = v - 2; d[o + 2] = v - 4; d[o + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      paperTile = cv;
    }
    return ctx.createPattern(paperTile, 'repeat');
  }

  /* =====================================================================
     ANIME PORTRAIT BUILDING BLOCKS (0..100 coordinate space)
     ===================================================================== */

  function drawBackdrop(c, col, mood, darkBg, glowY) {
    const gy = glowY || 46;
    const bg = c.createLinearGradient(0, 0, 0, 100);
    bg.addColorStop(0, darkBg || mixHex(col, -0.72));
    bg.addColorStop(0.55, mixHex(col, -0.50));
    bg.addColorStop(1, mixHex(col, -0.78));
    c.fillStyle = bg;
    c.fillRect(0, 0, 100, 100);

    // Character-colour luminous aura behind bust
    const rg = c.createRadialGradient(50, gy, 5, 50, gy, 58);
    rg.addColorStop(0, rgba(col, mood === 'angry' ? 0.54 : 0.48));
    rg.addColorStop(0.55, rgba(col, 0.16));
    rg.addColorStop(1, rgba(col, 0));
    c.fillStyle = rg;
    c.fillRect(0, 0, 100, 100);

    // Soft diagonal light ribbon
    c.save();
    c.fillStyle = rgba(col, 0.085);
    poly(c, [[0, 14], [38, 0], [58, 0], [0, 44]]); c.fill();
    poly(c, [[74, 0], [100, 0], [100, 22], [44, 100], [22, 100]]); c.fill();
    c.restore();

    // Subtle atmospheric mood cue in backdrop
    if (mood === 'angry') {
      const ag = c.createRadialGradient(50, 50, 24, 50, 50, 72);
      ag.addColorStop(0, 'rgba(255,58,38,0)');
      ag.addColorStop(1, 'rgba(210,30,24,.46)');
      c.fillStyle = ag; c.fillRect(0, 0, 100, 100);
      c.strokeStyle = 'rgba(255,130,88,.26)'; c.lineWidth = 1.3;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + 0.18;
        c.beginPath();
        c.moveTo(50 + Math.cos(a) * 35, 48 + Math.sin(a) * 35);
        c.lineTo(50 + Math.cos(a) * 64, 48 + Math.sin(a) * 64);
        c.stroke();
      }
    } else if (mood === 'shock') {
      c.strokeStyle = 'rgba(225,244,255,.3)'; c.lineWidth = 1.15;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU;
        c.beginPath();
        c.moveTo(50 + Math.cos(a) * 34, 48 + Math.sin(a) * 34);
        c.lineTo(50 + Math.cos(a) * 68, 48 + Math.sin(a) * 68);
        c.stroke();
      }
    } else if (mood === 'happy') {
      const sp = [[14, 21, 3.2], [85, 19, 3.6], [17, 67, 2.2], [87, 56, 2.5]];
      c.fillStyle = 'rgba(255,248,200,.76)';
      for (const [sx, sy, sr] of sp) {
        c.beginPath();
        c.moveTo(sx, sy - sr); c.quadraticCurveTo(sx, sy, sx + sr, sy);
        c.quadraticCurveTo(sx, sy, sx, sy + sr); c.quadraticCurveTo(sx, sy, sx - sr, sy);
        c.quadraticCurveTo(sx, sy, sx, sy - sr); c.fill();
      }
    }
  }

  function finishBustFrame(c, rimCol) {
    const vg = c.createLinearGradient(0, 82, 0, 100);
    vg.addColorStop(0, 'rgba(10,12,18,0)');
    vg.addColorStop(1, 'rgba(10,12,18,.40)');
    c.fillStyle = vg;
    c.fillRect(0, 82, 100, 18);

    c.strokeStyle = rgba(rimCol, 0.30);
    c.lineWidth = 1.4;
    c.strokeRect(0.7, 0.7, 98.6, 98.6);
  }

  function drawNeck(c, x, yTop, yBot, w, skin, shadow, rimCol) {
    c.save();
    const g = c.createLinearGradient(x - w, yTop, x + w, yBot);
    g.addColorStop(0, skin);
    g.addColorStop(0.66, skin);
    g.addColorStop(1, shadow);
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x - w * 0.48, yTop);
    c.quadraticCurveTo(x - w * 0.50, (yTop + yBot) * 0.5, x - w * 0.60, yBot);
    c.lineTo(x + w * 0.60, yBot);
    c.quadraticCurveTo(x + w * 0.50, (yTop + yBot) * 0.5, x + w * 0.48, yTop);
    c.closePath();
    c.fill();
    // Crisp anime chin-cast cel shadow
    c.fillStyle = shadow;
    c.beginPath();
    c.moveTo(x - w * 0.50, yTop);
    c.quadraticCurveTo(x, yTop + (yBot - yTop) * 0.74, x + w * 0.52, yTop + 1);
    c.lineTo(x + w * 0.52, yTop - 3);
    c.lineTo(x - w * 0.50, yTop - 3);
    c.closePath();
    c.fill();
    if (rimCol) {
      c.strokeStyle = rgba(rimCol, 0.58); c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(x + w * 0.44, yTop + 2);
      c.quadraticCurveTo(x + w * 0.47, (yTop + yBot) * 0.5, x + w * 0.54, yBot - 1);
      c.stroke();
    }
    c.strokeStyle = INK_WARM; c.lineWidth = 1.25; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x - w * 0.48, yTop + 1);
    c.quadraticCurveTo(x - w * 0.50, (yTop + yBot) * 0.5, x - w * 0.58, yBot);
    c.moveTo(x + w * 0.48, yTop + 1);
    c.quadraticCurveTo(x + w * 0.50, (yTop + yBot) * 0.5, x + w * 0.58, yBot);
    c.stroke();
    c.restore();
  }

  /* Refined anime head construction with cel shadow plane & coloured rim light */
  function drawHead(c, cx, cy, rx, ry, skin, shadow, rimCol, opts) {
    opts = opts || {};
    const sh = opts.shape || 'fem';
    const chinDrop = sh === 'broad' ? 1.00 : sh === 'gaunt' ? 1.15 : sh === 'noble' ? 1.10 : sh === 'stern' ? 1.08 : 1.05;
    const jawW = sh === 'broad' ? 0.88 : sh === 'elder' ? 0.84 : sh === 'gaunt' ? 0.67 : sh === 'noble' ? 0.72 : sh === 'stern' ? 0.73 : 0.77;
    const chinW = sh === 'broad' ? 0.34 : sh === 'elder' ? 0.26 : 0.14;

    function headPath() {
      c.beginPath();
      c.moveTo(cx, cy - ry);
      c.bezierCurveTo(cx + rx * 0.92, cy - ry, cx + rx * 1.03, cy - ry * 0.16, cx + rx * jawW, cy + ry * 0.44);
      c.quadraticCurveTo(cx + rx * 0.48, cy + ry * 0.90, cx + rx * chinW, cy + ry * chinDrop);
      c.quadraticCurveTo(cx, cy + ry * (chinDrop + 0.055), cx - rx * chinW, cy + ry * chinDrop);
      c.quadraticCurveTo(cx - rx * 0.48, cy + ry * 0.90, cx - rx * jawW, cy + ry * 0.44);
      c.bezierCurveTo(cx - rx * 1.03, cy - ry * 0.16, cx - rx * 0.92, cy - ry, cx, cy - ry);
      c.closePath();
    }

    if (!opts.noEars) {
      const ey = cy + ry * 0.13;
      for (const s of [-1, 1]) {
        c.fillStyle = s > 0 ? shadow : skin;
        c.strokeStyle = INK_WARM; c.lineWidth = 1.2;
        c.beginPath();
        c.ellipse(cx + s * (rx * 0.94), ey, rx * 0.16, ry * 0.23, s * 0.12, 0, TAU);
        c.fill(); c.stroke();
        c.strokeStyle = rgba(INK_WARM, 0.35); c.lineWidth = 0.85;
        c.beginPath(); c.arc(cx + s * (rx * 0.92), ey, rx * 0.08, 0.4, 2.5); c.stroke();
      }
    }

    c.save();
    headPath();
    const sg = c.createRadialGradient(cx - rx * 0.28, cy - ry * 0.24, rx * 0.14, cx + rx * 0.08, cy + ry * 0.12, rx * 1.35);
    sg.addColorStop(0, mixHex(skin, 0.08));
    sg.addColorStop(0.68, skin);
    sg.addColorStop(1, shadow);
    c.fillStyle = sg;
    c.fill();

    c.clip();
    // Cel-shaded right side plane
    c.fillStyle = rgba(shadow, 0.50);
    c.beginPath();
    c.moveTo(cx + rx * 0.56, cy - ry * 0.95);
    c.quadraticCurveTo(cx + rx * 0.84, cy + ry * 0.14, cx + rx * 0.16, cy + ry * 1.15);
    c.lineTo(cx + rx * 1.3, cy + ry * 1.2);
    c.lineTo(cx + rx * 1.3, cy - ry * 1.2);
    c.closePath();
    c.fill();

    // Rim light hugging shadow jawline
    if (rimCol) {
      c.strokeStyle = rgba(rimCol, 0.82);
      c.lineWidth = 2.6;
      c.beginPath();
      c.moveTo(cx + rx * 0.92, cy - ry * 0.10);
      c.quadraticCurveTo(cx + rx * 0.76, cy + ry * 0.68, cx + rx * 0.16, cy + ry * chinDrop);
      c.stroke();
    }
    // Sunlit top-left cheek specular
    c.fillStyle = 'rgba(255,250,238,.20)';
    ell(c, cx - rx * 0.40, cy + ry * 0.20, rx * 0.24, ry * 0.15);
    c.restore();

    c.save();
    headPath();
    c.strokeStyle = INK_WARM;
    c.lineWidth = 1.4;
    c.lineJoin = 'round';
    c.stroke();
    c.restore();
  }

  function drawNose(c, x, y, shadow, style) {
    c.save();
    c.strokeStyle = rgba(INK_WARM, 0.58);
    c.lineCap = 'round';
    if (style === 'strong') {
      c.fillStyle = rgba(shadow, 0.65);
      poly(c, [[x, y - 3.6], [x + 2.3, y + 1.2], [x - 0.5, y + 1.6]]); c.fill();
      c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(x - 1.3, y + 1.2); c.quadraticCurveTo(x + 0.5, y + 2.2, x + 2.1, y + 1.0); c.stroke();
    } else if (style === 'elder') {
      c.fillStyle = rgba(shadow, 0.55);
      ell(c, x + 0.6, y + 0.3, 2.3, 1.7);
      c.lineWidth = 1.15;
      c.beginPath(); c.moveTo(x - 1.8, y + 0.5); c.quadraticCurveTo(x, y + 2.3, x + 2.1, y + 0.5); c.stroke();
    } else {
      c.fillStyle = rgba(shadow, 0.62);
      poly(c, [[x + 0.1, y - 2.3], [x + 1.4, y + 0.7], [x - 0.3, y + 0.9]]); c.fill();
      c.lineWidth = 1.0;
      c.beginPath(); c.moveTo(x - 0.3, y + 0.8); c.lineTo(x + 0.9, y + 0.4); c.stroke();
    }
    c.restore();
  }

  function drawBlush(c, cx, y, span, intensity, hash) {
    if (intensity <= 0) return;
    c.save();
    for (const s of [-1, 1]) {
      const bx = cx + s * span;
      const g = c.createRadialGradient(bx, y, 0.5, bx, y, 5.2);
      g.addColorStop(0, 'rgba(246,104,116,' + (intensity * 0.68).toFixed(2) + ')');
      g.addColorStop(1, 'rgba(246,104,116,0)');
      c.fillStyle = g;
      ell(c, bx, y, 5.2, 2.9);
      if (hash) {
        c.strokeStyle = 'rgba(228,74,90,' + (intensity * 0.58).toFixed(2) + ')';
        c.lineWidth = 0.82; c.lineCap = 'round';
        for (let i = -1; i <= 1; i++) {
          c.beginPath();
          c.moveTo(bx + i * 2.0 - 0.6, y + 1.3);
          c.lineTo(bx + i * 2.0 + 0.7, y - 1.2);
          c.stroke();
        }
      }
    }
    c.restore();
  }

  /* Polished expressive anime eyes */
  function drawEyes(c, cx, y, spacing, size, opts) {
    opts = opts || {};
    const mood = opts.mood || 'neutral';
    const col = opts.col || '#d89b32';
    const style = opts.style || 'big';
    const lash = opts.lashCol || INK;

    for (const s of [-1, 1]) {
      const ex = cx + s * spacing;
      const w = size * (style === 'sharp' ? 1.12 : style === 'owl' ? 1.16 : 1.04);
      const h = size * (style === 'owl' ? 1.08 : style === 'sharp' ? 0.74 : style === 'halfLid' ? 0.68 : style === 'stern' ? 0.76 : style === 'elder' ? 0.72 : 0.92);

      c.save();

      // Happy closed joyful arc (for hearty grins / winks)
      if ((mood === 'happy' && opts.happyClosed) || (mood === 'happy' && opts.winkSide === s)) {
        c.strokeStyle = lash;
        c.lineWidth = style === 'sharp' ? 2.05 : 1.85;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(ex - w * 0.82, y + h * 0.16);
        c.quadraticCurveTo(ex, y - h * 0.65, ex + w * 0.82, y + h * 0.18);
        c.stroke();
        c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(ex + s * w * 0.72, y + h * 0.05);
        c.lineTo(ex + s * w * 0.96, y - h * 0.12);
        c.stroke();
        c.restore();
        continue;
      }

      let openH = h;
      if (mood === 'shock') openH = h * 1.18;
      else if (mood === 'angry') openH = h * 0.80;
      else if (mood === 'happy' && style !== 'halfLid') openH = h * 0.96;

      // Gentle anatomical inner/outer slant without pinching sclera into triangles
      const innerTilt = mood === 'angry' ? 0.14 : style === 'sharp' ? 0.08 : style === 'stern' ? 0.06 : 0;
      const outerLift = (style === 'sharp' || opts.liner) ? -0.16 : mood === 'angry' ? -0.12 : 0;

      function scleraPath() {
        c.beginPath();
        c.moveTo(ex - s * w * 0.84, y + openH * (0.04 + innerTilt));
        c.quadraticCurveTo(ex + s * w * 0.04, y - openH * (1.02 - innerTilt * 0.2), ex + s * w * 0.90, y + openH * (0.02 + outerLift));
        c.quadraticCurveTo(ex + s * w * 0.22, y + openH * 0.92, ex - s * w * 0.84, y + openH * (0.04 + innerTilt));
        c.closePath();
      }

      scleraPath();
      c.fillStyle = '#fcfdff';
      c.fill();

      c.save();
      scleraPath();
      c.clip();

      // Cool upper sclera cast shadow
      c.fillStyle = 'rgba(128,142,184,.25)';
      c.fillRect(ex - w * 1.2, y - openH * 1.2, w * 2.4, openH * 0.56);

      // Rich layered anime iris
      const irScale = mood === 'shock' ? 0.62 : style === 'owl' ? 0.90 : 0.80;
      const irx = w * irScale * 0.74;
      const iry = openH * irScale * (mood === 'shock' ? 0.84 : 1.00);
      const ix = ex + (opts.lookX || 0) - s * 0.18;
      const iy = y + (style === 'halfLid' ? openH * 0.08 : 0.12);

      const ig = c.createLinearGradient(ix, iy - iry, ix, iy + iry);
      ig.addColorStop(0, mixHex(col, -0.62));
      ig.addColorStop(0.42, col);
      ig.addColorStop(0.84, mixHex(col, 0.38));
      ig.addColorStop(1, mixHex(col, 0.58));
      c.fillStyle = ig;
      ell(c, ix, iy, irx, iry);

      // Luminous lower anime iris crescent
      c.fillStyle = mixHex(col, 0.72);
      ell(c, ix, iy + iry * 0.44, irx * 0.68, iry * 0.34);

      c.strokeStyle = mixHex(col, -0.72);
      c.lineWidth = 0.85;
      strokeEll(c, ix, iy, irx, iry);

      // Pupil
      const pMul = mood === 'shock' ? 0.36 : 0.46;
      c.fillStyle = '#131018';
      ell(c, ix, iy, irx * pMul, iry * pMul);

      // Specular catchlights
      if (style !== 'halfLid' || mood === 'shock') {
        c.fillStyle = '#ffffff';
        ell(c, ix - irx * 0.34, iy - iry * 0.32, Math.max(0.9, irx * 0.32), Math.max(0.9, iry * 0.30));
        c.fillStyle = 'rgba(255,255,255,.85)';
        ell(c, ix + irx * 0.30, iy + iry * 0.30, Math.max(0.45, irx * 0.15), Math.max(0.45, iry * 0.15));
      } else {
        c.fillStyle = 'rgba(240,234,255,.52)';
        ell(c, ix - irx * 0.34, iy - iry * 0.22, irx * 0.20, iry * 0.18);
      }

      // Half-lidded upper lid (Imre's signature aloof gaze)
      if (style === 'halfLid' && mood !== 'shock') {
        c.fillStyle = opts.lidCol || '#e4c7ba';
        c.fillRect(ex - w * 1.2, y - openH * 1.3, w * 2.4, openH * (mood === 'angry' ? 0.95 : 0.80));
      }
      c.restore();

      // Thick dark upper eyelash line
      c.strokeStyle = lash;
      c.lineWidth = (style === 'big' || style === 'owl' || opts.liner) ? 2.15 : 1.75;
      c.lineCap = 'round';
      c.beginPath();
      if (style === 'halfLid' && mood !== 'shock') {
        const ly = y - openH * (mood === 'angry' ? 0.26 : 0.40);
        c.moveTo(ex - s * w * 0.84, ly + (mood === 'angry' ? 1.0 : 0.2));
        c.quadraticCurveTo(ex, ly - 0.5, ex + s * w * 0.94, ly - 0.3);
      } else {
        c.moveTo(ex - s * w * 0.84, y + openH * (0.04 + innerTilt));
        c.quadraticCurveTo(ex + s * w * 0.04, y - openH * (1.03 - innerTilt * 0.2), ex + s * w * 0.94, y + openH * (0.0 + outerLift));
      }
      c.stroke();

      if (opts.liner) {
        c.lineWidth = 1.65;
        c.beginPath();
        c.moveTo(ex + s * w * 0.80, y + openH * outerLift);
        c.lineTo(ex + s * w * 1.26, y + openH * (outerLift - 0.34));
        c.stroke();
      }

      // Soft lower lash accent
      c.strokeStyle = rgba(lash, 0.46);
      c.lineWidth = 0.85;
      c.beginPath();
      c.moveTo(ex - s * w * 0.42, y + openH * 0.72);
      c.quadraticCurveTo(ex + s * w * 0.1, y + openH * 0.88, ex + s * w * 0.60, y + openH * 0.58);
      c.stroke();

      // Delicate upper eyelid fold
      c.strokeStyle = rgba(INK_WARM, 0.40);
      c.lineWidth = 0.75;
      c.beginPath();
      c.moveTo(ex - s * w * 0.52, y - openH * 0.92);
      c.quadraticCurveTo(ex, y - openH * 1.28, ex + s * w * 0.62, y - openH * 0.86);
      c.stroke();

      c.restore();
    }
  }

  function drawBrows(c, cx, y, spacing, len, col, mood, opts) {
    opts = opts || {};
    const thick = opts.thick || 1.7;
    c.save();
    c.strokeStyle = col;
    c.lineWidth = thick;
    c.lineCap = 'round';
    for (const s of [-1, 1]) {
      const bx = cx + s * spacing;
      let yIn = y, yMid = y - 1.2, yOut = y + 0.4;
      if (mood === 'angry') { yIn = y + 2.5; yMid = y + 0.2; yOut = y - 2.0; }
      else if (mood === 'shock') { yIn = y - 2.4; yMid = y - 3.6; yOut = y - 1.4; }
      else if (mood === 'happy' && opts.bashful) { yIn = y - 1.8; yMid = y - 1.0; yOut = y + 1.0; }
      else if (mood === 'happy') { yIn = y - 0.9; yMid = y - 2.0; yOut = y - 0.1; }
      else if (opts.stern) { yIn = y + 1.2; yMid = y - 0.4; yOut = y - 1.2; }
      c.beginPath();
      c.moveTo(bx - s * len * 0.50, yIn);
      c.quadraticCurveTo(bx, yMid, bx + s * len * 0.54, yOut);
      c.stroke();
    }
    c.restore();
  }

  function drawMouth(c, cx, y, mood, opts) {
    opts = opts || {};
    const lip = opts.lip || null;
    const style = opts.style || 'default';
    c.save();
    c.strokeStyle = INK_WARM;
    c.lineCap = 'round'; c.lineJoin = 'round';

    if (mood === 'shock') {
      // Refined anime gasp (smaller & more poised for aristocrats/stern cast, wider for loud characters)
      const mw = style === 'wide' ? 4.3 : (style === 'polite' || style === 'stern' || lip) ? 2.3 : 2.9;
      const mh = style === 'wide' ? 4.4 : (style === 'polite' || style === 'stern' || lip) ? 2.7 : 3.3;
      c.fillStyle = '#5e1e29';
      ell(c, cx, y + 0.9, mw, mh);
      c.fillStyle = '#cb5d6c';
      ell(c, cx, y + 0.9 + mh * 0.42, mw * 0.62, mh * 0.34);
      c.strokeStyle = INK_WARM; c.lineWidth = 1.25;
      strokeEll(c, cx, y + 0.9, mw, mh);
      c.restore(); return;
    }

    if (mood === 'angry') {
      if (style === 'wide' || style === 'fierce') {
        c.fillStyle = '#621c24';
        c.beginPath();
        c.moveTo(cx - 6.0, y + 1.6);
        c.quadraticCurveTo(cx, y - 2.3, cx + 6.0, y + 1.6);
        c.quadraticCurveTo(cx, y + 4.4, cx - 6.0, y + 1.6);
        c.closePath(); c.fill();
        c.fillStyle = '#fffaf2';
        c.fillRect(cx - 4.4, y, 8.8, 1.7);
        c.strokeStyle = INK_WARM; c.lineWidth = 1.25; c.stroke();
      } else {
        c.lineWidth = 1.45;
        c.beginPath();
        c.moveTo(cx - 4.2, y + 1.5);
        c.quadraticCurveTo(cx, y - 1.3, cx + 4.2, y + 1.5);
        c.stroke();
      }
      c.restore(); return;
    }

    if (mood === 'happy') {
      if (style === 'cheeky' || style === 'wide') {
        const mw = style === 'wide' ? 7.2 : 5.8;
        const mh = style === 'wide' ? 4.8 : 3.6;
        c.fillStyle = '#7e2a36';
        c.beginPath();
        c.moveTo(cx - mw, y - 0.7);
        c.quadraticCurveTo(cx, y + 0.6, cx + mw, y - 0.7);
        c.quadraticCurveTo(cx + mw * 0.68, y + mh + 1.0, cx, y + mh + 0.8);
        c.quadraticCurveTo(cx - mw * 0.68, y + mh + 1.0, cx - mw, y - 0.7);
        c.closePath(); c.fill();
        c.fillStyle = '#fffdf8';
        c.beginPath();
        c.moveTo(cx - mw * 0.86, y - 0.4);
        c.quadraticCurveTo(cx, y + 0.7, cx + mw * 0.86, y - 0.4);
        c.lineTo(cx + mw * 0.74, y + 1.5);
        c.quadraticCurveTo(cx, y + 2.2, cx - mw * 0.74, y + 1.5);
        c.closePath(); c.fill();
        c.strokeStyle = INK_WARM; c.lineWidth = 1.25;
        c.beginPath();
        c.moveTo(cx - mw, y - 0.7);
        c.quadraticCurveTo(cx, y + 0.6, cx + mw, y - 0.7);
        c.quadraticCurveTo(cx + mw * 0.68, y + mh + 1.0, cx, y + mh + 0.8);
        c.quadraticCurveTo(cx - mw * 0.68, y + mh + 1.0, cx - mw, y - 0.7);
        c.stroke();
      } else if (style === 'polite') {
        c.lineWidth = 1.35;
        c.beginPath();
        c.moveTo(cx - 4.8, y - 0.2);
        c.quadraticCurveTo(cx, y + 2.3, cx + 5.0, y - 0.6);
        c.stroke();
      } else if (style === 'bashful') {
        c.lineWidth = 1.35;
        c.beginPath();
        c.moveTo(cx - 3.4, y + 0.2);
        c.quadraticCurveTo(cx, y + 2.4, cx + 3.4, y + 0.2);
        c.stroke();
      } else {
        c.fillStyle = lip || '#c85866';
        c.beginPath();
        c.moveTo(cx - 4.8, y - 0.3);
        c.quadraticCurveTo(cx, y + 0.8, cx + 4.8, y - 0.3);
        c.quadraticCurveTo(cx, y + 3.8, cx - 4.8, y - 0.3);
        c.closePath(); c.fill();
        c.strokeStyle = INK_WARM; c.lineWidth = 1.15; c.stroke();
      }
      c.restore(); return;
    }

    // Neutral mouths
    if (style === 'wide') {
      // Hearty crooked toothy grin (contrasts with booming open laugh in happy!)
      c.fillStyle = '#fffdf7';
      c.beginPath();
      c.moveTo(cx - 5.6, y + 0.1);
      c.quadraticCurveTo(cx, y + 1.0, cx + 6.0, y - 0.8);
      c.quadraticCurveTo(cx + 0.8, y + 3.6, cx - 5.6, y + 0.1);
      c.closePath(); c.fill();
      c.strokeStyle = INK_WARM; c.lineWidth = 1.25; c.stroke();
    } else if (style === 'sly' || style === 'cheeky') {
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(cx - 3.8, y + 0.8);
      c.quadraticCurveTo(cx + 0.6, y + 1.8, cx + 5.0, y - 0.8);
      c.stroke();
    } else if (style === 'stern') {
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(cx - 3.8, y + 0.7);
      c.quadraticCurveTo(cx, y + 0.1, cx + 3.8, y + 0.8);
      c.stroke();
    } else if (style === 'polite') {
      c.lineWidth = 1.3;
      c.beginPath();
      c.moveTo(cx - 4.2, y + 0.3);
      c.quadraticCurveTo(cx, y + 1.8, cx + 4.4, y - 0.2);
      c.stroke();
    } else if (lip) {
      c.fillStyle = lip;
      c.beginPath();
      c.moveTo(cx - 4.8, y + 0.4);
      c.quadraticCurveTo(cx - 1.8, y - 1.5, cx, y - 0.4);
      c.quadraticCurveTo(cx + 1.8, y - 1.5, cx + 4.8, y + 0.4);
      c.quadraticCurveTo(cx, y + 2.9, cx - 4.8, y + 0.4);
      c.closePath(); c.fill();
      c.strokeStyle = INK_WARM; c.lineWidth = 1.0; c.stroke();
      c.beginPath(); c.moveTo(cx - 4.4, y + 0.4); c.quadraticCurveTo(cx, y + 1.0, cx + 4.4, y + 0.4); c.stroke();
    } else {
      c.lineWidth = 1.3;
      c.beginPath();
      c.moveTo(cx - 3.5, y + 0.4);
      c.quadraticCurveTo(cx, y + 1.5, cx + 3.5, y + 0.3);
      c.stroke();
    }
    c.restore();
  }

  function drawMoodCue(c, mood, x, y) {
    if (mood === 'shock') {
      c.save();
      c.fillStyle = '#8ee4ff';
      c.strokeStyle = '#245878'; c.lineWidth = 0.95;
      c.beginPath();
      c.moveTo(x, y - 4.0);
      c.quadraticCurveTo(x + 2.8, y + 0.5, x + 2.2, y + 2.2);
      c.arc(x, y + 2.2, 2.2, 0, Math.PI);
      c.quadraticCurveTo(x - 2.8, y + 0.5, x, y - 4.0);
      c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#ffffff';
      ell(c, x - 0.7, y + 1.2, 0.65, 1.1);
      c.restore();
    }
  }

  function drawMiniCrystal(c, x, y, w, h, col) {
    c.save();
    const g = c.createRadialGradient(x, y, 0.5, x, y, h * 1.55);
    g.addColorStop(0, rgba(col, 0.88));
    g.addColorStop(0.5, rgba(col, 0.30));
    g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; ell(c, x, y, h * 1.55, h * 1.55);

    c.fillStyle = mixHex(col, -0.18);
    poly(c, [[x, y - h], [x + w, y], [x, y + h], [x - w, y]]); c.fill();
    c.fillStyle = mixHex(col, 0.36);
    poly(c, [[x, y - h], [x, y + h], [x - w, y]]); c.fill();
    c.fillStyle = 'rgba(255,255,250,.85)';
    poly(c, [[x, y - h], [x + w * 0.4, y - h * 0.1], [x - w * 0.3, y]]); c.fill();
    c.strokeStyle = INK_WARM; c.lineWidth = 0.85;
    poly(c, [[x, y - h], [x + w, y], [x, y + h], [x - w, y]]); c.stroke();
    c.restore();
  }

  /* ---------- Beastfolk species accessories (Kaya & Brann) ---------- */
  function drawFoxEars(c, cx, topY, scale, fur, inner, rimCol, notched) {
    c.save();
    for (const s of [-1, 1]) {
      const ex = cx + s * 13 * scale;
      const tipX = cx + s * 26 * scale;
      const tipY = topY - 19 * scale;
      c.fillStyle = fur; c.strokeStyle = INK; c.lineWidth = 1.4; c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(ex - s * 4.5 * scale, topY + 2 * scale);
      c.quadraticCurveTo(ex + s * 4 * scale, topY - 13 * scale, tipX, tipY);
      if (notched && s === 1) {
        c.lineTo(tipX - 2.8 * scale, tipY + 6 * scale);
        c.lineTo(tipX - 5.2 * scale, tipY + 7.5 * scale);
        c.lineTo(tipX - 2.0 * scale, tipY + 10.5 * scale);
      }
      c.quadraticCurveTo(ex + s * 12 * scale, topY - 2 * scale, ex + s * 6.5 * scale, topY + 11 * scale);
      c.closePath(); c.fill(); c.stroke();

      c.fillStyle = mixHex(fur, -0.55);
      c.beginPath();
      c.moveTo(tipX, tipY);
      c.lineTo(tipX - s * 5.2 * scale, tipY + 5.8 * scale);
      c.lineTo(tipX - s * 1.4 * scale, tipY + 8.5 * scale);
      c.closePath(); c.fill();

      c.fillStyle = inner;
      c.beginPath();
      c.moveTo(ex - s * 1.5 * scale, topY + 3 * scale);
      c.quadraticCurveTo(ex + s * 4 * scale, topY - 7 * scale, tipX - s * 4 * scale, tipY + 5.5 * scale);
      c.quadraticCurveTo(ex + s * 7.5 * scale, topY - 1 * scale, ex + s * 4 * scale, topY + 8 * scale);
      c.closePath(); c.fill();

      if (s === 1 && rimCol) {
        c.strokeStyle = rgba(rimCol, 0.72); c.lineWidth = 1.3;
        c.beginPath(); c.moveTo(tipX, tipY + 1); c.quadraticCurveTo(ex + 11 * scale, topY - 1 * scale, ex + 6 * scale, topY + 9 * scale); c.stroke();
      }
    }
    c.restore();
  }

  function drawAntlers(c, cx, topY, scale, col, chipped) {
    c.save();
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const s of [-1, 1]) {
      const bx = cx + s * 10 * scale, by = topY + 2 * scale;
      for (const pass of [0, 1]) {
        c.strokeStyle = pass === 0 ? INK : col;
        c.lineWidth = (pass === 0 ? 5.2 : 3.0) * scale;
        c.beginPath();
        c.moveTo(bx, by);
        c.quadraticCurveTo(bx + s * 8 * scale, by - 9 * scale, bx + s * 17 * scale, by - 20.5 * scale);
        c.stroke();

        c.lineWidth = (pass === 0 ? 4.0 : 2.1) * scale;
        c.beginPath();
        c.moveTo(bx + s * 7 * scale, by - 8 * scale);
        c.quadraticCurveTo(bx + s * 6 * scale, by - 15.5 * scale, bx + s * 9 * scale, by - (chipped && s === 1 ? 14.5 : 21.5) * scale);
        c.stroke();

        c.beginPath();
        c.moveTo(bx + s * 12 * scale, by - 13.5 * scale);
        c.lineTo(bx + s * 22 * scale, by - 15.5 * scale);
        c.stroke();
      }
    }
    for (const s of [-1, 1]) {
      c.fillStyle = '#c9a07e'; c.strokeStyle = INK; c.lineWidth = 1.3;
      c.beginPath();
      c.moveTo(cx + s * 15 * scale, topY + 13 * scale);
      c.quadraticCurveTo(cx + s * 26 * scale, topY + 8 * scale, cx + s * 30 * scale, topY + 12 * scale);
      c.quadraticCurveTo(cx + s * 24 * scale, topY + 19 * scale, cx + s * 16 * scale, topY + 19 * scale);
      c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#f0d8c4';
      ell(c, cx + s * 22 * scale, topY + 14 * scale, 4 * scale, 1.7 * scale, s * -0.12);
    }
    c.restore();
  }

  function drawBoarEars(c, cx, cy, scale, skin) {
    c.save();
    for (const s of [-1, 1]) {
      c.fillStyle = skin; c.strokeStyle = INK; c.lineWidth = 1.35;
      c.beginPath();
      c.moveTo(cx + s * 16 * scale, cy - 3 * scale);
      c.quadraticCurveTo(cx + s * 22 * scale, cy - 11 * scale, cx + s * 26 * scale, cy - 10 * scale);
      c.quadraticCurveTo(cx + s * 25 * scale, cy + 3 * scale, cx + s * 17 * scale, cy + 6 * scale);
      c.closePath(); c.fill(); c.stroke();
    }
    c.restore();
  }

  /* Cleanly curved upward ivory tusks positioned neatly at outer corners of mouth */
  function drawBoarTusks(c, cx, mouthY, span, h, thick) {
    c.save();
    for (const s of [-1, 1]) {
      const tx = cx + s * span;
      c.fillStyle = '#fbf4e2';
      c.strokeStyle = INK; c.lineWidth = 1.1; c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(tx - s * thick * 0.45, mouthY + 2.4);
      c.quadraticCurveTo(tx + s * thick * 1.1, mouthY - h * 0.35, tx + s * thick * 0.75, mouthY - h);
      c.quadraticCurveTo(tx + s * thick * 0.1, mouthY - h * 0.45, tx + s * thick * 0.45, mouthY + 2.1);
      c.closePath();
      c.fill(); c.stroke();
    }
    c.restore();
  }

  function drawOwlTufts(c, cx, topY, scale, col, hiCol) {
    c.save();
    for (const s of [-1, 1]) {
      const bx = cx + s * 11 * scale;
      c.fillStyle = col; c.strokeStyle = INK; c.lineWidth = 1.35; c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(bx - s * 2 * scale, topY + 4 * scale);
      c.quadraticCurveTo(bx + s * 8 * scale, topY - 12 * scale, bx + s * 21 * scale, topY - 16 * scale);
      c.quadraticCurveTo(bx + s * 16 * scale, topY - 4 * scale, bx + s * 19 * scale, topY - 4 * scale);
      c.quadraticCurveTo(bx + s * 12 * scale, topY + 2 * scale, bx + s * 6 * scale, topY + 8 * scale);
      c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = hiCol; c.lineWidth = 1.3 * scale; c.lineCap = 'round';
      c.beginPath();
      c.moveTo(bx + s * 3 * scale, topY + 1 * scale);
      c.quadraticCurveTo(bx + s * 10 * scale, topY - 8 * scale, bx + s * 17 * scale, topY - 12 * scale);
      c.stroke();
    }
    c.restore();
  }

  /* Pointed overlapping tapered feathers for Owlkin mantle */
  function drawFeatherMantle(c, cx, topY, w, baseCol, lightCol, rimCol) {
    c.save();
    const tiers = [
      { y: topY + 9, n: 7, len: 13.5, fw: 5.4, col: mixHex(baseCol, -0.24) },
      { y: topY + 2, n: 6, len: 12.0, fw: 5.0, col: baseCol },
      { y: topY - 4, n: 5, len: 9.8,  fw: 4.4, col: lightCol }
    ];
    for (const T of tiers) {
      for (let i = 0; i < T.n; i++) {
        const u = (i / (T.n - 1)) * 2 - 1;
        const fx = cx + u * w;
        const fy = T.y + (1 - u * u) * 5.0;
        const ang = u * 0.42;
        c.save();
        c.translate(fx, fy); c.rotate(ang);
        c.fillStyle = T.col; c.strokeStyle = INK; c.lineWidth = 1.1; c.lineJoin = 'round';
        c.beginPath();
        c.moveTo(0, -T.len * 0.45);
        c.quadraticCurveTo(T.fw, 0, 0, T.len * 0.72);
        c.quadraticCurveTo(-T.fw, 0, 0, -T.len * 0.45);
        c.closePath(); c.fill(); c.stroke();
        c.strokeStyle = rgba(rimCol || '#ffffff', 0.36); c.lineWidth = 0.75;
        c.beginPath(); c.moveTo(0, -T.len * 0.3); c.lineTo(0, T.len * 0.52); c.stroke();
        c.restore();
      }
    }
    c.restore();
  }

  /* =====================================================================
     INDIVIDUAL CAST PAINTERS (12 cast + generic fallback silhouette)
     ===================================================================== */

  /* 1. LORD: 18, scrappy thin, messy dark hair, patched traveller's coat, glowing fusion crystal pendant */
  function paintLord(c, mood) {
    const col = '#f2c14e';
    drawBackdrop(c, col, mood, '#1b2238', 48);

    // Messy dark windswept back hair
    c.fillStyle = '#1e2438'; c.strokeStyle = INK; c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(27, 32); c.quadraticCurveTo(20, 46, 26, 56); c.lineTo(23, 66);
    c.lineTo(77, 66); c.lineTo(74, 56); c.quadraticCurveTo(80, 46, 72, 30);
    c.closePath(); c.fill(); c.stroke();

    // Slim patched traveller's coat
    c.save();
    c.fillStyle = '#4e423a'; c.strokeStyle = INK; c.lineWidth = 1.45;
    c.beginPath();
    c.moveTo(16, 100); c.quadraticCurveTo(19, 76, 36, 73);
    c.lineTo(64, 73); c.quadraticCurveTo(81, 76, 84, 100);
    c.closePath(); c.fill(); c.stroke();

    c.fillStyle = '#dfd5c0';
    poly(c, [[38, 73], [50, 90], [62, 73]]); c.fill();
    c.strokeStyle = INK_WARM; c.lineWidth = 1.05; c.stroke();

    // Stitched cloth patch on coat
    c.fillStyle = '#755b44'; c.strokeStyle = INK_WARM; c.lineWidth = 0.95;
    c.fillRect(23, 83, 12, 9); c.strokeRect(23, 83, 12, 9);
    c.strokeStyle = '#dcd0b4'; c.lineWidth = 0.85;
    for (const [x1, y1, x2, y2] of [[22, 85, 25, 85], [22, 89, 25, 89], [33, 84, 36, 84], [33, 90, 36, 90], [28, 82, 28, 85]]) {
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
    }

    // Popped traveller collar lapels
    c.fillStyle = '#5e4f45'; c.strokeStyle = INK; c.lineWidth = 1.3;
    poly(c, [[34, 71], [29, 80], [42, 84], [40, 72]]); c.fill(); c.stroke();
    poly(c, [[66, 71], [71, 80], [58, 84], [60, 72]]); c.fill(); c.stroke();
    c.strokeStyle = rgba(col, 0.74); c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(68, 74); c.quadraticCurveTo(79, 78, 83, 96); c.stroke();
    c.restore();

    drawNeck(c, 50, 63, 76, 10.2, '#f2cdb2', '#d29e82', col);

    // Glowing fusion crystal pendant prominent at collarbone
    c.strokeStyle = '#3a2c24'; c.lineWidth = 1.15;
    c.beginPath(); c.moveTo(42, 72); c.quadraticCurveTo(50, 82, 58, 72); c.stroke();
    drawMiniCrystal(c, 50, 82.5, 4.4, 6.8, '#ffd248');

    drawHead(c, 50, 48, 19.0, 21.8, '#f4cfb4', '#d5a084', col, { shape: 'youth' });
    drawBlush(c, 50, 56, 10.2, mood === 'happy' ? 0.56 : 0.22, mood === 'happy');

    drawEyes(c, 50, 50.5, 8.1, 4.8, { col: '#e39e2b', style: 'big', mood, winkSide: mood === 'happy' ? 1 : 0 });
    drawNose(c, 50, 55.6, '#c89278');
    drawMouth(c, 50, 61.5, mood, { style: 'cheeky' });
    drawBrows(c, 50, 43.2, 8.1, 6.8, '#20263a', mood, { thick: 1.65 });

    // Flowing windswept dark bangs + scrappy ahoge cowlick
    c.save();
    c.fillStyle = 'rgba(130,86,74,.22)';
    poly(c, [[31, 40], [41, 47], [51, 43], [61, 47], [69, 40], [69, 34], [31, 34]]); c.fill();

    const hg = c.createLinearGradient(30, 14, 70, 52);
    hg.addColorStop(0, '#3a4668'); hg.addColorStop(0.55, '#252d44'); hg.addColorStop(1, '#181e30');
    c.fillStyle = hg; c.strokeStyle = INK; c.lineWidth = 1.4; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(28, 50);
    c.quadraticCurveTo(24, 30, 36, 22);
    c.quadraticCurveTo(39, 15, 44, 19);
    c.quadraticCurveTo(49, 10, 54, 18);
    c.quadraticCurveTo(61, 14, 64, 22);
    c.quadraticCurveTo(75, 29, 72, 50);
    // Tapered curved bangs
    c.quadraticCurveTo(69, 54, 67, 52);
    c.quadraticCurveTo(66, 42, 63, 38);
    c.quadraticCurveTo(61, 44, 57, 47);
    c.quadraticCurveTo(56, 40, 53, 35);
    c.quadraticCurveTo(50, 44, 46, 47);
    c.quadraticCurveTo(44, 40, 42, 36);
    c.quadraticCurveTo(39, 43, 35, 45);
    c.quadraticCurveTo(33, 41, 32, 53);
    c.closePath(); c.fill(); c.stroke();

    c.strokeStyle = 'rgba(165,192,242,.52)'; c.lineWidth = 2.0; c.lineCap = 'round';
    c.beginPath(); c.moveTo(35, 28); c.quadraticCurveTo(47, 23, 59, 27); c.stroke();
    c.strokeStyle = rgba(col, 0.80); c.lineWidth = 1.65;
    c.beginPath(); c.moveTo(64, 22); c.quadraticCurveTo(74, 32, 71, 49); c.stroke();
    c.restore();

    drawMoodCue(c, mood, 73, 35);
    finishBustFrame(c, col);
  }

  /* 2. LT (Kaya): calm & loyal lieutenant, bashful when happy; species from F.state().starter */
  function paintKaya(c, mood, starter) {
    const sp = STARTERS[starter] ? starter : 'swift';
    const pal = {
      swift:  { col: '#df6b44', bg: '#2c181a', skin: '#f6d4bc', sh: '#d6a288', hair: '#b84b2c', hairHi: '#ea8658', eye: '#e39a2b' },
      heavy:  { col: '#cc8846', bg: '#261c16', skin: '#e6b898', sh: '#c1896a', hair: '#4a3228', hairHi: '#7e5846', eye: '#c47b35' },
      archer: { col: '#52b874', bg: '#132820', skin: '#f3d1b8', sh: '#cfa086', hair: '#5e4332', hairHi: '#967054', eye: '#4eb86e' },
      flyer:  { col: '#6698e6', bg: '#152038', skin: '#f5d9c6', sh: '#cfb0a0', hair: '#6a7284', hairHi: '#bcc6da', eye: '#f4b224' }
    }[sp];

    drawBackdrop(c, pal.col, mood, pal.bg, 48);

    if (sp === 'archer') {
      c.fillStyle = '#2c5c3e'; c.strokeStyle = INK; c.lineWidth = 1.45;
      c.beginPath();
      c.moveTo(19, 80); c.quadraticCurveTo(17, 34, 34, 22);
      c.quadraticCurveTo(50, 14, 66, 22); c.quadraticCurveTo(83, 34, 81, 80);
      c.closePath(); c.fill(); c.stroke();
      c.fillStyle = mixHex(pal.hair, -0.22);
      c.fillRect(28, 42, 44, 38);
      drawAntlers(c, 50, 26, 0.88, '#dfd0b0', false);
    } else if (sp === 'swift') {
      c.fillStyle = mixHex(pal.hair, -0.25); c.strokeStyle = INK; c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(27, 40); c.quadraticCurveTo(22, 62, 31, 70);
      c.lineTo(69, 70); c.quadraticCurveTo(78, 62, 73, 40); c.closePath();
      c.fill(); c.stroke();
      drawFoxEars(c, 50, 29, 0.92, pal.hair, '#fae6d0', pal.col, false);
    } else if (sp === 'heavy') {
      c.fillStyle = mixHex(pal.hair, -0.2);
      ell(c, 50, 48, 24, 21);
      drawBoarEars(c, 50, 48, 0.96, pal.skin);
    } else if (sp === 'flyer') {
      c.fillStyle = mixHex(pal.hair, -0.22); c.strokeStyle = INK; c.lineWidth = 1.35;
      c.beginPath();
      c.moveTo(26, 42); c.lineTo(22, 62); c.lineTo(32, 68); c.lineTo(68, 68); c.lineTo(78, 62); c.lineTo(74, 42);
      c.closePath(); c.fill(); c.stroke();
      drawOwlTufts(c, 50, 29, 0.94, pal.hair, pal.hairHi);
    }

    // Shoulders & species outfit
    c.save();
    if (sp === 'heavy') {
      const ag = c.createLinearGradient(14, 72, 86, 100);
      ag.addColorStop(0, '#929cab'); ag.addColorStop(0.5, '#646d7e'); ag.addColorStop(1, '#444b58');
      c.fillStyle = ag; c.strokeStyle = INK; c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(10, 100); c.quadraticCurveTo(14, 72, 35, 70);
      c.lineTo(65, 70); c.quadraticCurveTo(86, 72, 90, 100); c.closePath();
      c.fill(); c.stroke();
      c.fillStyle = '#7d8696';
      c.beginPath(); c.moveTo(31, 71); c.quadraticCurveTo(50, 84, 69, 71);
      c.lineTo(73, 81); c.quadraticCurveTo(50, 94, 27, 81); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = '#e5b94c'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(30, 79); c.quadraticCurveTo(50, 91, 70, 79); c.stroke();
    } else if (sp === 'archer') {
      c.fillStyle = '#336b47'; c.strokeStyle = INK; c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(13, 100); c.quadraticCurveTo(18, 74, 37, 72);
      c.lineTo(63, 72); c.quadraticCurveTo(82, 74, 87, 100); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#255035';
      poly(c, [[24, 77], [50, 88], [76, 77], [80, 100], [20, 100]]); c.fill();
      c.strokeStyle = '#92d6a0'; c.lineWidth = 1.1;
      c.beginPath(); c.moveTo(34, 75); c.quadraticCurveTo(50, 85, 66, 75); c.stroke();
      c.fillStyle = '#e5b94c'; c.strokeStyle = INK; c.lineWidth = 1.1;
      ell(c, 50, 82, 4.2, 3.2); c.stroke();
    } else if (sp === 'flyer') {
      c.fillStyle = '#2a3852'; c.strokeStyle = INK; c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(14, 100); c.quadraticCurveTo(18, 75, 36, 73);
      c.lineTo(64, 73); c.quadraticCurveTo(82, 75, 86, 100); c.closePath(); c.fill(); c.stroke();
      drawFeatherMantle(c, 50, 79, 25, '#8a94a8', '#dde3ee', pal.col);
    } else {
      c.fillStyle = '#2c3248'; c.strokeStyle = INK; c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(15, 100); c.quadraticCurveTo(19, 75, 37, 73);
      c.lineTo(63, 73); c.quadraticCurveTo(81, 75, 85, 100); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#efe2cc'; c.strokeStyle = INK; c.lineWidth = 1.35;
      c.beginPath();
      c.moveTo(31, 72); c.quadraticCurveTo(50, 80, 69, 72);
      c.quadraticCurveTo(72, 82, 64, 86); c.quadraticCurveTo(50, 91, 36, 86);
      c.quadraticCurveTo(28, 82, 31, 72); c.closePath(); c.fill(); c.stroke();
      poly(c, [[55, 84], [66, 82], [72, 100], [56, 100]]); c.fill(); c.stroke();
      c.strokeStyle = '#c84b36'; c.lineWidth = 1.8;
      c.beginPath(); c.moveTo(34, 82); c.quadraticCurveTo(50, 87, 66, 81); c.stroke();
    }
    c.restore();

    drawNeck(c, 50, 64, 76, sp === 'heavy' ? 12.0 : 9.8, pal.skin, pal.sh, pal.col);

    drawHead(c, 50, 50, sp === 'heavy' ? 20.0 : 18.8, 21.5, pal.skin, pal.sh, pal.col, {
      shape: sp === 'heavy' ? 'youth' : 'fem',
      noEars: true
    });

    drawBlush(c, 50, 58, 10.4, mood === 'happy' ? 0.94 : 0.28, mood === 'happy');

    drawEyes(c, 50, 52.2, 8.1, sp === 'flyer' ? 5.3 : 4.8, {
      col: pal.eye,
      style: sp === 'flyer' ? 'owl' : 'big',
      mood,
      lookX: mood === 'happy' ? -0.9 : 0
    });
    drawNose(c, 50, 57.2, pal.sh);
    drawMouth(c, 50, 63.0, mood, { style: 'bashful' });
    if (sp === 'heavy') drawBoarTusks(c, 50, 62.2, 5.8, 4.0, 1.9);
    drawBrows(c, 50, 44.5, 8.1, 6.4, mixHex(pal.hair, -0.15), mood, { thick: 1.5, bashful: true });

    // Front hair per species
    c.save();
    const hg = c.createLinearGradient(30, 22, 70, 64);
    hg.addColorStop(0, pal.hairHi); hg.addColorStop(0.55, pal.hair); hg.addColorStop(1, mixHex(pal.hair, -0.3));
    c.fillStyle = hg; c.strokeStyle = INK; c.lineWidth = 1.35; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(29, 54);
    c.quadraticCurveTo(26, 32, 40, 26);
    c.quadraticCurveTo(50, 23, 60, 26);
    c.quadraticCurveTo(74, 32, 71, 54);
    c.quadraticCurveTo(69, 64, 67, 63);
    c.quadraticCurveTo(66, 46, 63, 41);
    c.quadraticCurveTo(60, 46, 56, 47);
    c.quadraticCurveTo(55, 40, 52, 37);
    c.quadraticCurveTo(49, 46, 45, 47);
    c.quadraticCurveTo(43, 40, 40, 38);
    c.quadraticCurveTo(37, 45, 35, 42);
    c.quadraticCurveTo(33, 52, 33, 63);
    c.closePath(); c.fill(); c.stroke();

    // Long flowing front locks for Stagfolk Kaya
    if (sp === 'archer') {
      for (const s of [-1, 1]) {
        c.fillStyle = pal.hair; c.strokeStyle = INK; c.lineWidth = 1.3;
        c.beginPath();
        c.moveTo(50 + s * 17, 54);
        c.quadraticCurveTo(50 + s * 24, 72, 50 + s * 20, 92);
        c.quadraticCurveTo(50 + s * 14, 88, 50 + s * 13, 66);
        c.closePath(); c.fill(); c.stroke();
      }
    }

    // Sleek woven forward braids for Boarguard Kaya
    if (sp === 'heavy') {
      for (const s of [-1, 1]) {
        const bx = 50 + s * 17.5;
        c.fillStyle = pal.hair; c.strokeStyle = INK; c.lineWidth = 1.25;
        c.beginPath();
        c.moveTo(bx - 3.6, 58);
        c.quadraticCurveTo(bx - 4.5, 72, bx - 2.6, 85);
        c.lineTo(bx + 2.6, 85);
        c.quadraticCurveTo(bx + 4.5, 72, bx + 3.6, 58);
        c.closePath(); c.fill(); c.stroke();
        // Woven chevron braid lines
        c.strokeStyle = pal.hairHi; c.lineWidth = 1.1;
        for (let k = 0; k < 4; k++) {
          const by = 62 + k * 5.2;
          c.beginPath();
          c.moveTo(bx - 3.0, by); c.lineTo(bx, by + 2.5); c.lineTo(bx + 3.0, by);
          c.stroke();
        }
        c.fillStyle = '#e5b94c'; c.fillRect(bx - 3.2, 83, 6.4, 2.8);
      }
    }

    c.strokeStyle = rgba(pal.hairHi, 0.65); c.lineWidth = 2.0; c.lineCap = 'round';
    c.beginPath(); c.moveTo(37, 32); c.quadraticCurveTo(50, 28, 63, 33); c.stroke();
    c.strokeStyle = rgba(pal.col, 0.78); c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(62, 27); c.quadraticCurveTo(74, 36, 70, 56); c.stroke();
    c.restore();

    drawMoodCue(c, mood, 74, 38);
    finishBustFrame(c, pal.col);
  }

  /* 3. BRANN: huge loud second-in-command, same starter species, masculine, scarred, wide grin */
  function paintBrann(c, mood, starter) {
    const sp = STARTERS[starter] ? starter : 'swift';
    const pal = {
      swift:  { col: '#e07a38', bg: '#2c1910', skin: '#dca884', sh: '#b37a58', hair: '#8d361d', hairHi: '#c45b36', eye: '#e8a428' },
      heavy:  { col: '#d4793c', bg: '#261812', skin: '#cf9b7c', sh: '#a46f54', hair: '#38241d', hairHi: '#624034', eye: '#d98a2b' },
      archer: { col: '#69a858', bg: '#182616', skin: '#dab08e', sh: '#b28260', hair: '#4a3222', hairHi: '#78543c', eye: '#5eb868' },
      flyer:  { col: '#5c8ed6', bg: '#141e30', skin: '#d8ad8e', sh: '#b08266', hair: '#4a5264', hairHi: '#8a94aa', eye: '#f2b82e' }
    }[sp];

    drawBackdrop(c, pal.col, mood, pal.bg, 50);

    // Massive broad shoulders
    c.save();
    c.fillStyle = '#3d302b'; c.strokeStyle = INK; c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(2, 100); c.quadraticCurveTo(6, 68, 30, 68);
    c.lineTo(70, 68); c.quadraticCurveTo(94, 68, 98, 100); c.closePath();
    c.fill(); c.stroke();

    const pg = c.createLinearGradient(0, 70, 100, 100);
    pg.addColorStop(0, '#8b94a4'); pg.addColorStop(0.5, '#59606e'); pg.addColorStop(1, '#3b414d');
    c.fillStyle = pg;
    ell(c, 16, 86, 15, 13, -0.2); c.stroke();
    ell(c, 84, 86, 15, 13, 0.2); c.stroke();
    c.fillStyle = '#6e4528';
    poly(c, [[24, 72], [35, 72], [72, 100], [58, 100]]); c.fill(); c.stroke();
    c.fillStyle = '#e5b94c'; c.fillRect(43, 83, 7, 6); c.strokeRect(43, 83, 7, 6);
    if (sp === 'flyer') drawFeatherMantle(c, 50, 78, 28, '#586070', '#a4aec2', pal.col);
    c.restore();

    if (sp === 'swift') drawFoxEars(c, 50, 27, 1.02, pal.hair, '#ebd0b4', pal.col, true);
    else if (sp === 'archer') drawAntlers(c, 50, 25, 1.0, '#cdb692', true);
    else if (sp === 'heavy') drawBoarEars(c, 50, 48, 1.06, pal.skin);
    else if (sp === 'flyer') drawOwlTufts(c, 50, 28, 1.05, pal.hair, pal.hairHi);

    drawNeck(c, 50, 62, 77, 18.5, pal.skin, pal.sh, pal.col);
    drawHead(c, 50, 50, 22.2, 22, pal.skin, pal.sh, pal.col, { shape: 'broad', noEars: true });

    // Rugged jaw beard
    c.save();
    c.fillStyle = rgba(pal.hair, 0.72);
    c.beginPath();
    c.moveTo(30, 56); c.quadraticCurveTo(33, 71, 50, 74); c.quadraticCurveTo(67, 71, 70, 56);
    c.quadraticCurveTo(64, 65, 50, 67); c.quadraticCurveTo(36, 65, 30, 56); c.closePath(); c.fill();
    c.restore();

    // Diagonal battle scar
    c.save();
    c.strokeStyle = '#9e524a'; c.lineWidth = 1.8; c.lineCap = 'round';
    c.beginPath(); c.moveTo(35, 45); c.lineTo(47, 58); c.stroke();
    c.strokeStyle = '#f2d4c2'; c.lineWidth = 0.8;
    c.beginPath(); c.moveTo(36, 44.5); c.lineTo(47.5, 57); c.stroke();
    c.restore();

    drawEyes(c, 50, 50, 9.2, 4.3, { col: pal.eye, style: 'stern', mood, happyClosed: true });
    drawNose(c, 50, 55.6, pal.sh, 'strong');
    drawMouth(c, 50, 62.6, mood, { style: 'wide' });
    if (sp === 'heavy') drawBoarTusks(c, 50, 62.8, 8.2, 6.2, 2.5);
    drawBrows(c, 50, 43.2, 9.2, 7.6, mixHex(pal.hair, -0.2), mood, { thick: 2.35, stern: true });

    // Rugged spiky masculine hair
    c.save();
    const hg = c.createLinearGradient(30, 18, 70, 48);
    hg.addColorStop(0, pal.hairHi); hg.addColorStop(0.6, pal.hair); hg.addColorStop(1, mixHex(pal.hair, -0.35));
    c.fillStyle = hg; c.strokeStyle = INK; c.lineWidth = 1.45; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(27, 45);
    c.quadraticCurveTo(24, 33, 32, 24);
    c.lineTo(39, 18); c.lineTo(45, 22); c.lineTo(51, 15); c.lineTo(57, 22); c.lineTo(65, 19);
    c.quadraticCurveTo(75, 28, 74, 45);
    c.lineTo(69, 46); c.lineTo(67, 36); c.lineTo(60, 41); c.lineTo(54, 34);
    c.lineTo(48, 41); c.lineTo(42, 34); c.lineTo(34, 40); c.lineTo(31, 46);
    c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = rgba(pal.col, 0.72); c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(64, 21); c.quadraticCurveTo(74, 30, 73, 44); c.stroke();
    c.restore();

    drawMoodCue(c, mood, 76, 34);
    finishBustFrame(c, pal.col);
  }

  /* 4. HENK: Old Henk, wrinkled steward & craftsman, leather apron, spectacles, pipe */
  function paintHenk(c, mood) {
    const col = '#d4954c';
    drawBackdrop(c, col, mood, '#261d17', 48);

    c.save();
    c.fillStyle = '#d9ccb4'; c.strokeStyle = INK; c.lineWidth = 1.45;
    c.beginPath();
    c.moveTo(12, 100); c.quadraticCurveTo(16, 74, 36, 72);
    c.lineTo(64, 72); c.quadraticCurveTo(84, 74, 88, 100); c.closePath();
    c.fill(); c.stroke();

    const ag = c.createLinearGradient(24, 72, 76, 100);
    ag.addColorStop(0, '#8a5530'); ag.addColorStop(1, '#5c361c');
    c.fillStyle = ag;
    c.fillRect(30, 80, 40, 20); c.strokeRect(30, 80, 40, 20);
    poly(c, [[30, 82], [35, 72], [41, 72], [36, 82]]); c.fill(); c.stroke();
    poly(c, [[70, 82], [65, 72], [59, 72], [64, 82]]); c.fill(); c.stroke();
    c.fillStyle = '#e5b94c'; ell(c, 33, 83, 1.5, 1.5); ell(c, 67, 83, 1.5, 1.5);
    c.strokeStyle = '#c89b6e'; c.lineWidth = 0.85; c.setLineDash([2, 2]);
    c.strokeRect(33, 83, 34, 15); c.setLineDash([]);
    c.restore();

    drawNeck(c, 50, 62, 76, 13.5, '#e8bc9c', '#c28d6e', col);

    // Side grey-white tufts
    c.fillStyle = '#cfd4dc'; c.strokeStyle = INK; c.lineWidth = 1.35;
    for (const s of [-1, 1]) {
      c.beginPath(); c.arc(50 + s * 19.5, 42, 6.0, 0, TAU); c.arc(50 + s * 20.5, 48, 5.0, 0, TAU); c.fill(); c.stroke();
    }

    drawHead(c, 50, 47, 20.2, 22, '#ecc1a0', '#c48f70', col, { shape: 'elder' });

    c.fillStyle = 'rgba(255,248,236,.32)'; ell(c, 45, 31, 6.5, 3.2);
    c.strokeStyle = rgba(INK_WARM, 0.36); c.lineWidth = 0.9; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(41, 34); c.quadraticCurveTo(50, 32.5, 59, 34);
    c.moveTo(43, 37); c.quadraticCurveTo(50, 35.8, 57, 37);
    c.moveTo(31, 47); c.lineTo(34, 48); c.moveTo(31, 50); c.lineTo(34, 49.5);
    c.moveTo(69, 47); c.lineTo(66, 48); c.moveTo(69, 50); c.lineTo(66, 49.5);
    c.stroke();

    drawEyes(c, 50, 48.5, 8.2, 4.1, { col: '#5a7ea0', style: 'elder', mood, happyClosed: true });

    // Beard & arched moustache leaving mouth expression clear
    c.save();
    c.fillStyle = '#d4d9e0'; c.strokeStyle = INK; c.lineWidth = 1.35; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(33, 56);
    c.quadraticCurveTo(32, 72, 43, 76); c.quadraticCurveTo(50, 79, 57, 76);
    c.quadraticCurveTo(68, 72, 67, 56); c.quadraticCurveTo(60, 62, 50, 62);
    c.quadraticCurveTo(40, 62, 33, 56); c.closePath(); c.fill(); c.stroke();
    drawMouth(c, 50, 64.2, mood, { style: mood === 'happy' ? 'wide' : 'default' });
    c.fillStyle = '#e4e8ee';
    c.beginPath();
    c.moveTo(50, 56.6);
    c.quadraticCurveTo(42, 55.2, 36, 59.8);
    c.quadraticCurveTo(42, 61.6, 50, 59.2);
    c.quadraticCurveTo(58, 61.6, 64, 59.8);
    c.quadraticCurveTo(58, 55.2, 50, 56.6);
    c.closePath(); c.fill(); c.stroke();
    c.restore();

    drawNose(c, 50, 54.4, '#c28d6e', 'elder');
    drawBrows(c, 50, 41.8, 8.2, 7.6, '#d8dde4', mood, { thick: 2.3 });

    // Round brass-rimmed spectacles
    c.save();
    for (const s of [-1, 1]) {
      const gx = 50 + s * 8.4;
      c.fillStyle = 'rgba(215,240,255,.18)'; ell(c, gx, 48.8, 6.2, 5.4);
      c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(gx - 3.2, 45.8); c.lineTo(gx - 0.5, 48.5); c.stroke();
      c.strokeStyle = '#d4a340'; c.lineWidth = 1.45;
      strokeEll(c, gx, 48.8, 6.2, 5.4);
    }
    c.strokeStyle = '#d4a340'; c.lineWidth = 1.35;
    c.beginPath();
    c.moveTo(47.8, 48.2); c.quadraticCurveTo(50, 47.0, 52.2, 48.2);
    c.moveTo(35.4, 48.2); c.lineTo(29.8, 46.8);
    c.moveTo(64.6, 48.2); c.lineTo(70.2, 46.8);
    c.stroke();
    c.restore();

    // Carved smoking pipe & wispy smoke
    c.save();
    c.strokeStyle = INK; c.lineWidth = 1.2;
    c.fillStyle = '#5c331a';
    c.beginPath(); c.moveTo(56, 63.5); c.quadraticCurveTo(68, 67, 75, 68);
    c.lineTo(74, 70.3); c.quadraticCurveTo(66, 69.3, 55.5, 65.5); c.closePath();
    c.fill(); c.stroke();
    c.fillStyle = '#7c4522';
    rrect(c, 72.5, 61.5, 7.2, 9.2, 2.2); c.fill(); c.stroke();
    c.fillStyle = '#ff8438'; ell(c, 76.1, 62.2, 2.5, 1.0);
    c.strokeStyle = 'rgba(235,242,248,.52)'; c.lineWidth = 1.5; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(76.5, 60); c.bezierCurveTo(73, 53, 83, 47, 77, 38); c.bezierCurveTo(73, 32, 82, 26, 79, 19);
    c.stroke();
    c.restore();

    drawMoodCue(c, mood, 25, 32);
    finishBustFrame(c, col);
  }

  /* 5. ARBITER: floating porcelain mask, glowing crystal crown, NO body, cold light */
  function paintArbiter(c, mood) {
    const col = '#7ce8ff';
    drawBackdrop(c, col, mood, '#0d1528', 46);

    c.save();
    c.strokeStyle = rgba(col, mood === 'angry' ? 0.54 : 0.34);
    c.lineWidth = 1.2;
    strokeEll(c, 50, 50, 34, 34);
    c.setLineDash([4, 4]); strokeEll(c, 50, 50, 28, 28); c.setLineDash([]);

    // Cold ethereal light ribbons trailing downward (NO body)
    const rg = c.createLinearGradient(50, 68, 50, 100);
    rg.addColorStop(0, rgba(col, 0.48));
    rg.addColorStop(0.6, rgba('#9a7cf4', 0.18));
    rg.addColorStop(1, 'rgba(124,232,255,0)');
    c.fillStyle = rg;
    poly(c, [[40, 72], [60, 72], [66, 100], [34, 100]]); c.fill();
    poly(c, [[46, 74], [54, 74], [52, 100], [48, 100]]); c.fill();
    c.restore();

    const crownCol = mood === 'angry' ? '#ff6a62' : col;
    drawMiniCrystal(c, 50, 17, 5.2, 11.2, crownCol);
    drawMiniCrystal(c, 36, 23, 3.6, 7.6, crownCol);
    drawMiniCrystal(c, 64, 23, 3.6, 7.6, crownCol);
    drawMiniCrystal(c, 25, 32, 2.4, 5.2, '#b0d8ff');
    drawMiniCrystal(c, 75, 32, 2.4, 5.2, '#b0d8ff');

    // Floating crystal dust motes around crown
    c.fillStyle = rgba(crownCol, 0.78);
    for (const [mx, my, mr] of [[29, 17, 1.1], [71, 18, 1.1], [43, 12, 0.9], [58, 13, 0.9]]) ell(c, mx, my, mr, mr);

    c.save();
    function maskPath() {
      c.beginPath();
      c.moveTo(50, 29);
      c.bezierCurveTo(68, 29, 72, 45, 67, 60);
      c.quadraticCurveTo(61, 75, 50, 81);
      c.quadraticCurveTo(39, 75, 33, 60);
      c.bezierCurveTo(28, 45, 32, 29, 50, 29);
      c.closePath();
    }
    const mg = c.createRadialGradient(50, 54, 6, 50, 54, 32);
    mg.addColorStop(0, rgba(crownCol, 0.56)); mg.addColorStop(1, rgba(crownCol, 0));
    c.fillStyle = mg; ell(c, 50, 54, 32, 34);

    maskPath();
    const pg = c.createLinearGradient(30, 30, 72, 78);
    pg.addColorStop(0, '#ffffff'); pg.addColorStop(0.55, '#eaf0fa'); pg.addColorStop(1, '#a2b8d6');
    c.fillStyle = pg; c.fill();

    c.save(); maskPath(); c.clip();
    // Subtle sculpted cheek planes on porcelain mask
    c.fillStyle = 'rgba(130,158,196,.20)';
    poly(c, [[56, 30], [72, 30], [72, 82], [51, 82], [58, 60]]); c.fill();
    c.strokeStyle = '#c9a658'; c.lineWidth = 1.05;
    c.beginPath();
    c.moveTo(50, 31); c.lineTo(50, 45);
    c.moveTo(46, 37); c.lineTo(50, 33); c.lineTo(54, 37); c.lineTo(50, 41); c.closePath();
    c.stroke();
    c.strokeStyle = rgba('#7098c8', 0.55); c.lineWidth = 1.0;
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(50 + s * 16, 48); c.quadraticCurveTo(50 + s * 14, 64, 50 + s * 5, 72); c.stroke();
    }
    c.strokeStyle = rgba(crownCol, 0.88); c.lineWidth = 2.6;
    c.beginPath(); c.moveTo(67, 36); c.quadraticCurveTo(70, 58, 52, 79); c.stroke();
    c.restore();

    maskPath();
    c.strokeStyle = '#2b3854'; c.lineWidth = 1.5; c.stroke();

    const eyeGlow = mood === 'angry' ? '#ff6458' : mood === 'happy' ? '#ffe078' : '#7ef4ff';
    for (const s of [-1, 1]) {
      const ex = 50 + s * 9.5, ey = 52;
      const eg = c.createRadialGradient(ex, ey, 0.5, ex, ey, 8);
      eg.addColorStop(0, rgba(eyeGlow, 0.85)); eg.addColorStop(1, rgba(eyeGlow, 0));
      c.fillStyle = eg; ell(c, ex, ey, 8, 6);

      c.fillStyle = '#0e1a30';
      c.beginPath();
      if (mood === 'happy') {
        c.moveTo(ex - 5, ey + 1.5); c.quadraticCurveTo(ex, ey - 4.0, ex + 5, ey + 1.5);
        c.quadraticCurveTo(ex, ey - 1.2, ex - 5, ey + 1.5);
      } else if (mood === 'shock') {
        c.ellipse(ex, ey, 4.0, 4.4, 0, 0, TAU);
      } else if (mood === 'angry') {
        c.moveTo(ex - s * 5.0, ey + 1.8); c.quadraticCurveTo(ex, ey - 2.6, ex + s * 5.2, ey - 1.8);
        c.quadraticCurveTo(ex, ey + 2.0, ex - s * 5.0, ey + 1.8);
      } else {
        c.moveTo(ex - 5.2, ey); c.quadraticCurveTo(ex, ey - 3.4, ex + 5.2, ey);
        c.quadraticCurveTo(ex, ey + 2.6, ex - 5.2, ey);
      }
      c.fill();
      c.fillStyle = eyeGlow;
      ell(c, ex, ey, mood === 'shock' ? 2.2 : 3.1, mood === 'shock' ? 2.6 : 1.3);
      c.fillStyle = '#ffffff'; ell(c, ex, ey, 1.3, 0.7);
    }

    c.strokeStyle = 'rgba(90,112,148,.48)'; c.lineWidth = 1.0;
    c.beginPath(); c.moveTo(50, 54); c.lineTo(50, 62); c.stroke();
    c.strokeStyle = '#4e6082'; c.lineWidth = 1.2;
    c.beginPath();
    if (mood === 'happy') { c.moveTo(45, 68); c.quadraticCurveTo(50, 71.5, 55, 68); }
    else if (mood === 'shock') { c.ellipse(50, 69.5, 2.2, 2.5, 0, 0, TAU); }
    else if (mood === 'angry') { c.moveTo(45.5, 70); c.quadraticCurveTo(50, 67.5, 54.5, 70); }
    else { c.moveTo(46, 68.8); c.quadraticCurveTo(50, 69.8, 54, 68.8); }
    c.stroke();
    c.restore();

    finishBustFrame(c, col);
  }

  /* 6. QUILLON: Madam Quillon, glamorous sharp-eyed auctioneer, high collar, feathered hat, gavel */
  function paintQuillon(c, mood) {
    const col = '#d65694';
    drawBackdrop(c, col, mood, '#281224', 50);

    // High fanned crimson-gold velvet collar
    c.save();
    const cg = c.createLinearGradient(14, 56, 86, 96);
    cg.addColorStop(0, '#6e193d'); cg.addColorStop(0.5, '#a02658'); cg.addColorStop(1, '#4a0f28');
    c.fillStyle = cg; c.strokeStyle = '#e8c15a'; c.lineWidth = 1.7;
    c.beginPath();
    c.moveTo(18, 100); c.lineTo(13, 58); c.quadraticCurveTo(32, 62, 42, 74);
    c.lineTo(58, 74); c.quadraticCurveTo(68, 62, 87, 58); c.lineTo(82, 100);
    c.closePath(); c.fill(); c.stroke();

    // Velvet evening bodice
    c.fillStyle = '#331224'; c.strokeStyle = INK; c.lineWidth = 1.45;
    c.beginPath();
    c.moveTo(16, 100); c.quadraticCurveTo(22, 77, 38, 75);
    c.lineTo(62, 75); c.quadraticCurveTo(78, 77, 84, 100); c.closePath();
    c.fill(); c.stroke();
    c.fillStyle = '#e8c15a'; ell(c, 50, 84, 3.8, 4.6);
    c.fillStyle = '#ff6aa8'; ell(c, 50, 84, 2.0, 2.8);
    c.restore();

    // Lush vintage wavy dark aubergine hair framing cheeks
    c.fillStyle = '#3c1a30'; c.strokeStyle = INK; c.lineWidth = 1.35;
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(50 + s * 16, 40);
      c.bezierCurveTo(50 + s * 28, 44, 50 + s * 26, 62, 50 + s * 22, 71);
      c.quadraticCurveTo(50 + s * 15, 70, 50 + s * 14, 58);
      c.closePath(); c.fill(); c.stroke();
    }

    drawNeck(c, 50, 64, 77, 9.2, '#f8d8c8', '#d6a694', col);
    c.fillStyle = '#240b18'; c.fillRect(44.5, 70, 11, 3.2);
    c.fillStyle = '#f2c14e'; ell(c, 50, 71.6, 1.8, 1.8);

    drawHead(c, 50, 52, 18.0, 20.4, '#f9dacc', '#d8a898', col, { shape: 'fem' });
    c.fillStyle = '#3a1e24'; ell(c, 59, 59.5, 0.9, 0.9);
    drawBlush(c, 50, 58.5, 10.2, mood === 'happy' ? 0.56 : 0.34, false);

    drawEyes(c, 50, 52.8, 8.0, 4.5, { col: '#e8a238', style: 'sharp', mood, liner: true });
    drawNose(c, 50, 58.2, '#d4a292');
    drawMouth(c, 50, 64.2, mood, { lip: '#c82b58' });
    drawBrows(c, 50, 46.2, 8.0, 6.8, '#301424', mood, { thick: 1.35 });

    // Sweeping auburn-plum bangs
    c.save();
    c.fillStyle = '#4c1e3a'; c.strokeStyle = INK; c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(31, 46); c.quadraticCurveTo(36, 33, 54, 34);
    c.quadraticCurveTo(68, 35, 70, 52); c.quadraticCurveTo(64, 42, 54, 41);
    c.quadraticCurveTo(42, 42, 34, 52); c.closePath(); c.fill(); c.stroke();
    c.restore();

    // Extravagant tilted feathered hat
    c.save();
    const fg = c.createLinearGradient(52, 6, 88, 38);
    fg.addColorStop(0, '#fff7e0'); fg.addColorStop(0.55, '#f2c14e'); fg.addColorStop(1, '#d65694');
    c.fillStyle = fg; c.strokeStyle = INK; c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(55, 28); c.bezierCurveTo(66, 6, 90, 8, 92, 24);
    c.bezierCurveTo(85, 22, 78, 25, 86, 30); c.bezierCurveTo(74, 34, 65, 31, 57, 33);
    c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.72)'; c.lineWidth = 1.0;
    c.beginPath(); c.moveTo(57, 29); c.quadraticCurveTo(74, 15, 88, 21); c.stroke();

    c.fillStyle = '#4f1232'; c.strokeStyle = INK; c.lineWidth = 1.45;
    c.beginPath(); c.ellipse(47, 34, 29, 9.0, -0.17, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#6d1a46';
    c.beginPath();
    c.moveTo(29, 34); c.quadraticCurveTo(32, 16, 48, 15);
    c.quadraticCurveTo(63, 15, 65, 30); c.quadraticCurveTo(47, 36, 29, 34);
    c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#f2c14e'; c.lineWidth = 2.6;
    c.beginPath(); c.moveTo(30, 31); c.quadraticCurveTo(47, 35, 64, 27); c.stroke();
    c.restore();

    // Auctioneer gavel raised on right
    c.save();
    c.translate(82, 76); c.rotate(-0.32);
    c.fillStyle = '#6b361e'; c.strokeStyle = INK; c.lineWidth = 1.25;
    c.fillRect(-2.0, -2, 4.0, 26); c.strokeRect(-2.0, -2, 4.0, 26);
    c.fillStyle = '#8a4626';
    rrect(c, -9.5, -10, 19, 9.5, 2.5); c.fill(); c.stroke();
    c.fillStyle = '#f2c14e';
    c.fillRect(-7.5, -10, 2.4, 9.5); c.fillRect(5.1, -10, 2.4, 9.5);
    c.restore();

    drawMoodCue(c, mood, 20, 44);
    finishBustFrame(c, col);
  }

  /* 7. PROPHET: Tide Prophet, drowned robes, organic coral crown, glowing sea-green eyes, barnacles */
  function paintProphet(c, mood) {
    const col = '#23d6a2';
    drawBackdrop(c, col, mood, '#091b20', 46);

    const mg = c.createRadialGradient(50, 74, 8, 50, 74, 46);
    mg.addColorStop(0, rgba(col, 0.36)); mg.addColorStop(1, 'rgba(35,214,162,0)');
    c.fillStyle = mg; ell(c, 50, 74, 46, 36);

    // Organic curved gnarled reef-coral crown with bulbous polyps
    c.save();
    function coralStem(x0, y0, cx1, cy1, x1, y1, w, colC) {
      c.lineCap = 'round';
      for (const pass of [0, 1]) {
        c.strokeStyle = pass === 0 ? '#14121a' : colC;
        c.lineWidth = pass === 0 ? w + 2.2 : w;
        c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(cx1, cy1, x1, y1); c.stroke();
      }
      c.fillStyle = mixHex(colC, 0.3);
      ell(c, x1, y1, w * 0.45, w * 0.45);
    }
    coralStem(35, 35, 24, 26, 19, 14, 3.8, '#b53f52');
    coralStem(27, 25, 28, 17, 31, 11, 2.8, '#e3807c');
    coralStem(43, 32, 38, 20, 36, 9,  3.6, '#d65864');
    coralStem(50, 31, 49, 20, 50, 9,  4.2, '#e67e7a');
    coralStem(50, 21, 55, 17, 58, 12, 2.6, '#f29e96');
    coralStem(57, 32, 63, 21, 67, 10, 3.6, '#d65864');
    coralStem(65, 35, 76, 26, 82, 15, 3.8, '#b53f52');
    coralStem(73, 25, 73, 17, 71, 12, 2.6, '#e3807c');
    c.restore();

    // Tattered wet abyssal robes & draped kelp shawl
    c.save();
    const rg = c.createLinearGradient(10, 68, 90, 100);
    rg.addColorStop(0, '#1e424a'); rg.addColorStop(0.5, '#122a32'); rg.addColorStop(1, '#0a1920');
    c.fillStyle = rg; c.strokeStyle = '#071216'; c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(8, 100); c.quadraticCurveTo(14, 70, 34, 68);
    c.lineTo(66, 68); c.quadraticCurveTo(86, 70, 92, 100); c.closePath();
    c.fill(); c.stroke();
    c.strokeStyle = '#2d726c'; c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(20, 74); c.quadraticCurveTo(50, 92, 80, 74);
    c.moveTo(15, 86); c.quadraticCurveTo(50, 100, 85, 86);
    c.stroke();
    c.restore();

    drawNeck(c, 50, 64, 78, 10.5, '#7e9c9e', '#4c696d', col);
    drawHead(c, 50, 49, 18.0, 22.5, '#8eabad', '#547378', col, { shape: 'gaunt', noEars: true });

    // Wet dark seaweed strands
    c.fillStyle = '#183338'; c.strokeStyle = '#09181c'; c.lineWidth = 1.2;
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(50 + s * 16, 33); c.quadraticCurveTo(50 + s * 22, 48, 50 + s * 18, 66);
      c.lineTo(50 + s * 14, 58); c.quadraticCurveTo(50 + s * 17, 46, 50 + s * 12, 36);
      c.closePath(); c.fill(); c.stroke();
    }

    // Coral brow-band
    c.fillStyle = '#c44d59'; c.strokeStyle = INK; c.lineWidth = 1.25;
    c.beginPath();
    c.moveTo(31, 38); c.quadraticCurveTo(50, 32, 69, 38);
    c.quadraticCurveTo(66, 43, 50, 40); c.quadraticCurveTo(34, 43, 31, 38);
    c.closePath(); c.fill(); c.stroke();

    // Encrusted barnacles
    function barnacle(bx, by, br) {
      c.fillStyle = '#c8cab6'; c.strokeStyle = '#334042'; c.lineWidth = 0.9;
      ell(c, bx, by, br, br * 0.85); c.stroke();
      c.fillStyle = '#263a3c'; ell(c, bx, by - br * 0.1, br * 0.42, br * 0.35);
    }
    barnacle(61, 56, 2.7); barnacle(64.5, 59.5, 2.0); barnacle(59, 60.5, 1.7);
    barnacle(26, 78, 3.2); barnacle(31, 82, 2.4); barnacle(74, 80, 3.0);

    // Menacing glowing sea-green eyes with trailing spectral wisps
    for (const s of [-1, 1]) {
      const ex = 50 + s * 7.8, ey = 50;
      c.fillStyle = 'rgba(8,26,30,.74)'; ell(c, ex, ey, 5.4, 3.6);
      const eg = c.createRadialGradient(ex, ey, 0.5, ex, ey, 9.0);
      eg.addColorStop(0, 'rgba(95,255,208,.96)');
      eg.addColorStop(0.45, 'rgba(35,214,162,.44)');
      eg.addColorStop(1, 'rgba(35,214,162,0)');
      c.fillStyle = eg; ell(c, ex, ey, 9.0, 6.8);

      // Eerie eye-glow trail
      c.strokeStyle = 'rgba(110,255,215,.48)'; c.lineWidth = 1.4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(ex + s * 3.5, ey); c.quadraticCurveTo(ex + s * 9, ey - 1.5, ex + s * 11, ey - 5); c.stroke();

      c.fillStyle = '#7effd8';
      c.beginPath();
      if (mood === 'shock') c.ellipse(ex, ey, 3.4, 3.6, 0, 0, TAU);
      else if (mood === 'happy') {
        c.moveTo(ex - 4.2, ey + 0.6); c.quadraticCurveTo(ex, ey - 3.2, ex + 4.2, ey + 0.6);
        c.quadraticCurveTo(ex, ey + 0.2, ex - 4.2, ey + 0.6);
      } else {
        const tilt = mood === 'angry' ? 1.8 : 0.8;
        c.moveTo(ex - s * 4.2, ey + tilt); c.quadraticCurveTo(ex, ey - 2.6, ex + s * 4.5, ey - tilt);
        c.quadraticCurveTo(ex, ey + 2.2, ex - s * 4.2, ey + tilt);
      }
      c.fill();
      c.fillStyle = '#ffffff'; ell(c, ex, ey, 1.5, 1.0);
    }

    drawNose(c, 50, 56.2, '#4a686d', 'strong');
    drawMouth(c, 50, 64.0, mood, { style: mood === 'happy' ? 'sly' : mood === 'angry' ? 'fierce' : 'stern' });

    finishBustFrame(c, col);
  }

  /* 8. b0 VESNA ORL: raider lady, red warpaint, wild swept hair, fur collar (#e0533d) */
  function paintVesna(c, mood) {
    const col = '#e0533d';
    drawBackdrop(c, col, mood, '#2b1314', 48);

    // Wild sweeping flame-like dark crimson mane (curved organic locks instead of sharp zigzags!)
    c.save();
    const wg = c.createLinearGradient(14, 14, 86, 78);
    wg.addColorStop(0, '#621f27'); wg.addColorStop(0.55, '#36131a'); wg.addColorStop(1, '#1e0b10');
    c.fillStyle = wg; c.strokeStyle = INK; c.lineWidth = 1.45; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(22, 74);
    c.quadraticCurveTo(10, 62, 18, 48);
    c.quadraticCurveTo(9, 36, 22, 27);
    c.quadraticCurveTo(22, 16, 36, 19);
    c.quadraticCurveTo(47, 10, 57, 19);
    c.quadraticCurveTo(73, 14, 76, 28);
    c.quadraticCurveTo(90, 35, 81, 49);
    c.quadraticCurveTo(89, 62, 77, 74);
    c.closePath(); c.fill(); c.stroke();
    c.restore();

    // Raider leather armor + plush layered wolf-fur collar
    c.save();
    c.fillStyle = '#3b2422'; c.strokeStyle = INK; c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(12, 100); c.quadraticCurveTo(18, 76, 36, 74);
    c.lineTo(64, 74); c.quadraticCurveTo(82, 76, 88, 100); c.closePath();
    c.fill(); c.stroke();

    // Plush layered grey-brown wolf-fur collar
    const fg = c.createLinearGradient(16, 68, 84, 92);
    fg.addColorStop(0, '#968378'); fg.addColorStop(0.55, '#78665d'); fg.addColorStop(1, '#52443e');
    c.fillStyle = fg; c.strokeStyle = INK; c.lineWidth = 1.35; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(15, 84);
    c.quadraticCurveTo(18, 70, 28, 74); c.quadraticCurveTo(35, 67, 43, 75);
    c.quadraticCurveTo(50, 72, 57, 75); c.quadraticCurveTo(65, 67, 72, 74);
    c.quadraticCurveTo(82, 70, 85, 84);
    c.quadraticCurveTo(79, 92, 68, 88); c.quadraticCurveTo(58, 95, 50, 89);
    c.quadraticCurveTo(42, 95, 32, 88); c.quadraticCurveTo(21, 92, 15, 84);
    c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#c4b3a8'; c.lineWidth = 1.15; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(23, 77); c.quadraticCurveTo(25, 82, 27, 85);
    c.moveTo(35, 76); c.quadraticCurveTo(37, 81, 39, 85);
    c.moveTo(65, 76); c.quadraticCurveTo(63, 81, 61, 85);
    c.moveTo(77, 77); c.quadraticCurveTo(75, 82, 73, 85);
    c.stroke();
    c.restore();

    drawNeck(c, 50, 63, 76, 10.2, '#e8b99c', '#c28a6e', col);
    drawHead(c, 50, 49, 19.0, 21.0, '#eabca0', '#c48c70', col, { shape: 'fem' });

    // Fierce angled crimson warpaint strokes following cheekbones & nose bridge
    c.save();
    c.fillStyle = '#d93226';
    for (const s of [-1, 1]) {
      // Bold diagonal cheek slash
      poly(c, [
        [50 + s * 18.2, 52.8], [50 + s * 7.8, 55.2], [50 + s * 9.0, 58.2], [50 + s * 17.5, 56.2]
      ]); c.fill();
      // Secondary lower warpaint streak
      poly(c, [
        [50 + s * 16.2, 58.4], [50 + s * 10.2, 59.6], [50 + s * 11.2, 61.3], [50 + s * 15.6, 60.4]
      ]); c.fill();
    }
    // Small crimson mark on nose bridge
    poly(c, [[47.6, 53.2], [52.4, 53.2], [51.6, 55.2], [48.4, 55.2]]); c.fill();
    c.restore();

    drawEyes(c, 50, 50, 8.2, 4.6, { col: '#f08a28', style: 'sharp', mood, liner: true });
    drawNose(c, 50, 55.8, '#bd836a');
    drawMouth(c, 50, 62.2, mood, { style: mood === 'happy' ? 'cheeky' : mood === 'angry' ? 'fierce' : 'sly' });
    drawBrows(c, 50, 43.2, 8.2, 7.2, '#2a0f15', mood, { thick: 1.8, stern: true });

    // Wild sweeping front bangs
    c.save();
    c.fillStyle = '#44171f'; c.strokeStyle = INK; c.lineWidth = 1.4; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(28, 48); c.quadraticCurveTo(27, 26, 48, 22); c.quadraticCurveTo(71, 23, 72, 48);
    c.quadraticCurveTo(68, 53, 66, 52); c.quadraticCurveTo(65, 42, 63, 37);
    c.quadraticCurveTo(60, 43, 56, 45); c.quadraticCurveTo(55, 38, 52, 34);
    c.quadraticCurveTo(49, 43, 45, 44); c.quadraticCurveTo(43, 37, 40, 35);
    c.quadraticCurveTo(37, 43, 34, 44); c.quadraticCurveTo(33, 48, 32, 52); c.closePath();
    c.fill(); c.stroke();
    c.strokeStyle = rgba(col, 0.86); c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(62, 24); c.quadraticCurveTo(74, 34, 71, 49); c.stroke();
    c.strokeStyle = 'rgba(255,148,128,.48)'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(36, 29); c.quadraticCurveTo(48, 24, 60, 28); c.stroke();
    c.restore();

    drawMoodCue(c, mood, 75, 34);
    finishBustFrame(c, col);
  }

  /* 9. b1 TADEO KRESS: flamboyant rich merchant baron, curled moustache, jewelled turban, wide smile (#3fb6a8) */
  function paintTadeo(c, mood) {
    const col = '#3fb6a8';
    drawBackdrop(c, col, mood, '#0f2828', 50);

    c.save();
    const rg = c.createLinearGradient(12, 72, 88, 100);
    rg.addColorStop(0, '#2a857a'); rg.addColorStop(0.5, '#1d625a'); rg.addColorStop(1, '#12403c');
    c.fillStyle = rg; c.strokeStyle = INK; c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(10, 100); c.quadraticCurveTo(16, 73, 36, 72);
    c.lineTo(64, 72); c.quadraticCurveTo(84, 73, 90, 100); c.closePath();
    c.fill(); c.stroke();
    c.fillStyle = '#e8bd52'; c.strokeStyle = INK_WARM; c.lineWidth = 1.1;
    poly(c, [[35, 72], [44, 72], [50, 92], [39, 92]]); c.fill(); c.stroke();
    poly(c, [[65, 72], [56, 72], [50, 92], [61, 92]]); c.fill(); c.stroke();
    c.strokeStyle = '#ffd666'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(32, 77); c.quadraticCurveTo(50, 93, 68, 77); c.stroke();
    c.fillStyle = '#e04258'; ell(c, 50, 86, 3.6, 3.6);
    c.strokeStyle = '#ffd666'; c.lineWidth = 1.1; strokeEll(c, 50, 86, 3.6, 3.6);
    c.restore();

    drawNeck(c, 50, 64, 77, 13.5, '#d69d74', '#ac7450', col);
    drawHead(c, 50, 52, 19.6, 20.8, '#dba178', '#b07652', col, { shape: 'elder' });

    c.fillStyle = '#241a18';
    poly(c, [[46.8, 70.0], [53.2, 70.0], [50, 75.5]]); c.fill();

    drawEyes(c, 50, 52.5, 8.2, 4.3, { col: '#349488', style: 'sharp', mood, happyClosed: true });
    drawNose(c, 50, 57.8, '#aa704c', 'strong');
    drawMouth(c, 50, 64.8, mood, { style: 'wide' });
    drawBrows(c, 50, 46.0, 8.2, 7.2, '#241a18', mood, { thick: 1.9 });

    // Razor-sharp curled handlebar moustache
    c.save();
    c.fillStyle = '#241a18';
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(50, 60.2);
      c.bezierCurveTo(50 + s * 6, 58.2, 50 + s * 13, 63.8, 50 + s * 17.8, 59.8);
      c.quadraticCurveTo(50 + s * 20.5, 57.2, 50 + s * 16.8, 56.0);
      c.quadraticCurveTo(50 + s * 16.5, 58.6, 50 + s * 14.2, 59.2);
      c.bezierCurveTo(50 + s * 10, 60.2, 50 + s * 5, 62.6, 50, 62.2);
      c.closePath(); c.fill();
    }
    c.restore();

    // Tall opulent jewelled turban
    c.save();
    c.fillStyle = '#fffaf0'; c.strokeStyle = '#9aa8b4'; c.lineWidth = 1.0;
    c.beginPath();
    c.moveTo(50, 22); c.quadraticCurveTo(45, 7, 57, 4); c.quadraticCurveTo(59, 13, 52, 22);
    c.closePath(); c.fill(); c.stroke();

    const tg = c.createLinearGradient(22, 16, 78, 44);
    tg.addColorStop(0, '#62dcd0'); tg.addColorStop(0.5, '#2b9c90'); tg.addColorStop(1, '#165e58');
    c.fillStyle = tg; c.strokeStyle = INK; c.lineWidth = 1.45;
    c.beginPath();
    c.moveTo(27, 42);
    c.bezierCurveTo(20, 26, 30, 13, 50, 13);
    c.bezierCurveTo(70, 13, 80, 26, 73, 42);
    c.quadraticCurveTo(50, 38, 27, 42); c.closePath(); c.fill(); c.stroke();

    // Silk sheen + gold wrap lines
    c.strokeStyle = 'rgba(255,255,255,.32)'; c.lineWidth = 2.0; c.lineCap = 'round';
    c.beginPath(); c.moveTo(31, 22); c.quadraticCurveTo(42, 17, 54, 19); c.stroke();
    c.strokeStyle = '#f2c14e'; c.lineWidth = 1.65;
    c.beginPath();
    c.moveTo(27, 36); c.quadraticCurveTo(48, 26, 72, 34);
    c.moveTo(30, 27); c.quadraticCurveTo(52, 36, 73, 28);
    c.stroke();

    c.fillStyle = '#ffd55a'; c.strokeStyle = INK; c.lineWidth = 1.1;
    ell(c, 50, 27, 5.4, 6.2); c.stroke();
    c.fillStyle = '#e5384f'; ell(c, 50, 27, 3.4, 4.2);
    c.fillStyle = '#ffb8c2'; ell(c, 48.8, 25.5, 1.1, 1.4);
    c.restore();

    drawMoodCue(c, mood, 77, 39);
    finishBustFrame(c, col);
  }

  /* 10. b2 IMRE VASK: old-money heir, immaculate silver-violet hair, half-lidded polite smile (#9a7cf4) */
  function paintImre(c, mood) {
    const col = '#9a7cf4';
    drawBackdrop(c, col, mood, '#19142b', 46);

    c.fillStyle = '#8b7ec2'; c.strokeStyle = INK; c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(29, 38); c.quadraticCurveTo(26, 56, 33, 66);
    c.lineTo(67, 66); c.quadraticCurveTo(74, 56, 71, 38); c.closePath();
    c.fill(); c.stroke();

    c.save();
    c.fillStyle = '#1e1b2c'; c.strokeStyle = INK; c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(14, 100); c.quadraticCurveTo(18, 74, 37, 72);
    c.lineTo(63, 72); c.quadraticCurveTo(82, 74, 86, 100); c.closePath();
    c.fill(); c.stroke();

    // Aristocratic lapels & high standing collar
    c.fillStyle = '#2d2445';
    poly(c, [[35, 72], [38, 65], [44, 76], [36, 84]]); c.fill(); c.stroke();
    poly(c, [[65, 72], [62, 65], [56, 76], [64, 84]]); c.fill(); c.stroke();
    c.strokeStyle = '#d4d0e8'; c.lineWidth = 1.1;
    c.beginPath(); c.moveTo(38, 67); c.lineTo(43, 76); c.moveTo(62, 67); c.lineTo(57, 76); c.stroke();

    // Silk cravat + faceted amethyst pin
    c.fillStyle = '#ebe8f8'; c.strokeStyle = '#62587c'; c.lineWidth = 1.0;
    poly(c, [[44, 75], [56, 75], [54, 96], [46, 96]]); c.fill(); c.stroke();
    c.fillStyle = '#9a7cf4'; c.strokeStyle = '#f0e8ff'; c.lineWidth = 0.9;
    ell(c, 50, 82, 2.8, 3.6); c.stroke();

    c.strokeStyle = rgba(col, 0.80); c.lineWidth = 1.7;
    c.beginPath(); c.moveTo(66, 73); c.quadraticCurveTo(80, 77, 84, 96); c.stroke();
    c.restore();

    drawNeck(c, 50, 64, 76, 9.6, '#f5e4dc', '#cfb6b2', col);
    drawHead(c, 50, 48, 17.8, 21.8, '#f7e7e0', '#d4bcc0', col, { shape: 'noble' });

    // Half-lidded cool eyes that stay aloof even when smiling
    drawEyes(c, 50, 49.8, 7.9, 4.5, { col: '#8c68f0', style: 'halfLid', mood, lidCol: '#ebd6d2' });
    drawNose(c, 50, 55.4, '#ccb2b6');
    drawMouth(c, 50, 62.0, mood, { style: 'polite' });
    drawBrows(c, 50, 43.2, 7.9, 6.8, '#7a6cb0', mood, { thick: 1.35 });

    // Sleek refined silver-violet parted hair with delicate multi-strand locks
    c.save();
    const hg = c.createLinearGradient(28, 18, 74, 56);
    hg.addColorStop(0, '#f0ecff'); hg.addColorStop(0.5, '#c4b8ec'); hg.addColorStop(1, '#8474ba');
    c.fillStyle = hg; c.strokeStyle = '#33294a'; c.lineWidth = 1.3; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(29, 51);
    c.quadraticCurveTo(26, 26, 44, 21);
    c.quadraticCurveTo(56, 19, 67, 25);
    c.quadraticCurveTo(75, 32, 71, 52);
    c.lineTo(66, 56); c.quadraticCurveTo(66, 41, 61, 34);
    c.quadraticCurveTo(54, 41, 46, 49);
    c.quadraticCurveTo(49, 40, 52, 32);
    c.quadraticCurveTo(44, 38, 37, 46);
    c.quadraticCurveTo(39, 38, 42, 33);
    c.quadraticCurveTo(34, 38, 33, 55);
    c.closePath(); c.fill(); c.stroke();

    c.strokeStyle = 'rgba(255,255,255,.82)'; c.lineWidth = 2.0; c.lineCap = 'round';
    c.beginPath(); c.moveTo(37, 27); c.quadraticCurveTo(50, 22, 63, 27); c.stroke();
    c.strokeStyle = rgba(col, 0.85); c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(64, 25); c.quadraticCurveTo(75, 34, 71, 52); c.stroke();
    c.restore();

    drawMoodCue(c, mood, 74, 35);
    finishBustFrame(c, col);
  }

  /* 11. b3 LIO MARROW: fortress countess, heavy armour gorget, stern, tight bun (#e39a2f) */
  function paintLio(c, mood) {
    const col = '#e39a2f';
    drawBackdrop(c, col, mood, '#261e14', 48);

    // Sculpted coiled tight top bun + steel hairpin
    c.save();
    c.strokeStyle = '#ccd4e0'; c.lineWidth = 1.8; c.lineCap = 'round';
    c.beginPath(); c.moveTo(34, 19); c.lineTo(67, 14); c.stroke();
    c.fillStyle = '#e39a2f'; ell(c, 67.5, 14, 2.2, 2.2);
    const bg = c.createRadialGradient(47, 16, 2, 50, 19, 10);
    bg.addColorStop(0, '#d2d8e0'); bg.addColorStop(0.65, '#8e95a2'); bg.addColorStop(1, '#585e6a');
    c.fillStyle = bg; c.strokeStyle = INK; c.lineWidth = 1.4;
    ell(c, 50, 19.5, 10.2, 7.6); c.stroke();
    // Wrapped coil lines inside bun so it reads unmistakably as wound hair
    c.strokeStyle = 'rgba(42,46,56,.45)'; c.lineWidth = 1.05;
    c.beginPath();
    c.moveTo(41, 20); c.quadraticCurveTo(50, 14, 59, 20);
    c.moveTo(43, 23); c.quadraticCurveTo(50, 18, 57, 23);
    c.stroke();
    c.restore();

    // Heavy fortress plate armor & towering fluted gorget
    c.save();
    const pg = c.createLinearGradient(8, 70, 92, 100);
    pg.addColorStop(0, '#b5becd'); pg.addColorStop(0.45, '#788294'); pg.addColorStop(1, '#444c5a');
    c.fillStyle = pg; c.strokeStyle = INK; c.lineWidth = 1.55;
    c.beginPath();
    c.moveTo(6, 100); c.quadraticCurveTo(10, 70, 32, 68);
    c.lineTo(68, 68); c.quadraticCurveTo(90, 70, 94, 100); c.closePath();
    c.fill(); c.stroke();

    // Pauldron ochre/gold ridges
    c.strokeStyle = '#e39a2f'; c.lineWidth = 2.0;
    c.beginPath();
    c.moveTo(10, 86); c.quadraticCurveTo(22, 74, 34, 78);
    c.moveTo(90, 86); c.quadraticCurveTo(78, 74, 66, 78);
    c.stroke();

    // High metallic gorget with specular ridge & rivets
    const gg = c.createLinearGradient(28, 64, 72, 88);
    gg.addColorStop(0, '#d8e0ec'); gg.addColorStop(0.42, '#929cae'); gg.addColorStop(1, '#4c5566');
    c.fillStyle = gg; c.strokeStyle = INK; c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(27, 74); c.lineTo(31, 65); c.quadraticCurveTo(50, 73, 69, 65);
    c.lineTo(73, 74); c.quadraticCurveTo(50, 92, 27, 74); c.closePath();
    c.fill(); c.stroke();
    // Vertical center crease highlight on gorget
    c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(50, 71); c.lineTo(50, 85); c.stroke();
    c.strokeStyle = '#e39a2f'; c.lineWidth = 1.7;
    c.beginPath(); c.moveTo(31, 67); c.quadraticCurveTo(50, 75, 69, 67); c.stroke();
    c.fillStyle = '#f2c14e';
    for (const rx of [35, 42, 50, 58, 65]) ell(c, rx, 75.5 + (rx === 50 ? 2 : 0), 1.3, 1.3);
    c.restore();

    drawNeck(c, 50, 61, 70, 10.2, '#edd0bc', '#c89d86', col);
    drawHead(c, 50, 47.5, 17.8, 20.6, '#efd3c0', '#c89f88', col, { shape: 'stern' });

    // Sculpted noble cheekbone contour
    c.strokeStyle = rgba('#b0826c', 0.36); c.lineWidth = 0.9;
    c.beginPath(); c.moveTo(36, 56); c.lineTo(40, 60); c.moveTo(64, 56); c.lineTo(60, 60); c.stroke();

    drawEyes(c, 50, 48.6, 7.8, 4.3, { col: '#6e849c', style: 'stern', mood });
    drawNose(c, 50, 54.0, '#c0947e');
    drawMouth(c, 50, 60.2, mood, { style: mood === 'happy' ? 'polite' : 'stern' });
    drawBrows(c, 50, 42.0, 7.8, 7.0, '#5a606e', mood, { thick: 1.7, stern: true });

    // Severely pulled-back iron-grey hair
    c.save();
    const hg = c.createLinearGradient(30, 22, 70, 46);
    hg.addColorStop(0, '#cfd5de'); hg.addColorStop(0.55, '#9298a6'); hg.addColorStop(1, '#5d6370');
    c.fillStyle = hg; c.strokeStyle = INK; c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(31.5, 46); c.quadraticCurveTo(30, 25, 50, 24);
    c.quadraticCurveTo(70, 25, 68.5, 46); c.quadraticCurveTo(65, 34, 50, 32);
    c.quadraticCurveTo(35, 34, 31.5, 46); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.46)'; c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(38, 33); c.quadraticCurveTo(44, 27, 49, 25);
    c.moveTo(62, 33); c.quadraticCurveTo(56, 27, 51, 25);
    c.stroke();
    c.strokeStyle = rgba(col, 0.82); c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(61, 26); c.quadraticCurveTo(70, 33, 68.5, 46); c.stroke();
    c.restore();

    drawMoodCue(c, mood, 74, 35);
    finishBustFrame(c, col);
  }

  /* 12. b4 OSK BELLAN: opportunist warden, hooded, sly grin, eyepatch (#5b9be6) */
  function paintOsk(c, mood) {
    const col = '#5b9be6';
    drawBackdrop(c, col, mood, '#101d30', 48);

    c.save();
    const hg = c.createLinearGradient(16, 16, 84, 96);
    hg.addColorStop(0, '#365884'); hg.addColorStop(0.55, '#223a5c'); hg.addColorStop(1, '#14233a');
    c.fillStyle = hg; c.strokeStyle = INK; c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(10, 100); c.quadraticCurveTo(14, 72, 26, 66);
    c.quadraticCurveTo(18, 44, 27, 25); c.quadraticCurveTo(40, 13, 50, 13);
    c.quadraticCurveTo(60, 13, 73, 25); c.quadraticCurveTo(82, 44, 74, 66);
    c.quadraticCurveTo(86, 72, 90, 100); c.closePath(); c.fill(); c.stroke();

    c.fillStyle = '#0e1828';
    c.beginPath();
    c.moveTo(26, 66); c.quadraticCurveTo(22, 36, 36, 24);
    c.quadraticCurveTo(50, 19, 64, 24); c.quadraticCurveTo(78, 36, 74, 66); c.closePath(); c.fill();

    c.fillStyle = '#4a3d36'; c.strokeStyle = INK; c.lineWidth = 1.3;
    poly(c, [[30, 74], [50, 88], [70, 74], [74, 100], [26, 100]]); c.fill(); c.stroke();
    c.fillStyle = '#a8c2e0'; c.strokeStyle = INK; c.lineWidth = 1.0;
    ell(c, 34, 80, 3.6, 3.6); c.stroke();
    ell(c, 66, 80, 3.6, 3.6); c.stroke();
    c.strokeStyle = '#a8c2e0'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(37, 81); c.quadraticCurveTo(50, 86, 63, 81); c.stroke();
    c.restore();

    drawNeck(c, 50, 64, 77, 11.2, '#e2baa0', '#b88b72', col);
    drawHead(c, 50, 50, 18.6, 21.0, '#e5bda2', '#bc8e74', col, { shape: 'youth', noEars: true });

    // Hood cast shadow on brow
    c.fillStyle = 'rgba(14,24,42,.26)'; ell(c, 50, 36, 20, 10);

    drawEyes(c, 50, 51, 8.0, 4.5, { col: '#5aa8f0', style: 'sharp', mood });
    drawNose(c, 50, 56.5, '#b6866c');
    drawMouth(c, 50, 62.6, mood, { style: mood === 'happy' ? 'cheeky' : 'sly' });
    drawBrows(c, 50, 44.5, 8.0, 6.8, '#6e5642', mood, { thick: 1.7 });

    // Leather eyepatch + contoured strap (tucked cleanly under bangs!)
    c.save();
    c.strokeStyle = '#241a16'; c.lineWidth = 2.0;
    c.beginPath(); c.moveTo(34, 37); c.quadraticCurveTo(52, 42, 68, 52); c.stroke();
    c.fillStyle = '#2d221e'; c.strokeStyle = INK; c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(52.5, 47.2); c.quadraticCurveTo(59, 45.5, 65, 48.2);
    c.quadraticCurveTo(64.5, 56, 58.2, 56.2); c.quadraticCurveTo(52.5, 55, 52.5, 47.2);
    c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#80685e'; c.lineWidth = 0.85;
    c.beginPath(); c.moveTo(56, 49); c.lineTo(61, 52.5); c.stroke();
    c.restore();

    // Messy sandy-brown hair peeking out over the eyepatch strap
    c.save();
    c.fillStyle = '#856648'; c.strokeStyle = INK; c.lineWidth = 1.25;
    c.beginPath();
    c.moveTo(31, 44); c.quadraticCurveTo(36, 29, 54, 29); c.quadraticCurveTo(66, 31, 68, 43);
    c.lineTo(63, 41); c.lineTo(56, 44); c.lineTo(48, 37); c.lineTo(41, 45); c.lineTo(36, 39); c.closePath();
    c.fill(); c.stroke();

    // Hood rim highlight + folds
    c.strokeStyle = '#5b9be6'; c.lineWidth = 1.9;
    c.beginPath(); c.moveTo(54, 14); c.quadraticCurveTo(77, 22, 76, 65); c.stroke();
    c.strokeStyle = '#3b6294'; c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(25, 66); c.quadraticCurveTo(21, 35, 36, 22);
    c.quadraticCurveTo(50, 16, 64, 22); c.quadraticCurveTo(79, 35, 75, 66);
    c.stroke();
    c.restore();

    drawMoodCue(c, mood, 24, 42);
    finishBustFrame(c, col);
  }

  /* Fallback generic silhouette for unknown character IDs */
  function paintUnknown(c, mood) {
    const col = '#7b8aa8';
    drawBackdrop(c, col, mood, '#141926', 50);
    c.save();
    const sg = c.createLinearGradient(25, 22, 75, 98);
    sg.addColorStop(0, '#364156'); sg.addColorStop(1, '#1c2333');
    c.fillStyle = sg; c.strokeStyle = rgba(col, 0.55); c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(14, 100); c.quadraticCurveTo(18, 72, 41, 69);
    c.quadraticCurveTo(32, 60, 33, 46); c.quadraticCurveTo(33, 24, 50, 24);
    c.quadraticCurveTo(67, 24, 67, 46); c.quadraticCurveTo(68, 60, 59, 69);
    c.quadraticCurveTo(82, 72, 86, 100); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = rgba('#a4bce6', 0.65); c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(55, 25); c.quadraticCurveTo(68, 32, 66, 54); c.stroke();
    c.restore();
    finishBustFrame(c, col);
  }

  const PAINTERS = {
    lord: paintLord, lt: paintKaya, brann: paintBrann, henk: paintHenk,
    arbiter: paintArbiter, quillon: paintQuillon, prophet: paintProphet,
    b0: paintVesna, b1: paintTadeo, b2: paintImre, b3: paintLio, b4: paintOsk
  };

  /* ---------- Public Portrait API ---------- */
  F.drawPortrait = function (c, id, mood, x, y, size) {
    if (!c) return;
    const sz = size || 96;
    const m = normMood(mood);
    const key = String(id || '');
    const fn = PAINTERS[key] || paintUnknown;
    const starter = (key === 'lt' || key === 'brann') ? currentStarter() : null;

    c.save();
    c.beginPath();
    c.rect(x || 0, y || 0, sz, sz);
    c.clip();
    c.translate(x || 0, y || 0);
    c.scale(sz / 100, sz / 100);
    fn(c, m, starter);
    c.restore();
  };

  F.portraitURL = function (id, mood, px) {
    if (typeof document === 'undefined') return '';
    const size = Math.max(16, Math.round(px || 96));
    const m = normMood(mood);
    const key = String(id || '');
    const starter = (key === 'lt' || key === 'brann') ? currentStarter() : '';
    const knownKey = PAINTERS[key] ? key : '__unknown__';
    const cacheKey = knownKey + '|' + m + '|' + size + '|' + starter;
    if (portraitCache[cacheKey]) return portraitCache[cacheKey];

    const cv = document.createElement('canvas');
    cv.width = cv.height = size * 2;
    const ctx = cv.getContext('2d');
    F.drawPortrait(ctx, key, m, 0, 0, size * 2);
    const url = cv.toDataURL('image/png');
    portraitCache[cacheKey] = url;
    return url;
  };

  /* =====================================================================
     STORY SCENE BACKDROPS (10 painterly anime-fantasy environments)
     ===================================================================== */

  function drawSkyGrad(c, w, h, stops) {
    const g = c.createLinearGradient(0, 0, 0, h);
    for (const [p, col] of stops) g.addColorStop(p, col);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }

  function drawCloudBank(c, x, y, s, col, shadeCol) {
    c.save();
    c.fillStyle = shadeCol || col;
    ell(c, x, y + s * 0.22, s * 1.48, s * 0.44);
    c.fillStyle = col;
    ell(c, x, y, s * 1.32, s * 0.56);
    ell(c, x - s * 0.72, y + s * 0.14, s * 0.86, s * 0.42);
    ell(c, x + s * 0.78, y + s * 0.16, s * 0.92, s * 0.40);
    ell(c, x + s * 0.18, y - s * 0.26, s * 0.72, s * 0.45);
    c.restore();
  }

  function drawPineSilhouette(c, x, y, s, col, hiCol) {
    c.fillStyle = col;
    for (let i = 0; i < 3; i++) {
      const tw = s * (0.56 - i * 0.11), ty = y - s * (0.28 + i * 0.34), th = s * 0.58;
      poly(c, [[x, ty - th], [x + tw, ty], [x - tw, ty]]); c.fill();
      if (hiCol) {
        c.fillStyle = hiCol;
        poly(c, [[x, ty - th], [x - tw * 0.10, ty], [x - tw, ty]]); c.fill();
        c.fillStyle = col;
      }
    }
  }

  function drawShadedBox(c, x, y, bw, bh, lit, dark) {
    c.fillStyle = lit; c.fillRect(x, y, bw * 0.58, bh);
    c.fillStyle = dark; c.fillRect(x + bw * 0.56, y, bw * 0.44, bh);
    c.strokeStyle = 'rgba(28,22,20,.26)'; c.lineWidth = 0.8; c.strokeRect(x, y, bw, bh);
  }

  function drawShadedRoof(c, cx, baseY, rw, rh, lit, dark) {
    c.fillStyle = dark;
    poly(c, [[cx, baseY - rh], [cx + rw * 0.52, baseY], [cx - rw * 0.52, baseY]]); c.fill();
    c.fillStyle = lit;
    poly(c, [[cx, baseY - rh], [cx + rw * 0.04, baseY], [cx - rw * 0.52, baseY]]); c.fill();
  }

  function drawTownSilhouette(c, w, h, hor, night, storm) {
    const wallTop = hor + h * 0.04;
    const wLit  = night ? '#222c44' : storm ? '#343c54' : '#e5ddcc';
    const wDark = night ? '#141b2c' : storm ? '#1e2334' : '#b4aa9a';
    const rBLit = night ? '#243c68' : storm ? '#324870' : '#4b82ca';
    const rBDk  = night ? '#172744' : storm ? '#21304e' : '#2d538a';
    const rRLit = night ? '#582832' : storm ? '#5c2c32' : '#c95646';
    const rRDk  = night ? '#381820' : storm ? '#3d1c22' : '#94382c';

    // Central Keep with sunlit/shaded masonry faces & turrets
    const kx = w * 0.5, kw = w * 0.17, kh = h * 0.26;
    drawShadedBox(c, kx - kw / 2, wallTop - kh, kw, kh + h * 0.08, wLit, wDark);
    drawShadedRoof(c, kx, wallTop - kh + 2, kw * 1.24, h * 0.125, rBLit, rBDk);
    // Keep rose window & banner
    c.fillStyle = (night || storm) ? '#ffe082' : '#5aa6e0';
    ell(c, kx, wallTop - kh * 0.65, kw * 0.11, kw * 0.11);
    c.strokeStyle = '#382a20'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(kx + kw * 0.22, wallTop - kh - h * 0.08); c.lineTo(kx + kw * 0.22, wallTop - kh - h * 0.15); c.stroke();
    c.fillStyle = '#f2c14e';
    poly(c, [[kx + kw * 0.22, wallTop - kh - h * 0.15], [kx + kw * 0.22 + w * 0.04, wallTop - kh - h * 0.135], [kx + kw * 0.22, wallTop - kh - h * 0.115]]);
    c.fill();

    for (const s of [-1, 1]) {
      const tx = kx + s * kw * 0.58, tw = w * 0.048, th = kh * 0.88;
      drawShadedBox(c, tx - tw / 2, wallTop - th, tw, th + h * 0.05, wLit, wDark);
      drawShadedRoof(c, tx, wallTop - th + 1, tw * 1.42, h * 0.10, rBLit, rBDk);
      c.fillStyle = (night || storm) ? '#ffe082' : '#3a2d24';
      c.fillRect(tx - 1.5, wallTop - th * 0.66, 3, 6);
    }

    // Timber-framed town houses inside walls
    const houses = [[0.26, 0.065, 0.11], [0.35, 0.072, 0.145], [0.64, 0.075, 0.135], [0.73, 0.062, 0.105]];
    for (let i = 0; i < houses.length; i++) {
      const [fx, fw, fh] = houses[i];
      const hx = w * fx, bw = w * fw, bh = h * fh;
      drawShadedBox(c, hx - bw / 2, wallTop - bh, bw, bh + 6, wLit, wDark);
      drawShadedRoof(c, hx, wallTop - bh + 2, bw * 1.24, h * 0.065, i % 2 ? rRLit : '#a66642', i % 2 ? rRDk : '#744228');
      c.fillStyle = (night || storm) ? '#ffda78' : '#4a3a30';
      c.fillRect(hx - bw * 0.22, wallTop - bh * 0.62, bw * 0.16, bh * 0.22);
      c.fillRect(hx + bw * 0.08, wallTop - bh * 0.62, bw * 0.16, bh * 0.22);
    }

    // Curtain wall with sunlit/shaded masonry band & crenellations
    const wx0 = w * 0.15, wx1 = w * 0.85, wh = h * 0.14;
    const wg = c.createLinearGradient(wx0, wallTop, wx1, wallTop + wh);
    wg.addColorStop(0, wLit); wg.addColorStop(0.55, wLit); wg.addColorStop(1, wDark);
    c.fillStyle = wg; c.fillRect(wx0, wallTop, wx1 - wx0, wh);
    // Horizontal stone masonry band
    c.fillStyle = 'rgba(255,250,238,.18)'; c.fillRect(wx0, wallTop, wx1 - wx0, 3);
    c.fillStyle = 'rgba(30,24,20,.16)'; c.fillRect(wx0, wallTop + wh * 0.52, wx1 - wx0, 2);
    const merlons = 28, mw = (wx1 - wx0) / merlons;
    c.fillStyle = wLit;
    for (let i = 0; i < merlons; i += 2) {
      c.fillRect(wx0 + i * mw, wallTop - h * 0.024, mw * 1.15, h * 0.026);
    }

    // Wall towers
    for (const fx of [0.16, 0.42, 0.58, 0.84]) {
      const tx = w * fx, tw = w * 0.054, th = wh + h * 0.075;
      drawShadedBox(c, tx - tw / 2, wallTop + wh - th, tw, th, wLit, wDark);
      drawShadedRoof(c, tx, wallTop + wh - th + 1, tw * 1.38, h * 0.085, rRLit, rRDk);
      c.fillStyle = (night || storm) ? '#ffe082' : '#3a2d24';
      c.fillRect(tx - 1.8, wallTop + wh - th * 0.65, 3.6, 6);
    }

    // Gatehouse arch
    const gx = w * 0.5, gw = w * 0.074, gh = wh * 0.74;
    c.fillStyle = night ? '#ffca66' : '#2c201a';
    c.beginPath();
    c.arc(gx, wallTop + wh - gh * 0.45, gw * 0.45, Math.PI, 0);
    c.lineTo(gx + gw * 0.45, wallTop + wh); c.lineTo(gx - gw * 0.45, wallTop + wh);
    c.closePath(); c.fill();
    c.strokeStyle = 'rgba(40,32,26,.45)'; c.lineWidth = 1.5; c.stroke();

    // Floating Fusion Crystal over Keep
    const cy = wallTop - kh - h * 0.20;
    c.save(); c.globalCompositeOperation = 'lighter';
    const cg = c.createRadialGradient(kx, cy, 2, kx, cy, h * 0.15);
    cg.addColorStop(0, 'rgba(255,234,125,.92)');
    cg.addColorStop(0.5, 'rgba(242,193,78,.32)');
    cg.addColorStop(1, 'rgba(242,193,78,0)');
    c.fillStyle = cg; ell(c, kx, cy, h * 0.15, h * 0.15);
    c.restore();
    c.fillStyle = '#e5a828';
    poly(c, [[kx, cy - h * 0.056], [kx + h * 0.032, cy], [kx, cy + h * 0.052], [kx - h * 0.032, cy]]); c.fill();
    c.fillStyle = '#ffe878';
    poly(c, [[kx, cy - h * 0.056], [kx, cy + h * 0.052], [kx - h * 0.032, cy]]); c.fill();
  }

  /* 1. clearing: empty forest clearing with glowing crystal on small stone pyramid, dawn */
  function sceneClearing(c, w, h) {
    const hor = h * 0.56;
    drawSkyGrad(c, w, hor + 10, [
      [0, '#3a4f8a'], [0.38, '#8a6b98'], [0.72, '#e6987a'], [1, '#fce0a8']
    ]);
    const sg = c.createRadialGradient(w * 0.5, hor, 4, w * 0.5, hor, h * 0.54);
    sg.addColorStop(0, 'rgba(255,248,215,.95)');
    sg.addColorStop(0.35, 'rgba(255,210,140,.42)');
    sg.addColorStop(1, 'rgba(255,190,120,0)');
    c.fillStyle = sg; c.fillRect(0, 0, w, h);

    drawCloudBank(c, w * 0.22, h * 0.22, h * 0.11, 'rgba(255,222,196,.72)', 'rgba(196,138,148,.4)');
    drawCloudBank(c, w * 0.78, h * 0.25, h * 0.12, 'rgba(255,226,198,.68)', 'rgba(180,130,148,.38)');

    c.fillStyle = '#6c749e';
    poly(c, [[0, hor + 8], [w * 0.15, hor - h * 0.14], [w * 0.34, hor - h * 0.05], [w * 0.56, hor - h * 0.16], [w * 0.78, hor - h * 0.06], [w, hor - h * 0.12], [w, hor + 12]]);
    c.fill();

    // Layered forest treeline ring (far misty blue-green + mid rich pine)
    const r = rng(101);
    for (let i = 0; i < 30; i++) {
      const tx = (i / 29) * w, edge = Math.abs(tx / w - 0.5) * 2;
      drawPineSilhouette(c, tx, hor + h * 0.04, h * (0.14 + edge * 0.17 + r() * 0.05), '#3e5e60', '#5b7e76');
    }
    for (let i = 0; i < 24; i++) {
      const tx = (i / 23) * w, edge = Math.abs(tx / w - 0.5) * 2;
      if (edge < 0.28) continue;
      drawPineSilhouette(c, tx, hor + h * 0.08, h * (0.16 + edge * 0.18 + r() * 0.06), '#294a3f', '#447058');
    }

    const mg = c.createLinearGradient(0, hor, 0, h);
    mg.addColorStop(0, '#5a8f4c'); mg.addColorStop(0.5, '#467a42'); mg.addColorStop(1, '#264b30');
    c.fillStyle = mg; c.fillRect(0, hor, w, h - hor);

    // Dewy wildflowers in clearing meadow
    const flCols = ['#ffe878', '#fff8e2', '#ffb0c4', '#9ce0ff'];
    for (let i = 0; i < 24; i++) {
      c.fillStyle = flCols[i % flCols.length];
      ell(c, w * (0.18 + r() * 0.64), hor + h * (0.12 + r() * 0.30), 2.1, 1.4);
    }

    const mist = c.createLinearGradient(0, hor - h * 0.06, 0, hor + h * 0.16);
    mist.addColorStop(0, 'rgba(255,232,185,0)');
    mist.addColorStop(0.5, 'rgba(255,226,170,.34)');
    mist.addColorStop(1, 'rgba(255,226,170,0)');
    c.fillStyle = mist; c.fillRect(0, hor - h * 0.06, w, h * 0.22);

    // Stepped mossy stone pyramid
    const px = w * 0.5, py = h * 0.78;
    c.fillStyle = 'rgba(18,34,24,.36)'; ell(c, px, py + h * 0.04, w * 0.18, h * 0.045);
    const steps = [[0.24, 0.065, 0], [0.18, 0.055, -0.055], [0.12, 0.048, -0.105]];
    for (const [sw, sh, dy] of steps) {
      const bw = w * sw, bh = h * sh, by = py + h * dy;
      drawShadedBox(c, px - bw / 2, by - bh, bw, bh, '#ccc8b8', '#8a897e');
      c.fillStyle = '#e8e4d6'; c.fillRect(px - bw / 2, by - bh, bw, Math.max(2, bh * 0.22));
    }
    // Soft moss tufts at pyramid base
    c.fillStyle = '#4c8848';
    ell(c, px - w * 0.10, py - 2, 12, 5); ell(c, px + w * 0.09, py - 1, 10, 4.5);

    // Glowing floating Fusion Crystal & golden dawn rays
    const cy = py - h * 0.27;
    c.save(); c.globalCompositeOperation = 'lighter';
    const cg = c.createRadialGradient(px, cy, 4, px, cy, h * 0.36);
    cg.addColorStop(0, 'rgba(255,244,170,.94)');
    cg.addColorStop(0.35, 'rgba(242,193,78,.42)');
    cg.addColorStop(1, 'rgba(242,193,78,0)');
    c.fillStyle = cg; ell(c, px, cy, h * 0.36, h * 0.36);
    c.fillStyle = 'rgba(255,232,140,.14)';
    poly(c, [[px - 10, cy], [px + 10, cy], [px + w * 0.24, h], [px - w * 0.24, h]]); c.fill();
    c.restore();

    const cw = h * 0.068, ch = h * 0.115;
    c.fillStyle = '#e5a428'; poly(c, [[px, cy - ch], [px + cw, cy], [px, cy + ch], [px - cw, cy]]); c.fill();
    c.fillStyle = '#ffe56e'; poly(c, [[px, cy - ch], [px, cy + ch], [px - cw, cy]]); c.fill();
    c.fillStyle = 'rgba(255,255,245,.88)'; poly(c, [[px, cy - ch], [px + cw * 0.35, cy - ch * 0.1], [px - cw * 0.25, cy]]); c.fill();

    c.fillStyle = '#fff5bd';
    for (let i = 0; i < 16; i++) ell(c, px + (r() - 0.5) * w * 0.44, cy + (r() - 0.5) * h * 0.40, 1.8, 1.8);

    for (const fx of [0.02, 0.08, 0.14, 0.86, 0.92, 0.98]) {
      drawPineSilhouette(c, w * fx, h * 0.97, h * (0.42 + (fx < 0.1 || fx > 0.9 ? 0.14 : 0)), '#1a3326', '#2e583c');
    }
  }

  /* 2. hold: growing walled town, sunlit day */
  function sceneHold(c, w, h) {
    const hor = h * 0.54;
    drawSkyGrad(c, w, hor + 10, [
      [0, '#2a70cc'], [0.55, '#72bef2'], [1, '#dcf4f6']
    ]);
    drawCloudBank(c, w * 0.18, h * 0.22, h * 0.13, 'rgba(255,255,252,.92)', 'rgba(178,214,240,.65)');
    drawCloudBank(c, w * 0.80, h * 0.19, h * 0.15, 'rgba(255,255,252,.92)', 'rgba(178,214,240,.65)');
    drawCloudBank(c, w * 0.52, h * 0.14, h * 0.09, 'rgba(255,255,252,.84)', 'rgba(188,220,242,.55)');

    c.fillStyle = '#6f9cc4';
    poly(c, [[0, hor + 6], [w * 0.14, hor - h * 0.18], [w * 0.3, hor - h * 0.07], [w * 0.48, hor - h * 0.2], [w * 0.68, hor - h * 0.08], [w * 0.86, hor - h * 0.19], [w, hor - h * 0.08], [w, hor + 10]]);
    c.fill();

    c.fillStyle = '#5da854';
    c.beginPath(); c.moveTo(0, hor + 8);
    c.quadraticCurveTo(w * 0.25, hor - h * 0.08, w * 0.5, hor);
    c.quadraticCurveTo(w * 0.78, hor - h * 0.09, w, hor + 4);
    c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.fill();

    drawTownSilhouette(c, w, h, hor, false, false);

    // Sunlit atmospheric ground mist at wall base
    const fg = c.createLinearGradient(0, hor + h * 0.16, 0, h);
    fg.addColorStop(0, '#64b252'); fg.addColorStop(1, '#3c7c38');
    c.fillStyle = fg; c.fillRect(0, hor + h * 0.17, w, h);

    // Winding cobblestone/earth road
    c.fillStyle = '#cfb486';
    c.beginPath();
    c.moveTo(w * 0.465, hor + h * 0.17);
    c.quadraticCurveTo(w * 0.42, h * 0.84, w * 0.30, h);
    c.lineTo(w * 0.58, h);
    c.quadraticCurveTo(w * 0.53, h * 0.84, w * 0.535, hor + h * 0.17);
    c.closePath(); c.fill();
    // Subtle sunlit road ruts
    c.strokeStyle = 'rgba(155,124,78,.42)'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(w * 0.485, hor + h * 0.18); c.quadraticCurveTo(w * 0.46, h * 0.85, w * 0.40, h); c.stroke();

    // Foreground meadow flowers & framing pines
    const r = rng(202);
    for (let i = 0; i < 20; i++) {
      c.fillStyle = i % 2 ? '#ffe97a' : '#fff8e8';
      ell(c, (i < 10 ? 0.14 + r() * 0.2 : 0.62 + r() * 0.24) * w, hor + h * (0.22 + r() * 0.22), 2.0, 1.3);
    }
    for (const [fx, sz] of [[0.06, 0.28], [0.13, 0.22], [0.90, 0.25], [0.96, 0.32]]) {
      drawPineSilhouette(c, w * fx, h * 0.96, h * sz, '#2d6836', '#4c9448');
    }
  }

  /* 3. night: the hold at night, starry sky, warm lantern posts */
  function sceneNight(c, w, h) {
    const hor = h * 0.54;
    drawSkyGrad(c, w, hor + 12, [
      [0, '#090f24'], [0.5, '#152348'], [1, '#263a66']
    ]);
    const r = rng(303);
    for (let i = 0; i < 46; i++) {
      const sx = r() * w, sy = r() * (hor * 0.88);
      c.fillStyle = 'rgba(255,248,220,' + (0.35 + r() * 0.65).toFixed(2) + ')';
      ell(c, sx, sy, i % 6 === 0 ? 1.8 : 1.0, i % 6 === 0 ? 1.8 : 1.0);
    }
    const mx = w * 0.82, my = h * 0.19;
    const mg = c.createRadialGradient(mx, my, 4, mx, my, h * 0.18);
    mg.addColorStop(0, 'rgba(255,244,196,.44)'); mg.addColorStop(1, 'rgba(255,244,196,0)');
    c.fillStyle = mg; ell(c, mx, my, h * 0.18, h * 0.18);
    c.fillStyle = '#fff3c4'; ell(c, mx, my, h * 0.065, h * 0.065);
    c.fillStyle = '#111d3c'; ell(c, mx + h * 0.025, my - h * 0.014, h * 0.058, h * 0.058);

    // Subtle moonlit drifting night clouds
    drawCloudBank(c, w * 0.24, h * 0.24, h * 0.11, 'rgba(58,78,124,.28)', 'rgba(30,44,82,.25)');
    drawCloudBank(c, w * 0.66, h * 0.28, h * 0.10, 'rgba(66,88,136,.24)', 'rgba(30,44,82,.22)');

    c.fillStyle = '#182442';
    poly(c, [[0, hor + 6], [w * 0.2, hor - h * 0.15], [w * 0.45, hor - h * 0.06], [w * 0.72, hor - h * 0.16], [w, hor - h * 0.06], [w, hor + 10]]);
    c.fill();
    c.fillStyle = '#16282a'; c.fillRect(0, hor, w, h - hor);

    drawTownSilhouette(c, w, h, hor, true, false);

    c.fillStyle = '#132126'; c.fillRect(0, hor + h * 0.17, w, h);
    c.fillStyle = '#2a303b';
    poly(c, [[w * 0.47, hor + h * 0.17], [w * 0.53, hor + h * 0.17], [w * 0.62, h], [w * 0.34, h]]); c.fill();

    // Wooden lantern posts lining the road + warm lantern light pools
    const posts = [[0.42, 0.77, 0.08], [0.58, 0.77, 0.08], [0.34, 0.88, 0.11], [0.66, 0.88, 0.11], [0.22, 0.68, 0.06], [0.78, 0.68, 0.06]];
    for (const [fx, fy, ph] of posts) {
      const lx = w * fx, ly = h * fy;
      c.strokeStyle = '#12151f'; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(lx, ly + h * ph); c.lineTo(lx, ly); c.stroke();
    }
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const [fx, fy] of posts) {
      const lx = w * fx, ly = h * fy;
      const lg = c.createRadialGradient(lx, ly, 1, lx, ly, h * 0.13);
      lg.addColorStop(0, 'rgba(255,232,140,.92)');
      lg.addColorStop(0.4, 'rgba(255,176,68,.35)');
      lg.addColorStop(1, 'rgba(255,150,40,0)');
      c.fillStyle = lg; ell(c, lx, ly, h * 0.13, h * 0.13);
      c.fillStyle = '#fff5cc'; ell(c, lx, ly, 3.0, 4.0);
    }
    // Warm gate spill light
    const gg = c.createRadialGradient(w * 0.5, h * 0.70, 2, w * 0.5, h * 0.74, h * 0.16);
    gg.addColorStop(0, 'rgba(255,216,112,.65)'); gg.addColorStop(1, 'rgba(255,170,60,0)');
    c.fillStyle = gg; ell(c, w * 0.5, h * 0.74, h * 0.16, h * 0.12);
    for (let i = 0; i < 18; i++) {
      c.fillStyle = 'rgba(255,236,128,.82)';
      ell(c, r() * w, hor + r() * (h - hor), 1.6, 1.6);
    }
    c.restore();
  }

  /* 4. battlefield: trampled field, varied war banners & spears, firelit smoke */
  function sceneBattlefield(c, w, h) {
    const hor = h * 0.52;
    drawSkyGrad(c, w, hor + 12, [
      [0, '#2a1c28'], [0.42, '#6e3230'], [0.78, '#c95c38'], [1, '#ee9b52']
    ]);

    // Layered dark smoke plumes lit orange from below
    const r = rng(404);
    for (let i = 0; i < 16; i++) {
      const sx = w * (0.05 + i * 0.062), sy = hor - h * (0.04 + r() * 0.34);
      const sr = h * (0.12 + r() * 0.16);
      const sg = c.createRadialGradient(sx, sy, 2, sx, sy, sr);
      sg.addColorStop(0, 'rgba(28,20,24,.68)');
      sg.addColorStop(0.62, 'rgba(58,34,34,.34)');
      sg.addColorStop(1, 'rgba(58,34,34,0)');
      c.fillStyle = sg; ell(c, sx, sy, sr * 1.35, sr);
    }

    // Far burning ridge with tiny distant spears
    c.fillStyle = '#3d2422';
    poly(c, [[0, hor + 10], [w * 0.22, hor - h * 0.08], [w * 0.54, hor - h * 0.03], [w * 0.84, hor - h * 0.1], [w, hor + 4], [w, h], [0, h]]);
    c.fill();
    c.strokeStyle = '#241516'; c.lineWidth = 1.4;
    for (const [fx, ang] of [[0.42, -0.2], [0.46, 0.14], [0.51, -0.08], [0.73, 0.18], [0.76, -0.15]]) {
      const sx = w * fx, sy = hor - h * 0.03;
      c.beginPath(); c.moveTo(sx, sy + 12); c.lineTo(sx + Math.sin(ang) * 28, sy - 26); c.stroke();
    }

    // Trampled muddy slope
    const bg = c.createLinearGradient(0, hor, 0, h);
    bg.addColorStop(0, '#5a4130'); bg.addColorStop(0.55, '#463225'); bg.addColorStop(1, '#241812');
    c.fillStyle = bg;
    c.beginPath(); c.moveTo(0, hor + h * 0.06);
    c.quadraticCurveTo(w * 0.45, hor - h * 0.04, w, hor + h * 0.08);
    c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.fill();

    // Organic churned mud ridges & broken round shield in foreground
    c.strokeStyle = 'rgba(26,16,12,.48)'; c.lineWidth = 2.0;
    for (let i = 0; i < 7; i++) {
      c.beginPath();
      c.moveTo(w * (0.04 + i * 0.14), h);
      c.quadraticCurveTo(w * (0.16 + i * 0.11), h * (0.76 + (i % 2) * 0.06), w * (0.28 + i * 0.08), hor + h * 0.08);
      c.stroke();
    }
    // Splintered round shield half-buried in mud
    c.fillStyle = '#4f3526'; c.strokeStyle = '#1f1512'; c.lineWidth = 1.5;
    ell(c, w * 0.54, h * 0.88, w * 0.045, h * 0.042, -0.25); c.stroke();
    c.fillStyle = '#8b8e96'; ell(c, w * 0.54, h * 0.88, w * 0.014, h * 0.014);

    // Varied depth war banners (near large foreground, mid, and far)
    const banners = [
      [0.14, 0.72, '#e0533d', -0.18, 1.35],
      [0.29, 0.58, '#f2c14e',  0.11, 0.92],
      [0.62, 0.55, '#9a7cf4', -0.07, 0.78],
      [0.83, 0.68, '#d44438',  0.22, 1.25]
    ];
    for (const [fx, fy, colB, ang, sc] of banners) {
      c.save();
      c.translate(w * fx, h * fy); c.rotate(ang);
      c.strokeStyle = '#201412'; c.lineWidth = 2.6 * sc;
      c.beginPath(); c.moveTo(0, h * 0.24 * sc); c.lineTo(0, -h * 0.20 * sc); c.stroke();
      c.fillStyle = colB;
      poly(c, [
        [1, -h * 0.19 * sc],
        [w * 0.095 * sc, -h * 0.15 * sc],
        [w * 0.072 * sc, -h * 0.10 * sc],
        [w * 0.092 * sc, -h * 0.06 * sc],
        [1, -h * 0.04 * sc]
      ]); c.fill();
      c.restore();
    }

    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 28; i++) {
      c.fillStyle = i % 2 ? 'rgba(255,184,72,.92)' : 'rgba(255,104,48,.86)';
      ell(c, r() * w, h * 0.22 + r() * h * 0.74, 1.4 + r() * 1.5, 1.1);
    }
    c.restore();
  }

  /* 5. coast: dark sea, monstrous horde galleys, ghostly fog, surf on cliff */
  function sceneCoast(c, w, h) {
    const hor = h * 0.48;
    drawSkyGrad(c, w, hor + 8, [
      [0, '#0e1926'], [0.55, '#1e3645'], [1, '#3b5c66']
    ]);
    const mg = c.createRadialGradient(w * 0.72, h * 0.2, 2, w * 0.72, h * 0.2, h * 0.24);
    mg.addColorStop(0, 'rgba(215,244,240,.58)'); mg.addColorStop(1, 'rgba(140,195,195,0)');
    c.fillStyle = mg; ell(c, w * 0.72, h * 0.2, h * 0.24, h * 0.24);

    const sg = c.createLinearGradient(0, hor, 0, h);
    sg.addColorStop(0, '#183240'); sg.addColorStop(0.5, '#102430'); sg.addColorStop(1, '#08151d');
    c.fillStyle = sg; c.fillRect(0, hor, w, h - hor);

    function ship(sx, sy, sc) {
      c.save(); c.translate(sx, sy); c.scale(sc, sc);
      c.fillStyle = '#0c1820';
      poly(c, [[-44, 0], [-60, -22], [-44, -12], [42, -10], [58, -24], [46, 0], [34, 8], [-36, 8]]); c.fill();
      c.fillRect(-2.5, -66, 5, 58);
      // Curved ribbed tattered sail
      c.fillStyle = '#182b36';
      c.beginPath();
      c.moveTo(-32, -54); c.quadraticCurveTo(0, -60, 30, -56);
      c.quadraticCurveTo(34, -36, 22, -16); c.lineTo(10, -24); c.lineTo(-4, -14); c.lineTo(-24, -22);
      c.quadraticCurveTo(-36, -38, -32, -54); c.closePath(); c.fill();
      // Eerie sea-green lantern & shimmer reflection on waves
      c.fillStyle = '#42f2be'; ell(c, -48, -12, 3.2, 3.2);
      const lg = c.createRadialGradient(-48, -12, 1, -48, -12, 18);
      lg.addColorStop(0, 'rgba(66,242,190,.68)'); lg.addColorStop(1, 'rgba(66,242,190,0)');
      c.fillStyle = lg; ell(c, -48, -12, 18, 18);
      c.fillStyle = 'rgba(66,242,190,.28)'; ell(c, -48, 14, 14, 3);
      c.restore();
    }
    ship(w * 0.28, hor + h * 0.08, h / 310);
    ship(w * 0.62, hor + h * 0.14, h / 240);
    ship(w * 0.85, hor + h * 0.05, h / 370);

    for (let i = 0; i < 6; i++) {
      const fx = w * (0.08 + i * 0.18), fy = hor + h * (0.04 + (i % 2) * 0.14);
      const fg = c.createRadialGradient(fx, fy, 8, fx, fy, w * 0.24);
      fg.addColorStop(0, 'rgba(165,212,210,.34)'); fg.addColorStop(1, 'rgba(165,212,210,0)');
      c.fillStyle = fg; ell(c, fx, fy, w * 0.24, h * 0.14);
    }

    c.strokeStyle = 'rgba(175,222,226,.36)'; c.lineWidth = 1.6;
    for (let i = 0; i < 12; i++) {
      const wy = hor + h * (0.15 + i * 0.036), wx = ((i * 97) % 80) / 100 * w;
      c.beginPath(); c.moveTo(wx, wy); c.quadraticCurveTo(wx + 24, wy - 3, wx + 48, wy); c.stroke();
    }

    // Jagged foreground coastal rocks + crashing white sea-foam
    c.fillStyle = '#0c141c';
    poly(c, [[0, h * 0.56], [w * 0.16, h * 0.68], [w * 0.28, h * 0.82], [w * 0.36, h], [0, h]]); c.fill();
    c.strokeStyle = 'rgba(200,238,240,.52)'; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(w * 0.25, h * 0.84); c.quadraticCurveTo(w * 0.33, h * 0.87, w * 0.38, h * 0.96); c.stroke();
  }

  /* 6. exchange: lavish auction hall, crimson drapes, chandelier, stage & audience */
  function sceneExchange(c, w, h) {
    drawSkyGrad(c, w, h, [[0, '#2a1020'], [0.55, '#42182d'], [1, '#1c0c16']]);

    c.strokeStyle = 'rgba(232,188,88,.44)'; c.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const ax = w * (0.14 + i * 0.24);
      c.fillStyle = 'rgba(22,8,18,.55)';
      c.beginPath(); c.arc(ax, h * 0.38, w * 0.09, Math.PI, 0);
      c.lineTo(ax + w * 0.09, h * 0.68); c.lineTo(ax - w * 0.09, h * 0.68); c.closePath();
      c.fill(); c.stroke();
    }

    // Velvet side curtains with drapery folds
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? 0 : w;
      c.fillStyle = '#781834';
      c.beginPath(); c.moveTo(x0, 0); c.lineTo(x0 - s * w * 0.24, 0);
      c.quadraticCurveTo(x0 - s * w * 0.18, h * 0.42, x0 - s * w * 0.08, h * 0.72);
      c.lineTo(x0 - s * w * 0.16, h); c.lineTo(x0, h); c.closePath(); c.fill();
      c.fillStyle = '#581026';
      c.beginPath(); c.moveTo(x0 - s * w * 0.10, 0);
      c.quadraticCurveTo(x0 - s * w * 0.08, h * 0.42, x0 - s * w * 0.03, h * 0.72);
      c.lineTo(x0, h * 0.72); c.lineTo(x0, 0); c.closePath(); c.fill();
      c.strokeStyle = '#f2c14e'; c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(x0 - s * w * 0.24, 0);
      c.quadraticCurveTo(x0 - s * w * 0.18, h * 0.42, x0 - s * w * 0.08, h * 0.72); c.stroke();
    }

    // Spotlight beam onto stage
    c.save(); c.globalCompositeOperation = 'lighter';
    const sp = c.createRadialGradient(w * 0.5, h * 0.56, 8, w * 0.5, h * 0.56, h * 0.50);
    sp.addColorStop(0, 'rgba(255,220,126,.42)'); sp.addColorStop(1, 'rgba(255,190,90,0)');
    c.fillStyle = sp; ell(c, w * 0.5, h * 0.56, w * 0.36, h * 0.44);
    c.restore();

    // Elevated polished dark-wood auction stage + podium + gleaming treasure chest display
    const stY = h * 0.70;
    const sg = c.createLinearGradient(0, stY, 0, h);
    sg.addColorStop(0, '#6c3626'); sg.addColorStop(0.35, '#421e18'); sg.addColorStop(1, '#1a0c0e');
    c.fillStyle = sg;
    poly(c, [[w * 0.14, stY], [w * 0.86, stY], [w * 0.96, h], [w * 0.04, h]]); c.fill();
    c.fillStyle = '#e5b94c'; c.fillRect(w * 0.14, stY, w * 0.72, 4);
    // Stage reflective shine
    c.fillStyle = 'rgba(255,222,146,.14)'; ell(c, w * 0.5, stY + h * 0.08, w * 0.22, h * 0.05);
    // Auction podium & glowing display artifact
    c.fillStyle = '#8e203e'; c.fillRect(w * 0.45, stY - h * 0.14, w * 0.10, h * 0.14);
    c.strokeStyle = '#f2c14e'; c.lineWidth = 2; c.strokeRect(w * 0.45, stY - h * 0.14, w * 0.10, h * 0.14);
    c.fillStyle = '#ffd86b'; ell(c, w * 0.50, stY - h * 0.16, w * 0.024, h * 0.032);

    // Silhouetted seated bidder heads along bottom foreground
    c.fillStyle = '#120810';
    for (let i = 0; i < 11; i++) {
      const bx = w * (0.06 + i * 0.088), by = h * (0.94 + (i % 2) * 0.03);
      ell(c, bx, by, w * 0.036, h * 0.05);
      ell(c, bx, by - h * 0.055, w * 0.018, h * 0.034);
    }

    // Hanging palace lanterns
    const lants = [[0.22, 0.22], [0.36, 0.15], [0.50, 0.12], [0.64, 0.15], [0.78, 0.22]];
    for (const [fx, fy] of lants) {
      const lx = w * fx, ly = h * fy;
      c.strokeStyle = '#c89b3c'; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(lx, 0); c.lineTo(lx, ly); c.stroke();
      const lg = c.createRadialGradient(lx, ly + 8, 2, lx, ly + 8, h * 0.18);
      lg.addColorStop(0, 'rgba(255,228,136,.78)'); lg.addColorStop(0.5, 'rgba(255,146,84,.24)'); lg.addColorStop(1, 'rgba(255,120,60,0)');
      c.fillStyle = lg; ell(c, lx, ly + 8, h * 0.18, h * 0.18);
      c.fillStyle = '#ffcb66'; ell(c, lx, ly + 8, h * 0.032, h * 0.044);
      c.strokeStyle = '#9e263c'; c.lineWidth = 1.2; strokeEll(c, lx, ly + 8, h * 0.032, h * 0.044);
    }
  }

  /* 7. shrine: mossy ancient shrine, stone lanterns, hanging canopy, magic glow */
  function sceneShrine(c, w, h) {
    drawSkyGrad(c, w, h, [[0, '#0e2028'], [0.48, '#1b4046'], [1, '#122620']]);

    c.save(); c.globalCompositeOperation = 'lighter';
    c.fillStyle = 'rgba(110,235,200,.11)';
    poly(c, [[w * 0.34, 0], [w * 0.46, 0], [w * 0.62, h], [w * 0.42, h]]); c.fill();
    poly(c, [[w * 0.56, 0], [w * 0.64, 0], [w * 0.78, h], [w * 0.66, h]]); c.fill();
    c.restore();

    for (let i = 0; i < 16; i++) {
      drawPineSilhouette(c, (i / 15) * w, h * 0.74, h * (0.28 + (i % 3) * 0.06), '#132d2b');
    }
    c.fillStyle = '#18362a'; c.fillRect(0, h * 0.68, w, h * 0.32);

    const sx = w * 0.5, baseY = h * 0.78;
    const sw = w * 0.34, sh = h * 0.46;
    drawShadedBox(c, sx - sw * 0.65, baseY, sw * 1.3, h * 0.06, '#768682', '#52615e');
    drawShadedBox(c, sx - sw * 0.52, baseY - h * 0.05, sw * 1.04, h * 0.055, '#82928e', '#5a6a66');
    drawShadedBox(c, sx - sw * 0.42, baseY - sh, w * 0.044, sh, '#7e8e8a', '#556562');
    drawShadedBox(c, sx + sw * 0.42 - w * 0.044, baseY - sh, w * 0.044, sh, '#7e8e8a', '#556562');

    // Tiered curved stone shrine lintel
    c.fillStyle = '#849490';
    c.beginPath();
    c.moveTo(sx - sw * 0.60, baseY - sh - h * 0.03);
    c.quadraticCurveTo(sx, baseY - sh + h * 0.025, sx + sw * 0.60, baseY - sh - h * 0.03);
    c.lineTo(sx + sw * 0.52, baseY - sh + h * 0.065);
    c.quadraticCurveTo(sx, baseY - sh + h * 0.095, sx - sw * 0.52, baseY - sh + h * 0.065);
    c.closePath(); c.fill();
    c.fillStyle = '#62726e'; c.fillRect(sx - sw * 0.45, baseY - sh + h * 0.11, sw * 0.90, h * 0.028);

    // Flanking mossy stone lanterns
    for (const side of [-1, 1]) {
      const lx = sx + side * sw * 0.72, ly = baseY - h * 0.02;
      c.fillStyle = '#5c6c68'; c.fillRect(lx - 5, ly - 24, 10, 26);
      c.fillStyle = '#7c8c88'; poly(c, [[lx, ly - 38], [lx + 12, ly - 24], [lx - 12, ly - 24]]); c.fill();
      c.fillStyle = '#8affdf'; c.fillRect(lx - 3, ly - 22, 6, 8);
    }

    // Lush moss clumps & vines
    c.fillStyle = '#428c56';
    for (const [mx, my, rx, ry] of [
      [sx - sw * 0.38, baseY - sh + 4, 18, 8], [sx + sw * 0.3, baseY - sh + 6, 22, 9],
      [sx - sw * 0.4, baseY - h * 0.05, 16, 7], [sx + sw * 0.38, baseY - h * 0.05, 18, 7]
    ]) ell(c, mx, my, rx, ry);
    c.strokeStyle = '#387a4c'; c.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const vx = sx - sw * 0.44 + i * sw * 0.175;
      c.beginPath(); c.moveTo(vx, baseY - sh + 6);
      c.quadraticCurveTo(vx + 6, baseY - sh * 0.65, vx - 3, baseY - sh * 0.42); c.stroke();
    }

    // Glowing arcane orb, floating rune ring, & wisps
    const oy = baseY - h * 0.24;
    c.save(); c.globalCompositeOperation = 'lighter';
    const mg = c.createRadialGradient(sx, oy, 3, sx, oy, h * 0.34);
    mg.addColorStop(0, 'rgba(130,255,225,.95)');
    mg.addColorStop(0.4, 'rgba(48,214,180,.42)');
    mg.addColorStop(1, 'rgba(48,214,180,0)');
    c.fillStyle = mg; ell(c, sx, oy, h * 0.34, h * 0.34);
    c.strokeStyle = 'rgba(165,255,235,.74)'; c.lineWidth = 1.6;
    strokeEll(c, sx, oy, h * 0.095, h * 0.095);
    c.setLineDash([4, 5]); strokeEll(c, sx, oy, h * 0.145, h * 0.145); c.setLineDash([]);
    c.fillStyle = '#d8fff4'; ell(c, sx, oy, h * 0.036, h * 0.036);
    const r = rng(707);
    for (let i = 0; i < 18; i++) {
      c.fillStyle = 'rgba(140,255,220,.80)';
      ell(c, sx + (r() - 0.5) * w * 0.72, h * 0.18 + r() * h * 0.68, 2.0, 2.0);
    }
    c.restore();

    // Overhanging dark foreground canopy corners
    c.fillStyle = '#0d221c';
    ell(c, 0, 0, w * 0.22, h * 0.22); ell(c, w, 0, w * 0.22, h * 0.22);
  }

  /* 8. storm: lightning over fortified hold walls, rain streaks */
  function sceneStorm(c, w, h) {
    const hor = h * 0.54;
    drawSkyGrad(c, w, hor + 12, [
      [0, '#101224'], [0.48, '#232844'], [1, '#3d4568']
    ]);
    for (let i = 0; i < 7; i++) {
      drawCloudBank(c, w * (0.08 + i * 0.15), h * (0.14 + (i % 2) * 0.09), h * 0.16, 'rgba(32,36,58,.88)', 'rgba(18,20,36,.92)');
    }

    const lx = w * 0.64;
    c.save(); c.globalCompositeOperation = 'lighter';
    const lg = c.createRadialGradient(lx, h * 0.28, 6, lx, h * 0.28, h * 0.50);
    lg.addColorStop(0, 'rgba(200,234,255,.82)');
    lg.addColorStop(0.45, 'rgba(115,165,245,.28)');
    lg.addColorStop(1, 'rgba(90,130,220,0)');
    c.fillStyle = lg; c.fillRect(0, 0, w, h);

    const bolt = [[lx + 12, 0], [lx - 6, h * 0.16], [lx + 14, h * 0.24], [lx - 14, h * 0.42], [lx + 4, h * 0.55]];
    for (const [lw, colB] of [[11, 'rgba(130,200,255,.46)'], [4.5, '#bfe6ff'], [2, '#ffffff']]) {
      c.strokeStyle = colB; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(bolt[0][0], bolt[0][1]);
      for (let i = 1; i < bolt.length; i++) c.lineTo(bolt[i][0], bolt[i][1]);
      c.stroke();
    }
    c.strokeStyle = '#d8f0ff'; c.lineWidth = 2.0;
    c.beginPath(); c.moveTo(lx + 14, h * 0.24); c.lineTo(lx + 36, h * 0.34); c.lineTo(lx + 44, h * 0.44); c.stroke();
    c.restore();

    c.fillStyle = '#181e2c'; c.fillRect(0, hor, w, h - hor);
    drawTownSilhouette(c, w, h, hor, false, true);

    c.save(); c.globalCompositeOperation = 'lighter';
    for (const fx of [0.22, 0.34, 0.66, 0.78]) {
      const tx = w * fx, ty = hor + h * 0.03;
      const tg = c.createRadialGradient(tx, ty, 1, tx, ty, h * 0.09);
      tg.addColorStop(0, 'rgba(255,196,82,.85)'); tg.addColorStop(1, 'rgba(255,120,40,0)');
      c.fillStyle = tg; ell(c, tx, ty, h * 0.09, h * 0.09);
    }
    c.restore();

    const r = rng(808);
    c.strokeStyle = 'rgba(200,225,255,.30)'; c.lineWidth = 1.15;
    for (let i = 0; i < 72; i++) {
      const rx = r() * w, ry = r() * h;
      c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx - 13, ry + 28); c.stroke();
    }
  }

  /* 9. throne: grand royal hall, ornate throne, heraldic banners, stained-glass shafts */
  function sceneThrone(c, w, h) {
    drawSkyGrad(c, w, h, [[0, '#1c182c'], [0.6, '#2e2640'], [1, '#1a1624']]);

    // Gothic stained-glass lancet windows with mullion tracery
    for (const fx of [0.24, 0.50, 0.76]) {
      const wx = w * fx, ww = w * 0.11;
      const wg = c.createLinearGradient(wx, h * 0.08, wx, h * 0.54);
      wg.addColorStop(0, '#ffd468'); wg.addColorStop(0.5, '#7c8af4'); wg.addColorStop(1, '#d66898');
      c.fillStyle = wg;
      c.beginPath(); c.arc(wx, h * 0.22, ww * 0.5, Math.PI, 0);
      c.lineTo(wx + ww * 0.5, h * 0.54); c.lineTo(wx - ww * 0.5, h * 0.54); c.closePath(); c.fill();
      c.strokeStyle = '#1d1828'; c.lineWidth = 2.0; c.stroke();
      c.beginPath();
      c.moveTo(wx, h * 0.12); c.lineTo(wx, h * 0.54);
      c.moveTo(wx - ww * 0.5, h * 0.34); c.lineTo(wx + ww * 0.5, h * 0.34);
      c.stroke();
    }

    // Fluted stone columns with bases & capitals
    for (const fx of [0.10, 0.36, 0.64, 0.90]) {
      drawShadedBox(c, w * fx - w * 0.025, 0, w * 0.05, h * 0.72, '#4e4664', '#312b42');
      c.fillStyle = '#5e5575'; c.fillRect(w * fx - w * 0.034, h * 0.67, w * 0.068, h * 0.04);
    }

    // Crimson & gold heraldic royal banners
    for (const fx of [0.36, 0.64]) {
      const bx = w * fx, bw = w * 0.058;
      c.fillStyle = '#9e2436';
      poly(c, [[bx - bw / 2, h * 0.12], [bx + bw / 2, h * 0.12], [bx + bw / 2, h * 0.58], [bx, h * 0.64], [bx - bw / 2, h * 0.58]]);
      c.fill(); c.strokeStyle = '#f2c14e'; c.lineWidth = 1.6; c.stroke();
      c.fillStyle = '#f2c14e';
      poly(c, [[bx, h * 0.28], [bx + bw * 0.26, h * 0.36], [bx, h * 0.44], [bx - bw * 0.26, h * 0.36]]); c.fill();
    }

    // Polished hall floor & carpet runner
    c.fillStyle = '#2c2638'; c.fillRect(0, h * 0.68, w, h * 0.32);
    c.strokeStyle = 'rgba(255,245,225,.09)'; c.lineWidth = 1;
    for (let i = -4; i <= 4; i++) {
      c.beginPath(); c.moveTo(w * 0.5 + i * w * 0.06, h * 0.68); c.lineTo(w * 0.5 + i * w * 0.2, h); c.stroke();
    }
    c.fillStyle = '#8e2034';
    poly(c, [[w * 0.42, h * 0.68], [w * 0.58, h * 0.68], [w * 0.68, h], [w * 0.32, h]]); c.fill();
    c.strokeStyle = '#e8bd52'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(w * 0.43, h * 0.68); c.lineTo(w * 0.34, h);
    c.moveTo(w * 0.57, h * 0.68); c.lineTo(w * 0.66, h); c.stroke();

    // Stone dais & ornate gilded throne with armrests & crown finial
    const tx = w * 0.5, ty = h * 0.68;
    drawShadedBox(c, tx - w * 0.14, ty - h * 0.05, w * 0.28, h * 0.06, '#645c76', '#4a425a');
    drawShadedBox(c, tx - w * 0.18, ty, w * 0.36, h * 0.05, '#544c66', '#3d364d');
    c.fillStyle = '#241e30'; c.strokeStyle = '#f2c14e'; c.lineWidth = 2.4;
    poly(c, [[tx - w * 0.062, ty - h * 0.05], [tx - w * 0.078, ty - h * 0.34], [tx, ty - h * 0.43], [tx + w * 0.078, ty - h * 0.34], [tx + w * 0.062, ty - h * 0.05]]);
    c.fill(); c.stroke();
    // Armrests & ruby cushion
    c.fillStyle = '#a8263b'; c.fillRect(tx - w * 0.048, ty - h * 0.16, w * 0.096, h * 0.10);
    c.fillStyle = '#e8bd52';
    c.fillRect(tx - w * 0.074, ty - h * 0.18, w * 0.022, h * 0.13);
    c.fillRect(tx + w * 0.052, ty - h * 0.18, w * 0.022, h * 0.13);

    c.save(); c.globalCompositeOperation = 'lighter';
    c.fillStyle = 'rgba(255,222,146,.12)';
    poly(c, [[w * 0.20, h * 0.16], [w * 0.28, h * 0.16], [w * 0.52, h], [w * 0.34, h]]); c.fill();
    poly(c, [[w * 0.46, h * 0.14], [w * 0.54, h * 0.14], [w * 0.66, h], [w * 0.44, h]]); c.fill();
    for (const sx of [0.28, 0.72]) {
      const bg = c.createRadialGradient(w * sx, h * 0.62, 2, w * sx, h * 0.62, h * 0.16);
      bg.addColorStop(0, 'rgba(255,205,96,.82)'); bg.addColorStop(1, 'rgba(255,110,40,0)');
      c.fillStyle = bg; ell(c, w * sx, h * 0.62, h * 0.16, h * 0.16);
    }
    c.restore();
  }

  /* 10. void: swirling coloured light of the teleport between worlds */
  function sceneVoid(c, w, h) {
    drawSkyGrad(c, w, h, [[0, '#070818'], [0.5, '#151238'], [1, '#09091a']]);

    const cx = w * 0.5, cy = h * 0.5;
    const maxR = Math.hypot(w, h) * 0.6;

    c.save(); c.globalCompositeOperation = 'lighter';
    const colors = ['#f2c14e', '#52e4ff', '#9a7cf4', '#f25ca2'];
    for (let i = 0; i < 18; i++) {
      const col = colors[i % colors.length];
      const a0 = (i / 18) * TAU;
      c.strokeStyle = rgba(col, 0.38);
      c.lineWidth = h * (0.018 + (i % 3) * 0.011);
      c.lineCap = 'round';
      c.beginPath();
      for (let t = 0; t <= 24; t++) {
        const u = t / 24, rad = u * maxR, ang = a0 + u * 2.55;
        const px = cx + Math.cos(ang) * rad * 1.15;
        const py = cy + Math.sin(ang) * rad * 0.78;
        if (t === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.stroke();
    }

    for (let i = 0; i < 4; i++) {
      c.strokeStyle = rgba(colors[i], 0.45); c.lineWidth = 2.2;
      strokeEll(c, cx, cy, maxR * (0.18 + i * 0.14), maxR * (0.11 + i * 0.09), i * 0.25);
    }

    const core = c.createRadialGradient(cx, cy, 2, cx, cy, h * 0.42);
    core.addColorStop(0, 'rgba(255,255,252,1)');
    core.addColorStop(0.22, 'rgba(255,232,148,.84)');
    core.addColorStop(0.55, 'rgba(130,185,255,.32)');
    core.addColorStop(1, 'rgba(120,70,220,0)');
    c.fillStyle = core; ell(c, cx, cy, h * 0.42, h * 0.42);

    // Floating crystalline portal shards & starlight dust
    const r = rng(909);
    for (let i = 0; i < 12; i++) {
      const a = r() * TAU, d = h * 0.24 + r() * maxR * 0.55;
      const sx = cx + Math.cos(a) * d, sy = cy + Math.sin(a) * d * 0.72;
      const sw = 3 + r() * 4, sh = 6 + r() * 7;
      c.fillStyle = rgba(colors[i % 4], 0.75);
      poly(c, [[sx, sy - sh], [sx + sw, sy], [sx, sy + sh], [sx - sw, sy]]); c.fill();
    }
    for (let i = 0; i < 48; i++) {
      const a = r() * TAU, d = h * 0.14 + r() * maxR * 0.85;
      const sx = cx + Math.cos(a) * d, sy = cy + Math.sin(a) * d * 0.76;
      c.fillStyle = i % 3 === 0 ? '#fff6cc' : i % 3 === 1 ? '#9ef4ff' : '#e4b8ff';
      ell(c, sx, sy, 1.4 + r() * 2.1, 1.4 + r() * 2.1);
    }
    c.restore();
  }

  const SCENES = {
    clearing: sceneClearing, hold: sceneHold, night: sceneNight, battlefield: sceneBattlefield,
    coast: sceneCoast, exchange: sceneExchange, shrine: sceneShrine, storm: sceneStorm,
    throne: sceneThrone, void: sceneVoid
  };

  /* ---------- Public Scene Backdrop API ---------- */
  F.sceneArt = function (id, w, h) {
    if (typeof document === 'undefined') return '';
    const W = Math.max(64, Math.round(w || 480));
    const H = Math.max(48, Math.round(h || 240));
    const key = (id && SCENES[id]) ? id : 'clearing';
    const cacheKey = key + '|' + W + '|' + H;
    if (sceneCache[cacheKey]) return sceneCache[cacheKey];

    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');

    SCENES[key](c, W, H);

    const pat = getPaperPattern(c);
    if (pat) {
      c.save();
      c.globalAlpha = 0.065;
      c.globalCompositeOperation = 'overlay';
      c.fillStyle = pat;
      c.fillRect(0, 0, W, H);
      c.restore();
    }
    const vg = c.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.35, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
    vg.addColorStop(0, 'rgba(8,10,18,0)');
    vg.addColorStop(1, 'rgba(8,10,18,.38)');
    c.fillStyle = vg; c.fillRect(0, 0, W, H);

    const url = cv.toDataURL('image/png');
    sceneCache[cacheKey] = url;
    return url;
  };
})(FH);

/* ---------- Painted art (ink and watercolor illustrations in art/) ----------
   The drawn-in-code portraits and backdrops above stay as the fallback: if an image file fails to load,
   that id goes back to the code version. */
(function (F) {
  'use strict';
  if (typeof document === 'undefined') return;
  const BASE = 'art/';
  const FACES = ['lord', 'lt', 'brann', 'henk', 'arbiter', 'quillon', 'prophet', 'b0', 'b1', 'b2', 'b3', 'b4'];
  const SCENES = ['clearing', 'hold', 'night', 'battlefield', 'coast', 'exchange', 'shrine', 'storm', 'throne', 'void'];
  const ok = {}, codeFace = F.portraitURL, codeScene = F.sceneArt;
  function probe(path) { ok[path] = true; const i = new Image(); i.onerror = () => { ok[path] = false; }; i.src = BASE + path; }
  // CSS-only uses (start screen): mark what exists on <html>
  function mark(path, cls) { const i = new Image(); i.onload = () => document.documentElement.classList.add(cls); i.src = BASE + path; }
  mark('title.jpg', 'has-title'); ['heavy', 'archer', 'swift', 'flyer'].forEach(t => mark('t/' + t + '.jpg', 'has-t-' + t));
  FACES.forEach(id => probe('p/' + id + '.jpg')); SCENES.forEach(id => probe('s/' + id + '.jpg'));
  F.portraitURL = function (id, mood, px) { const p = 'p/' + id + '.jpg'; return ok[p] ? BASE + p : codeFace(id, mood, px); };
  F.sceneArt = function (id, w, h) { const p = 's/' + id + '.jpg'; return ok[p] ? BASE + p : codeScene(id, w, h); };
  F.troopArt = t => BASE + 't/' + t + '.jpg';
})(FH);
