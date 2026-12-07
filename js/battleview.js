'use strict';
/* Fusehold module: animated 2D canvas battle view for battle report dialogs.
   No DOM access at load time. API: F.battleView.play(canvas, data), F.battleView.stop(). */
(function (F) {
  const TAU = Math.PI * 2;
  const INK = '#261b18';
  const INK_SOFT = 'rgba(38,27,24,0.62)';
  const DEFAULT_TYPES = ['heavy', 'archer', 'swift', 'flyer'];
  const DEFAULT_TCOL = ['#a4adb3', '#62c370', '#4b9ff2', '#ad74ec', '#f39043', '#ec5453', '#f4d04f'];
  const DEFAULT_TPOW = [1, 2.6, 10, 52, 340, 2700, 25000];

  /* ---------- pure math & color helpers (DOM-free) ---------- */
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function easeOut(t) { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t) * (1 - t); }
  function easeBack(t) {
    t = clamp(t, 0, 1);
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
  function fmtNum(n) {
    if (!isFinite(n)) return '0';
    n = Math.max(0, Math.floor(n));
    if (F.fmt) return F.fmt(n);
    if (n < 1000) return '' + n;
    const u = ['K', 'M', 'B', 'T']; let i = -1;
    while (n >= 1000 && i < u.length - 1) { n /= 1000; i++; }
    return (n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : n.toFixed(0)) + u[i];
  }
  function hexRGB(hex) {
    if (typeof hex !== 'string') return [180, 180, 180];
    let s = hex.trim();
    if (s[0] === '#') s = s.slice(1);
    else return [180, 180, 180];
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    const n = parseInt(s, 16);
    if (!isFinite(n)) return [180, 180, 180];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mixCol(hex, amt) {
    const rgb = hexRGB(hex);
    let r = rgb[0], g = rgb[1], b = rgb[2];
    if (amt < 0) { const k = Math.max(0, 1 + amt); r *= k; g *= k; b *= k; }
    else { const k = Math.min(1, amt); r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  }
  function rgba(hex, a) {
    const rgb = hexRGB(hex);
    return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a + ')';
  }
  function makeRng(seed) {
    if (F.rng) return F.rng(seed);
    let a = (seed >>> 0) || 1337;
    return function () {
      a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
      return a / 4294967296;
    };
  }
  function hashSeed(d) {
    let h = 2166136261;
    const str = String(d.kind || '') + '|' + String(d.attName || '') + '|' + String(d.defName || '') +
      '|' + Math.round(d.A || 0) + '|' + Math.round(d.D || 0) + '|' + (d.attWins ? 1 : 0) +
      '|' + (d.boss ? 2 : 0) + '|' + (d.tier || 0);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /* ---------- canvas shape primitives ---------- */
  function ell(c, x, y, rx, ry) {
    c.beginPath();
    c.ellipse(x, y, Math.max(0.2, rx), Math.max(0.2, ry), 0, 0, TAU);
    c.fill();
  }
  function tri(c, ax, ay, bx, by, cx, cy) {
    c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.lineTo(cx, cy); c.closePath(); c.fill();
  }
  function rrect(c, x, y, w, h, r) {
    r = Math.min(r, w * 0.5, h * 0.5);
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

  /* ---------- army parsing & apportionment ---------- */
  function safeArmy(a) {
    const types = F.TYPES || DEFAULT_TYPES;
    const out = {};
    for (let i = 0; i < types.length; i++) {
      const t = types[i];
      const src = a && Array.isArray(a[t]) ? a[t] : null;
      const arr = [0, 0, 0, 0, 0, 0, 0];
      if (src) {
        for (let j = 0; j < 7; j++) {
          const v = Number(src[j]);
          arr[j] = isFinite(v) && v > 0 ? v : 0;
        }
      }
      out[t] = arr;
    }
    return out;
  }
  function armyStats(a) {
    const types = F.TYPES || DEFAULT_TYPES;
    const tpow = F.TPOW || DEFAULT_TPOW;
    const tcol = F.TCOL || DEFAULT_TCOL;
    let totalCount = 0, totalPow = 0;
    const byType = {};
    for (let i = 0; i < types.length; i++) {
      const t = types[i], arr = a[t];
      let cnt = 0, pw = 0, maxT = -1;
      for (let j = 0; j < 7; j++) {
        const n = arr[j] || 0;
        if (n > 0) { cnt += n; pw += n * (tpow[j] || 1); maxT = j; }
      }
      totalCount += cnt;
      totalPow += pw;
      byType[t] = { count: cnt, pow: pw, maxTier: maxT, col: tcol[clamp(maxT, 0, tcol.length - 1)] };
    }
    return { totalCount, totalPow, byType };
  }
  function apportionSprites(stats, wantBoss, traits) {
    const types = F.TYPES || DEFAULT_TYPES;
    if (stats.totalCount <= 0 || stats.totalPow <= 0) return [];
    let isSwarm = false, isSky = false;
    for (let i = 0; i < traits.length; i++) {
      const s = String(traits[i] || '').toLowerCase();
      if (s.indexOf('swarm') >= 0 || s.indexOf('horde') >= 0) isSwarm = true;
      if (s.indexOf('sky') >= 0 || s.indexOf('wing') >= 0 || s.indexOf('air') >= 0) isSky = true;
    }
    let target = Math.round(10 + Math.log10(Math.max(10, stats.totalPow)) * 3.0);
    if (isSwarm) target += 4;
    if (wantBoss) target -= 3;
    target = clamp(target, 10, 28);
    if (wantBoss) target = clamp(target, 9, 24);

    // Every present type gets at least 1 sprite; remainder by raw power share
    const present = [];
    for (let i = 0; i < types.length; i++) {
      const t = types[i];
      if (stats.byType[t].pow > 0) present.push(t);
    }
    if (!present.length) return [];

    const counts = {};
    let assigned = 0;
    for (let i = 0; i < present.length; i++) {
      counts[present[i]] = 1;
      assigned++;
    }
    const rem = Math.max(0, target - assigned);
    const fracs = [];
    let added = 0;
    for (let i = 0; i < present.length; i++) {
      const t = present[i];
      const exact = (stats.byType[t].pow / stats.totalPow) * rem;
      const fl = Math.floor(exact);
      counts[t] += fl;
      added += fl;
      fracs.push({ t, r: exact - fl });
    }
    fracs.sort((a, b) => b.r - a.r);
    let left = rem - added;
    for (let i = 0; i < fracs.length && left > 0; i++) {
      counts[fracs[i].t]++;
      left--;
    }
    if (isSky && !counts.flyer && target > 10) {
      // subtle extra visual nod if skyborne trait was added without flyer power
      counts.flyer = 2;
    }

    const list = [];
    for (let i = 0; i < types.length; i++) {
      const t = types[i], n = counts[t] || 0;
      const info = stats.byType[t];
      const col = info.maxTier >= 0 ? info.col : (F.TCOL ? F.TCOL[0] : '#a4adb3');
      for (let k = 0; k < n; k++) {
        list.push({ type: t, tierCol: col, maxTier: Math.max(0, info.maxTier) });
      }
    }
    return list;
  }

  /* =========================================================================
     OFFSCREEN SPRITE CACHE (painterly anime-fantasy figures, 2x rasterized)
     ========================================================================= */
  const SPR_SCALE = 2;
  const spriteCache = {};
  let spriteCacheCount = 0;

  function makeOffscreen(w, h, fn) {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w * SPR_SCALE));
    cv.height = Math.max(1, Math.round(h * SPR_SCALE));
    const g = cv.getContext('2d');
    g.scale(SPR_SCALE, SPR_SCALE);
    fn(g, w, h);
    return { cv, w, h };
  }

  function getUnitSprite(isMonster, type, tierCol, bannerCol, frame, eyeCol) {
    const key = (isMonster ? 'm' : 's') + '_' + type + '_' + tierCol + '_' + bannerCol + '_' + frame + '_' + (eyeCol || '');
    if (spriteCache[key]) return spriteCache[key];
    if (spriteCacheCount > 180) {
      for (const k in spriteCache) delete spriteCache[k];
      spriteCacheCount = 0;
    }
    const sp = makeOffscreen(28, 28, c => {
      if (isMonster) drawMonsterSprite(c, type, tierCol, bannerCol, frame, eyeCol || '#ff7340');
      else drawSoldierSprite(c, type, tierCol, bannerCol, frame);
    });
    spriteCache[key] = sp;
    spriteCacheCount++;
    return sp;
  }

  function getBossSprite(tierCol, eyeCol, frame) {
    const key = 'BOSS_' + tierCol + '_' + (eyeCol || '') + '_' + frame;
    if (spriteCache[key]) return spriteCache[key];
    const sp = makeOffscreen(58, 58, c => {
      drawBossSprite(c, tierCol, eyeCol || '#ff4d38', frame);
    });
    spriteCache[key] = sp;
    spriteCacheCount++;
    return sp;
  }

  function drawSoldierSprite(c, type, tierCol, bannerCol, f) {
    // Anchor: center x=14, ground feet y=24, facing RIGHT (+x)
    const ox = 14, oy = 24;
    const tLight = mixCol(tierCol, 0.34);
    const tDark = mixCol(tierCol, -0.34);
    const bDark = mixCol(bannerCol, -0.26);
    c.lineCap = 'round';
    c.lineJoin = 'round';

    if (type === 'heavy') {
      // Stocky Boarguard shield-bearer: broad shoulders, horned helm, kite shield, spear
      const step = f ? 1.4 : -1.2;
      // Fluttering banner cloak behind
      c.fillStyle = bDark;
      tri(c, ox - 2, oy - 13, ox - 8.5 - (f ? 1 : 0), oy - 4.5, ox - 1.5, oy - 5);
      // Boots
      c.fillStyle = '#3a2b22';
      c.fillRect(ox - 4.2 + step * 0.5, oy - 4.5, 3.2, 4.5);
      c.fillRect(ox + 0.5 - step * 0.5, oy - 4.5, 3.2, 4.5);
      // Broad armored torso
      c.fillStyle = tierCol;
      rrect(c, ox - 5.2, oy - 14, 9.6, 10, 2.6); c.fill();
      c.fillStyle = tLight;
      c.fillRect(ox - 4.2, oy - 13.5, 4.2, 5.2);
      c.strokeStyle = INK; c.lineWidth = 1.05;
      rrect(c, ox - 5.2, oy - 14, 9.6, 10, 2.6); c.stroke();
      // Shoulder pauldron
      c.fillStyle = tDark; ell(c, ox - 3.2, oy - 12.6, 3.4, 2.3);
      // Helmeted head + little ivory tusks/horns
      c.fillStyle = '#d4d0c8';
      ell(c, ox - 0.2, oy - 16.8, 3.8, 3.5);
      c.fillStyle = '#3a2d28';
      c.fillRect(ox + 0.8, oy - 17.5, 2.6, 1.5);
      // Crest plume in banner color
      c.fillStyle = bannerCol;
      tri(c, ox - 1.5, oy - 19.6, ox - 5.5, oy - 22.6, ox + 1.8, oy - 20.2);
      // Little Boarguard tusks
      c.fillStyle = '#faf0d7';
      tri(c, ox + 2.5, oy - 15.2, ox + 4.8, oy - 17.4, ox + 3.4, oy - 14.5);
      c.strokeStyle = INK; c.lineWidth = 0.9;
      c.beginPath(); c.ellipse(ox - 0.2, oy - 16.8, 3.8, 3.5, 0, 0, TAU); c.stroke();
      // Spear / halberd thrusting forward
      const tx = f ? 2.4 : 0;
      c.strokeStyle = '#6c492a'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(ox - 5 + tx, oy - 10); c.lineTo(ox + 10.5 + tx, oy - 15.5); c.stroke();
      c.fillStyle = '#edf5ff';
      tri(c, ox + 9.2 + tx, oy - 16.5, ox + 13.2 + tx, oy - 16.8, ox + 10.4 + tx, oy - 13.4);
      // Prominent Tower/Kite Shield in front
      const sx = ox + 3.8 + (f ? 1.0 : 0);
      c.fillStyle = bannerCol;
      c.beginPath();
      c.moveTo(sx - 2.6, oy - 15.2); c.lineTo(sx + 3.4, oy - 14.4);
      c.lineTo(sx + 3.0, oy - 6.8); c.lineTo(sx + 0.2, oy - 3.6); c.lineTo(sx - 2.8, oy - 7.0);
      c.closePath(); c.fill();
      // Tier chevron & steel rim on shield
      c.fillStyle = tierCol;
      c.fillRect(sx - 1.4, oy - 12.4, 3.8, 4.2);
      c.fillStyle = '#f8efd6';
      ell(c, sx + 0.6, oy - 10.2, 1.2, 1.4);
      c.strokeStyle = '#dedad0'; c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(sx - 2.6, oy - 15.2); c.lineTo(sx + 3.4, oy - 14.4);
      c.lineTo(sx + 3.0, oy - 6.8); c.lineTo(sx + 0.2, oy - 3.6); c.lineTo(sx - 2.8, oy - 7.0);
      c.closePath(); c.stroke();
      c.strokeStyle = INK; c.lineWidth = 0.7; c.stroke();
    } else if (type === 'archer') {
      // Stagfolk longbow figure: slender cloak, antlered hood, tall drawn bow
      // Quiver on back
      c.fillStyle = '#734b2b';
      c.save(); c.translate(ox - 4.8, oy - 11.5); c.rotate(-0.35);
      c.fillRect(-1.5, -5, 3, 8.5);
      c.fillStyle = '#f4f0e0'; c.fillRect(-1.4, -7.2, 1.1, 2.5); c.fillRect(0.3, -7.0, 1.1, 2.5);
      c.restore();
      // Legs
      c.strokeStyle = '#3d2e24'; c.lineWidth = 2.0;
      c.beginPath();
      c.moveTo(ox - 1.5, oy - 6); c.lineTo(ox - 3.2, oy - 0.5);
      c.moveTo(ox + 1.2, oy - 6); c.lineTo(ox + 2.8, oy - 0.5);
      c.stroke();
      // Slender hooded cloak + tier tunic
      c.fillStyle = tierCol;
      rrect(c, ox - 3.5, oy - 14.2, 6.8, 9.2, 2.2); c.fill();
      c.fillStyle = bannerCol;
      tri(c, ox - 3.8, oy - 14, ox - 6.8, oy - 5.5, ox - 0.5, oy - 6.2);
      c.strokeStyle = INK; c.lineWidth = 0.9;
      rrect(c, ox - 3.5, oy - 14.2, 6.8, 9.2, 2.2); c.stroke();
      // Head & hood
      c.fillStyle = '#f5dec0'; ell(c, ox + 0.5, oy - 16.8, 2.8, 2.9);
      c.fillStyle = bannerCol;
      c.beginPath(); c.arc(ox - 0.2, oy - 17.2, 3.2, Math.PI * 0.75, Math.PI * 1.95); c.closePath(); c.fill();
      // Little Stagfolk antlers!
      c.strokeStyle = '#d9b57e'; c.lineWidth = 1.15;
      c.beginPath();
      c.moveTo(ox - 1, oy - 19.6); c.lineTo(ox - 2.6, oy - 23.2); c.moveTo(ox - 1.8, oy - 21.4); c.lineTo(ox - 4.2, oy - 22.0);
      c.moveTo(ox + 1.4, oy - 19.6); c.lineTo(ox + 3.0, oy - 23.2); c.moveTo(ox + 2.2, oy - 21.4); c.lineTo(ox + 4.4, oy - 22.0);
      c.stroke();
      // Tall curved longbow held out right
      const pull = f ? 2.6 : 0.8;
      c.strokeStyle = '#9a6536'; c.lineWidth = 1.7;
      c.beginPath();
      c.moveTo(ox + 4.8, oy - 20.8);
      c.quadraticCurveTo(ox + 10.2, oy - 13.5, ox + 5.2, oy - 6.2);
      c.stroke();
      // Taut bowstring
      c.strokeStyle = '#f4ebd4'; c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(ox + 4.8, oy - 20.8);
      c.lineTo(ox + 3.6 - pull, oy - 13.6);
      c.lineTo(ox + 5.2, oy - 6.2);
      c.stroke();
      // Nocked arrow
      c.strokeStyle = '#fff5dc'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(ox + 3.4 - pull, oy - 13.6); c.lineTo(ox + 11.4, oy - 14.5); c.stroke();
      c.fillStyle = '#e8f4ff';
      tri(c, ox + 10.6, oy - 15.6, ox + 13.2, oy - 14.7, ox + 10.8, oy - 13.2);
    } else if (type === 'swift') {
      // Foxblades agile duelist: forward dash lean, streaming scarf, twin curved blades
      const lean = f ? 1.8 : 0.6;
      // Streaming banner scarf
      c.fillStyle = bannerCol;
      c.beginPath();
      c.moveTo(ox - 1, oy - 13.5);
      c.quadraticCurveTo(ox - 7.5, oy - 15.5 + (f ? 1.8 : -1), ox - 12.2, oy - 11.2 + (f ? -1 : 1.5));
      c.quadraticCurveTo(ox - 7.5, oy - 10.2, ox - 2, oy - 11.0);
      c.closePath(); c.fill();
      // Dashing legs
      c.strokeStyle = '#332622'; c.lineWidth = 2.0;
      c.beginPath();
      c.moveTo(ox - 1, oy - 6.8); c.lineTo(ox - 6.2 + (f ? 2 : 0), oy - 0.8);
      c.moveTo(ox + 1.5, oy - 6.8); c.lineTo(ox + 5.8 - (f ? 1 : 0), oy - 0.8);
      c.stroke();
      // Lean armored torso
      c.save(); c.translate(ox + lean, oy - 10.5); c.rotate(0.24);
      c.fillStyle = tierCol;
      rrect(c, -3.5, -4.5, 7.2, 8.2, 2); c.fill();
      c.fillStyle = tLight; c.fillRect(-2.5, -4, 3.2, 4.5);
      c.strokeStyle = INK; c.lineWidth = 0.9; rrect(c, -3.5, -4.5, 7.2, 8.2, 2); c.stroke();
      c.restore();
      // Head with pointed fox ears
      const hx = ox + 2.2 + lean, hy = oy - 16.4;
      c.fillStyle = tDark;
      tri(c, hx - 2.6, hy - 1.5, hx - 4.4, hy - 6.2, hx - 0.2, hy - 2.6);
      tri(c, hx + 0.4, hy - 2.2, hx + 2.4, hy - 6.4, hx + 2.8, hy - 1.6);
      c.fillStyle = '#f6dfc2'; ell(c, hx, hy, 2.9, 2.8);
      c.fillStyle = tierCol;
      c.beginPath(); c.arc(hx, hy - 0.4, 3.0, Math.PI, TAU); c.fill();
      c.strokeStyle = INK; c.lineWidth = 0.85; c.beginPath(); c.arc(hx, hy, 2.9, 0, TAU); c.stroke();
      // Twin gleaming curved blades
      c.strokeStyle = '#eaf6ff'; c.lineWidth = 1.6;
      c.beginPath();
      if (f) {
        // Forward twin scissor slash
        c.moveTo(ox + 3, oy - 12); c.quadraticCurveTo(ox + 9.5, oy - 16.5, ox + 13.0, oy - 13.2);
        c.moveTo(ox + 3, oy - 9.5); c.quadraticCurveTo(ox + 9.5, oy - 8.5, ox + 12.6, oy - 5.5);
      } else {
        // Ready dual stance
        c.moveTo(ox + 3, oy - 11.5); c.quadraticCurveTo(ox + 8.5, oy - 15.5, ox + 11.2, oy - 18.2);
        c.moveTo(ox - 1, oy - 10); c.quadraticCurveTo(ox - 6.5, oy - 7.5, ox - 9.5, oy - 5.2);
      }
      c.stroke();
      // Blade sheen accent
      c.strokeStyle = tLight; c.lineWidth = 0.7; c.stroke();
    } else {
      // Owlkin Flyer: broad feathered wings, diving talons/spear (centered higher)
      const cy = 14;
      const wingUp = f === 0;
      // Back wing
      c.fillStyle = tDark;
      c.beginPath();
      c.moveTo(ox - 1, cy - 1);
      if (wingUp) {
        c.quadraticCurveTo(ox - 8, cy - 11, ox - 12.5, cy - 9.5);
        c.quadraticCurveTo(ox - 9.5, cy - 3.5, ox - 2, cy + 1.5);
      } else {
        c.quadraticCurveTo(ox - 8.5, cy + 4, ox - 12, cy + 8);
        c.quadraticCurveTo(ox - 6, cy + 5.5, ox - 1.5, cy + 1);
      }
      c.closePath(); c.fill();
      c.strokeStyle = INK; c.lineWidth = 0.85; c.stroke();
      // Sleek diving body
      c.fillStyle = bannerCol;
      ell(c, ox + 0.8, cy + 0.8, 4.6, 3.2);
      c.fillStyle = '#f5ead6';
      ell(c, ox + 2.2, cy + 1.6, 2.8, 1.8);
      // Owl masked head
      c.fillStyle = tierCol; ell(c, ox + 4.8, cy - 2.4, 3.1, 2.9);
      c.fillStyle = '#fff3c4'; ell(c, ox + 6.0, cy - 2.6, 1.2, 1.2);
      c.fillStyle = '#f2b830'; tri(c, ox + 7.4, cy - 2.8, ox + 9.6, cy - 1.8, ox + 7.2, cy - 1.2);
      c.strokeStyle = INK; c.lineWidth = 0.85;
      c.beginPath(); c.ellipse(ox + 4.8, cy - 2.4, 3.1, 2.9, 0, 0, TAU); c.stroke();
      // Front dramatic feathered wing
      c.fillStyle = tierCol;
      c.beginPath();
      c.moveTo(ox + 1.5, cy - 0.5);
      if (wingUp) {
        c.quadraticCurveTo(ox - 4.5, cy - 12.8, ox - 10.5, cy - 11.5);
        c.lineTo(ox - 8.2, cy - 6.8); c.lineTo(ox - 9.4, cy - 5.2);
        c.quadraticCurveTo(ox - 4.5, cy - 2.5, ox + 0.5, cy + 1.5);
      } else {
        c.quadraticCurveTo(ox - 3.5, cy + 7.5, ox - 9.5, cy + 10.5);
        c.lineTo(ox - 6.5, cy + 5.5); c.lineTo(ox - 7.8, cy + 4.2);
        c.quadraticCurveTo(ox - 3, cy + 2.5, ox + 1.5, cy + 0.5);
      }
      c.closePath(); c.fill();
      c.fillStyle = tLight;
      tri(c, ox + 0.5, cy - 0.5, ox - 6.5, wingUp ? cy - 9.5 : cy + 7.5, ox - 3.5, wingUp ? cy - 5.5 : cy + 3.5);
      c.strokeStyle = INK; c.lineWidth = 0.9; c.stroke();
      // Hunting lance / talons
      c.strokeStyle = '#e8f3ff'; c.lineWidth = 1.3;
      c.beginPath(); c.moveTo(ox + 2, cy + 2.5); c.lineTo(ox + 11.8, cy + 5.6); c.stroke();
    }
  }

  function drawMonsterSprite(c, type, tierCol, bannerCol, f, eyeCol) {
    // Dark monstrous silhouettes with tier-colored spines/runes and glowing eyes!
    const ox = 14, oy = 24;
    const bodyD = '#1d1926', bodyM = '#30293d', bodyL = '#463c57';
    const tGlow = mixCol(tierCol, 0.35);
    c.lineCap = 'round';
    c.lineJoin = 'round';

    if (type === 'heavy') {
      // Hulking ogre/troll brute with spiky back & heavy club
      const step = f ? 1.4 : -1.0;
      // Thick stumpy legs
      c.fillStyle = bodyD;
      c.fillRect(ox - 5.5 + step * 0.4, oy - 5.2, 4.0, 5.2);
      c.fillRect(ox + 0.8 - step * 0.4, oy - 5.2, 4.0, 5.2);
      // Massive hunched body
      c.fillStyle = bodyM;
      ell(c, ox - 0.5, oy - 11.2, 7.2, 6.8);
      c.fillStyle = bodyD;
      ell(c, ox - 2.2, oy - 9.5, 5.0, 4.8);
      // Jagged dorsal spines in tier color
      c.fillStyle = tierCol;
      tri(c, ox - 6.2, oy - 13, ox - 9.5, oy - 17.5, ox - 3.8, oy - 15.8);
      tri(c, ox - 3.5, oy - 16.2, ox - 5.4, oy - 21.2, ox - 0.6, oy - 17.6);
      // Horned brutal head
      c.fillStyle = bodyL; ell(c, ox + 3.4, oy - 16.0, 4.0, 3.6);
      c.fillStyle = '#d9ccb4';
      tri(c, ox + 2.0, oy - 18.8, ox + 0.2, oy - 23.0, ox + 4.2, oy - 19.0);
      tri(c, ox + 5.2, oy - 18.2, ox + 7.6, oy - 21.8, ox + 6.4, oy - 17.2);
      // Outline
      c.strokeStyle = '#110d16'; c.lineWidth = 1.05;
      c.beginPath(); c.ellipse(ox - 0.5, oy - 11.2, 7.2, 6.8, 0, 0, TAU); c.stroke();
      // Glowing fierce eye
      c.fillStyle = rgba(eyeCol, 0.45); ell(c, ox + 5.4, oy - 16.2, 2.4, 2.0);
      c.fillStyle = eyeCol; ell(c, ox + 5.5, oy - 16.2, 1.2, 1.0);
      c.fillStyle = '#fff5d0'; ell(c, ox + 5.7, oy - 16.3, 0.5, 0.5);
      // Heavy spiked club swinging
      c.save(); c.translate(ox + 4.5, oy - 10); c.rotate(f ? 0.58 : -0.45);
      c.fillStyle = '#4e3529';
      c.beginPath(); c.moveTo(0, -1); c.lineTo(8.5, -3.2); c.lineTo(9.2, 2.8); c.lineTo(0, 1.4); c.closePath(); c.fill();
      c.fillStyle = tGlow;
      tri(c, 6.2, -2.5, 8.0, -5.2, 8.6, -2.2);
      tri(c, 6.5, 2.0, 8.4, 4.6, 8.8, 1.8);
      c.strokeStyle = '#110d16'; c.lineWidth = 0.85; c.strokeRect(0, -1.5, 8.5, 3.5);
      c.restore();
    } else if (type === 'archer') {
      // Spiky hex-slinger / bone-archer with glowing arcane staff/bow
      c.fillStyle = bodyD;
      tri(c, ox - 4.8, oy, ox - 0.8, oy - 15.5, ox + 4.4, oy);
      c.fillStyle = bodyM;
      tri(c, ox - 3.6, oy - 2, ox, oy - 15, ox + 3.6, oy - 2);
      // Jagged mantle trim in tier color
      c.fillStyle = tierCol;
      tri(c, ox - 4.5, oy - 11.5, ox - 7.8, oy - 14.5, ox - 2.0, oy - 13.8);
      tri(c, ox + 1.8, oy - 11.5, ox + 5.4, oy - 14.2, ox + 1.2, oy - 13.8);
      // Pointed hood / horned skull head
      c.fillStyle = bodyD;
      tri(c, ox - 3.5, oy - 14.2, ox - 1.2, oy - 22.8, ox + 3.8, oy - 14.4);
      // Glowing eyes inside dark hood
      c.fillStyle = rgba(eyeCol, 0.45); ell(c, ox + 1.2, oy - 16.8, 2.4, 1.8);
      c.fillStyle = eyeCol; ell(c, ox + 0.6, oy - 16.8, 0.9, 0.9); ell(c, ox + 2.4, oy - 16.8, 0.9, 0.9);
      // Gnarled hex staff + pulsing arcane orb
      const ox2 = ox + 7.2 + (f ? 1.4 : 0), oy2 = oy - 15.5;
      c.strokeStyle = '#4c3834'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(ox + 4.2, oy - 1); c.quadraticCurveTo(ox + 6.5, oy - 8, ox2, oy2); c.stroke();
      c.fillStyle = rgba(tierCol, 0.45); ell(c, ox2, oy2 - 1.2, f ? 4.4 : 3.2, f ? 4.4 : 3.2);
      c.fillStyle = tGlow; ell(c, ox2, oy2 - 1.2, 2.0, 2.0);
      c.fillStyle = '#ffffff'; ell(c, ox2, oy2 - 1.2, 0.9, 0.9);
    } else if (type === 'swift') {
      // Feral shadow-wolf / stalker beast: low lunging stance, jagged mane, glowing eyes
      const lunge = f ? 1.5 : 0;
      // Tail
      c.strokeStyle = bodyM; c.lineWidth = 2.0;
      c.beginPath(); c.moveTo(ox - 5, oy - 7.5); c.quadraticCurveTo(ox - 10.5, oy - 11, ox - 12, oy - 7.5); c.stroke();
      // Legs
      c.strokeStyle = bodyD; c.lineWidth = 2.1;
      c.beginPath();
      c.moveTo(ox - 4.5, oy - 6.5); c.lineTo(ox - 7.5 + (f ? 2.5 : 0), oy - 0.8);
      c.moveTo(ox + 3.2, oy - 6.5); c.lineTo(ox + 7.4 - (f ? 1.5 : 0), oy - 0.8);
      c.stroke();
      // Sleek crouched beast torso
      c.fillStyle = bodyM; ell(c, ox - 0.2 + lunge, oy - 8.2, 6.8, 3.8);
      // Jagged dorsal tier fur spikes
      c.fillStyle = tierCol;
      tri(c, ox - 5.2 + lunge, oy - 10.4, ox - 7.2 + lunge, oy - 14.5, ox - 2.4 + lunge, oy - 11.2);
      tri(c, ox - 2.0 + lunge, oy - 11.2, ox - 3.2 + lunge, oy - 15.6, ox + 1.0 + lunge, oy - 11.5);
      // Wolf head & snapping jaws
      const hx = ox + 6.4 + lunge, hy = oy - 11.0;
      c.fillStyle = bodyD;
      tri(c, hx - 2.8, hy - 1.8, hx - 4.0, hy - 6.2, hx - 0.5, hy - 2.6);
      ell(c, hx, hy, 3.6, 2.8);
      tri(c, hx + 1.5, hy - 1.6, hx + 6.0, hy - 0.4, hx + 1.5, hy + 1.6);
      // Bared fangs
      c.fillStyle = '#fff4dc';
      tri(c, hx + 3.4, hy + 0.5, hx + 4.4, hy + 2.4, hx + 4.8, hy + 0.4);
      // Glowing predator eye
      c.fillStyle = rgba(eyeCol, 0.5); ell(c, hx + 1.2, hy - 0.8, 2.0, 1.6);
      c.fillStyle = eyeCol; ell(c, hx + 1.3, hy - 0.8, 1.0, 0.9);
    } else {
      // Monster Flyer: menacing bat-winged wyvern / cinder drake (reads clearly on dark or light skies)
      const cy = 14;
      const up = f === 0;
      const wingBack = '#282036', wingFront = '#3d3152';
      // Back wing
      c.fillStyle = wingBack;
      c.beginPath();
      c.moveTo(ox, cy - 0.5);
      if (up) {
        c.lineTo(ox - 7.5, cy - 11.8); c.lineTo(ox - 12.0, cy - 7.8);
        c.lineTo(ox - 8.6, cy - 4.0); c.lineTo(ox - 10.2, cy - 1.4); c.lineTo(ox - 2.2, cy + 1.2);
      } else {
        c.lineTo(ox - 7.2, cy + 9.2); c.lineTo(ox - 11.4, cy + 5.8);
        c.lineTo(ox - 7.2, cy + 2.8); c.lineTo(ox - 2.0, cy + 1.0);
      }
      c.closePath(); c.fill();
      c.strokeStyle = '#120d1a'; c.lineWidth = 0.8; c.stroke();
      // Barbed tail
      c.strokeStyle = wingFront; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(ox - 2, cy + 2); c.quadraticCurveTo(ox - 7.5, cy + 5.5, ox - 11, cy + 3.2); c.stroke();
      c.fillStyle = tierCol; tri(c, ox - 10.0, cy + 3.2, ox - 13.0, cy + 2.0, ox - 11.4, cy + 5.2);
      // Serpentine drake body & horned snout
      c.fillStyle = wingFront; ell(c, ox + 1.5, cy + 0.5, 5.0, 3.0);
      c.fillStyle = tierCol; ell(c, ox + 2.0, cy + 1.8, 3.2, 1.3);
      c.fillStyle = '#2d233d'; ell(c, ox + 6.2, cy - 1.8, 3.3, 2.6);
      tri(c, ox + 6.8, cy - 3.2, ox + 11.0, cy - 1.6, ox + 6.8, cy - 0.2);
      // Ivory-tipped horns
      c.fillStyle = '#f0e2c6';
      tri(c, ox + 4.4, cy - 3.6, ox + 2.0, cy - 8.2, ox + 6.2, cy - 3.8);
      // Front leathery wing with tier-colored leading bone & dark outline
      c.fillStyle = wingFront;
      c.beginPath();
      c.moveTo(ox + 1.5, cy - 0.5);
      if (up) {
        c.lineTo(ox - 3.8, cy - 12.2); c.lineTo(ox - 9.6, cy - 8.8);
        c.lineTo(ox - 6.6, cy - 4.6); c.lineTo(ox - 8.0, cy - 2.2); c.lineTo(ox, cy + 1.2);
      } else {
        c.lineTo(ox - 3.2, cy + 10.4); c.lineTo(ox - 8.8, cy + 7.2);
        c.lineTo(ox - 5.2, cy + 3.4); c.lineTo(ox + 0.5, cy + 0.8);
      }
      c.closePath(); c.fill();
      c.strokeStyle = '#120d1a'; c.lineWidth = 0.85; c.stroke();
      // Leading wing-bone accent in tier color
      c.strokeStyle = tierCol; c.lineWidth = 1.25;
      c.beginPath();
      c.moveTo(ox + 1.5, cy - 0.5);
      c.lineTo(ox - 3.6, up ? cy - 11.4 : cy + 9.6);
      c.lineTo(ox - 8.8, up ? cy - 8.4 : cy + 6.8);
      c.stroke();
      // Glowing predator eye
      c.fillStyle = rgba(eyeCol, 0.55); ell(c, ox + 7.2, cy - 2.0, 2.2, 1.8);
      c.fillStyle = eyeCol; ell(c, ox + 7.3, cy - 2.0, 1.1, 1.0);
      c.fillStyle = '#fff8d8'; ell(c, ox + 7.4, cy - 2.0, 0.45, 0.45);
    }
  }

  function drawBossSprite(c, tierCol, eyeCol, f) {
    // Huge towering Dread-Titan / Abyssal Behemoth (58x58 logical, feet y=52, center x=29, facing RIGHT)
    const ox = 29, oy = 52;
    const slam = f === 1;
    const tGlow = mixCol(tierCol, 0.4);
    c.lineCap = 'round';
    c.lineJoin = 'round';

    // Tattered dark shadow mantle
    c.fillStyle = '#140f1d';
    c.beginPath();
    c.moveTo(ox - 8, oy - 34);
    c.lineTo(ox - 24, oy - 10 + (slam ? 3 : -2));
    c.lineTo(ox - 16, oy - 4);
    c.lineTo(ox - 9, oy - 9);
    c.lineTo(ox - 2, oy - 4);
    c.lineTo(ox + 2, oy - 24);
    c.closePath(); c.fill();

    // Massive armored legs
    c.fillStyle = '#1e1828';
    c.fillRect(ox - 11, oy - 13, 8.5, 13);
    c.fillRect(ox + 2.5, oy - 13, 8.5, 13);
    c.fillStyle = tierCol;
    c.fillRect(ox - 10, oy - 10, 6.5, 2.4);
    c.fillRect(ox + 3.5, oy - 10, 6.5, 2.4);

    // Towering spiked torso
    c.fillStyle = '#251d33';
    c.beginPath();
    c.moveTo(ox - 13, oy - 12);
    c.lineTo(ox - 16, oy - 32);
    c.lineTo(ox - 6, oy - 40);
    c.lineTo(ox + 10, oy - 38);
    c.lineTo(ox + 14, oy - 24);
    c.lineTo(ox + 9, oy - 12);
    c.closePath(); c.fill();
    c.strokeStyle = '#0e0a14'; c.lineWidth = 1.6; c.stroke();

    // Huge jagged shoulder pauldrons + spikes
    c.fillStyle = '#332847';
    ell(c, ox - 12, oy - 32, 7.5, 6.0);
    ell(c, ox + 10, oy - 32, 6.8, 5.5);
    c.fillStyle = tierCol;
    tri(c, ox - 15, oy - 35, ox - 22, oy - 45, ox - 9, oy - 38);
    tri(c, ox - 11, oy - 38, ox - 14, oy - 49, ox - 5, oy - 39);
    tri(c, ox + 8, oy - 36, ox + 16, oy - 46, ox + 13, oy - 34);

    // Blazing core crack on chest
    c.fillStyle = rgba(eyeCol, 0.35); ell(c, ox + 1, oy - 25, 7.5, 7.5);
    c.fillStyle = eyeCol;
    tri(c, ox + 1, oy - 31, ox + 5.5, oy - 25, ox + 1, oy - 19);
    tri(c, ox + 1, oy - 31, ox - 3.5, oy - 25, ox + 1, oy - 19);
    c.fillStyle = '#fff4c8'; ell(c, ox + 1, oy - 25, 2.2, 2.8);

    // Horned Dread-Crown head
    c.fillStyle = '#1b1526';
    ell(c, ox + 3, oy - 41, 6.8, 6.2);
    // Colossal curved horns
    c.fillStyle = '#e8dcc4';
    c.beginPath();
    c.moveTo(ox - 1, oy - 45); c.quadraticCurveTo(ox - 10, oy - 52, ox - 7, oy - 56);
    c.quadraticCurveTo(ox - 2, oy - 50, ox + 2, oy - 46); c.closePath(); c.fill();
    c.beginPath();
    c.moveTo(ox + 6, oy - 45); c.quadraticCurveTo(ox + 15, oy - 52, ox + 13, oy - 56);
    c.quadraticCurveTo(ox + 9, oy - 49, ox + 5, oy - 45); c.closePath(); c.fill();
    // Blazing eyes
    c.fillStyle = rgba(eyeCol, 0.55); ell(c, ox + 5.5, oy - 41, 4.5, 2.8);
    c.fillStyle = eyeCol; ell(c, ox + 4.0, oy - 41, 1.7, 1.3); ell(c, ox + 7.6, oy - 41, 1.7, 1.3);
    c.fillStyle = '#fffbe0'; ell(c, ox + 4.2, oy - 41, 0.7, 0.7); ell(c, ox + 7.8, oy - 41, 0.7, 0.7);

    // Colossal jagged cleaver / maul arm
    c.save();
    c.translate(ox + 11, oy - 28);
    c.rotate(slam ? 0.85 : -0.62);
    c.fillStyle = '#332847'; c.fillRect(-2, -3, 10, 6);
    c.fillStyle = '#4a3f5c';
    c.beginPath();
    c.moveTo(6, -2.5); c.lineTo(22, -7.5); c.lineTo(25, -1); c.lineTo(20, 6.5); c.lineTo(6, 3);
    c.closePath(); c.fill();
    c.strokeStyle = tGlow; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(22, -7.5); c.lineTo(25, -1); c.lineTo(20, 6.5); c.stroke();
    c.strokeStyle = '#0e0a14'; c.lineWidth = 1.1; c.stroke();
    c.restore();
  }

  /* =========================================================================
     BACKDROP PRERENDER (offscreen canvas per battle instance for 60fps mobile)
     ========================================================================= */
  function buildBackdrop(w, h, cfg, rnd) {
    const pad = 24;
    const bw = w + pad * 2;
    const dpr = cfg.dpr;
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(bw * dpr));
    cv.height = Math.max(1, Math.round(h * dpr));
    const c = cv.getContext('2d');
    c.scale(dpr, dpr);
    c.translate(pad, 0);

    const kind = cfg.kind;
    const horizon = h * 0.45;
    const lairType = cfg.lairType || 'heavy';

    // Palette per battle kind
    let skyTop, skyMid, skyHor, mtnFar, mtnNear, gTop, gMid, gBot, roadCol, sunCol;
    if (kind === 'siege') {
      // Stormy ominous siege twilight
      skyTop = '#18142b'; skyMid = '#4c243c'; skyHor = '#c95c3c';
      mtnFar = '#2d1c36'; mtnNear = '#2b2434';
      gTop = '#444a38'; gMid = '#363b2e'; gBot = '#252922';
      roadCol = 'rgba(84,68,54,0.52)'; sunCol = 'rgba(255,115,65,0.45)';
    } else if (kind === 'lair') {
      if (lairType === 'archer') {
        skyTop = '#162833'; skyMid = '#2c5459'; skyHor = '#82b08e';
        mtnFar = '#223e42'; mtnNear = '#234a39';
        gTop = '#3e6e44'; gMid = '#2f5737'; gBot = '#213f29';
        roadCol = 'rgba(98,84,62,0.45)'; sunCol = 'rgba(180,245,195,0.38)';
      } else if (lairType === 'swift') {
        skyTop = '#171d3a'; skyMid = '#3d3666'; skyHor = '#b07b8a';
        mtnFar = '#2b2a50'; mtnNear = '#30344c';
        gTop = '#526052'; gMid = '#3e4b44'; gBot = '#2a3634';
        roadCol = 'rgba(104,92,86,0.45)'; sunCol = 'rgba(255,220,200,0.42)';
      } else if (lairType === 'flyer') {
        skyTop = '#26345c'; skyMid = '#7a4d68'; skyHor = '#e59a62';
        mtnFar = '#483b5c'; mtnNear = '#454354';
        gTop = '#6c7a56'; gMid = '#546144'; gBot = '#3d4734';
        roadCol = 'rgba(130,114,90,0.45)'; sunCol = 'rgba(255,215,140,0.5)';
      } else {
        // heavy den: warm dusky canyon
        skyTop = '#24223a'; skyMid = '#6b454c'; skyHor = '#df945c';
        mtnFar = '#443242'; mtnNear = '#4a3d3c';
        gTop = '#6f6c4a'; gMid = '#59553c'; gBot = '#3e3b2c';
        roadCol = 'rgba(128,100,72,0.5)'; sunCol = 'rgba(255,188,110,0.48)';
      }
    } else if (kind === 'node') {
      // Sunlit anime meadow afternoon
      skyTop = '#347ad1'; skyMid = '#77bef2'; skyHor = '#e4f4e4';
      mtnFar = '#658db8'; mtnNear = '#4d8e52';
      gTop = '#6db655'; gMid = '#589c46'; gBot = '#3f7637';
      roadCol = 'rgba(196,166,116,0.52)'; sunCol = 'rgba(255,248,200,0.65)';
    } else if (kind === 'defend') {
      // Golden hour clash at Fusehold
      skyTop = '#2a4a82'; skyMid = '#7a7fa6'; skyHor = '#f2b878';
      mtnFar = '#4b5c80'; mtnNear = '#456a4e';
      gTop = '#63944c'; gMid = '#4f7d3e'; gBot = '#395e31';
      roadCol = 'rgba(182,148,104,0.50)'; sunCol = 'rgba(255,220,140,0.55)';
    } else {
      // 'hold': crisp late afternoon battle sky
      skyTop = '#2e64b8'; skyMid = '#6ea8dc'; skyHor = '#f0dec0';
      mtnFar = '#5b7aa3'; mtnNear = '#4c804e';
      gTop = '#68a650'; gMid = '#548c42'; gBot = '#3c6a34';
      roadCol = 'rgba(186,156,110,0.52)'; sunCol = 'rgba(255,240,185,0.55)';
    }

    // 1. Sky gradient
    const sg = c.createLinearGradient(0, 0, 0, horizon + 12);
    sg.addColorStop(0, skyTop); sg.addColorStop(0.58, skyMid); sg.addColorStop(1, skyHor);
    c.fillStyle = sg; c.fillRect(-pad, 0, bw, horizon + 14);

    // Sun / moon glow
    const sunX = kind === 'siege' ? w * 0.28 : w * 0.36;
    const sunY = horizon - 18;
    const rg = c.createRadialGradient(sunX, sunY, 3, sunX, sunY, 48);
    rg.addColorStop(0, sunCol);
    rg.addColorStop(1, 'rgba(255,220,160,0)');
    c.fillStyle = rg; ell(c, sunX, sunY, 48, 36);

    // 2. Far misty mountains
    c.fillStyle = mtnFar;
    c.beginPath(); c.moveTo(-pad, horizon + 8);
    const pts = [-0.08, 0.08, 0.22, 0.37, 0.52, 0.67, 0.82, 0.96, 1.08];
    const hs = [12, 28, 16, 36, 18, 32, 20, 30, 14];
    for (let i = 0; i < pts.length; i++) {
      c.lineTo(pts[i] * w, horizon - hs[i] * (0.85 + rnd() * 0.3));
    }
    c.lineTo(w + pad, horizon + 10); c.closePath(); c.fill();

    // 3. Midground rolling hills
    c.fillStyle = mtnNear;
    c.beginPath(); c.moveTo(-pad, horizon + 12);
    c.quadraticCurveTo(w * 0.18, horizon - 14, w * 0.44, horizon + 2);
    c.quadraticCurveTo(w * 0.72, horizon - 16, w + pad, horizon + 4);
    c.lineTo(w + pad, h); c.lineTo(-pad, h); c.closePath(); c.fill();

    // Atmospheric mist band at horizon
    const mist = c.createLinearGradient(0, horizon - 8, 0, horizon + 18);
    mist.addColorStop(0, 'rgba(255,255,255,0)');
    mist.addColorStop(0.5, kind === 'siege' ? 'rgba(220,100,65,0.18)' : 'rgba(240,248,244,0.28)');
    mist.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = mist; c.fillRect(-pad, horizon - 8, bw, 26);

    // 4. Foreground ground plane
    const gg = c.createLinearGradient(0, horizon, 0, h);
    gg.addColorStop(0, gTop); gg.addColorStop(0.55, gMid); gg.addColorStop(1, gBot);
    c.fillStyle = gg;
    c.beginPath();
    c.moveTo(-pad, horizon + 6);
    c.quadraticCurveTo(w * 0.5, horizon - 3, w + pad, horizon + 6);
    c.lineTo(w + pad, h); c.lineTo(-pad, h); c.closePath(); c.fill();

    // Worn battle track / dusty clash road
    const roadY = h * 0.72;
    const roadGrad = c.createLinearGradient(0, roadY - 22, 0, roadY + 28);
    roadGrad.addColorStop(0, 'rgba(0,0,0,0)');
    roadGrad.addColorStop(0.35, roadCol);
    roadGrad.addColorStop(0.75, roadCol);
    roadGrad.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = roadGrad;
    c.fillRect(-pad, roadY - 22, bw, 50);

    // Painterly grass tufts & pebbles
    for (let i = 0; i < 34; i++) {
      const gx = -10 + rnd() * (w + 20);
      const gy = horizon + 10 + rnd() * (h - horizon - 14);
      if (rnd() < 0.65) {
        c.strokeStyle = kind === 'siege' ? 'rgba(30,34,26,0.45)' : 'rgba(36,78,34,0.42)';
        c.lineWidth = 1.1;
        c.beginPath();
        c.moveTo(gx, gy); c.lineTo(gx - 2.2, gy - 4.2);
        c.moveTo(gx, gy); c.lineTo(gx + 0.5, gy - 5.0);
        c.moveTo(gx, gy); c.lineTo(gx + 2.6, gy - 3.6);
        c.stroke();
      } else {
        c.fillStyle = 'rgba(20,22,26,0.22)';
        ell(c, gx, gy, 2.2 + rnd() * 2, 1.1);
      }
    }

    // Framing pine trees on far left edge
    drawPine(c, 8, horizon + 12, 12, kind === 'siege');
    drawPine(c, 22, horizon + 8, 9, kind === 'siege');
    if (kind === 'node' || kind === 'hold') {
      drawPine(c, w - 10, horizon + 9, 10, false);
    }

    // 5. Right-side landmark (Wall + Towers OR Lair Cavern OR Resource Camp)
    if (kind === 'hold' || kind === 'siege' || kind === 'defend') {
      drawFortressWall(c, w, h, horizon, cfg);
    } else if (kind === 'lair') {
      drawLairBackdrop(c, w, h, horizon, cfg);
    } else {
      drawNodeCamp(c, w, h, horizon, cfg);
    }

    return { cv, pad, w, h };
  }

  function drawPine(c, x, y, s, dark) {
    c.fillStyle = dark ? '#2d2320' : '#4a3525';
    c.fillRect(x - s * 0.14, y - s * 0.25, s * 0.28, s * 0.35);
    c.fillStyle = dark ? '#1f2d28' : '#2a5a38';
    tri(c, x - s * 0.65, y - s * 0.2, x, y - s * 1.15, x + s * 0.65, y - s * 0.2);
    c.fillStyle = dark ? '#2a3c34' : '#3a7a46';
    tri(c, x - s * 0.52, y - s * 0.62, x, y - s * 1.55, x + s * 0.52, y - s * 0.62);
  }

  function drawFortressWall(c, w, h, horizon, cfg) {
    const D = cfg.D || 0;
    const tier = D >= 1800 ? 2 : D >= 160 ? 1 : 0; // 0=wooden palisade, 1=reinforced stone-timber, 2=grand stone castle
    const col = cfg.defCol || '#f2c14e';
    const colDark = mixCol(col, -0.30);
    const isPlayerHold = cfg.kind === 'siege' || cfg.kind === 'defend';
    const wx = w * 0.77; // main wall line
    const topY = horizon - 2;
    const botY = h - 4;

    // Distant keep silhouette behind wall
    const kx = w * 0.91, ky = horizon + 20;
    const stoneL = tier === 2 ? '#e8e0d0' : tier === 1 ? '#ccc3b2' : '#9c7148';
    const stoneD = tier === 2 ? '#b5ad9c' : tier === 1 ? '#99907f' : '#765130';

    // Keep hall behind the wall
    if (tier >= 1) {
      const kh = tier === 2 ? 26 : 22;
      c.fillStyle = stoneL; c.fillRect(kx - 14, ky - kh, 28, kh + 14);
      c.fillStyle = stoneD; c.fillRect(kx, ky - kh, 14, kh + 14);
      c.strokeStyle = INK_SOFT; c.lineWidth = 0.9; c.strokeRect(kx - 14, ky - kh, 28, kh + 14);
      // Spire roof
      c.fillStyle = col; tri(c, kx - 17, ky - kh, kx, ky - kh - 15, kx + 17, ky - kh);
      c.fillStyle = colDark; tri(c, kx, ky - kh - 15, kx + 17, ky - kh, kx + 2, ky - kh);
      c.strokeStyle = INK_SOFT; c.lineWidth = 0.9;
      c.beginPath(); c.moveTo(kx - 17, ky - kh); c.lineTo(kx, ky - kh - 15); c.lineTo(kx + 17, ky - kh); c.closePath(); c.stroke();
      // Warm keep windows
      c.fillStyle = '#ffe388';
      c.fillRect(kx - 7, ky - kh + 6, 3.2, 4.5); c.fillRect(kx + 3.5, ky - kh + 6, 3.2, 4.5);
    } else {
      // Timber longhouse behind palisade
      c.fillStyle = '#c4a174'; c.fillRect(kx - 12, ky - 16, 24, 22);
      c.fillStyle = '#a38158'; c.fillRect(kx, ky - 16, 12, 22);
      c.fillStyle = col; tri(c, kx - 15, ky - 16, kx, ky - 27, kx + 15, ky - 16);
      c.fillStyle = colDark; tri(c, kx, ky - 27, kx + 15, ky - 16, kx + 1, ky - 16);
      c.fillStyle = '#ffe388'; c.fillRect(kx - 5, ky - 11, 3, 4);
    }

    // Iconic Fusehold crystal marker above keep for player's hold (cleanly below HUD)
    if (isPlayerHold) {
      const cy = tier === 2 ? ky - 47 : tier === 1 ? ky - 43 : ky - 34;
      c.fillStyle = 'rgba(255,224,104,0.34)'; ell(c, kx, cy, 9, 9);
      c.fillStyle = '#f2c14e';
      c.beginPath(); c.moveTo(kx, cy - 5.5); c.lineTo(kx + 3.5, cy); c.lineTo(kx, cy + 5); c.lineTo(kx - 3.5, cy); c.closePath(); c.fill();
      c.fillStyle = '#fff5bd'; tri(c, kx, cy - 5.5, kx, cy + 5, kx - 3.5, cy);
    }

    // Back Tower (near top of wall)
    drawWallTower(c, wx + 4, topY + 20, tier, col, colDark, stoneL, stoneD, 0.85);

    // Main angled curtain wall spanning topY+16 down to botY
    const wallW = tier === 2 ? 18 : tier === 1 ? 15 : 11;
    // Ground drop shadow in front of wall
    c.fillStyle = 'rgba(14,18,28,0.30)';
    c.beginPath();
    c.moveTo(wx - 7, topY + 18); c.lineTo(wx + 2, topY + 18);
    c.lineTo(wx + 12, botY); c.lineTo(wx - 12, botY); c.closePath(); c.fill();

    if (tier === 0) {
      // Wooden palisade stakes along diagonal
      const stakes = 15;
      for (let i = 0; i < stakes; i++) {
        const u = i / (stakes - 1);
        const sx = lerp(wx + 2, wx + 11, u);
        const sy = lerp(topY + 18, botY - 4, u);
        const sh = 24;
        if (u > 0.40 && u < 0.60) continue;
        c.fillStyle = i % 2 ? '#8f633b' : '#7a5230';
        c.fillRect(sx - 3, sy - sh, 6, sh);
        c.fillStyle = '#ab7b4e';
        tri(c, sx - 3, sy - sh, sx, sy - sh - 5.5, sx + 3, sy - sh);
        c.strokeStyle = INK_SOFT; c.lineWidth = 0.7;
        c.strokeRect(sx - 3, sy - sh, 6, sh);
      }
      // Wooden gate lintel
      const gx = wx + 6.5, gy = lerp(topY + 18, botY - 4, 0.50);
      c.fillStyle = '#5c3c22'; c.fillRect(gx - 5, gy - 22, 11, 22);
      c.fillStyle = '#3a2515'; c.fillRect(gx - 3, gy - 17, 7, 17);
      c.fillStyle = '#8b613a'; c.fillRect(gx - 7, gy - 25, 15, 5);
    } else {
      // Stone curtain wall with crenellations & arched gatehouse
      c.fillStyle = stoneL;
      c.beginPath();
      c.moveTo(wx - 2, topY + 2);
      c.lineTo(wx + wallW, topY + 6);
      c.lineTo(wx + wallW + 10, botY);
      c.lineTo(wx + 7, botY);
      c.closePath(); c.fill();

      // Shaded outer face facing left attackers
      c.fillStyle = stoneD;
      c.beginPath();
      c.moveTo(wx - 2, topY + 2);
      c.lineTo(wx + 5, topY + 3);
      c.lineTo(wx + 14, botY);
      c.lineTo(wx + 7, botY);
      c.closePath(); c.fill();

      // Masonry brick lines
      c.strokeStyle = 'rgba(48,40,34,0.34)'; c.lineWidth = 0.85;
      for (let k = 1; k < 8; k++) {
        const u = k / 8;
        const y1 = lerp(topY + 8, botY - 4, u);
        const x1 = lerp(wx - 1, wx + 8, u);
        c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 + wallW, y1 + 3); c.stroke();
      }
      c.strokeStyle = INK_SOFT; c.lineWidth = 0.9;
      c.beginPath(); c.moveTo(wx - 2, topY + 2); c.lineTo(wx + 7, botY); c.stroke();

      // Crenellation merlons along parapet edge
      const merlons = tier === 2 ? 9 : 7;
      for (let i = 0; i < merlons; i++) {
        const u = i / merlons;
        const mx = lerp(wx - 2, wx + 6, u);
        const my = lerp(topY + 2, botY - 12, u);
        c.fillStyle = tier === 2 ? '#f0eae0' : '#d8cfc0';
        c.fillRect(mx - 2.5, my - 3.5, 5.5, 6.5);
        c.strokeStyle = INK_SOFT; c.lineWidth = 0.75;
        c.strokeRect(mx - 2.5, my - 3.5, 5.5, 6.5);
      }
      // Arched Gatehouse at midpoint with warm torches
      const gx = wx + 3, gy = lerp(topY + 14, botY - 10, 0.52);
      c.fillStyle = '#36271d';
      c.beginPath();
      c.arc(gx + 1, gy - 6, 7, Math.PI, 0);
      c.lineTo(gx + 8, gy + 9); c.lineTo(gx - 6, gy + 9); c.closePath(); c.fill();
      c.strokeStyle = tier === 2 ? '#e5b94c' : '#6e6459'; c.lineWidth = 1.3; c.stroke();
      c.strokeStyle = 'rgba(170,178,192,0.55)'; c.lineWidth = 0.85;
      for (let bx = -3.5; bx <= 5.5; bx += 2.8) {
        c.beginPath(); c.moveTo(gx + bx, gy - 11); c.lineTo(gx + bx, gy + 8); c.stroke();
      }
      // Warm flanking wall sconces
      c.fillStyle = 'rgba(255,180,65,0.45)'; ell(c, gx - 5, gy - 8, 4.5, 4.5); ell(c, gx + 7, gy - 6, 4.5, 4.5);
      c.fillStyle = '#ffdc78'; ell(c, gx - 5, gy - 8, 1.5, 1.5); ell(c, gx + 7, gy - 6, 1.5, 1.5);
    }

    // Front Corner Tower (grounded cleanly inside viewport)
    drawWallTower(c, wx + 13, botY - 6, tier, col, colDark, stoneL, stoneD, 0.92);
  }

  function drawWallTower(c, x, y, tier, col, colDark, stoneL, stoneD, sc) {
    const tw = (tier === 2 ? 20 : tier === 1 ? 17 : 14) * sc;
    const th = (tier === 2 ? 44 : tier === 1 ? 36 : 30) * sc;
    c.fillStyle = 'rgba(14,18,28,0.28)'; ell(c, x + 2, y + 1, tw * 0.72, 4 * sc);
    c.fillStyle = stoneL; c.fillRect(x - tw / 2, y - th, tw, th);
    c.fillStyle = stoneD; c.fillRect(x, y - th, tw / 2, th);
    c.strokeStyle = INK_SOFT; c.lineWidth = 0.9; c.strokeRect(x - tw / 2, y - th, tw, th);
    // Gold trim band for Grand Castle
    if (tier === 2) {
      c.fillStyle = '#e5b94c'; c.fillRect(x - tw / 2, y - th + 3, tw, 2);
    }
    // Conical roof
    const rw = tw + 7 * sc, rh = (tier === 2 ? 18 : 13) * sc;
    c.fillStyle = col; tri(c, x - rw / 2, y - th, x, y - th - rh, x + rw / 2, y - th);
    c.fillStyle = colDark; tri(c, x, y - th - rh, x + rw / 2, y - th, x + 1, y - th);
    c.strokeStyle = INK_SOFT; c.lineWidth = 0.9;
    c.beginPath(); c.moveTo(x - rw / 2, y - th); c.lineTo(x, y - th - rh); c.lineTo(x + rw / 2, y - th); c.closePath(); c.stroke();
    // Tower slit window
    c.fillStyle = '#ffe58c'; c.fillRect(x - 1.5 * sc, y - th + 9 * sc, 3 * sc, 5.5 * sc);
  }

  function drawLairBackdrop(c, w, h, horizon, cfg) {
    const lx = w * 0.88, ly = h * 0.78;
    const tcol = (F.TCOL && F.TCOL[clamp(cfg.tier || 0, 0, 6)]) || '#ad74ec';
    const lt = cfg.lairType || 'heavy';

    // Ground shadow grounding the cliff into the meadow/earth
    c.fillStyle = 'rgba(16,14,22,0.34)';
    ell(c, lx - 8, ly + 14, 58, 16);

    // Jagged multi-layered craggy cliff silhouette (painterly anime rock facets)
    c.fillStyle = '#373038';
    c.beginPath();
    c.moveTo(w * 0.67, ly + 16);
    c.lineTo(w * 0.71, horizon + 12);
    c.lineTo(w * 0.75, horizon - 10);
    c.lineTo(w * 0.80, horizon - 4);
    c.lineTo(w * 0.85, horizon - 28);
    c.lineTo(w * 0.93, horizon - 18);
    c.lineTo(w + 18, horizon - 24);
    c.lineTo(w + 18, h + 4);
    c.lineTo(w * 0.65, h + 4);
    c.closePath(); c.fill();

    // Mid-lit sunlit rock planes
    c.fillStyle = '#5c5050';
    c.beginPath();
    c.moveTo(w * 0.67, ly + 16);
    c.lineTo(w * 0.71, horizon + 12);
    c.lineTo(w * 0.75, horizon - 10);
    c.lineTo(w * 0.80, horizon - 4);
    c.lineTo(w * 0.85, horizon - 28);
    c.lineTo(w * 0.84, horizon + 4);
    c.lineTo(w * 0.76, ly + 16);
    c.closePath(); c.fill();

    // Warm rim-highlight ridge facets
    c.fillStyle = '#7a6c68';
    tri(c, w * 0.75, horizon - 10, w * 0.85, horizon - 28, w * 0.81, horizon - 2);
    tri(c, w * 0.67, ly + 16, w * 0.75, horizon - 10, w * 0.74, ly + 10);

    // Secondary foreground boulders at cliff foot to break the base line
    c.fillStyle = '#4a4044'; ell(c, w * 0.70, ly + 12, 13, 8);
    c.fillStyle = '#685b58'; ell(c, w * 0.68, ly + 10, 8, 5);
    c.fillStyle = '#3b3238'; ell(c, w * 0.96, ly + 15, 16, 9);

    if (lt === 'archer') {
      // Ancient gnarled briar-tree trunk arching over hollow + lush multi-tone anime canopy
      c.fillStyle = '#4c3222';
      c.beginPath();
      c.moveTo(lx - 32, ly + 12); c.quadraticCurveTo(lx - 36, horizon + 4, lx - 12, horizon - 12);
      c.quadraticCurveTo(lx + 16, horizon - 16, lx + 26, ly + 10);
      c.lineTo(lx + 14, ly + 10); c.quadraticCurveTo(lx + 6, horizon - 2, lx - 10, horizon + 2);
      c.quadraticCurveTo(lx - 22, horizon + 10, lx - 20, ly + 12); c.closePath(); c.fill();
      // Multi-layered lush leaf clusters
      c.fillStyle = '#193d2b';
      ell(c, lx - 24, horizon - 8, 22, 14); ell(c, lx + 12, horizon - 12, 24, 16); ell(c, lx - 4, horizon - 16, 26, 15);
      c.fillStyle = '#2d6a42';
      ell(c, lx - 20, horizon - 12, 17, 11); ell(c, lx + 8, horizon - 15, 19, 12); ell(c, lx - 6, horizon - 21, 20, 11);
      c.fillStyle = '#53a65c';
      ell(c, lx - 14, horizon - 18, 12, 6); ell(c, lx + 2, horizon - 22, 11, 5.5);
      // Glowing spirit blossoms in tier color
      c.fillStyle = tcol;
      ell(c, lx - 24, horizon - 10, 2.5, 2.5); ell(c, lx - 4, horizon - 21, 2.6, 2.6);
      ell(c, lx + 11, horizon - 12, 2.2, 2.2); ell(c, lx - 12, horizon - 8, 1.9, 1.9);
    } else if (lt === 'flyer') {
      c.fillStyle = '#5c3f26'; ell(c, lx - 4, horizon - 22, 24, 8);
      c.fillStyle = '#201822'; ell(c, lx - 4, horizon - 24, 15, 4);
      c.strokeStyle = '#3f2816'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(lx - 26, horizon - 20); c.lineTo(lx - 12, horizon - 26); c.moveTo(lx + 18, horizon - 19); c.lineTo(lx + 6, horizon - 26); c.stroke();
    } else if (lt === 'swift') {
      c.fillStyle = '#52495a';
      tri(c, lx - 34, horizon + 8, lx - 20, horizon - 36, lx - 8, horizon + 8);
      tri(c, lx - 12, horizon + 6, lx + 4, horizon - 40, lx + 16, horizon + 6);
    }

    // Dark cavern mouth with craggy stalactites
    c.fillStyle = '#120c16';
    c.beginPath();
    c.ellipse(lx - 2, ly + 6, 24, 30, 0, Math.PI, 0);
    c.lineTo(lx + 22, ly + 12); c.lineTo(lx - 26, ly + 12); c.closePath(); c.fill();
    // Stalactites hanging from cave arch
    c.fillStyle = '#3c343d';
    tri(c, lx - 14, ly - 18, lx - 11, ly - 10, lx - 7, ly - 21);
    tri(c, lx + 2, ly - 22, lx + 6, ly - 12, lx + 10, ly - 20);

    // Glowing crystal veins & eerie eyes peering from deep inside
    c.fillStyle = rgba(tcol, 0.28); ell(c, lx - 2, ly - 6, 17, 14);
    c.fillStyle = tcol;
    tri(c, lx - 27, ly + 8, lx - 32, ly - 6, lx - 21, ly + 6);
    tri(c, lx + 18, ly + 8, lx + 24, ly - 5, lx + 14, ly + 6);
    c.fillStyle = '#ff6b4a';
    ell(c, lx - 6, ly - 8, 1.8, 1.3); ell(c, lx, ly - 8, 1.8, 1.3);
    c.fillStyle = '#fff0b8';
    ell(c, lx - 6, ly - 8, 0.7, 0.7); ell(c, lx, ly - 8, 0.7, 0.7);

    // Craggy stone teeth / bones framing entrance
    c.fillStyle = '#d9ccb2';
    tri(c, lx - 23, ly + 10, lx - 26, ly - 2, lx - 18, ly + 10);
    tri(c, lx + 15, ly + 10, lx + 19, ly - 1, lx + 10, ly + 10);
  }

  function drawNodeCamp(c, w, h, horizon, cfg) {
    const cx = w * 0.85, cy = h * 0.70;
    const col = cfg.defCol || '#d9473f';
    const colD = mixCol(col, -0.3);

    // Timber barricade stakes on camp edge
    for (let i = 0; i < 6; i++) {
      const sx = cx - 34 + i * 3.5;
      const sy = cy - 16 + i * 7.5;
      c.fillStyle = i % 2 ? '#8c613b' : '#734e2e';
      c.fillRect(sx - 2, sy - 13, 4, 13);
      tri(c, sx - 2, sy - 13, sx, sy - 17, sx + 2, sy - 13);
    }

    // Main striped resource pavilion tent
    c.fillStyle = 'rgba(14,18,28,0.28)'; ell(c, cx + 2, cy + 4, 22, 6);
    c.fillStyle = '#efe5ce'; c.fillRect(cx - 16, cy - 14, 32, 16);
    c.fillStyle = 'rgba(0,0,0,0.14)'; c.fillRect(cx, cy - 14, 16, 16);
    c.fillStyle = col; tri(c, cx - 20, cy - 14, cx, cy - 33, cx + 20, cy - 14);
    c.fillStyle = colD; tri(c, cx, cy - 33, cx + 20, cy - 14, cx + 2, cy - 14);
    c.strokeStyle = INK_SOFT; c.lineWidth = 0.9;
    c.beginPath(); c.moveTo(cx - 20, cy - 14); c.lineTo(cx, cy - 33); c.lineTo(cx + 20, cy - 14); c.closePath(); c.stroke();
    // Tent opening
    c.fillStyle = '#332419'; tri(c, cx - 5, cy + 2, cx, cy - 11, cx + 5, cy + 2);

    // Resource crates, timber pile & gleaming ore crystals
    c.fillStyle = '#9c6e42'; c.fillRect(cx - 26, cy + 4, 10, 8);
    c.strokeStyle = INK_SOFT; c.lineWidth = 0.7; c.strokeRect(cx - 26, cy + 4, 10, 8);
    c.fillStyle = '#d4a652'; c.fillRect(cx - 22, cy - 1, 7, 6);
    // Gleaming mineral crystal cluster
    c.fillStyle = '#6ec8f5';
    tri(c, cx + 14, cy + 12, cx + 18, cy + 1, cx + 22, cy + 12);
    c.fillStyle = '#b4e8ff';
    tri(c, cx + 18, cy + 12, cx + 23, cy + 4, cx + 26, cy + 12);
  }

  /* =========================================================================
     BATTLE INSTANCE CREATION & SIMULATION
     ========================================================================= */
  const MAX_PARTS = 96;
  const MAX_PROJS = 48;

  function createBattle(canvas, raw) {
    const d = raw && typeof raw === 'object' ? raw : {};
    const kind = (d.kind === 'lair' || d.kind === 'node' || d.kind === 'hold' || d.kind === 'siege' || d.kind === 'defend') ? d.kind : 'lair';
    const playerSide = d.playerSide === 'def' ? 'def' : 'att';
    const attWins = !!d.attWins;
    const playerWon = attWins === (playerSide === 'att');

    const attArmy = safeArmy(d.att);
    const defArmy = safeArmy(d.def);
    const attStats = armyStats(attArmy);
    const defStats = armyStats(defArmy);

    const aL = clamp(isFinite(d.aL) ? Number(d.aL) : (attWins ? 0.15 : 0.78), 0, 1);
    const dL = clamp(isFinite(d.dL) ? Number(d.dL) : (attWins ? 0.82 : 0.15), 0, 1);

    let A = isFinite(d.A) ? Math.max(0, Number(d.A)) : attStats.totalPow;
    let D = isFinite(d.D) ? Math.max(0, Number(d.D)) : defStats.totalPow;
    if (A <= 0 && attStats.totalCount > 0) A = attStats.totalPow;
    if (D <= 0 && defStats.totalCount > 0) D = defStats.totalPow;

    const attCol = typeof d.attCol === 'string' && d.attCol.trim() ? d.attCol : (playerSide === 'att' ? '#f2c14e' : '#d9473f');
    const defCol = typeof d.defCol === 'string' && d.defCol.trim() ? d.defCol : (playerSide === 'def' ? '#f2c14e' : '#d9473f');
    const attName = d.attName ? String(d.attName) : (kind === 'siege' ? 'Horde' : 'Attackers');
    const defName = d.defName ? String(d.defName) : (kind === 'defend' || kind === 'siege' ? 'Fusehold' : 'Defenders');

    const traits = Array.isArray(d.traits) ? d.traits : [];
    const boss = !!d.boss;
    const tier = clamp(isFinite(d.tier) ? (d.tier | 0) : 0, 0, 6);
    const lairType = d.lairType || 'heavy';

    const attIsMonster = kind === 'siege';
    const defIsMonster = kind === 'lair' || kind === 'node';
    const walled = kind === 'hold' || kind === 'siege' || kind === 'defend';

    // Trait flavor flags
    let giantScale = 1.0, eyeCol = '#ff6b3d';
    for (let i = 0; i < traits.length; i++) {
      const s = String(traits[i] || '').toLowerCase();
      if (s.indexOf('giant') >= 0 || s.indexOf('titan') >= 0) giantScale = 1.24;
      if (s.indexOf('frost') >= 0 || s.indexOf('ice') >= 0) eyeCol = '#6ee7ff';
      else if (s.indexOf('venom') >= 0 || s.indexOf('plague') >= 0) eyeCol = '#7bf562';
      else if (s.indexOf('void') >= 0 || s.indexOf('shadow') >= 0) eyeCol = '#c87cff';
    }

    // Measure canvas & set physical backing resolution (cap DPR at 2)
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
    const cssW = Math.max(120, Math.round((canvas.clientWidth || (rect && rect.width) || 330)));
    const cssH = Math.max(90, Math.round((canvas.clientHeight || (rect && rect.height) || 170)));
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const physW = Math.max(1, Math.round(cssW * dpr));
    const physH = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== physW || canvas.height !== physH) {
      canvas.width = physW;
      canvas.height = physH;
    }

    const rnd = makeRng(hashSeed({ kind, attName, defName, A, D, attWins, boss, tier }));
    const cfg = {
      kind, playerSide, attWins, playerWon,
      attName, defName, attCol, defCol,
      aL, dL, A, D, boss, traits, tier, lairType,
      attIsMonster, defIsMonster, walled,
      attCount: attStats.totalCount, defCount: defStats.totalCount,
      dpr, w: cssW, h: cssH, giantScale, eyeCol
    };

    const backdrop = buildBackdrop(cssW, cssH, cfg, rnd);

    // Spawn units for both sides
    const units = [];
    const clashX = walled ? cssW * 0.62 : cssW * 0.50;
    const horizon = cssH * 0.45;
    const gMinY = horizon + 20;
    const gMaxY = cssH - 12;

    function spawnSide(side, stats, isMonster, bannerCol, hasBoss) {
      const specs = apportionSprites(stats, hasBoss, isMonster ? traits : []);
      const isAtt = side === 'att';
      const sideUnits = [];

      // If boss present on this side, spawn one huge central boss
      if (hasBoss && stats.totalCount > 0) {
        const tcol = (F.TCOL && F.TCOL[clamp(tier, 0, 6)]) || '#ec5453';
        let bestTierCol = tcol, bestTier = -1;
        const types = F.TYPES || DEFAULT_TYPES;
        for (let i = 0; i < types.length; i++) {
          const info = stats.byType[types[i]];
          if (info.maxTier > bestTier) { bestTier = info.maxTier; bestTierCol = info.col; }
        }
        const homeX = isAtt ? cssW * 0.34 : cssW * 0.68;
        const fightX = isAtt ? clashX - 24 : clashX + 24;
        const by = lerp(gMinY, gMaxY, 0.52);
        const u = {
          side, isAtt, isMonster: true, isBoss: true,
          type: 'heavy', tierCol: bestTierCol, bannerCol, eyeCol,
          scale: 1.0,
          startX: isAtt ? -36 : cssW + 36,
          stageX: homeX,
          fightX,
          x: isAtt ? -36 : cssW + 36,
          y: by, baseY: by,
          dir: isAtt ? 1 : -1,
          phase: rnd() * TAU,
          speed: 0.9,
          alive: true, dieAt: -1, dieAnim: 0, flash: 0,
          nextShot: 1.4, slamCd: 1.65,
          routed: false, routSpeed: 48
        };
        units.push(u);
        sideUnits.push(u);
      }

      // Count per type so each role spreads evenly across its full vertical band
      const typeTot = { heavy: 0, archer: 0, swift: 0, flyer: 0 };
      const typeIdx = { heavy: 0, archer: 0, swift: 0, flyer: 0 };
      for (let i = 0; i < specs.length; i++) typeTot[specs[i].type] = (typeTot[specs[i].type] || 0) + 1;

      for (let i = 0; i < specs.length; i++) {
        const sp = specs[i];
        const isFlyer = sp.type === 'flyer';
        const isArcher = sp.type === 'archer';
        const isSwift = sp.type === 'swift';

        // Vertical lane distribution stratified per role so no unit type bunches in one corner
        const rIdx = typeIdx[sp.type]++;
        const rTot = Math.max(1, typeTot[sp.type]);
        const vSlot = (rIdx + 0.5) / rTot;
        const baseY = isFlyer
          ? lerp(40, horizon + 4, clamp(vSlot * 0.88 + (rnd() - 0.5) * 0.14, 0.05, 0.95))
          : lerp(gMinY, gMaxY, clamp(vSlot * 0.90 + (rnd() - 0.5) * 0.14, 0.04, 0.96));

        // Horizontal positions per role
        let startX, stageX, fightX;
        if (isAtt) {
          startX = -16 - rnd() * 34;
          if (isArcher) {
            stageX = cssW * (0.11 + rnd() * 0.13);
            fightX = cssW * (0.14 + rnd() * 0.14);
          } else if (isFlyer) {
            stageX = cssW * (0.18 + rnd() * 0.18);
            fightX = clashX - 18 + (rnd() - 0.5) * 44;
          } else if (isSwift) {
            stageX = cssW * (0.24 + rnd() * 0.12);
            fightX = clashX - 6 + (rnd() - 0.5) * 28;
          } else {
            // heavy
            stageX = cssW * (0.28 + rnd() * 0.11);
            fightX = clashX - 14 - rnd() * 14;
          }
        } else {
          if (walled) {
            startX = cssW * (0.86 + rnd() * 0.12);
            if (isArcher) {
              // Perched along/behind wall ramparts
              stageX = cssW * (0.76 + rnd() * 0.10);
              fightX = stageX;
            } else if (isFlyer) {
              stageX = cssW * (0.74 + rnd() * 0.14);
              fightX = clashX + 14 + (rnd() - 0.5) * 42;
            } else if (isSwift) {
              stageX = cssW * (0.68 + rnd() * 0.08);
              fightX = clashX + 6 + (rnd() - 0.5) * 24;
            } else {
              // heavy defenders holding the gate & breach
              stageX = cssW * (0.68 + rnd() * 0.07);
              fightX = clashX + 10 + rnd() * 14;
            }
          } else {
            startX = cssW + 10 + rnd() * 24;
            if (isArcher) {
              stageX = cssW * (0.76 + rnd() * 0.13);
              fightX = cssW * (0.74 + rnd() * 0.13);
            } else if (isFlyer) {
              stageX = cssW * (0.66 + rnd() * 0.16);
              fightX = clashX + 18 + (rnd() - 0.5) * 44;
            } else if (isSwift) {
              stageX = cssW * (0.64 + rnd() * 0.12);
              fightX = clashX + 6 + (rnd() - 0.5) * 28;
            } else {
              stageX = cssW * (0.61 + rnd() * 0.11);
              fightX = clashX + 14 + rnd() * 14;
            }
          }
        }

        const sc = (isMonster ? giantScale : 1.0) * (0.90 + rnd() * 0.18);
        const u = {
          side, isAtt, isMonster, isBoss: false,
          type: sp.type, tierCol: sp.tierCol, bannerCol, eyeCol,
          scale: sc,
          startX, stageX, fightX,
          x: startX, y: baseY, baseY,
          dir: isAtt ? 1 : -1,
          phase: rnd() * TAU,
          speed: isSwift ? 1.45 : isFlyer ? 1.25 : 1.0,
          alive: true, dieAt: -1, dieAnim: 0, flash: 0,
          nextShot: 0.90 + rnd() * 0.45,
          slamCd: 99,
          routed: false,
          routSpeed: (isSwift ? 92 : isFlyer ? 96 : 62) + rnd() * 22
        };
        units.push(u);
        sideUnits.push(u);
      }
      return sideUnits;
    }

    const attList = spawnSide('att', attStats, attIsMonster, attCol, boss && attIsMonster);
    const defList = spawnSide('def', defStats, defIsMonster, defCol, boss && !attIsMonster && defIsMonster);

    // Assign casualty timestamps to match aL and dL closely
    function assignCasualties(list, lossFrac, isWinner) {
      if (!list.length || lossFrac <= 0.005) return;
      let killN = Math.round(list.length * lossFrac);
      if (isWinner && lossFrac < 0.99 && killN >= list.length) killN = Math.max(0, list.length - 1);
      if (!isWinner && lossFrac >= 0.95) killN = list.length;
      if (killN <= 0) return;

      // Sort candidates: frontline heavy/swift first, boss last
      const order = list.slice().sort((a, b) => {
        if (a.isBoss !== b.isBoss) return a.isBoss ? 1 : -1;
        const wa = (a.type === 'heavy' || a.type === 'swift' ? 0 : 1) + rnd() * 0.9;
        const wb = (b.type === 'heavy' || b.type === 'swift' ? 0 : 1) + rnd() * 0.9;
        return wa - wb;
      });
      for (let i = 0; i < killN && i < order.length; i++) {
        const u = order[i];
        if (u.isBoss) {
          u.dieAt = 3.45;
        } else {
          const frac = i / Math.max(1, killN);
          // Spread casualties across volley & clash (1.28s .. 3.55s)
          u.dieAt = 1.28 + frac * 2.22 + (rnd() - 0.5) * 0.16;
        }
      }
    }
    assignCasualties(attList, aL, attWins);
    assignCasualties(defList, dL, !attWins);

    // Pre-allocated particle & projectile pools (zero per-frame allocations)
    const parts = new Array(MAX_PARTS);
    for (let i = 0; i < MAX_PARTS; i++) {
      parts[i] = { active: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, sz: 3, col: '#fff', rot: 0 };
    }
    const projs = new Array(MAX_PROJS);
    for (let i = 0; i < MAX_PROJS; i++) {
      projs[i] = { active: false, sx: 0, sy: 0, tx: 0, ty: 0, arc: 24, t: 0, dur: 0.45, col: '#fff', monster: false };
    }

    // Parallax clouds
    const clouds = [];
    for (let i = 0; i < 4; i++) {
      clouds.push({
        x: (i * 0.28 + rnd() * 0.12) * cssW,
        y: 32 + (i % 2) * 14 + rnd() * 8,
        sz: 12 + rnd() * 8,
        spd: 3.5 + i * 1.4
      });
    }

    return {
      canvas,
      ctx: canvas.getContext('2d'),
      cfg,
      backdrop,
      units,
      attList,
      defList,
      parts,
      partCur: 0,
      projs,
      projCur: 0,
      clouds,
      rnd,
      clashX,
      t: 0,
      lastTs: (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0,
      shake: 0,
      nextClashFx: 1.55,
      nextCelebrateFx: 4.5,
      barVal: 0.5,
      breachSmokeT: 0
    };
  }

  /* ---------- pool emitters (zero allocation) ---------- */
  // kind: 0=dust, 1=spark, 2=slash arc, 3=shockwave ring, 4=confetti/ember, 5=smoke
  function emitPart(st, kind, x, y, vx, vy, maxLife, sz, col, rot) {
    const p = st.parts[st.partCur];
    st.partCur = (st.partCur + 1) % MAX_PARTS;
    p.active = true;
    p.kind = kind;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.life = 0; p.maxLife = maxLife;
    p.sz = sz; p.col = col; p.rot = rot || 0;
  }
  function emitProj(st, sx, sy, tx, ty, arc, dur, col, monster) {
    const pr = st.projs[st.projCur];
    st.projCur = (st.projCur + 1) % MAX_PROJS;
    pr.active = true;
    pr.sx = sx; pr.sy = sy; pr.tx = tx; pr.ty = ty;
    pr.arc = arc; pr.t = 0; pr.dur = dur;
    pr.col = col; pr.monster = monster;
  }

  /* ---------- simulation step ---------- */
  function stepBattle(st, dt) {
    const prevT = st.t;
    st.t += dt;
    const t = st.t;
    const cfg = st.cfg;
    const rnd = st.rnd;
    const w = cfg.w, h = cfg.h;
    const gMinY = h * 0.45 + 20, gMaxY = h - 12;

    if (st.shake > 0) st.shake = Math.max(0, st.shake - dt * 18);

    // Update clouds
    for (let i = 0; i < st.clouds.length; i++) {
      const cl = st.clouds[i];
      cl.x += cl.spd * dt;
      if (cl.x > w + 36) cl.x = -36;
    }

    // Power bar target calculation (tugs between sides using A & D, then resolves to winner)
    const sumP = cfg.A + cfg.D;
    const baseRatio = sumP > 0 ? clamp(cfg.A / sumP, 0.14, 0.86) : (cfg.attWins ? 0.85 : 0.15);
    let barTarget = 0.5;
    if (t < 0.85) {
      barTarget = lerp(0.5, baseRatio, easeOut(t / 0.85));
    } else if (t < 3.45) {
      const clashU = (t - 0.85) / 2.60;
      const tug = Math.sin(t * 7.2) * 0.055 + Math.sin(t * 13.5) * 0.025;
      const drift = lerp(baseRatio, cfg.attWins ? clamp(baseRatio + 0.22, 0.62, 0.90) : clamp(baseRatio - 0.22, 0.10, 0.38), smooth(clashU));
      barTarget = clamp(drift + tug * (1 - clashU * 0.45), 0.08, 0.92);
    } else {
      const endU = smooth((t - 3.45) / 0.85);
      const finalShare = cfg.attWins ? 0.94 : 0.06;
      barTarget = lerp(st.barVal, finalShare, clamp(dt * 5 + endU * 0.18, 0, 1));
    }
    st.barVal = lerp(st.barVal, barTarget, clamp(dt * 8, 0, 1));

    // Step units across phases:
    // 0.00..0.85 March in | 0.85..1.55 Volley & charge | 1.55..3.65 Clash | 3.65..4.55 Break & rout | >=4.55 Cheer
    const units = st.units;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 5.2);

      // Handle scheduled casualty dropout
      if (u.alive && u.dieAt > 0 && t >= u.dieAt) {
        u.alive = false;
        u.dieAnim = 0.001;
        u.flash = 1;
        // Death burst particles
        const burstN = u.isBoss ? 14 : 4;
        for (let k = 0; k < burstN; k++) {
          const ang = rnd() * TAU;
          const spd = (u.isBoss ? 36 : 22) + rnd() * 34;
          emitPart(st, k % 2 ? 1 : 0, u.x, u.y - (u.isBoss ? 18 : 8),
            Math.cos(ang) * spd, Math.sin(ang) * spd - 12,
            u.isBoss ? 0.75 : 0.42, u.isBoss ? 4.8 : 2.8,
            k % 2 ? u.tierCol : '#e6dcc8', ang);
        }
        if (u.isBoss) {
          emitPart(st, 3, u.x, u.y - 6, 0, 0, 0.65, 34, u.tierCol, 0);
          st.shake = 5.5;
        }
      }

      if (!u.alive) {
        if (u.dieAnim < 1) {
          u.dieAnim = Math.min(1, u.dieAnim + dt * 2.8);
          u.x -= u.dir * dt * 16 * (1 - u.dieAnim);
        }
        continue;
      }

      const isWinner = u.isAtt ? cfg.attWins : !cfg.attWins;

      if (t < 0.85) {
        // Phase 1: March in
        const mu = easeOut(t / 0.85);
        u.x = lerp(u.startX, u.stageX, mu);
        u.y = u.baseY + (u.type === 'flyer' ? Math.sin(t * 7 + u.phase) * 3.5 : 0);
        if (u.type !== 'flyer' && rnd() < dt * 2.5) {
          emitPart(st, 0, u.x - u.dir * 4, u.y, -u.dir * (8 + rnd() * 8), -3 - rnd() * 4, 0.35, 2.4, 'rgba(215,198,166,0.65)', 0);
        }
      } else if (t < 1.55) {
        // Phase 2: Volley & charge
        const cu = smooth((t - 0.85) / 0.70);
        const speedBoost = u.type === 'swift' ? easeOut(clamp((t - 0.85) / 0.45, 0, 1)) : cu;
        u.x = lerp(u.stageX, u.fightX, speedBoost);
        if (u.type === 'flyer') {
          u.y = u.baseY + Math.sin(t * 6.5 + u.phase) * 5 + cu * 10;
        } else {
          u.y = u.baseY;
          if ((u.type === 'swift' || u.isBoss) && rnd() < dt * 6) {
            emitPart(st, 0, u.x - u.dir * 6, u.y, -u.dir * 16, -5, 0.32, u.isBoss ? 4.2 : 2.4, 'rgba(222,206,174,0.6)', 0);
          }
        }
      } else if (t < 3.65) {
        // Phase 3: Full clash!
        const ct = t - 1.55;
        if (u.type === 'archer') {
          u.x = u.fightX + Math.sin(ct * 2.2 + u.phase) * 2.0;
          u.y = u.baseY;
        } else if (u.type === 'flyer') {
          // Swooping figure-8 dive attacks
          const swoop = Math.sin(ct * 3.6 + u.phase);
          const dive = Math.max(0, Math.sin(ct * 2.8 + u.phase * 1.3));
          u.x = u.fightX + swoop * 24;
          u.y = u.baseY + 8 + dive * 24;
        } else if (u.type === 'swift') {
          // Fast darting duelists
          const dash = Math.sin(ct * 7.5 + u.phase);
          u.x = u.fightX + dash * 13 + (u.isAtt ? 4 : -4);
          u.y = u.baseY + Math.cos(ct * 5.2 + u.phase) * 3.2;
        } else if (u.isBoss) {
          // Boss stomps & slams periodically
          u.x = u.fightX + Math.sin(ct * 2.4) * 5;
          u.y = u.baseY;
          if (t >= u.slamCd) {
            u.slamCd = t + 0.92;
            st.shake = 3.8;
            emitPart(st, 3, u.x + u.dir * 18, u.y - 2, 0, 0, 0.45, 24, u.tierCol, 0);
            for (let k = 0; k < 5; k++) {
              emitPart(st, 1, u.x + u.dir * 16, u.y - 8, (rnd() - 0.3) * 45 * u.dir, -18 - rnd() * 22, 0.38, 2.8, '#ffbe55', 0);
            }
          }
        } else {
          // Heavy shield-wall lunge & press
          const lunge = Math.sin(ct * 5.2 + u.phase);
          const push = (isWinner ? 1 : -0.6) * smooth(ct / 2.1) * 10 * u.dir;
          u.x = u.fightX + lunge * 5.5 + push;
          u.y = u.baseY;
        }

        // Occasional hit-flash on surviving frontline fighters during clash
        if (u.type !== 'archer' && rnd() < dt * 1.15) {
          u.flash = 0.75;
        }
      } else {
        // Phase 4 & 5: Break/Rout (3.65..4.55) -> Result Pose Hold (>=4.55)
        if (!isWinner) {
          u.routed = true;
          u.dir = u.isAtt ? -1 : 1; // turn around and flee!
          u.x += u.dir * u.routSpeed * dt;
          if (u.type === 'flyer') {
            u.y -= 16 * dt;
          } else if (rnd() < dt * 4 && u.x > -10 && u.x < w + 10) {
            emitPart(st, 0, u.x - u.dir * 4, u.y, -u.dir * 10, -4, 0.3, 2.2, 'rgba(215,198,166,0.55)', 0);
          }
        } else {
          // Winner surges slightly onto ground, then cheers in place
          const settleU = smooth((t - 3.65) / 0.75);
          const advance = u.type === 'archer' ? 6 : (cfg.walled && u.isAtt ? 20 : 14);
          const cheerX = clamp(u.fightX + u.dir * advance * settleU, 18, w - 18);
          u.x = lerp(u.x, cheerX, clamp(dt * 4.5, 0, 1));
          if (u.type === 'flyer') {
            // Hover proudly right above the cheering army, cleanly below the VICTORY/DEFEAT banner
            const cheerFlyY = h * 0.48 + (u.baseY - 40) * 0.35 + Math.sin(t * 5.5 + u.phase) * 3.0;
            u.y = lerp(u.y, cheerFlyY, clamp(dt * 4.5, 0, 1));
          } else {
            u.y = u.baseY;
          }
        }
      }

      // Archer volleys during volley & clash phases (0.85 .. 3.55)
      if (u.type === 'archer' && t >= 0.85 && t <= 3.55 && t >= u.nextShot) {
        u.nextShot = t + 0.58 + rnd() * 0.42;
        const enemies = u.isAtt ? st.defList : st.attList;
        let tx = u.isAtt ? (cfg.walled ? w * 0.75 : w * 0.70) : w * 0.28;
        let ty = lerp(gMinY, gMaxY, 0.3 + rnd() * 0.5);
        // Pick a live enemy if any
        if (enemies.length) {
          const pick = enemies[Math.floor(rnd() * enemies.length)];
          if (pick && pick.alive) { tx = pick.x + (rnd() - 0.5) * 14; ty = pick.y - 8; }
        }
        const arc = 18 + Math.abs(tx - u.x) * 0.13 + rnd() * 8;
        const pCol = u.isMonster ? u.tierCol : '#fff2c4';
        emitProj(st, u.x + u.dir * 6, u.y - 13, tx, ty, arc, 0.40 + rnd() * 0.14, pCol, u.isMonster);
      }
    }

    // Tower defensive arrows in walled battles
    if (cfg.walled && t >= 0.92 && t <= 3.45 && Math.floor(prevT * 2.6) < Math.floor(t * 2.6) && st.attList.length) {
      const pick = st.attList[Math.floor(rnd() * st.attList.length)];
      if (pick && pick.alive) {
        const tx = w * 0.78, ty = rnd() < 0.5 ? h * 0.38 : h * 0.72;
        emitProj(st, tx, ty, pick.x + (rnd() - 0.5) * 12, pick.y - 6, 20 + rnd() * 10, 0.38, '#ffe79e', false);
      }
    }

    // Periodic clash sparks, slash arcs & ground dust during peak clash
    if (t >= 1.45 && t <= 3.65 && t >= st.nextClashFx && st.attList.length && st.defList.length) {
      st.nextClashFx = t + 0.075 + rnd() * 0.065;
      const fx = st.clashX + (rnd() - 0.5) * 38;
      const fy = lerp(gMinY + 4, gMaxY - 6, rnd());
      // Floating slash arc (crisp anime crescent)
      emitPart(st, 2, fx, fy - 9, (rnd() - 0.5) * 14, -5, 0.28, 8.5 + rnd() * 5.5, rnd() < 0.5 ? '#ffffff' : '#ffe68c', (rnd() - 0.5) * 1.4);
      // 3 bright clash sparks
      for (let k = 0; k < 3; k++) {
        const a = rnd() * TAU, sp = 26 + rnd() * 38;
        emitPart(st, 1, fx, fy - 8, Math.cos(a) * sp, Math.sin(a) * sp - 15, 0.32 + rnd() * 0.16, 2.5, k === 0 ? '#ffffff' : k === 1 ? '#fff4b8' : '#ff9e38', 0);
      }
      // Ground dust puff
      emitPart(st, 0, fx + (rnd() - 0.5) * 14, fy + 1, (rnd() - 0.5) * 14, -6 - rnd() * 6, 0.45, 4.4 + rnd() * 2.6, 'rgba(222,205,172,0.55)', 0);
    }

    // Wall breach smoke & embers when attacker breaks a walled hold
    if (cfg.walled && cfg.attWins && t >= 3.25) {
      st.breachSmokeT += dt;
      if (st.breachSmokeT >= 0.14) {
        st.breachSmokeT = 0;
        const bx = w * 0.78 + (rnd() - 0.5) * 10;
        const by = h * 0.66 + (rnd() - 0.5) * 14;
        emitPart(st, 5, bx, by, (rnd() - 0.5) * 8, -14 - rnd() * 10, 0.95, 5.5 + rnd() * 4, 'rgba(42,36,44,0.55)', 0);
        if (rnd() < 0.6) {
          emitPart(st, 4, bx, by, (rnd() - 0.5) * 18, -22 - rnd() * 16, 0.65, 2.0, '#ff8838', 0);
        }
      }
    }

    // Result pose celebratory golden motes (victory) or moody ash/embers (defeat)
    if (t >= 4.25 && t >= st.nextCelebrateFx) {
      st.nextCelebrateFx = t + 0.16;
      const ex = w * (0.14 + rnd() * 0.72);
      const ey = cfg.playerWon ? h * (0.45 + rnd() * 0.45) : h * (0.25 + rnd() * 0.65);
      const col = cfg.playerWon ? (rnd() < 0.5 ? '#ffe885' : '#f4d04f') : (rnd() < 0.5 ? '#e85a50' : '#ff9852');
      emitPart(st, 4, ex, ey, (rnd() - 0.5) * 10, cfg.playerWon ? (-16 - rnd() * 14) : (-8 - rnd() * 8), 1.1, cfg.playerWon ? 2.2 : 1.8, col, 0);
    }

    // Step projectiles
    for (let i = 0; i < MAX_PROJS; i++) {
      const pr = st.projs[i];
      if (!pr.active) continue;
      pr.t += dt;
      if (pr.t >= pr.dur) {
        pr.active = false;
        // Small impact spark
        emitPart(st, 1, pr.tx, pr.ty, (rnd() - 0.5) * 20, -10 - rnd() * 12, 0.22, 2.0, pr.col, 0);
      }
    }

    // Step particles
    for (let i = 0; i < MAX_PARTS; i++) {
      const p = st.parts[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 1) p.vy += 65 * dt; // spark gravity
      else if (p.kind === 0 || p.kind === 5) { p.vx *= 0.96; }
    }
  }

  /* =========================================================================
     RENDER FRAME
     ========================================================================= */
  function sortUnitsInPlace(arr) {
    // Insertion sort by y (zero allocation, very fast on 20-56 nearly-sorted items)
    for (let i = 1; i < arr.length; i++) {
      const cur = arr[i];
      const cy = cur.type === 'flyer' ? cur.y + 500 : cur.y;
      let j = i - 1;
      while (j >= 0) {
        const py = arr[j].type === 'flyer' ? arr[j].y + 500 : arr[j].y;
        if (py <= cy) break;
        arr[j + 1] = arr[j];
        j--;
      }
      arr[j + 1] = cur;
    }
  }

  function drawBattle(st) {
    const c = st.ctx;
    const cfg = st.cfg;
    const w = cfg.w, h = cfg.h, t = st.t;

    c.save();
    c.scale(cfg.dpr, cfg.dpr);

    // Subtle camera pan + clash impact shake
    const pan = lerp(-6, cfg.attWins ? 6 : -4, smooth(t / 4.2));
    const sx = st.shake > 0 ? Math.sin(t * 95) * st.shake : 0;
    const sy = st.shake > 0 ? Math.cos(t * 78) * st.shake * 0.6 : 0;

    // 1. Cached painterly backdrop
    c.drawImage(st.backdrop.cv, -st.backdrop.pad + pan * 0.5 + sx, sy, st.backdrop.w + st.backdrop.pad * 2, st.backdrop.h);

    // 2. Parallax drifting Ghibli cumulus clouds (seamless unified puff silhouette)
    c.save();
    c.globalAlpha = cfg.kind === 'siege' ? 0.34 : cfg.kind === 'lair' ? 0.28 : 0.62;
    const clFill = cfg.kind === 'siege' ? '#6a3c54' : cfg.kind === 'lair' ? '#f0cbb8' : '#fffdf6';
    const clShade = cfg.kind === 'siege' ? '#46263b' : cfg.kind === 'lair' ? '#b89490' : '#d2e4f4';
    for (let i = 0; i < st.clouds.length; i++) {
      const cl = st.clouds[i];
      const cx = cl.x + pan * 0.25;
      const r = cl.sz;
      c.fillStyle = clShade;
      c.beginPath();
      c.roundRect ? c.roundRect(cx - r * 1.35, cl.y - r * 0.05, r * 2.7, r * 0.45, r * 0.22)
        : rrect(c, cx - r * 1.35, cl.y - r * 0.05, r * 2.7, r * 0.45, r * 0.22);
      c.fill();
      c.fillStyle = clFill;
      c.beginPath();
      c.arc(cx - r * 0.68, cl.y + r * 0.04, r * 0.46, 0, TAU);
      c.arc(cx, cl.y - r * 0.14, r * 0.62, 0, TAU);
      c.arc(cx + r * 0.72, cl.y + r * 0.06, r * 0.44, 0, TAU);
      c.fill();
    }
    c.restore();

    // World transform for battlefield elements
    c.save();
    c.translate(pan + sx, sy);

    // Subtle live glow on campfire (node) or crystal (player hold)
    if (cfg.kind === 'node') {
      const fx = w * 0.78, fy = h * 0.74;
      const fl = 0.75 + 0.25 * Math.sin(t * 14);
      c.fillStyle = 'rgba(255,155,48,' + (0.35 * fl).toFixed(2) + ')'; ell(c, fx, fy, 7 * fl, 4 * fl);
      c.fillStyle = '#ff9830'; ell(c, fx, fy - 1, 2.4, 3.2 * fl);
      c.fillStyle = '#fff0a0'; ell(c, fx, fy - 0.5, 1.2, 1.6);
    } else if (cfg.kind === 'siege' || cfg.kind === 'defend') {
      const kx = w * 0.91;
      const cy = h * 0.45 + 20 - (cfg.D >= 1800 ? 47 : cfg.D >= 160 ? 43 : 34);
      const pulse = 0.75 + 0.25 * Math.sin(t * 4.5);
      c.fillStyle = 'rgba(255,228,118,' + (0.30 * pulse).toFixed(2) + ')';
      ell(c, kx, cy, 12 * pulse, 12 * pulse);
    }

    // 3. Fluttering battlefield war banners planted at flanks (right banner sits on wall/lair naturally)
    drawFieldBanner(c, 16, h * 0.62, cfg.attCol, 1, t, cfg.attWins && t >= 4.0);
    if (cfg.walled) {
      drawFieldBanner(c, w * 0.77 + 4, h * 0.45 - 10, cfg.defCol, -1, t + 1.2, !cfg.attWins && t >= 4.0);
    } else {
      drawFieldBanner(c, w - 16, h * 0.62, cfg.defCol, -1, t + 1.2, !cfg.attWins && t >= 4.0);
    }

    // Wall breach glow when attackers breach a walled hold
    if (cfg.walled && cfg.attWins && t >= 3.25) {
      const bu = smooth((t - 3.25) / 0.6);
      const bx = w * 0.78, by = h * 0.67;
      c.fillStyle = 'rgba(255,110,35,' + (0.42 * bu).toFixed(2) + ')';
      ell(c, bx, by, 14 * bu, 11 * bu);
      c.fillStyle = 'rgba(24,18,22,' + (0.72 * bu).toFixed(2) + ')';
      ell(c, bx + 1, by + 2, 8 * bu, 9 * bu);
    }

    // 4. Units (ground depth-sorted, flyers rendered cleanly above)
    sortUnitsInPlace(st.units);
    const units = st.units;
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive && u.dieAnim >= 1) continue;
      if (u.x < -46 || u.x > w + 46) continue;

      const isWinner = u.isAtt ? cfg.attWins : !cfg.attWins;
      const cheering = u.alive && isWinner && t >= 4.25;
      const moving = u.alive && (t < 1.55 || u.routed || u.type === 'swift' || u.type === 'flyer');

      // Animation hop / bob & sprite frame
      let bob = 0;
      let frame = 0;
      if (!u.alive) {
        bob = -Math.sin(u.dieAnim * Math.PI) * 7;
      } else if (cheering) {
        const hop = Math.abs(Math.sin(t * 7.5 + u.phase));
        bob = -hop * (u.isBoss ? 5 : 4.8);
        frame = hop > 0.45 ? 1 : 0;
      } else if (u.type === 'flyer') {
        bob = Math.sin(t * 10 + u.phase) * 2.2;
        frame = Math.sin(t * 13 + u.phase) > 0 ? 1 : 0;
      } else if (t >= 1.55 && t < 3.65) {
        bob = -Math.abs(Math.sin(t * (u.type === 'swift' ? 13 : 9) + u.phase)) * 2.2;
        frame = Math.sin(t * (u.isBoss ? 6.5 : 10.5) + u.phase) > 0.15 ? 1 : 0;
      } else if (moving) {
        bob = -Math.abs(Math.sin(t * 11 + u.phase)) * 2.0;
        frame = Math.sin(t * 11 + u.phase) > 0 ? 1 : 0;
      }

      const alpha = u.alive ? 1 : Math.max(0, 1 - u.dieAnim);
      if (alpha < 0.02) continue;

      // Ground drop shadow
      if (u.type === 'flyer') {
        const shadowY = clamp(h * 0.62 + (u.baseY - 40) * 0.55, h * 0.55, h - 10);
        c.fillStyle = 'rgba(14,18,28,' + (0.20 * alpha).toFixed(2) + ')';
        ell(c, u.x, shadowY, 6.5 * u.scale, 2.2 * u.scale);
      } else {
        const sr = u.isBoss ? 17 : 6.5 * u.scale;
        c.fillStyle = 'rgba(14,18,28,' + (0.30 * alpha).toFixed(2) + ')';
        ell(c, u.x, u.y + 1, sr, sr * 0.34);
      }

      // Boss pulsing dark-crimson ground aura
      if (u.isBoss && u.alive) {
        const pulse = 0.78 + 0.22 * Math.sin(t * 6);
        c.fillStyle = rgba(u.tierCol, 0.24 * pulse);
        ell(c, u.x, u.y - 2, 23 * pulse, 7.5 * pulse);
        c.strokeStyle = rgba(u.eyeCol, 0.55 * pulse);
        c.lineWidth = 1.2;
        c.beginPath(); c.ellipse(u.x, u.y - 2, 20 * pulse, 6.2 * pulse, 0, 0, TAU); c.stroke();
      }

      // Cached unit sprite draw
      const sp = u.isBoss
        ? getBossSprite(u.tierCol, u.eyeCol, frame)
        : getUnitSprite(u.isMonster, u.type, u.tierCol, u.bannerCol, frame, u.eyeCol);

      c.save();
      if (alpha < 1) c.globalAlpha = alpha;
      c.translate(u.x, u.y + bob);
      if (!u.alive) c.rotate(-u.dir * u.dieAnim * 0.9);
      if (u.dir < 0) c.scale(-1, 1);
      const sc = u.scale;
      if (u.isBoss) {
        c.drawImage(sp.cv, -29 * sc, -52 * sc, sp.w * sc, sp.h * sc);
      } else if (u.type === 'flyer') {
        c.drawImage(sp.cv, -14 * sc, -14 * sc, sp.w * sc, sp.h * sc);
      } else {
        c.drawImage(sp.cv, -14 * sc, -24 * sc, sp.w * sc, sp.h * sc);
      }

      // Brief white-gold hit flash
      if (u.flash > 0.05) {
        c.globalAlpha = clamp(u.flash * 0.75 * alpha, 0, 0.8);
        c.fillStyle = '#fff6d8';
        if (u.isBoss) ell(c, 0, -24 * sc, 15 * sc, 20 * sc);
        else if (u.type === 'flyer') ell(c, 0, 0, 8 * sc, 6 * sc);
        else ell(c, 0, -11 * sc, 6.5 * sc, 9 * sc);
      }
      c.restore();
    }

    // 5. Arching arrows & arcane bolts
    for (let i = 0; i < MAX_PROJS; i++) {
      const pr = st.projs[i];
      if (!pr.active) continue;
      const u = clamp(pr.t / pr.dur, 0, 1);
      const px = lerp(pr.sx, pr.tx, u);
      const py = lerp(pr.sy, pr.ty, u) - Math.sin(u * Math.PI) * pr.arc;
      const pu = Math.max(0, u - 0.08);
      const lx = lerp(pr.sx, pr.tx, pu);
      const ly = lerp(pr.sy, pr.ty, pu) - Math.sin(pu * Math.PI) * pr.arc;

      if (pr.monster) {
        // Glowing monster bolt
        c.strokeStyle = rgba(pr.col, 0.45); c.lineWidth = 3.2;
        c.beginPath(); c.moveTo(lx, ly); c.lineTo(px, py); c.stroke();
        c.strokeStyle = '#ffffff'; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(lx, ly); c.lineTo(px, py); c.stroke();
        c.fillStyle = pr.col; ell(c, px, py, 2.2, 2.2);
      } else {
        // Crisp feathered arrow with bright streak
        c.strokeStyle = 'rgba(255,244,205,0.45)'; c.lineWidth = 2.0;
        c.beginPath(); c.moveTo(lx, ly); c.lineTo(px, py); c.stroke();
        c.strokeStyle = '#fff7dc'; c.lineWidth = 1.15;
        c.beginPath(); c.moveTo(lerp(lx, px, 0.35), lerp(ly, py, 0.35)); c.lineTo(px, py); c.stroke();
      }
    }

    // 6. Particles (dust, sparks, slash arcs, boss shockwaves, confetti/embers, smoke)
    for (let i = 0; i < MAX_PARTS; i++) {
      const p = st.parts[i];
      if (!p.active) continue;
      const u = clamp(p.life / p.maxLife, 0, 1);
      const a = 1 - u;
      c.save();
      c.globalAlpha = a;
      if (p.kind === 0 || p.kind === 5) {
        c.fillStyle = p.col;
        ell(c, p.x, p.y, p.sz * (0.65 + u * 0.85), p.sz * (0.55 + u * 0.65));
      } else if (p.kind === 1) {
        c.fillStyle = p.col;
        ell(c, p.x, p.y, p.sz * a, p.sz * a);
      } else if (p.kind === 2) {
        // Bright anime slash crescent
        c.translate(p.x, p.y);
        c.rotate(p.rot);
        c.strokeStyle = p.col;
        c.lineWidth = 2.0 * a;
        c.beginPath();
        c.arc(0, 0, p.sz * (0.7 + u * 0.5), -0.85, 0.85);
        c.stroke();
      } else if (p.kind === 3) {
        // Expanding boss shockwave ring
        c.strokeStyle = p.col;
        c.lineWidth = 2.4 * a;
        c.beginPath();
        c.ellipse(p.x, p.y, p.sz * (0.3 + u * 1.1), p.sz * 0.34 * (0.3 + u * 1.1), 0, 0, TAU);
        c.stroke();
      } else if (p.kind === 4) {
        // Floating golden mote / ember
        c.fillStyle = p.col;
        ell(c, p.x, p.y, p.sz, p.sz);
      }
      c.restore();
    }

    c.restore(); // end world transform

    // 7. Top HUD: banners, names, live unit counts, and tug-of-war power bar
    drawTopHUD(st, c, w, h, t);

    // 8. Final VICTORY / DEFEAT banner (fades/scales in from t = 3.95s)
    if (t >= 3.95) {
      drawResultBanner(st, c, w, h, t);
    }

    c.restore();
  }

  function drawFieldBanner(c, x, y, col, dir, t, celebrate) {
    const wave = Math.sin(t * (celebrate ? 9 : 4.5) + x) * 1.8;
    const poleH = 26;
    c.strokeStyle = '#3d2a1c'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(x, y + 4); c.lineTo(x, y - poleH); c.stroke();
    c.fillStyle = '#f2c14e'; ell(c, x, y - poleH - 1, 1.6, 1.6);
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(x, y - poleH + 1);
    c.quadraticCurveTo(x + dir * 7, y - poleH + wave, x + dir * 13, y - poleH + 3 + wave);
    c.lineTo(x + dir * 10, y - poleH + 6.5 + wave * 0.7);
    c.lineTo(x + dir * 13, y - poleH + 10 + wave);
    c.quadraticCurveTo(x + dir * 7, y - poleH + 9 + wave * 0.4, x, y - poleH + 10);
    c.closePath(); c.fill();
    c.strokeStyle = INK_SOFT; c.lineWidth = 0.7; c.stroke();
  }

  function fitText(c, text, maxW) {
    if (c.measureText(text).width <= maxW) return text;
    let s = text;
    while (s.length > 2 && c.measureText(s + '…').width > maxW) {
      s = s.slice(0, -1);
    }
    return s + '…';
  }

  function drawTopHUD(st, c, w, h, t) {
    const cfg = st.cfg;
    // Soft dark top scrim for guaranteed legibility on bright or dark skies
    const scrim = c.createLinearGradient(0, 0, 0, 36);
    scrim.addColorStop(0, 'rgba(10,14,22,0.84)');
    scrim.addColorStop(0.72, 'rgba(10,14,22,0.52)');
    scrim.addColorStop(1, 'rgba(10,14,22,0)');
    c.fillStyle = scrim;
    c.fillRect(0, 0, w, 36);

    // Live surviving troop count interpolation synced to clash progress
    const lossU = smooth((t - 1.25) / 2.35);
    const liveAtt = Math.round(cfg.attCount * (1 - cfg.aL * lossU));
    const liveDef = Math.round(cfg.defCount * (1 - cfg.dL * lossU));
    const attCntStr = fmtNum(liveAtt);
    const defCntStr = fmtNum(liveDef);

    // Row 1: Left & Right Banner pennants + Names + Live Unit Counts
    const padX = 8;
    const mid = w * 0.5;
    c.textBaseline = 'middle';

    // Left banner pennant
    c.fillStyle = cfg.attCol;
    c.beginPath(); c.moveTo(padX, 5); c.lineTo(padX + 9, 8.5); c.lineTo(padX, 13); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 0.6; c.stroke();

    // Right banner pennant
    c.fillStyle = cfg.defCol;
    c.beginPath(); c.moveTo(w - padX, 5); c.lineTo(w - padX - 9, 8.5); c.lineTo(w - padX, 13); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 0.6; c.stroke();

    // Unit count pills next to banners
    c.font = '700 10px "Chakra Petch", "Trebuchet MS", sans-serif';
    const attCntW = c.measureText(attCntStr).width + 8;
    const defCntW = c.measureText(defCntStr).width + 8;

    // Left count badge (right next to left banner)
    c.fillStyle = 'rgba(14,19,28,0.82)';
    rrect(c, padX + 12, 3.5, attCntW, 11.5, 4); c.fill();
    c.strokeStyle = rgba(cfg.attCol, 0.75); c.lineWidth = 0.8; c.stroke();
    c.fillStyle = '#f4f7fb'; c.textAlign = 'center';
    c.fillText(attCntStr, padX + 12 + attCntW * 0.5, 9.5);

    // Right count badge (right next to right banner)
    c.fillStyle = 'rgba(14,19,28,0.82)';
    rrect(c, w - padX - 12 - defCntW, 3.5, defCntW, 11.5, 4); c.fill();
    c.strokeStyle = rgba(cfg.defCol, 0.75); c.lineWidth = 0.8; c.stroke();
    c.fillStyle = '#f4f7fb'; c.textAlign = 'center';
    c.fillText(defCntStr, w - padX - 12 - defCntW * 0.5, 9.5);

    // Army names neatly fitted between count badges and center
    c.font = '600 10.5px "Sora", system-ui, sans-serif';
    const leftNameX = padX + 15 + attCntW;
    const rightNameX = w - padX - 15 - defCntW;
    const availHalf = Math.max(24, (mid - 4) - leftNameX);
    const availRight = Math.max(24, rightNameX - (mid + 4));

    const attLabel = (cfg.boss && cfg.attIsMonster ? '★ ' : '') + cfg.attName;
    const defLabel = cfg.defName + (cfg.boss && cfg.defIsMonster ? ' ★' : '');

    c.fillStyle = '#eef2f8';
    c.textAlign = 'left';
    c.fillText(fitText(c, attLabel, availHalf), leftNameX, 9.5);
    c.textAlign = 'right';
    c.fillText(fitText(c, defLabel, availRight), rightNameX, 9.5);

    // Row 2: Power Tug-of-War Bar with A & D numbers flanking it
    const aStr = fmtNum(cfg.A);
    const dStr = fmtNum(cfg.D);
    c.font = '700 9.5px "Chakra Petch", "Trebuchet MS", sans-serif';
    const numW = Math.max(26, Math.max(c.measureText(aStr).width, c.measureText(dStr).width) + 6);

    const barX = padX + numW + 2;
    const barW = Math.max(40, w - (padX + numW + 2) * 2);
    const barY = 19.5;
    const barH = 6.5;
    const splitX = barX + barW * clamp(st.barVal, 0.04, 0.96);

    // Flanking power numbers
    c.textAlign = 'left';
    c.fillStyle = mixCol(cfg.attCol, 0.25);
    c.fillText(aStr, padX, barY + barH * 0.5 + 0.5);
    c.textAlign = 'right';
    c.fillStyle = mixCol(cfg.defCol, 0.25);
    c.fillText(dStr, w - padX, barY + barH * 0.5 + 0.5);

    // Bar track & rounded clip
    c.save();
    rrect(c, barX, barY, barW, barH, 3.2);
    c.fillStyle = 'rgba(12,16,24,0.88)';
    c.fill();
    c.clip();

    // Left (attacker) fill
    c.fillStyle = cfg.attCol;
    c.fillRect(barX, barY, splitX - barX, barH);
    // Right (defender) fill
    c.fillStyle = cfg.defCol;
    c.fillRect(splitX, barY, barX + barW - splitX, barH);
    // Glossy top highlight strip
    c.fillStyle = 'rgba(255,255,255,0.28)';
    c.fillRect(barX, barY, barW, barH * 0.42);
    c.restore();

    // Frame border
    c.strokeStyle = 'rgba(255,255,255,0.28)';
    c.lineWidth = 0.85;
    rrect(c, barX, barY, barW, barH, 3.2);
    c.stroke();

    // Glowing clash diamond marker at the tug split point
    const clashing = t >= 0.85 && t < 3.8;
    const dSz = clashing ? 3.8 + Math.sin(t * 22) * 0.7 : 3.2;
    c.fillStyle = '#fffbe8';
    c.beginPath();
    c.moveTo(splitX, barY + barH * 0.5 - dSz);
    c.lineTo(splitX + dSz * 0.8, barY + barH * 0.5);
    c.lineTo(splitX, barY + barH * 0.5 + dSz);
    c.lineTo(splitX - dSz * 0.8, barY + barH * 0.5);
    c.closePath(); c.fill();
    c.strokeStyle = INK; c.lineWidth = 0.8; c.stroke();
  }

  function drawResultBanner(st, c, w, h, t) {
    const cfg = st.cfg;
    const u = clamp((t - 3.95) / 0.52, 0, 1);
    const sc = lerp(0.55, 1.0, easeBack(u));
    const alpha = smooth(u * 1.4);
    const cy = h * 0.30;
    const word = cfg.playerWon ? 'VICTORY' : 'DEFEAT';

    c.save();
    c.globalAlpha = alpha;

    // Subtle dramatic ribbon band across the sky behind the word
    const bandH = 30;
    const bg = c.createLinearGradient(0, cy - bandH * 0.5, w, cy - bandH * 0.5);
    bg.addColorStop(0, 'rgba(12,16,24,0)');
    bg.addColorStop(0.22, 'rgba(12,16,24,0.68)');
    bg.addColorStop(0.5, 'rgba(12,16,24,0.78)');
    bg.addColorStop(0.78, 'rgba(12,16,24,0.68)');
    bg.addColorStop(1, 'rgba(12,16,24,0)');
    c.fillStyle = bg;
    c.fillRect(0, cy - bandH * 0.5, w, bandH);

    // Thin gold/crimson accent rules framing ribbon
    const lineCol = cfg.playerWon ? 'rgba(244,208,79,0.65)' : 'rgba(236,84,83,0.65)';
    const lg = c.createLinearGradient(w * 0.14, 0, w * 0.86, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, lineCol);
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = lg;
    c.fillRect(w * 0.14, cy - bandH * 0.5, w * 0.72, 1.3);
    c.fillRect(w * 0.14, cy + bandH * 0.5 - 1.3, w * 0.72, 1.3);

    // Scaled bold display word
    c.translate(w * 0.5, cy + 1);
    c.scale(sc, sc);
    c.font = '800 24px "Chakra Petch", "Trebuchet MS", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';

    // Glow halo
    c.shadowColor = cfg.playerWon ? 'rgba(244,208,79,0.55)' : 'rgba(232,70,70,0.55)';
    c.shadowBlur = 12;

    // Crisp dark ink outline
    c.lineWidth = 4.2;
    c.strokeStyle = '#140f14';
    c.lineJoin = 'round';
    c.strokeText(word, 0, 0);

    // Lustrous metallic gold (VICTORY) or bold crimson (DEFEAT) gradient fill
    const tg = c.createLinearGradient(0, -12, 0, 12);
    if (cfg.playerWon) {
      tg.addColorStop(0, '#fff7c2');
      tg.addColorStop(0.45, '#f4d04f');
      tg.addColorStop(1, '#cf8f1e');
    } else {
      tg.addColorStop(0, '#ffb0a8');
      tg.addColorStop(0.45, '#ef5855');
      tg.addColorStop(1, '#a82328');
    }
    c.fillStyle = tg;
    c.fillText(word, 0, 0);

    c.restore();
  }

  /* =========================================================================
     PUBLIC API & SHARED rAF LOOP
     ========================================================================= */
  const active = [];
  let rafId = 0;
  let timerId = 0;
  let lastTickNow = 0;

  function pump(ts) {
    if (!active.length) return;
    const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : (ts || Date.now());
    lastTickNow = now;
    for (let i = active.length - 1; i >= 0; i--) {
      const st = active[i];
      if (!st.lastTs) st.lastTs = now;
      let rawDt = (now - st.lastTs) / 1000;
      st.lastTs = now;
      if (!isFinite(rawDt) || rawDt <= 0) rawDt = 0.016;
      // Step in small fixed chunks so virtual-time jumps or frame drops advance accurately
      let rem = Math.min(rawDt, 8.0);
      try {
        while (rem > 0.0001) {
          const stepDt = rem > 0.035 ? 0.033 : rem;
          stepBattle(st, stepDt);
          rem -= stepDt;
        }
        drawBattle(st);
      } catch (err) {
        if (typeof console !== 'undefined') console.error('[battleView]', err);
        active.splice(i, 1);
      }
    }
  }

  function tickLoop(ts) {
    rafId = 0;
    pump(ts);
    if (active.length && typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(tickLoop);
    } else if (!active.length && timerId) {
      clearInterval(timerId);
      timerId = 0;
    }
  }

  function stop(canvas) {
    if (canvas) {
      for (let i = active.length - 1; i >= 0; i--) {
        if (active[i].canvas === canvas) active.splice(i, 1);
      }
    } else {
      active.length = 0;
    }
    if (!active.length) {
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      rafId = 0;
      if (timerId && typeof clearInterval === 'function') clearInterval(timerId);
      timerId = 0;
    }
  }

  function play(canvas, data) {
    if (typeof document === 'undefined' || !canvas || typeof canvas.getContext !== 'function') return;
    try {
      stop(canvas);
      const st = createBattle(canvas, data);
      drawBattle(st);
      active.push(st);
      if (!rafId && typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(tickLoop);
      }
      if (!timerId && typeof setInterval === 'function') {
        timerId = setInterval(function () {
          if (!active.length) { clearInterval(timerId); timerId = 0; return; }
          const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          if (now - lastTickNow >= 180) pump(now);
        }, 200);
      }
    } catch (err) {
      if (typeof console !== 'undefined') console.error('[battleView.play]', err);
    }
  }

  F.battleView = { play, stop };
})(FH);
