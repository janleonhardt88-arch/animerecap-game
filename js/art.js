'use strict';
/* Fusehold art: painterly anime-fantasy canvas 2D renderer.
   Terrain prerender, cached map sprites, animated hold diorama. */
(function (F) {
  const TS = 32; F.TS = TS;
  const TAU = Math.PI * 2;
  const INK = '#261b18';
  const INK_SOFT = 'rgba(38,27,24,.55)';

  /* ---------- color & geometry helpers ---------- */
  const iconCache = {};
  F.icon = function (t) {
    if (!iconCache[t]) iconCache[t] = new Path2D((F.ICON && F.ICON[t]) || 'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z');
    return iconCache[t];
  };
  function hexRGB(hex) {
    if (!hex || hex[0] !== '#') return [150, 150, 150];
    let s = hex.slice(1);
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    const n = parseInt(s, 16) || 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  F.mix = function (hex, amt) {
    let [r, g, b] = hexRGB(hex);
    if (amt < 0) { const k = Math.max(0, 1 + amt); r *= k; g *= k; b *= k; }
    else { const k = Math.min(1, amt); r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  };
  function rgba(hex, a) {
    const [r, g, b] = hexRGB(hex);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function tri(c, ax, ay, bx, by, cx, cy) {
    c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.lineTo(cx, cy); c.closePath(); c.fill();
  }
  function ell(c, x, y, rx, ry) {
    c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU); c.fill();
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
  F.drawIcon = function (c, type, x, y, r, col) {
    c.save(); c.translate(x - r, y - r); c.scale(r / 12, r / 12);
    c.fillStyle = col; c.fill(F.icon(type)); c.restore();
  };

  /* ---------- subtle painterly paper grain pattern ---------- */
  let paperPattern = null;
  function getPaperPattern(ctx) {
    if (paperPattern) return paperPattern;
    const sz = 128, pc = document.createElement('canvas');
    pc.width = pc.height = sz;
    const g = pc.getContext('2d'), img = g.createImageData(sz, sz), d = img.data;
    const rnd = F.rng(77123);
    for (let y = 0; y < sz; y++) {
      for (let x = 0; x < sz; x++) {
        // soft diagonal brushstroke weave + fine paper tooth
        const weave = Math.sin((x + y) * 0.35) * 8 + Math.sin((x - y * 0.7) * 0.22) * 6;
        const v = clamp(128 + weave + (rnd() - 0.5) * 34, 0, 255);
        const o = (y * sz + x) * 4;
        d[o] = v; d[o + 1] = v - 2; d[o + 2] = v - 5; d[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    paperPattern = ctx.createPattern(pc, 'repeat');
    return paperPattern;
  }

  /* =====================================================================
     TERRAIN PRERENDER (N*TS x N*TS offscreen canvas, runs once per game)
     ===================================================================== */
  // Rich anime-fantasy biome palette (RGB triples for fast pixel blending)
  const BIOME_RGB = [
    [28, 92, 134],    // 0 sea (overridden by depth ramp)
    [232, 206, 146],  // 1 beach (warm sunlit sand)
    [122, 188, 86],   // 2 meadow (lush celadon-emerald)
    [76, 138, 66],    // 3 forest (deep moss floor)
    [78, 114, 94],    // 4 marsh (moody teal-olive)
    [158, 174, 96],   // 5 hills (warm sage-ochre)
    [122, 124, 136],  // 6 mountains (cool blue-slate)
    [186, 198, 214]   // 7 peaks (alpine stone-snow)
  ];

  F.renderTerrain = function (W) {
    const N = F.N, S = 6, GW = N * S, rnd = F.rng((W.seed || 1) + 99);
    const hgt = W.hgt, terr = W.terr;

    // 1. Bilinear height grid + biome blend + top-left golden hillshade
    const tiny = document.createElement('canvas');
    tiny.width = tiny.height = GW;
    const tc = tiny.getContext('2d'), img = tc.createImageData(GW, GW), data = img.data;
    const hBuf = new Float32Array(GW * GW);

    const hAt = (x, y) => hgt[clamp(y, 0, N - 1) * N + clamp(x, 0, N - 1)];
    const tAt = (x, y) => terr[clamp(y, 0, N - 1) * N + clamp(x, 0, N - 1)];

    // Precompute smooth bilinear height buffer for accurate gradient hillshade
    for (let py = 0; py < GW; py++) {
      const fy = (py + 0.5) / S - 0.5;
      const y0 = Math.floor(fy), ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      for (let px = 0; px < GW; px++) {
        const fx = (px + 0.5) / S - 0.5;
        const x0 = Math.floor(fx), tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const h00 = hAt(x0, y0), h10 = hAt(x0 + 1, y0);
        const h01 = hAt(x0, y0 + 1), h11 = hAt(x0 + 1, y0 + 1);
        hBuf[py * GW + px] = lerp(lerp(h00, h10, sx), lerp(h01, h11, sx), sy);
      }
    }

    for (let py = 0; py < GW; py++) {
      const fy = (py + 0.5) / S - 0.5;
      const y0 = Math.floor(fy), ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      const pm = Math.max(0, py - 1) * GW, pp = Math.min(GW - 1, py + 1) * GW, pc = py * GW;
      for (let px = 0; px < GW; px++) {
        const fx = (px + 0.5) / S - 0.5;
        const x0 = Math.floor(fx), tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);

        const v = hBuf[pc + px];
        const grain = (rnd() - 0.5) * 7;
        let r, g, b;

        if (v < 0.30) {
          // Multi-band anime ocean: deep sapphire -> cerulean -> luminous turquoise shallows
          if (v > 0.289) {
            // Painterly organic shoreline surf foam right along the contour
            const u = clamp((v - 0.289) / 0.011, 0, 1);
            const ripple = 0.5 + 0.5 * Math.sin(px * 0.26 + py * 0.19 + Math.sin(py * 0.09) * 2.5);
            const foam = clamp(u * 0.72 + ripple * 0.32 * u, 0, 1);
            r = lerp(128, 244, foam); g = lerp(218, 253, foam); b = lerp(224, 255, foam);
          } else if (v > 0.268) {
            const u = (v - 0.268) / 0.021;
            const band = Math.sin(v * 210 + (px - py) * 0.15) * 0.5 + 0.5;
            r = lerp(66, 128, u) + band * 14; g = lerp(176, 218, u) + band * 12; b = lerp(194, 224, u) + band * 8;
          } else if (v > 0.215) {
            const u = (v - 0.215) / 0.053;
            r = lerp(36, 66, u); g = lerp(122, 176, u); b = lerp(164, 194, u);
          } else {
            const u = clamp((v + 0.12) / 0.335, 0, 1);
            r = lerp(19, 36, u); g = lerp(54, 122, u); b = lerp(92, 164, u);
          }
          // Subtle underwater contour shimmer
          const wave = Math.sin(v * 90 + (px + py) * 0.09) * 3.2;
          r += wave * 0.5 + grain * 0.35;
          g += wave * 0.8 + grain * 0.4;
          b += wave * 0.9 + grain * 0.4;
        } else {
          // Blend only neighboring land biomes so sea never bleeds onto beach
          const w00 = (1 - sx) * (1 - sy), w10 = sx * (1 - sy), w01 = (1 - sx) * sy, w11 = sx * sy;
          const ts = [tAt(x0, y0), tAt(x0 + 1, y0), tAt(x0, y0 + 1), tAt(x0 + 1, y0 + 1)];
          const ws = [w00, w10, w01, w11];
          let wsum = 0; r = 0; g = 0; b = 0;
          for (let i = 0; i < 4; i++) {
            const bi = ts[i];
            if (bi === 0) continue;
            const col = BIOME_RGB[bi] || BIOME_RGB[2];
            r += col[0] * ws[i]; g += col[1] * ws[i]; b += col[2] * ws[i];
            wsum += ws[i];
          }
          if (wsum < 0.001) {
            r = BIOME_RGB[1][0]; g = BIOME_RGB[1][1]; b = BIOME_RGB[1][2];
          } else {
            r /= wsum; g /= wsum; b /= wsum;
          }

          // Wet-sand shoreline rim
          if (v < 0.314) {
            const wet = 1 - (v - 0.30) / 0.014;
            r = lerp(r, 176, wet * 0.55); g = lerp(g, 152, wet * 0.5); b = lerp(b, 104, wet * 0.45);
          }
          // Alpine snow dust at high elevation
          if (v > 0.76) {
            const sn = clamp((v - 0.76) / 0.14, 0, 1);
            r = lerp(r, 232, sn * 0.72); g = lerp(g, 240, sn * 0.74); b = lerp(b, 248, sn * 0.78);
          }

          // Directional hillshade from top-left (-0.7, -0.7): warm sunlit highlights, cool indigo shadows
          const xm = Math.max(0, px - 1), xp = Math.min(GW - 1, px + 1);
          const gx = (hBuf[pc + xp] - hBuf[pc + xm]) * 18;
          const gy = (hBuf[pp + px] - hBuf[pm + px]) * 18;
          const shade = clamp(-(gx * 0.72 + gy * 0.72), -0.45, 0.45);
          if (shade > 0) {
            // Warm golden sunlight shift
            r += shade * 58; g += shade * 50; b += shade * 18;
          } else {
            // Cool blue-violet ambient shadow shift
            const sh = -shade;
            r -= sh * 54; g -= sh * 42; b -= sh * 14;
          }

          // Subtle painterly variation
          const patch = Math.sin(px * 0.11 + py * 0.07) * Math.cos(px * 0.06 - py * 0.12) * 7;
          r += patch + grain; g += patch * 1.1 + grain; b += patch * 0.6 + grain * 0.8;
        }

        const o = (pc + px) * 4;
        data[o] = clamp(r, 0, 255);
        data[o + 1] = clamp(g, 0, 255);
        data[o + 2] = clamp(b, 0, 255);
        data[o + 3] = 255;
      }
    }
    tc.putImageData(img, 0, 0);

    const cv = document.createElement('canvas');
    cv.width = cv.height = N * TS;
    const c = cv.getContext('2d');
    c.imageSmoothingEnabled = true;
    c.drawImage(tiny, 0, 0, N * TS, N * TS);

    // 2. Subtle painted paper/canvas grain overlay
    c.save();
    c.globalAlpha = 0.075;
    c.globalCompositeOperation = 'overlay';
    c.fillStyle = getPaperPattern(c);
    c.fillRect(0, 0, N * TS, N * TS);
    c.restore();

    // 3. Delicate open-sea wavelets & shallow sparkles (shoreline foam is baked smoothly along v-contours above)
    c.lineCap = 'round';
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const k = y * N + x;
        if (terr[k] !== 0) continue;
        const v = hgt[k];
        if (v < 0.27 && rnd() < 0.36) {
          const wx = x * TS + 4 + rnd() * 18, wy = y * TS + 6 + rnd() * 20;
          const wl = 8 + rnd() * 8;
          c.strokeStyle = v > 0.19 ? 'rgba(220,250,255,.24)' : 'rgba(165,218,245,.16)';
          c.lineWidth = 1.25;
          c.beginPath();
          c.moveTo(wx, wy);
          c.quadraticCurveTo(wx + wl * 0.35, wy - 2.4, wx + wl * 0.65, wy);
          c.quadraticCurveTo(wx + wl * 0.85, wy + 1.3, wx + wl, wy - 0.7);
          c.stroke();
        }
      }
    }

    // Track hold tiles so tall trees/rocks leave a neat sunlit clearing around holds
    const holdClear = new Uint8Array(N * N);
    if (W.holds) {
      for (const h of W.holds) {
        const hx = Math.floor(h.x), hy = Math.floor(h.y);
        if (hx >= 0 && hx < N && hy >= 0 && hy < N) {
          holdClear[hy * N + hx] = 1;
          // Soft worn clearing apron around hold base
          const cx = (h.x + 0.5) * TS, cy = (h.y + 0.5) * TS + 4;
          const g = c.createRadialGradient(cx, cy, 4, cx, cy, 24);
          g.addColorStop(0, 'rgba(214,192,140,.42)');
          g.addColorStop(1, 'rgba(214,192,140,0)');
          c.fillStyle = g; ell(c, cx, cy, 24, 15);
        }
      }
    }

    // 4. Painterly biome props, row-by-row for natural vertical overlap
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const k = y * N + x, t = terr[k], px = x * TS, py = y * TS, v = hgt[k];
        if (t === 0) continue;

        if (t === 1) {
          // Warm sand ripples, shells, pebbles & dune grass
          c.strokeStyle = 'rgba(176,144,88,.26)'; c.lineWidth = 1;
          for (let i = 0; i < 2; i++) {
            const sx = px + 4 + rnd() * 18, sy = py + 6 + rnd() * 20;
            c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(sx + 5, sy - 1.5, sx + 10, sy); c.stroke();
          }
          for (let i = 0; i < 4; i++) {
            c.fillStyle = i === 0 ? 'rgba(255,248,230,.5)' : 'rgba(148,116,64,.3)';
            ell(c, px + 3 + rnd() * 26, py + 3 + rnd() * 26, 1.1, 0.8);
          }
        } else if (t === 2) {
          // Sunlit anime meadow: layered grass tufts & wildflower clusters
          for (let i = 0; i < 4; i++) {
            const gx = px + 4 + rnd() * 24, gy = py + 7 + rnd() * 22;
            grassTuft(c, gx, gy, 3.8 + rnd() * 2);
          }
          if (rnd() < 0.34) {
            const cols = ['#ffe76a', '#fff9e6', '#ff9ab8', '#90d8ff'];
            const fc = cols[Math.floor(rnd() * cols.length)];
            const fx = px + 6 + rnd() * 18, fy = py + 6 + rnd() * 18;
            c.fillStyle = fc;
            for (let i = 0; i < 3; i++) ell(c, fx + (rnd() - 0.5) * 9, fy + (rnd() - 0.5) * 7, 1.4, 1.1);
          }
          // Occasional solitary meadow bush
          if (!holdClear[k] && rnd() < 0.08) {
            bush(c, px + 8 + rnd() * 16, py + 12 + rnd() * 14, 4.5 + rnd() * 2);
          }
        } else if (t === 3) {
          // Lush varied forest clusters (skip direct center if hold sits here)
          const count = holdClear[k] ? 1 : (3 + (rnd() < 0.5 ? 1 : 0));
          const pts = [];
          for (let i = 0; i < count; i++) {
            let tx = px + 4 + rnd() * 24, ty = py + 8 + rnd() * 22;
            if (holdClear[k]) { tx = px + (rnd() < 0.5 ? 3 : 29); ty = py + 5; }
            pts.push([tx, ty]);
          }
          pts.sort((a, b) => a[1] - b[1]);
          for (const [tx, ty] of pts) {
            const pick = rnd();
            if (pick < 0.54) pineTree(c, tx, ty, 7.5 + rnd() * 4.5);
            else if (pick < 0.945) oakTree(c, tx, ty, 6.2 + rnd() * 3.5, 0);
            else if (pick < 0.98) oakTree(c, tx, ty, 6 + rnd() * 3, 1); // golden autumn oak
            else oakTree(c, tx, ty, 6 + rnd() * 2.8, 2); // rare soft sakura accent
          }
        } else if (t === 4) {
          // Marsh: organic sky-tinted water pockets, mossy hummocks, cattails & sedge reeds
          if (rnd() < 0.72) {
            const mx = px + 6 + rnd() * 20, my = py + 9 + rnd() * 15;
            const rw = 5.5 + rnd() * 6, rh = 2.6 + rnd() * 2.4;
            c.fillStyle = 'rgba(28,48,50,.55)'; ell(c, mx, my + 0.8, rw + 1.2, rh + 0.9);
            const pg = c.createLinearGradient(mx, my - rh, mx, my + rh);
            pg.addColorStop(0, '#5ea2a8'); pg.addColorStop(1, '#315b66');
            c.fillStyle = pg; ell(c, mx, my, rw, rh);
            // Satellite puddle to break oval uniformity
            if (rnd() < 0.55) {
              const sx = mx + (rnd() - 0.5) * rw * 1.4, sy = my + (rnd() - 0.5) * rh * 1.3;
              ell(c, sx, sy, rw * 0.52, rh * 0.58);
            }
            c.fillStyle = 'rgba(218,248,255,.4)'; ell(c, mx - rw * 0.22, my - rh * 0.25, rw * 0.32, rh * 0.22);
            if (rnd() < 0.6) { c.fillStyle = '#5ba152'; ell(c, mx + rw * 0.22, my + 0.4, 2, 1.2); }
          }
          for (let i = 0; i < 6; i++) {
            const rx = px + 3 + rnd() * 26, ry = py + 7 + rnd() * 23;
            const lean = (rnd() - 0.5) * 3.4;
            c.strokeStyle = i % 2 ? '#80a254' : '#557640'; c.lineWidth = 1.1;
            c.beginPath(); c.moveTo(rx, ry); c.quadraticCurveTo(rx + lean * 0.5, ry - 4.2, rx + lean, ry - 8); c.stroke();
            if (i < 2) {
              c.strokeStyle = '#5e3c26'; c.lineWidth = 1.9;
              c.beginPath(); c.moveTo(rx + lean * 0.7, ry - 5); c.lineTo(rx + lean, ry - 8); c.stroke();
            }
          }
        } else if (t === 5) {
          // Sculpted rolling hills with sunlit warm ridge & cool shaded flank
          for (let i = 0; i < 2; i++) {
            const hx = px + 7 + rnd() * 18, hy = py + 15 + rnd() * 13, hw = 10 + rnd() * 6.5;
            c.fillStyle = 'rgba(34,44,30,.18)'; ell(c, hx + 2, hy + 1, hw * 0.95, 3.2);
            const hg = c.createLinearGradient(hx - hw, hy - hw * 0.6, hx + hw * 0.8, hy);
            hg.addColorStop(0, '#c6d67a'); hg.addColorStop(0.55, '#9ab05d'); hg.addColorStop(1, '#687b48');
            c.fillStyle = hg;
            c.beginPath(); c.ellipse(hx, hy, hw, hw * 0.58, 0, Math.PI, 0); c.closePath(); c.fill();
            // Sunlit crest highlight
            c.strokeStyle = 'rgba(248,255,195,.38)'; c.lineWidth = 1.1;
            c.beginPath(); c.ellipse(hx, hy, hw * 0.94, hw * 0.53, 0, Math.PI * 1.12, Math.PI * 1.62); c.stroke();
          }
          if (!holdClear[k] && rnd() < 0.35) {
            const bx = px + 6 + rnd() * 20, by = py + 10 + rnd() * 16;
            c.fillStyle = '#8b8e8f'; ell(c, bx, by, 2.8, 1.8);
            c.fillStyle = '#c4c7c2'; ell(c, bx - 0.8, by - 0.5, 1.3, 0.9);
          }
        } else {
          // Mountains (t===6) & Peaks (t===7)
          const big = t === 7;
          const n = big ? 1 : (rnd() < 0.55 ? 2 : 1);
          for (let i = 0; i < n; i++) {
            const mx = px + 16 + (rnd() - 0.5) * (big ? 10 : 14);
            const my = py + 26 + rnd() * 5;
            const mw = (big ? 42 : 30) + rnd() * 9;
            const mh = (big ? 40 : 26) + rnd() * 9;
            mountainPeak(c, mx, my, mw, mh, big || v > 0.74, rnd);
          }
        }
      }
    }
    return cv;
  };

  function grassTuft(c, x, y, h) {
    c.strokeStyle = 'rgba(54,116,42,.55)'; c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x, y); c.quadraticCurveTo(x - 2, y - h * 0.6, x - 3, y - h);
    c.moveTo(x, y); c.quadraticCurveTo(x + 0.3, y - h * 0.7, x + 0.6, y - h * 1.15);
    c.moveTo(x, y); c.quadraticCurveTo(x + 2, y - h * 0.55, x + 3.2, y - h * 0.9);
    c.stroke();
    c.strokeStyle = 'rgba(182,232,102,.48)';
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x - 1.2, y - h * 0.65, x - 1.8, y - h); c.stroke();
  }
  function bush(c, x, y, s) {
    c.fillStyle = 'rgba(20,38,24,.24)'; ell(c, x + 1.5, y + 1, s * 1.1, s * 0.45);
    c.fillStyle = '#3b7b3c'; ell(c, x, y - s * 0.35, s, s * 0.75);
    c.fillStyle = '#6eb44f'; ell(c, x - s * 0.25, y - s * 0.55, s * 0.6, s * 0.45);
    c.fillStyle = '#aee268'; ell(c, x - s * 0.35, y - s * 0.7, s * 0.3, s * 0.22);
  }
  function pineTree(c, x, y, s) {
    c.fillStyle = 'rgba(18,32,28,.28)'; ell(c, x + 2.4, y + 1.2, s * 0.7, s * 0.28);
    c.fillStyle = '#5c3c24'; c.fillRect(x - 1.1, y - s * 0.38, 2.2, s * 0.42);
    // 3 tiered boughs for classic anime conifer silhouette
    for (let i = 0; i < 3; i++) {
      const by = y - s * (0.28 + i * 0.42), ty = by - s * (0.78 - i * 0.08);
      const bw = s * (0.72 - i * 0.14);
      // Cool shaded right side
      c.fillStyle = '#24583c';
      tri(c, x, ty, x + bw, by, x - bw, by);
      // Warm sunlit left side
      c.fillStyle = i === 2 ? '#59a64c' : '#3e8544';
      tri(c, x, ty, x - bw, by, x - bw * 0.05, by + 0.5);
    }
    // Crisp dark base edge
    c.strokeStyle = 'rgba(20,42,30,.35)'; c.lineWidth = 0.7;
    c.beginPath(); c.moveTo(x - s * 0.7, y - s * 0.28); c.lineTo(x + s * 0.7, y - s * 0.28); c.stroke();
  }
  function oakTree(c, x, y, s, style) {
    c.fillStyle = 'rgba(18,32,26,.28)'; ell(c, x + 2.5, y + 1.2, s * 0.9, s * 0.34);
    c.fillStyle = '#5c3c24'; c.fillRect(x - 1.2, y - s * 0.85, 2.4, s * 0.9);
    const dark = style === 2 ? '#a8647c' : style === 1 ? '#9e6224' : '#2a633b';
    const mid = style === 2 ? '#e2a0b4' : style === 1 ? '#d8983a' : '#4a9346';
    const lit = style === 2 ? '#fad8e2' : style === 1 ? '#f6d268' : '#8ed05c';
    // Layered foliage puffs
    c.fillStyle = dark;
    ell(c, x + s * 0.28, y - s * 1.12, s * 0.78, s * 0.65);
    ell(c, x - s * 0.28, y - s * 1.15, s * 0.75, s * 0.62);
    c.fillStyle = mid;
    ell(c, x, y - s * 1.38, s * 0.88, s * 0.72);
    ell(c, x - s * 0.32, y - s * 1.32, s * 0.62, s * 0.52);
    // Warm sunlit top-left highlight puff
    c.fillStyle = lit;
    ell(c, x - s * 0.3, y - s * 1.58, s * 0.46, s * 0.36);
    c.strokeStyle = 'rgba(24,38,26,.32)'; c.lineWidth = 0.75;
    c.beginPath(); c.arc(x, y - s * 1.32, s * 0.9, 0.2, Math.PI - 0.2); c.stroke();
  }
  function mountainPeak(c, x, y, w, h, snow, rnd) {
    // Ground ambient shadow
    c.fillStyle = 'rgba(24,32,52,.22)'; ell(c, x + 4, y + 1, w * 0.56, 4.5);
    // Subtle jagged ridge offset
    const ridgeX = x + (rnd() - 0.5) * w * 0.14;
    const midY = y - h * 0.45;
    // Cool indigo-slate shaded right face
    const sg = c.createLinearGradient(x, y - h, x + w * 0.5, y);
    sg.addColorStop(0, '#5a637a'); sg.addColorStop(1, '#464d63');
    c.fillStyle = sg;
    c.beginPath(); c.moveTo(x, y - h); c.lineTo(x + w * 0.5, y); c.lineTo(x - w * 0.5, y); c.closePath(); c.fill();
    // Warm sunlit stone left face
    const lg = c.createLinearGradient(x - w * 0.45, y, x, y - h);
    lg.addColorStop(0, '#969492'); lg.addColorStop(1, '#c4bfb6');
    c.fillStyle = lg;
    c.beginPath();
    c.moveTo(x, y - h); c.lineTo(ridgeX, midY); c.lineTo(x - w * 0.06, y); c.lineTo(x - w * 0.5, y);
    c.closePath(); c.fill();
    // Secondary spur crag for silhouette richness
    c.fillStyle = '#535b70';
    tri(c, x + w * 0.15, y - h * 0.52, x + w * 0.52, y, x + w * 0.05, y);
    c.fillStyle = '#8b8a8e';
    tri(c, x + w * 0.15, y - h * 0.52, x + w * 0.18, y, x + w * 0.02, y);
    // Crisp sunlit snowcap with sky-blue shadow half
    if (snow) {
      c.fillStyle = '#bfd4ea';
      c.beginPath();
      c.moveTo(x, y - h);
      c.lineTo(x + w * 0.21, y - h * 0.6);
      c.lineTo(x + w * 0.09, y - h * 0.65);
      c.lineTo(ridgeX * 0.5 + x * 0.5, y - h * 0.55);
      c.lineTo(x - w * 0.21, y - h * 0.62);
      c.closePath(); c.fill();

      c.fillStyle = '#f6faff';
      c.beginPath();
      c.moveTo(x, y - h);
      c.lineTo(ridgeX * 0.5 + x * 0.5, y - h * 0.55);
      c.lineTo(x - w * 0.09, y - h * 0.64);
      c.lineTo(x - w * 0.21, y - h * 0.62);
      c.closePath(); c.fill();
    }
    // Delicate ridge outline
    c.strokeStyle = 'rgba(35,38,54,.38)'; c.lineWidth = 0.85;
    c.beginPath(); c.moveTo(x - w * 0.5, y); c.lineTo(x, y - h); c.lineTo(x + w * 0.5, y); c.stroke();
  }

  /* =====================================================================
     MAP SPRITES (cached static bases + cheap animated overlays)
     ===================================================================== */
  const SPR_SCALE = 2; // 2x offscreen rasterization for crisp mobile DPR
  const holdCache = {};
  const lairCache = {};
  const nodeCache = {};

  function makeSprite(w, h, drawFn) {
    const cv = document.createElement('canvas');
    cv.width = w * SPR_SCALE; cv.height = h * SPR_SCALE;
    const g = cv.getContext('2d');
    g.scale(SPR_SCALE, SPR_SCALE);
    drawFn(g);
    return { cv, w, h };
  }

  function stoneWallRect(c, x, y, w, h, lightCol, shadeCol) {
    c.fillStyle = lightCol; c.fillRect(x, y, w, h);
    c.fillStyle = shadeCol; c.fillRect(x + w * 0.52, y, w * 0.48, h);
    c.strokeStyle = INK_SOFT; c.lineWidth = 0.8; c.strokeRect(x, y, w, h);
  }
  function spireRoof(c, x, y, w, h, col) {
    c.fillStyle = col;
    tri(c, x - w / 2, y, x, y - h, x + w / 2, y);
    c.fillStyle = F.mix(col, -0.32);
    tri(c, x, y - h, x + w / 2, y, x + w * 0.04, y);
    c.fillStyle = F.mix(col, 0.28);
    tri(c, x, y - h, x - w * 0.45, y, x - w * 0.14, y);
    c.strokeStyle = INK_SOFT; c.lineWidth = 0.8;
    c.beginPath(); c.moveTo(x - w / 2, y); c.lineTo(x, y - h); c.lineTo(x + w / 2, y); c.closePath(); c.stroke();
  }

  function renderHoldSprite(rank, col) {
    const W = 72, H = 76, ox = W / 2, oy = H - 14;
    const r = clamp(rank | 0, 1, 7);
    const roofDark = F.mix(col, -0.22);
    return makeSprite(W, H, c => {
      const s = 10 + r * 1.5;
      // Soft grounded drop shadow
      c.fillStyle = 'rgba(18,22,34,.36)';
      ell(c, ox + 1.5, oy + 2.5, s * 1.35, s * 0.44);

      if (r === 1) {
        // RANK 1: CAMP — Cozy adventurer pavilion tents & glowing campfire
        // Side tents
        for (const [dx, dy, tw, th] of [[-11, -1, 10, 9], [11, 0, 9, 8]]) {
          c.fillStyle = '#e8dec5'; tri(c, ox + dx - tw / 2, oy + dy, ox + dx, oy + dy - th, ox + dx + tw / 2, oy + dy);
          c.fillStyle = '#c4b698'; tri(c, ox + dx, oy + dy - th, ox + dx + tw / 2, oy + dy, ox + dx + 1, oy + dy);
          c.strokeStyle = INK_SOFT; c.lineWidth = 0.7;
          c.beginPath(); c.moveTo(ox + dx - tw / 2, oy + dy); c.lineTo(ox + dx, oy + dy - th); c.lineTo(ox + dx + tw / 2, oy + dy); c.stroke();
        }
        // Main owner-colored pavilion tent
        c.fillStyle = '#f2e8d2'; c.fillRect(ox - 7.5, oy - 7, 15, 7);
        c.fillStyle = 'rgba(0,0,0,.14)'; c.fillRect(ox, oy - 7, 7.5, 7);
        spireRoof(c, ox, oy - 7, 18, 12, col);
        // Tent opening
        c.fillStyle = '#38261a'; tri(c, ox - 2.6, oy, ox, oy - 6, ox + 2.6, oy);
        // Tiny warm campfire in front
        c.fillStyle = 'rgba(255,150,40,.32)'; ell(c, ox + 5.5, oy + 1.5, 4.2, 2.2);
        c.fillStyle = '#ff9830'; ell(c, ox + 5.5, oy + 0.8, 1.8, 2);
        c.fillStyle = '#fff098'; ell(c, ox + 5.5, oy + 1.2, 0.9, 1);
      } else if (r === 2) {
        // RANK 2: HAMLET — Wooden palisade + timber longhouse
        // Back wooden stakes
        for (let i = -5; i <= 5; i++) {
          const sx = ox + i * 3.1;
          c.fillStyle = i > 0 ? '#7a5434' : '#966b43';
          c.fillRect(sx - 1.3, oy - 9, 2.6, 9);
          tri(c, sx - 1.3, oy - 9, sx, oy - 11.5, sx + 1.3, oy - 9);
        }
        // Timber-framed hall
        stoneWallRect(c, ox - 8, oy - 15, 16, 11, '#dfd0b4', '#b9a684');
        // Timber beams
        c.strokeStyle = '#634328'; c.lineWidth = 0.9;
        c.beginPath(); c.moveTo(ox - 8, oy - 10); c.lineTo(ox + 8, oy - 10); c.moveTo(ox, oy - 15); c.lineTo(ox, oy - 4); c.stroke();
        spireRoof(c, ox, oy - 15, 20, 11, col);
        // Front palisade with gate gap
        for (const i of [-5, -4, -3, -2, 2, 3, 4, 5]) {
          const sx = ox + i * 3.1;
          c.fillStyle = i > 0 ? '#6e4a2c' : '#8b613c';
          c.fillRect(sx - 1.3, oy - 6.5, 2.6, 7.5);
          tri(c, sx - 1.3, oy - 6.5, sx, oy - 8.8, sx + 1.3, oy - 6.5);
        }
        c.fillStyle = '#ffe082'; c.fillRect(ox - 5, oy - 13, 2.2, 2.2); c.fillRect(ox + 2.8, oy - 13, 2.2, 2.2);
      } else if (r === 3) {
        // RANK 3: VILLAGE — Palisade + wooden corner towers + manor
        stoneWallRect(c, ox - 15, oy - 8, 30, 8, '#a67b50', '#845d3a');
        for (const sx of [-1, 1]) {
          const tx = ox + sx * 13;
          stoneWallRect(c, tx - 3.5, oy - 15, 7, 15, '#b68a5c', '#8f6740');
          spireRoof(c, tx, oy - 15, 9.5, 7.5, roofDark);
        }
        // Manor house
        stoneWallRect(c, ox - 7.5, oy - 18, 15, 14, '#e6dcc8', '#c6b9a0');
        spireRoof(c, ox, oy - 18, 19, 12, col);
        c.fillStyle = '#3b291c'; rrect(c, ox - 2.3, oy - 6, 4.6, 6, 2); c.fill();
        c.fillStyle = '#ffe58c'; c.fillRect(ox - 4.8, oy - 14, 2.4, 2.8); c.fillRect(ox + 2.4, oy - 14, 2.4, 2.8);
      } else {
        // RANKS 4..7: TOWN -> CITY -> CITADEL -> KINGDOM (evolving stone castle)
        const ww = 28 + (r - 4) * 5;
        const wh = 9 + (r - 4) * 1.4;
        const isRoyal = r >= 6;
        const wallL = isRoyal ? '#f0ece2' : '#dbd2c1';
        const wallR = isRoyal ? '#c9c5bd' : '#b2a896';

        // Rear spires for City / Citadel / Kingdom
        if (r >= 5) {
          for (const sx of [-1, 1]) {
            const rx = ox + sx * (ww * 0.28);
            const rh = 24 + (r - 5) * 4.5;
            stoneWallRect(c, rx - 3.6, oy - rh, 7.2, rh - 4, wallL, wallR);
            spireRoof(c, rx, oy - rh, 10, 10 + (r - 5) * 2, roofDark);
            if (isRoyal) { c.fillStyle = '#f4d04f'; ell(c, rx, oy - rh - 10 - (r - 5) * 2, 1.2, 1.2); }
          }
        }

        // Curtain wall + crenellations
        stoneWallRect(c, ox - ww / 2, oy - wh, ww, wh, wallL, wallR);
        const merlons = 5 + (r - 4);
        for (let i = 0; i < merlons; i++) {
          const mx = ox - ww / 2 + 1 + i * (ww - 2) / merlons;
          c.fillStyle = i > merlons / 2 ? wallR : wallL;
          c.fillRect(mx, oy - wh - 2.5, (ww - 2) / merlons - 1.8, 2.5);
        }

        // Central Keep
        const kw = 13 + (r - 4) * 1.8;
        const kh = 21 + (r - 4) * 4.2;
        stoneWallRect(c, ox - kw / 2, oy - kh, kw, kh, isRoyal ? '#f8f5ee' : '#eae2d2', wallR);
        // Gold trim band on Citadel / Kingdom
        if (isRoyal) {
          c.fillStyle = '#e5b94c'; c.fillRect(ox - kw / 2, oy - kh + 2, kw, 1.6);
        }
        spireRoof(c, ox, oy - kh, kw + 5, 12 + (r - 4) * 2.2, col);

        // Flanking corner towers
        const tw = 6.5 + (r - 4) * 0.7;
        const th = 16 + (r - 4) * 2.6;
        for (const sx of [-1, 1]) {
          const tx = ox + sx * (ww / 2 - tw * 0.35);
          stoneWallRect(c, tx - tw / 2, oy - th, tw, th, wallL, wallR);
          spireRoof(c, tx, oy - th, tw + 3.2, 8.5 + (r - 4) * 1.3, sx < 0 ? col : roofDark);
          // Warm tower slit window
          c.fillStyle = '#ffe58c'; c.fillRect(tx - 0.9, oy - th + 3.5, 1.8, 3.2);
        }

        // Arched wooden/iron gatehouse
        c.fillStyle = '#3a291e';
        c.beginPath(); c.arc(ox, oy - 4.2, 3.2, Math.PI, 0); c.lineTo(ox + 3.2, oy); c.lineTo(ox - 3.2, oy); c.closePath(); c.fill();
        c.strokeStyle = isRoyal ? '#e5b94c' : '#857c6f'; c.lineWidth = 0.9; c.stroke();

        // Warm glowing castle windows
        c.fillStyle = '#ffe892';
        c.fillRect(ox - 3.6, oy - kh + 6, 2.2, 3.4);
        c.fillRect(ox + 1.4, oy - kh + 6, 2.2, 3.4);
        if (r >= 6) {
          // Royal stained rose window
          c.fillStyle = '#7ad4ff'; ell(c, ox, oy - kh + 12.5, 2.2, 2.2);
          c.strokeStyle = '#f2c14e'; c.lineWidth = 0.7; c.stroke();
        }
      }
    });
  }

  F.drawHold = function (c, x, y, rank, col, shield) {
    const r = clamp(rank | 0, 1, 7);
    const key = r + '_' + col;
    if (!holdCache[key]) {
      if (Object.keys(holdCache).length > 80) { for (const k in holdCache) delete holdCache[k]; }
      holdCache[key] = renderHoldSprite(r, col);
    }
    const sp = holdCache[key];
    c.drawImage(sp.cv, x - sp.w / 2, y - (sp.h - 14), sp.w, sp.h);

    // Animated fluttering banner at top spire
    const now = performance.now();
    const wave = Math.sin(now / 260 + x * 0.1) * 1.4;
    const tipY = r === 1 ? y - 19 : r === 2 ? y - 26 : r === 3 ? y - 30 : y - (33 + (r - 4) * 6.4);
    c.strokeStyle = '#382a20'; c.lineWidth = 1.1;
    c.beginPath(); c.moveTo(x, tipY + 1); c.lineTo(x, tipY - 9.5); c.stroke();
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(x, tipY - 9.5);
    c.quadraticCurveTo(x + 4.5, tipY - 10 + wave, x + 9, tipY - 8 + wave * 0.8);
    c.lineTo(x + 7.2, tipY - 6.3 + wave * 0.6);
    c.lineTo(x + 9, tipY - 4.8 + wave * 0.8);
    c.quadraticCurveTo(x + 4.5, tipY - 5.2 + wave * 0.4, x, tipY - 4.5);
    c.closePath(); c.fill();
    c.fillStyle = '#f8df7c'; ell(c, x, tipY - 9.8, 1.1, 1.1);

    // Kingdom floating crown halo
    if (r >= 7) {
      const hy = tipY - 13.5 + Math.sin(now / 420) * 1.2;
      c.fillStyle = 'rgba(244,208,79,.32)'; ell(c, x, hy, 5.5, 5.5);
      c.fillStyle = '#ffe988';
      c.beginPath(); c.moveTo(x, hy - 3.2); c.lineTo(x + 2.2, hy); c.lineTo(x, hy + 2.8); c.lineTo(x - 2.2, hy); c.closePath(); c.fill();
    }

    // Animated anime magical ward dome
    if (shield) {
      const s = 11 + r * 1.55;
      const cy = y - s * (r >= 6 ? 0.82 : 0.62);
      const rx = s * 1.55, ry = s * (r >= 6 ? 1.48 : 1.34);
      const pulse = 0.78 + 0.22 * Math.sin(now / 480 + x);
      const sg = c.createRadialGradient(x - rx * 0.25, cy - ry * 0.3, rx * 0.15, x, cy, rx);
      sg.addColorStop(0, 'rgba(200,242,255,.04)');
      sg.addColorStop(0.68, 'rgba(110,205,255,.10)');
      sg.addColorStop(1, 'rgba(135,222,255,' + (0.34 * pulse).toFixed(2) + ')');
      c.fillStyle = sg; ell(c, x, cy, rx, ry);

      c.strokeStyle = 'rgba(165,230,255,' + (0.68 * pulse).toFixed(2) + ')';
      c.lineWidth = 1.6;
      c.beginPath(); c.ellipse(x, cy, rx, ry, 0, 0, TAU); c.stroke();

      // Glossy anime highlight arc on upper-left of bubble
      c.strokeStyle = 'rgba(240,252,255,.65)'; c.lineWidth = 1.3;
      c.beginPath(); c.ellipse(x, cy, rx * 0.88, ry * 0.86, 0, Math.PI * 1.12, Math.PI * 1.48); c.stroke();

      // Orbiting arcane mote
      const a = now / 900 + x;
      c.fillStyle = '#e4f8ff';
      ell(c, x + Math.cos(a) * rx, cy + Math.sin(a) * ry, 1.5, 1.5);
    }
  };

  /* ---------- Lairs (Den / Grove / Warren / Roost) ---------- */
  function renderLairSprite(tier, type, empty) {
    const W = 64, H = 64, ox = W / 2, oy = H - 14;
    const s = 9 + tier * 1.35;
    const tcol = (F.TCOL && F.TCOL[tier]) || '#a4adb3';
    return makeSprite(W, H, c => {
      // Ground shadow
      c.fillStyle = 'rgba(14,16,26,.34)'; ell(c, ox + 1.5, oy + 2, s * 1.32, s * 0.42);
      const rockL = empty ? '#787570' : '#85776b';
      const rockD = empty ? '#595753' : '#584c45';
      const rockH = empty ? '#96938d' : '#a89a8c';

      if (type === 'heavy') {
        // DEN: Massive boulder cavern with mossy crags & tusk stones
        c.fillStyle = rockD;
        c.beginPath(); c.moveTo(ox - s * 1.25, oy); c.lineTo(ox - s * 0.9, oy - s * 0.92);
        c.lineTo(ox - s * 0.15, oy - s * 1.18); c.lineTo(ox + s * 0.72, oy - s * 0.95);
        c.lineTo(ox + s * 1.22, oy); c.closePath(); c.fill();
        // Sunlit left facet
        c.fillStyle = rockL;
        c.beginPath(); c.moveTo(ox - s * 1.25, oy); c.lineTo(ox - s * 0.9, oy - s * 0.92);
        c.lineTo(ox - s * 0.15, oy - s * 1.18); c.lineTo(ox + s * 0.12, oy - s * 0.55);
        c.lineTo(ox - s * 0.25, oy); c.closePath(); c.fill();
        // Highlight ridge
        c.fillStyle = rockH;
        tri(c, ox - s * 0.85, oy - s * 0.88, ox - s * 0.15, oy - s * 1.16, ox - s * 0.2, oy - s * 0.72);
        // Dark cave mouth
        c.fillStyle = '#151014';
        c.beginPath(); c.ellipse(ox - s * 0.05, oy, s * 0.52, s * 0.62, 0, Math.PI, 0); c.fill();
        // Craggy stone teeth framing entrance
        if (!empty) {
          c.fillStyle = '#ddd3be';
          tri(c, ox - s * 0.58, oy, ox - s * 0.7, oy - s * 0.42, ox - s * 0.42, oy - s * 0.08);
          tri(c, ox + s * 0.48, oy, ox + s * 0.62, oy - s * 0.38, ox + s * 0.34, oy - s * 0.08);
        }
      } else if (type === 'archer') {
        // GROVE: Twisted ancient briar-wood arch with lush canopy crown
        c.fillStyle = empty ? '#5a524a' : '#5a3b26';
        c.beginPath();
        c.moveTo(ox - s * 1.12, oy); c.quadraticCurveTo(ox - s * 0.95, oy - s * 1.05, ox, oy - s * 1.18);
        c.quadraticCurveTo(ox + s * 0.95, oy - s * 1.05, ox + s * 1.12, oy);
        c.closePath(); c.fill();
        // Lush leafy spirit-bough crown
        const leafD = empty ? '#546052' : '#245c3c', leafM = empty ? '#6e7c6a' : '#3f8c4d', leafL = empty ? '#869480' : '#7ac862';
        c.fillStyle = leafD;
        ell(c, ox - s * 0.68, oy - s * 0.88, s * 0.58, s * 0.46);
        ell(c, ox + s * 0.68, oy - s * 0.84, s * 0.58, s * 0.46);
        c.fillStyle = leafM; ell(c, ox, oy - s * 1.15, s * 0.86, s * 0.56);
        c.fillStyle = leafL; ell(c, ox - s * 0.26, oy - s * 1.32, s * 0.46, s * 0.3);
        if (!empty) {
          c.fillStyle = tcol;
          ell(c, ox - s * 0.5, oy - s * 1.05, 1.9, 1.9);
          ell(c, ox + s * 0.46, oy - s * 0.92, 1.7, 1.7);
        }
        // Hollow opening
        c.fillStyle = '#121514';
        c.beginPath(); c.ellipse(ox, oy, s * 0.46, s * 0.58, 0, Math.PI, 0); c.fill();
      } else if (type === 'swift') {
        // WARREN: Sharp jagged rocky fangs leaning over shadowy burrow
        c.fillStyle = rockD;
        c.beginPath();
        c.moveTo(ox - s * 1.25, oy); c.lineTo(ox - s * 0.88, oy - s * 1.16);
        c.lineTo(ox - s * 0.26, oy - s * 0.64); c.lineTo(ox + s * 0.08, oy - s * 1.32);
        c.lineTo(ox + s * 0.45, oy - s * 0.72); c.lineTo(ox + s * 0.96, oy - s * 1.06);
        c.lineTo(ox + s * 1.25, oy); c.closePath(); c.fill();
        c.fillStyle = rockL;
        tri(c, ox - s * 1.25, oy, ox - s * 0.88, oy - s * 1.16, ox - s * 0.4, oy);
        tri(c, ox - s * 0.26, oy, ox + s * 0.08, oy - s * 1.32, ox + s * 0.1, oy);
        c.fillStyle = '#141118';
        c.beginPath(); c.ellipse(ox - s * 0.04, oy, s * 0.48, s * 0.56, 0, Math.PI, 0); c.fill();
      } else {
        // ROOST (flyer): Towering crag spire crowned with woven branch nest
        c.fillStyle = rockD;
        c.beginPath(); c.moveTo(ox - s * 0.88, oy); c.lineTo(ox - s * 0.42, oy - s * 1.22);
        c.lineTo(ox + s * 0.42, oy - s * 1.22); c.lineTo(ox + s * 0.9, oy); c.closePath(); c.fill();
        c.fillStyle = rockL;
        c.beginPath(); c.moveTo(ox - s * 0.88, oy); c.lineTo(ox - s * 0.42, oy - s * 1.22);
        c.lineTo(ox, oy - s * 1.22); c.lineTo(ox - s * 0.08, oy); c.closePath(); c.fill();
        // Woven twig nest bowl perched on spire
        c.fillStyle = empty ? '#63594e' : '#654428';
        ell(c, ox, oy - s * 1.22, s * 0.86, s * 0.34);
        c.fillStyle = '#191318';
        ell(c, ox, oy - s * 1.28, s * 0.56, s * 0.18);
        c.strokeStyle = '#472f1b'; c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(ox - s * 1.0, oy - s * 1.14); c.lineTo(ox - s * 0.38, oy - s * 1.32);
        c.moveTo(ox + s * 0.98, oy - s * 1.12); c.lineTo(ox + s * 0.38, oy - s * 1.30);
        c.stroke();
      }
      // Subtle ink outline on base
      c.strokeStyle = INK_SOFT; c.lineWidth = 0.8;
      c.beginPath(); c.moveTo(ox - s * 1.15, oy); c.lineTo(ox + s * 1.15, oy); c.stroke();
    });
  }

  F.drawLair = function (c, x, y, tier, type, empty, t) {
    const ti = clamp(tier | 0, 0, 5);
    const s = 9 + ti * 1.35;
    const tcol = (F.TCOL && F.TCOL[ti]) || '#a4adb3';
    const time = t || 0;

    // Animated tier aura ring on ground
    const pulse = 0.72 + 0.28 * Math.sin(time / 420 + x * 0.13);
    c.save();
    if (!empty) {
      const ag = c.createRadialGradient(x, y, s * 0.4, x, y, s * 1.65);
      ag.addColorStop(0, rgba(tcol, 0.28 * pulse));
      ag.addColorStop(1, rgba(tcol, 0));
      c.fillStyle = ag; ell(c, x, y + 1, s * 1.65, s * 0.62);
    }
    c.strokeStyle = rgba(tcol, empty ? 0.3 : 0.88 * pulse);
    c.lineWidth = empty ? 1.4 : 2;
    c.beginPath(); c.ellipse(x, y + 1, s * 1.45, s * 0.5, 0, 0, TAU); c.stroke();
    c.restore();

    // Cached lair silhouette
    const key = ti + '_' + type + '_' + (empty ? 1 : 0);
    if (!lairCache[key]) lairCache[key] = renderLairSprite(ti, type, empty);
    const sp = lairCache[key];
    c.drawImage(sp.cv, x - sp.w / 2, y - (sp.h - 14), sp.w, sp.h);

    // Glowing eyes & tier embers when active
    if (!empty) {
      const blink = Math.sin(time / 1100 + x * 0.37) > -0.92;
      if (blink) {
        const glow = 0.65 + 0.35 * Math.sin(time / 280 + x);
        const ey = type === 'flyer' ? y - s * 1.28 : y - s * 0.32;
        const ex = type === 'heavy' || type === 'swift' ? x - s * 0.05 : x;
        c.fillStyle = 'rgba(255,90,60,' + (0.35 * glow).toFixed(2) + ')';
        ell(c, ex - 2.3, ey, 2.4, 1.8); ell(c, ex + 2.3, ey, 2.4, 1.8);
        c.fillStyle = 'rgba(255,215,110,' + glow.toFixed(2) + ')';
        ell(c, ex - 2.3, ey, 1.1, 0.9); ell(c, ex + 2.3, ey, 1.1, 0.9);
      }
      if (ti >= 2) {
        for (let i = 0; i < 2; i++) {
          const p = ((time / 1400) + i * 0.5 + x * 0.01) % 1;
          const sx = x + Math.sin(p * 6 + i * 3 + x) * s * 0.65;
          const sy = y - s * 0.3 - p * s * 1.3;
          c.fillStyle = rgba(tcol, (1 - p) * 0.75);
          ell(c, sx, sy, 1.3, 1.3);
        }
      }
    }

    // Crisp framed species emblem above lair
    const by = y - s * 1.54 - (type === 'flyer' || type === 'archer' ? 3.5 : 0);
    c.fillStyle = 'rgba(15,20,30,.9)'; ell(c, x, by, 7.2, 7.2);
    c.strokeStyle = empty ? 'rgba(138,143,152,.5)' : tcol;
    c.lineWidth = 1.3; c.beginPath(); c.arc(x, by, 7.2, 0, TAU); c.stroke();
    F.drawIcon(c, type, x, by, 4.5, empty ? '#8a8f98' : tcol);
  };

  /* ---------- Resource Nodes (wood, stone, iron, gold) ---------- */
  function renderNodeSprite(res) {
    const W = 44, H = 42, ox = W / 2, oy = H - 10;
    return makeSprite(W, H, c => {
      c.fillStyle = 'rgba(16,20,30,.32)'; ell(c, ox + 1, oy + 2, 12.5, 4.4);

      if (res === 'wood') {
        // Lumber camp: stacked timber logs + chopping stump with glinting axe
        for (const [dx, dy] of [[-5.5, -2], [3.5, -2], [-1, -7.5]]) {
          c.fillStyle = '#6c4424';
          rrect(c, ox + dx - 5, oy + dy - 3.5, 11, 6.2, 2.8); c.fill();
          c.fillStyle = '#8b5c34';
          rrect(c, ox + dx - 5, oy + dy - 3.5, 11, 3.2, 2); c.fill();
          c.fillStyle = '#e5be84'; ell(c, ox + dx - 3.8, oy + dy - 0.5, 2.7, 2.9);
          c.strokeStyle = '#9c6c3c'; c.lineWidth = 0.7;
          c.beginPath(); c.arc(ox + dx - 3.8, oy + dy - 0.5, 1.4, 0, TAU); c.stroke();
          c.strokeStyle = INK_SOFT; c.lineWidth = 0.7;
          rrect(c, ox + dx - 5, oy + dy - 3.5, 11, 6.2, 2.8); c.stroke();
        }
        // Stump + silver axe
        c.fillStyle = '#7d5230'; c.fillRect(ox + 6.5, oy - 5, 5, 5);
        c.fillStyle = '#dfb578'; ell(c, ox + 9, oy - 5, 2.6, 1.3);
        c.strokeStyle = '#5a3a20'; c.lineWidth = 1.4;
        c.beginPath(); c.moveTo(ox + 9, oy - 6); c.lineTo(ox + 13, oy - 12); c.stroke();
        c.fillStyle = '#dce6ef'; tri(c, ox + 7.5, oy - 6, ox + 11, oy - 8.5, ox + 10, oy - 5);
      } else if (res === 'stone') {
        // Quarry: stepped cut ashlar limestone blocks + timber hoist
        const blocks = [[-10.5, -7, 9.5, 7, '#b7b3a8', '#908c82'], [0, -7, 10, 7, '#a8a49a', '#848078'], [-6, -13.5, 11, 6.8, '#d4d0c4', '#aba69b']];
        for (const [bx, by, bw, bh, c1, c2] of blocks) {
          c.fillStyle = c1; c.fillRect(ox + bx, oy + by, bw, bh);
          c.fillStyle = c2; c.fillRect(ox + bx + bw * 0.55, oy + by, bw * 0.45, bh);
          c.fillStyle = 'rgba(255,255,245,.45)'; c.fillRect(ox + bx, oy + by, bw, 1.6);
          c.strokeStyle = INK_SOFT; c.lineWidth = 0.8; c.strokeRect(ox + bx, oy + by, bw, bh);
        }
        // Timber crane boom
        c.strokeStyle = '#724c2a'; c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(ox + 7, oy - 1); c.lineTo(ox + 7, oy - 15); c.lineTo(ox + 1, oy - 17); c.stroke();
      } else if (res === 'iron') {
        // Iron mine: dark ironstone crag with timber mine portal & copper-orange iron veins
        c.fillStyle = '#4a4e5c';
        c.beginPath(); c.moveTo(ox - 12, oy); c.lineTo(ox - 7.5, oy - 12); c.lineTo(ox + 2.5, oy - 15);
        c.lineTo(ox + 11.5, oy - 6); c.lineTo(ox + 12, oy); c.closePath(); c.fill();
        c.fillStyle = '#6c7284';
        c.beginPath(); c.moveTo(ox - 12, oy); c.lineTo(ox - 7.5, oy - 12); c.lineTo(ox + 2.5, oy - 15);
        c.lineTo(ox - 1, oy - 4); c.lineTo(ox - 3, oy); c.closePath(); c.fill();
        // Mine entrance timber frame
        c.fillStyle = '#181920'; c.fillRect(ox - 4.5, oy - 8, 7, 8);
        c.strokeStyle = '#7c522e'; c.lineWidth = 1.8;
        c.beginPath(); c.moveTo(ox - 5, oy); c.lineTo(ox - 5, oy - 8.5); c.lineTo(ox + 3, oy - 8.5); c.lineTo(ox + 3, oy); c.stroke();
        // Metallic ore glints
        c.fillStyle = '#e88b48';
        c.fillRect(ox - 8.5, oy - 7, 2.4, 2.2); c.fillRect(ox + 5, oy - 9.5, 2.6, 2.4); c.fillRect(ox + 6.5, oy - 4.5, 2.2, 2);
        c.fillStyle = '#ffd19c';
        c.fillRect(ox - 8.5, oy - 7, 1.1, 1); c.fillRect(ox + 5, oy - 9.5, 1.2, 1);
      } else {
        // Gold vein: dark quartz rock bursting with luminous faceted gold crystals
        c.fillStyle = '#5e5850';
        c.beginPath(); c.moveTo(ox - 11, oy); c.lineTo(ox - 6, oy - 9); c.lineTo(ox + 5, oy - 10); c.lineTo(ox + 11, oy); c.closePath(); c.fill();
        // Faceted gold nuggets & spires
        const nuggets = [[-6, -3.5, 4.8], [4.5, -3.5, 5], [-0.5, -8.5, 5.4]];
        for (const [dx, dy, r] of nuggets) {
          c.fillStyle = '#c4861c';
          c.beginPath(); c.moveTo(ox + dx, oy + dy - r); c.lineTo(ox + dx + r * 0.9, oy + dy);
          c.lineTo(ox + dx + r * 0.4, oy + dy + r * 0.6); c.lineTo(ox + dx - r * 0.6, oy + dy + r * 0.5);
          c.lineTo(ox + dx - r * 0.9, oy + dy - r * 0.2); c.closePath(); c.fill();
          c.fillStyle = '#f8c842';
          tri(c, ox + dx, oy + dy - r, ox + dx + r * 0.2, oy + dy + r * 0.2, ox + dx - r * 0.85, oy + dy - r * 0.15);
          c.fillStyle = '#fff5b5';
          tri(c, ox + dx, oy + dy - r, ox + dx - r * 0.1, oy + dy - r * 0.2, ox + dx - r * 0.65, oy + dy - r * 0.3);
          c.strokeStyle = 'rgba(84,48,8,.55)'; c.lineWidth = 0.7; c.stroke();
        }
      }
    });
  }

  F.drawNode = function (c, x, y, res, ownerCol) {
    if (ownerCol) {
      // Subtle territory control ring
      c.fillStyle = rgba(ownerCol, 0.18); ell(c, x, y + 1, 14, 5.2);
      c.strokeStyle = rgba(ownerCol, 0.7); c.lineWidth = 1.2;
      c.beginPath(); c.ellipse(x, y + 1, 14, 5.2, 0, 0, TAU); c.stroke();
    }
    if (!nodeCache[res]) nodeCache[res] = renderNodeSprite(res);
    const sp = nodeCache[res];
    c.drawImage(sp.cv, x - sp.w / 2, y - (sp.h - 10), sp.w, sp.h);

    if (res === 'gold') {
      // Tiny animated 4-point anime sparkle on gold vein
      const p = Math.max(0, Math.sin(performance.now() / 360 + x));
      if (p > 0.3) {
        const sx = x - 1, sy = y - 12, sr = 2.6 * p;
        c.fillStyle = 'rgba(255,252,215,' + p.toFixed(2) + ')';
        c.beginPath();
        c.moveTo(sx, sy - sr); c.lineTo(sx + sr * 0.28, sy - sr * 0.28);
        c.lineTo(sx + sr, sy); c.lineTo(sx + sr * 0.28, sy + sr * 0.28);
        c.lineTo(sx, sy + sr); c.lineTo(sx - sr * 0.28, sy + sr * 0.28);
        c.lineTo(sx - sr, sy); c.lineTo(sx - sr * 0.28, sy - sr * 0.28);
        c.closePath(); c.fill();
      }
    }

    if (ownerCol) {
      const wave = Math.sin(performance.now() / 280 + x) * 1.1;
      const fx = x + 10.5, fy = y;
      c.strokeStyle = '#33261d'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx, fy - 19); c.stroke();
      c.fillStyle = ownerCol;
      c.beginPath();
      c.moveTo(fx, fy - 19);
      c.quadraticCurveTo(fx + 4.5, fy - 19.5 + wave, fx + 9, fy - 17.5 + wave);
      c.lineTo(fx + 7, fy - 15.8 + wave * 0.6);
      c.lineTo(fx + 9, fy - 14 + wave);
      c.lineTo(fx, fy - 14);
      c.closePath(); c.fill();
      c.strokeStyle = INK_SOFT; c.lineWidth = 0.6; c.stroke();
      c.fillStyle = '#f8df7c'; ell(c, fx, fy - 19.2, 1.1, 1.1);
    }
  };

  /* ---------- Marching Parties ---------- */
  F.drawParty = function (c, x, y, col, type, n, t, hostile) {
    const time = t || 0;
    const bob = Math.abs(Math.sin(time / 145 + x * 0.3)) * -2.2;
    const wave = Math.sin(time / 170 + x) * 1.5;

    // Ground shadow + hostile crimson threat glow
    if (hostile) {
      const pulse = 0.65 + 0.35 * Math.sin(time / 240);
      const hg = c.createRadialGradient(x, y, 2, x, y, 14);
      hg.addColorStop(0, 'rgba(255,64,54,' + (0.55 * pulse).toFixed(2) + ')');
      hg.addColorStop(1, 'rgba(255,40,40,0)');
      c.fillStyle = hg; ell(c, x, y + 1, 14, 7.5);
    }
    c.fillStyle = 'rgba(12,16,26,.36)'; ell(c, x, y + 3.5, 9.5, 3.2);

    // Two tiny flanking marching soldiers behind the main crest
    for (const sx of [-1, 1]) {
      const sbob = Math.abs(Math.sin(time / 145 + x * 0.3 + sx * 1.4)) * -1.8;
      const fx = x + sx * 6.5, fy = y + 1.5 + sbob;
      c.fillStyle = hostile ? '#7a2024' : F.mix(col, -0.2);
      ell(c, fx, fy - 2.5, 2.3, 2.8);
      c.fillStyle = hostile ? '#ff9482' : '#f7e6c8';
      ell(c, fx, fy - 5.5, 1.6, 1.6);
    }

    // Fluttering war banner behind crest
    const bx = x + 3, by = y - 10 + bob;
    c.strokeStyle = '#382a20'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(bx, y + 1 + bob); c.lineTo(bx, by - 9); c.stroke();
    c.fillStyle = hostile ? '#d93636' : col;
    c.beginPath();
    c.moveTo(bx, by - 9);
    c.quadraticCurveTo(bx + 5, by - 9.5 + wave, bx + 9.5, by - 7.5 + wave);
    c.lineTo(bx + 7.5, by - 5.8 + wave * 0.6);
    c.lineTo(bx + 9.5, by - 4 + wave);
    c.lineTo(bx, by - 4.2);
    c.closePath(); c.fill();

    // Main token emblem
    const cy = y - 6 + bob;
    if (hostile) {
      // Spiky crimson monster war-crest
      c.fillStyle = '#3a0e12';
      c.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + time / 1800, r = i % 2 ? 6.8 : 10.5;
        const px = x + Math.cos(a) * r, py = cy + Math.sin(a) * r;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath(); c.fill();
      c.fillStyle = col; ell(c, x, cy, 6.8, 6.8);
      c.strokeStyle = '#ff9882'; c.lineWidth = 1.1; c.stroke();
      F.drawIcon(c, type, x, cy, 4.4, '#1b0a0c');
    } else {
      // Crisp heraldic shield/medallion
      c.fillStyle = '#fff9ec'; ell(c, x, cy, 8.6, 8.6);
      c.fillStyle = col; ell(c, x, cy, 7.1, 7.1);
      // Glossy top-left sheen
      c.fillStyle = 'rgba(255,255,255,.28)'; ell(c, x - 2, cy - 2.5, 3.6, 2.2);
      c.strokeStyle = INK_SOFT; c.lineWidth = 0.9;
      c.beginPath(); c.arc(x, cy, 8.6, 0, TAU); c.stroke();
      F.drawIcon(c, type, x, cy, 4.4, '#141923');
    }
  };

  /* =====================================================================
     THE HOLD SCENE (400x250 CSS px painterly anime castle-town diorama)
     ===================================================================== */
  F.HOLDSLOTS = {
    hall: [0, -0.05], barracks: [-0.6, -0.24], houses: [-0.42, 0.46], totem: [-0.15, -0.62], training: [0.58, 0.44],
    forge: [0.64, -0.22], alchemy: [0.34, -0.56], tavern: [0.08, 0.66], market: [-0.74, 0.14], lookout: [-0.38, -0.58]
  };
  // Spare courtyard slots if new building keys (e.g. shrine, academy, workshop) exist in S.b
  const EXTRA_SLOTS = [
    [-0.22, 0.56], [0.36, 0.58], [0.76, 0.12], [-0.72, -0.06], [0.16, -0.62], [0.54, -0.46]
  ];

  function isoHouse(c, x, y, w, h, wall, roof, night, opts) {
    const d = w * 0.32;
    const ry = y - h, peak = w * 0.48;
    // Right shaded side wall
    c.fillStyle = F.mix(wall, -0.26);
    c.beginPath();
    c.moveTo(x + w / 2, y); c.lineTo(x + w / 2 + d, y - d * 0.45);
    c.lineTo(x + w / 2 + d, ry - d * 0.45); c.lineTo(x + w / 2, ry);
    c.closePath(); c.fill();
    // Front sunlit wall
    c.fillStyle = wall; c.fillRect(x - w / 2, ry, w, h);
    // Stone foundation plinth
    c.fillStyle = 'rgba(70,62,56,.35)'; c.fillRect(x - w / 2, y - 2.2, w, 2.2);
    // Timber framing details
    if (opts && opts.timber) {
      c.strokeStyle = 'rgba(92,62,38,.55)'; c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x - w / 2, ry + h * 0.5); c.lineTo(x + w / 2, ry + h * 0.5);
      c.moveTo(x - w * 0.25, ry); c.lineTo(x - w * 0.25, y);
      c.moveTo(x + w * 0.25, ry); c.lineTo(x + w * 0.25, y);
      c.stroke();
    }
    // Roof side slope (shaded)
    c.fillStyle = F.mix(roof, -0.24);
    c.beginPath();
    c.moveTo(x, ry - peak); c.lineTo(x + w / 2 + 2, ry + 1);
    c.lineTo(x + w / 2 + d + 2, ry - d * 0.45 + 1); c.lineTo(x + d, ry - peak - d * 0.45);
    c.closePath(); c.fill();
    // Subtle roof shingle lines
    c.strokeStyle = 'rgba(0,0,0,.15)'; c.lineWidth = 0.7;
    for (let i = 1; i <= 2; i++) {
      const f = i / 3;
      c.beginPath();
      c.moveTo(x + (w / 2 + 2) * f, ry - peak * (1 - f));
      c.lineTo(x + d + (w / 2 + 2) * f, ry - peak * (1 - f) - d * 0.45);
      c.stroke();
    }
    // Front roof gable
    c.fillStyle = roof;
    tri(c, x - w / 2 - 2.5, ry + 1, x, ry - peak, x + w / 2 + 2.5, ry + 1);
    // Sunlit left roof rim
    c.fillStyle = F.mix(roof, 0.22);
    tri(c, x - w / 2 - 2.5, ry + 1, x, ry - peak, x - w * 0.14, ry + 1);
    // Crisp anime ink outline
    c.strokeStyle = INK_SOFT; c.lineWidth = 0.85;
    c.strokeRect(x - w / 2, ry, w, h);
    c.beginPath();
    c.moveTo(x - w / 2 - 2.5, ry + 1); c.lineTo(x, ry - peak);
    c.lineTo(x + d, ry - peak - d * 0.45); c.lineTo(x + w / 2 + d + 2, ry - d * 0.45 + 1);
    c.stroke();
    // Door
    const dw = Math.max(3.5, w * 0.2), dh = Math.max(5, h * 0.56);
    c.fillStyle = '#3b281c';
    c.beginPath(); c.arc(x, y - dh + dw * 0.5, dw * 0.5, Math.PI, 0);
    c.lineTo(x + dw * 0.5, y); c.lineTo(x - dw * 0.5, y); c.closePath(); c.fill();
    // Warm windows (bright golden glow at dusk/night)
    if (w >= 16) {
      const winCol = night > 0.25 ? '#ffe378' : '#7ea8c9';
      const ww = Math.max(2.5, w * 0.14), wh = Math.max(2.8, h * 0.26);
      for (const sx of [-1, 1]) {
        const wx = x + sx * w * 0.28 - ww / 2, wy = ry + h * 0.24;
        if (night > 0.25) {
          c.fillStyle = 'rgba(255,200,80,' + (0.35 * night).toFixed(2) + ')';
          ell(c, wx + ww / 2, wy + wh / 2, ww * 1.4, wh * 1.3);
        }
        c.fillStyle = winCol; c.fillRect(wx, wy, ww, wh);
        c.strokeStyle = '#4a3525'; c.lineWidth = 0.6; c.strokeRect(wx, wy, ww, wh);
      }
    }
  }

  function smokePuffs(c, x, y, t, warm) {
    for (let i = 0; i < 4; i++) {
      const p = ((t / 1800) + i / 4) % 1;
      const sx = x + Math.sin(p * 6 + i * 1.8) * 3.5 + p * 6;
      const sy = y - p * 24;
      c.fillStyle = 'rgba(235,232,226,' + (0.48 * (1 - p)).toFixed(2) + ')';
      ell(c, sx, sy, 2 + p * 4.5, 1.8 + p * 3.6);
      if (warm && i < 2 && p < 0.45) {
        c.fillStyle = 'rgba(255,155,60,' + (0.85 * (1 - p * 2)).toFixed(2) + ')';
        ell(c, x + Math.sin(p * 15 + i) * 2.5, y - p * 18, 1.1, 1.1);
      }
    }
  }

  function badge(c, x, y, lvl, sel) {
    c.fillStyle = sel ? '#f2c14e' : 'rgba(17,22,31,.88)';
    ell(c, x, y, 7.2, 7.2);
    c.strokeStyle = sel ? '#fff6cc' : 'rgba(242,193,78,.65)';
    c.lineWidth = 1; c.beginPath(); c.arc(x, y, 7.2, 0, TAU); c.stroke();
    c.fillStyle = sel ? '#231700' : '#f2c14e';
    c.font = '700 9px "Chakra Petch",sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(lvl, x, y + 0.5);
  }

  function drawBuilding(c, k, x, y, lvl, sc, t, night) {
    const g = 1 + Math.min(lvl, 12) * 0.032;
    if (k === 'barracks') {
      isoHouse(c, x, y, 38 * sc * g, 15 * sc * g, '#d6c6a8', '#b03e32', night, { timber: true });
      // Shield crest over doorway + fluttering crimson banner
      c.fillStyle = '#f2c14e'; ell(c, x, y - 12 * sc * g, 2.8 * sc, 3.2 * sc);
      const bx = x - 18 * sc * g, by = y - 18 * sc * g;
      c.strokeStyle = '#4e3522'; c.lineWidth = 1.1;
      c.beginPath(); c.moveTo(bx, y); c.lineTo(bx, by); c.stroke();
      const wv = Math.sin(t / 240 + x) * 1.4;
      c.fillStyle = '#d14338';
      c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + 8 * sc, by + 1.5 * sc + wv); c.lineTo(bx, by + 4.5 * sc); c.closePath(); c.fill();
      return 30 * sc * g;
    }
    if (k === 'houses') {
      isoHouse(c, x - 9 * sc, y - 5 * sc, 18 * sc * g, 11 * sc * g, '#ebe0c6', '#c86e36', night, { timber: true });
      smokePuffs(c, x - 4 * sc, y - 22 * sc * g, t + 400, false);
      isoHouse(c, x + 9 * sc, y + 3 * sc, 19 * sc * g, 11.5 * sc * g, '#e0d0b0', '#b85c2d', night, { timber: true });
      return 25 * sc * g;
    }
    if (k === 'totem') {
      const h = (28 + Math.min(lvl, 10) * 2.4) * sc;
      // Stone dais
      c.fillStyle = '#9e998f'; ell(c, x, y, 11 * sc, 4 * sc);
      c.fillStyle = '#c5c0b4'; ell(c, x, y - 1.5 * sc, 9 * sc, 3 * sc);
      // Carved totem pillar
      c.fillStyle = '#6c492d'; c.fillRect(x - 3.6 * sc, y - h, 7.2 * sc, h);
      c.fillStyle = '#926742'; c.fillRect(x - 3.6 * sc, y - h, 3.4 * sc, h);
      c.strokeStyle = INK_SOFT; c.lineWidth = 0.8; c.strokeRect(x - 3.6 * sc, y - h, 7.2 * sc, h);
      // Golden spread wings at crown
      c.fillStyle = '#f2c14e';
      c.beginPath();
      c.moveTo(x, y - h - 5 * sc); c.lineTo(x + 14 * sc, y - h + 4 * sc);
      c.lineTo(x + 6 * sc, y - h + 8 * sc); c.lineTo(x, y - h + 4 * sc);
      c.lineTo(x - 6 * sc, y - h + 8 * sc); c.lineTo(x - 14 * sc, y - h + 4 * sc);
      c.closePath(); c.fill(); c.stroke();
      // Pulsing war runes
      const pulse = 0.6 + 0.4 * Math.sin(t / 350);
      c.fillStyle = 'rgba(255,95,70,' + pulse.toFixed(2) + ')';
      for (let i = 1; i <= 3; i++) c.fillRect(x - 2.2 * sc, y - h * (i * 0.25), 4.4 * sc, 2.2 * sc);
      return h + 5 * sc;
    }
    if (k === 'training') {
      // Fenced sandy arena + sparring dummy + archery target
      c.fillStyle = '#d7ba80'; rrect(c, x - 19 * sc, y - 10 * sc, 38 * sc, 13 * sc, 3); c.fill();
      c.strokeStyle = '#7e5835'; c.lineWidth = 1.6;
      rrect(c, x - 19 * sc, y - 10 * sc, 38 * sc, 13 * sc, 3); c.stroke();
      // Sparring dummy
      const dx = x - 6 * sc;
      c.fillStyle = '#634328'; c.fillRect(dx - 1, y - 15 * sc, 2, 13 * sc); c.fillRect(dx - 5.5 * sc, y - 11.5 * sc, 11 * sc, 2);
      c.fillStyle = '#e5d4a6'; ell(c, dx, y - 16 * sc, 2.8 * sc, 2.8 * sc);
      // Archery bullseye target
      const ax = x + 9 * sc, ay = y - 8 * sc;
      c.strokeStyle = '#634328'; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax - 3 * sc, y); c.moveTo(ax, ay); c.lineTo(ax + 3 * sc, y); c.stroke();
      c.fillStyle = '#f4efe2'; ell(c, ax, ay, 4.2 * sc, 4.6 * sc);
      c.fillStyle = '#d9483b'; ell(c, ax, ay, 2.6 * sc, 2.9 * sc);
      c.fillStyle = '#f2c14e'; ell(c, ax, ay, 1.1 * sc, 1.2 * sc);
      return 19 * sc;
    }
    if (k === 'forge') {
      isoHouse(c, x, y, 28 * sc * g, 14 * sc * g, '#888078', '#4b4e5a', night);
      const cx = x + 9 * sc, cy = y - 14 * sc * g - 12 * sc;
      c.fillStyle = '#5e5852'; c.fillRect(cx - 3.2 * sc, cy, 6.4 * sc, 15 * sc);
      c.fillStyle = '#77706a'; c.fillRect(cx - 3.2 * sc, cy, 3 * sc, 15 * sc);
      smokePuffs(c, cx, cy, t, true);
      // Glowing hearth opening
      const fl = 0.75 + 0.25 * Math.sin(t / 130);
      c.fillStyle = 'rgba(255,130,35,' + (0.45 * fl).toFixed(2) + ')'; ell(c, x, y - 3.5 * sc, 7 * sc, 4 * sc);
      c.fillStyle = 'rgba(255,175,55,' + fl.toFixed(2) + ')'; c.fillRect(x - 3 * sc, y - 6 * sc, 6 * sc, 4 * sc);
      // Tiny anvil outside
      c.fillStyle = '#383b45'; c.fillRect(x - 16 * sc, y - 3 * sc, 5 * sc, 3 * sc);
      return 30 * sc * g;
    }
    if (k === 'alchemy') {
      const w = 17 * sc * g, h = 23 * sc * g;
      // Cylindrical arcane stone tower
      c.fillStyle = '#cec3ad'; c.fillRect(x - w / 2, y - h, w, h);
      c.fillStyle = '#a89c86'; c.fillRect(x, y - h, w / 2, h);
      c.strokeStyle = INK_SOFT; c.lineWidth = 0.85; c.strokeRect(x - w / 2, y - h, w, h);
      // Purple onion/observatory dome with golden finial
      const dg = c.createLinearGradient(x - w * 0.6, y - h - w, x + w * 0.6, y - h);
      dg.addColorStop(0, '#9d6ef0'); dg.addColorStop(1, '#583496');
      c.fillStyle = dg;
      c.beginPath(); c.ellipse(x, y - h, w * 0.64, w * 0.72, 0, Math.PI, 0); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#f2c14e';
      tri(c, x - 2 * sc, y - h - w * 0.7, x, y - h - w * 0.7 - 7 * sc, x + 2 * sc, y - h - w * 0.7);
      // Glowing emerald-aqua potion window + rising arcane sparkles
      const glow = 0.6 + 0.4 * Math.sin(t / 360);
      c.fillStyle = 'rgba(120,255,205,' + (0.35 * glow).toFixed(2) + ')'; ell(c, x, y - h * 0.56, 5.5 * sc, 5.5 * sc);
      c.fillStyle = 'rgba(175,255,220,' + glow.toFixed(2) + ')'; ell(c, x, y - h * 0.56, 2.6 * sc, 3.2 * sc);
      const sp = ((t / 1500) % 1);
      c.fillStyle = 'rgba(190,255,225,' + (1 - sp).toFixed(2) + ')';
      ell(c, x + Math.sin(sp * 7) * 5 * sc, y - h - w * 0.5 - sp * 14 * sc, 1.5, 1.5);
      return h + w * 0.7 + 7 * sc;
    }
    if (k === 'tavern') {
      isoHouse(c, x, y, 30 * sc * g, 15.5 * sc * g, '#e4cfa6', '#8d4c2c', night, { timber: true });
      smokePuffs(c, x + 6 * sc, y - 27 * sc * g, t + 900, false);
      // Swinging golden tavern signboard
      const sx = x - 18 * sc * g, sy = y - 14 * sc * g;
      c.strokeStyle = '#5c3c22'; c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(sx, y); c.lineTo(sx, sy); c.lineTo(sx - 7 * sc, sy); c.stroke();
      c.fillStyle = '#f2c14e'; c.fillRect(sx - 7.5 * sc, sy + 1, 6.5 * sc, 5.5 * sc);
      c.strokeStyle = '#5c3c22'; c.lineWidth = 0.7; c.strokeRect(sx - 7.5 * sc, sy + 1, 6.5 * sc, 5.5 * sc);
      return 28 * sc * g;
    }
    if (k === 'market') {
      for (let i = 0; i < 2; i++) {
        const sx = x - 10 * sc + i * 20 * sc, sy = y + i * 4 * sc;
        c.fillStyle = '#7e5836'; c.fillRect(sx - 8 * sc, sy - 7.5 * sc, 16 * sc, 7.5 * sc);
        // Goods crates
        c.fillStyle = i ? '#e8c45e' : '#e07a52';
        c.fillRect(sx - 5.5 * sc, sy - 9.5 * sc, 4.5 * sc, 2.5 * sc);
        c.fillStyle = i ? '#7ac98a' : '#f2e4c8';
        c.fillRect(sx + 0.5 * sc, sy - 9.5 * sc, 5 * sc, 2.5 * sc);
        // Posts
        c.strokeStyle = '#5a3a20'; c.lineWidth = 1.3;
        c.beginPath(); c.moveTo(sx - 7.5 * sc, sy - 7.5 * sc); c.lineTo(sx - 7.5 * sc, sy - 14.5 * sc);
        c.moveTo(sx + 7.5 * sc, sy - 7.5 * sc); c.lineTo(sx + 7.5 * sc, sy - 14.5 * sc); c.stroke();
        // Striped fabric canopy
        for (let j = 0; j < 4; j++) {
          c.fillStyle = j % 2 ? '#faf5e8' : (i ? '#38b5a6' : '#d94b42');
          c.fillRect(sx - 9.2 * sc + j * 4.6 * sc, sy - 15.5 * sc, 4.7 * sc, 6 * sc);
        }
        c.strokeStyle = INK_SOFT; c.lineWidth = 0.7; c.strokeRect(sx - 9.2 * sc, sy - 15.5 * sc, 18.4 * sc, 6 * sc);
      }
      return 21 * sc;
    }
    if (k === 'lookout') {
      const h = (32 + Math.min(lvl, 10) * 1.8) * sc;
      // Timber tower frame
      c.strokeStyle = '#6c492c'; c.lineWidth = 2.1;
      c.beginPath();
      c.moveTo(x - 7.5 * sc, y); c.lineTo(x - 3.5 * sc, y - h);
      c.moveTo(x + 7.5 * sc, y); c.lineTo(x + 3.5 * sc, y - h);
      c.moveTo(x - 6.2 * sc, y - h * 0.35); c.lineTo(x + 5.2 * sc, y - h * 0.65);
      c.moveTo(x + 6.2 * sc, y - h * 0.35); c.lineTo(x - 5.2 * sc, y - h * 0.65);
      c.stroke();
      // Platform & roof
      c.fillStyle = '#926740'; c.fillRect(x - 7.5 * sc, y - h - 6 * sc, 15 * sc, 6 * sc);
      c.strokeStyle = INK_SOFT; c.lineWidth = 0.8; c.strokeRect(x - 7.5 * sc, y - h - 6 * sc, 15 * sc, 6 * sc);
      spireRoof(c, x, y - h - 6 * sc, 19 * sc, 9 * sc, '#b04236');
      // Glowing scout beacon
      const glow = 0.55 + 0.45 * Math.sin(t / 300) + night * 0.5;
      c.fillStyle = 'rgba(255,220,110,' + Math.min(0.6, 0.25 * glow).toFixed(2) + ')';
      ell(c, x, y - h - 3.5 * sc, 6 * sc, 5 * sc);
      c.fillStyle = '#fff0a0'; ell(c, x, y - h - 3.5 * sc, 2 * sc, 2 * sc);
      return h + 15 * sc;
    }
    if (k === 'shrine' || k === 'temple') {
      // Marble sanctuary with glowing spirit crystal
      c.fillStyle = '#e8e4da'; c.fillRect(x - 12 * sc, y - 4 * sc, 24 * sc, 4 * sc);
      for (const sx of [-8, 8]) { c.fillStyle = '#f2eee4'; c.fillRect(x + sx * sc - 1.8 * sc, y - 18 * sc, 3.6 * sc, 14 * sc); }
      spireRoof(c, x, y - 18 * sc, 26 * sc, 9 * sc, '#3c85c8');
      const cy = y - 11 * sc + Math.sin(t / 420) * 1.5;
      c.fillStyle = 'rgba(130,220,255,.35)'; ell(c, x, cy, 5.5 * sc, 5.5 * sc);
      c.fillStyle = '#9be8ff'; tri(c, x, cy - 4 * sc, x + 2.8 * sc, cy, x - 2.8 * sc, cy);
      tri(c, x, cy + 4 * sc, x + 2.8 * sc, cy, x - 2.8 * sc, cy);
      return 27 * sc;
    }
    if (k === 'academy' || k === 'library') {
      isoHouse(c, x, y, 28 * sc * g, 16 * sc * g, '#e8e0cf', '#3968a8', night);
      c.fillStyle = '#f2c14e'; ell(c, x, y - 24 * sc * g, 3 * sc, 3 * sc);
      return 28 * sc * g;
    }
    if (k === 'workshop' || k === 'mill') {
      isoHouse(c, x, y, 26 * sc * g, 14 * sc * g, '#d4c3a4', '#6d7a58', night, { timber: true });
      // Rotating windmill / gear wheel
      const wx = x + 13 * sc, wy = y - 14 * sc;
      c.save(); c.translate(wx, wy); c.rotate(t / 1200);
      c.strokeStyle = '#6c492c'; c.lineWidth = 1.6;
      for (let i = 0; i < 4; i++) { c.rotate(Math.PI / 2); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 9 * sc); c.stroke(); }
      c.restore();
      return 26 * sc * g;
    }
    // Graceful fallback for any other unknown future building key
    isoHouse(c, x, y, 24 * sc * g, 13 * sc * g, '#ded2ba', '#5b7ea6', night, { timber: true });
    return 24 * sc * g;
  }

  function drawSkyAndBackdrop(c, w, h, dayFrac, night, t) {
    const horizon = h * 0.36;
    // Keyframe sky colors across dayFrac (0 dawn -> 0.5 noon -> 0.82 sunset -> 1 night)
    let topC, midC, horC, hillFar, hillNear;
    if (dayFrac < 0.16) {
      const u = dayFrac / 0.16;
      topC = lerpHex('#1a2548', '#3c7fd6', u);
      midC = lerpHex('#5c4678', '#7ac0f2', u);
      horC = lerpHex('#e88b76', '#f9e6bc', u);
      hillFar = lerpHex('#383e62', '#6488ad', u);
      hillNear = lerpHex('#34524c', '#579658', u);
    } else if (dayFrac < 0.66) {
      topC = '#387ed6'; midC = '#79c2f4'; horC = '#dff4e8';
      hillFar = '#6b94ba'; hillNear = '#569c56';
    } else if (dayFrac < 0.86) {
      const u = (dayFrac - 0.66) / 0.20;
      topC = lerpHex('#387ed6', '#232350', u);
      midC = lerpHex('#79c2f4', '#b85478', u);
      horC = lerpHex('#dff4e8', '#f59a54', u);
      hillFar = lerpHex('#6b94ba', '#493c64', u);
      hillNear = lerpHex('#569c56', '#3c4e44', u);
    } else {
      const u = (dayFrac - 0.86) / 0.14;
      topC = lerpHex('#232350', '#0e1630', u);
      midC = lerpHex('#b85478', '#1d2b52', u);
      horC = lerpHex('#f59a54', '#2c426a', u);
      hillFar = lerpHex('#493c64', '#1f2b48', u);
      hillNear = lerpHex('#3c4e44', '#223836', u);
    }

    const sky = c.createLinearGradient(0, 0, 0, horizon + 12);
    sky.addColorStop(0, topC); sky.addColorStop(0.58, midC); sky.addColorStop(1, horC);
    c.fillStyle = sky; c.fillRect(0, 0, w, horizon + 14);

    // Stars & crescent moon at night/twilight
    if (night > 0.18) {
      c.save();
      for (let i = 0; i < 22; i++) {
        const sx = ((i * 83 + 17) % 100) / 100 * w;
        const sy = ((i * 47 + 9) % 100) / 100 * (horizon * 0.78);
        const tw = 0.4 + 0.6 * Math.sin(t / 550 + i * 2.1);
        c.fillStyle = 'rgba(255,250,225,' + (night * tw * 0.9).toFixed(2) + ')';
        ell(c, sx, sy, i % 4 === 0 ? 1.4 : 0.9, i % 4 === 0 ? 1.4 : 0.9);
      }
      const mx = w * 0.82, my = horizon * 0.34;
      c.fillStyle = 'rgba(255,244,196,' + (night * 0.92).toFixed(2) + ')';
      ell(c, mx, my, 9, 9);
      c.fillStyle = topC; ell(c, mx + 3.5, my - 2, 8, 8);
      c.restore();
    } else {
      // Sun arc across sky
      const sunU = clamp((dayFrac - 0.04) / 0.78, 0, 1);
      const sunX = w * (0.12 + sunU * 0.76);
      const sunY = horizon - Math.sin(sunU * Math.PI) * (horizon * 0.72) - 4;
      const sg = c.createRadialGradient(sunX, sunY, 3, sunX, sunY, 30);
      sg.addColorStop(0, 'rgba(255,250,210,.95)');
      sg.addColorStop(0.35, 'rgba(255,226,145,.38)');
      sg.addColorStop(1, 'rgba(255,220,140,0)');
      c.fillStyle = sg; ell(c, sunX, sunY, 30, 30);
    }

    // Soft drifting Ghibli cumulus clouds
    const cloudCol = night > 0.45 ? 'rgba(130,152,195,.18)' : dayFrac > 0.68 ? 'rgba(255,205,175,.52)' : 'rgba(255,254,248,.72)';
    c.fillStyle = cloudCol;
    for (let i = 0; i < 4; i++) {
      const cx = (((t * (0.004 + i * 0.0012) + i * 135) % (w + 110)) - 55);
      const cy = 16 + (i % 3) * 17;
      const cs = 12 + (i % 2) * 5;
      ell(c, cx, cy, cs * 1.4, cs * 0.55);
      ell(c, cx - cs * 0.7, cy + 2, cs * 0.85, cs * 0.42);
      ell(c, cx + cs * 0.75, cy + 2.5, cs * 0.9, cs * 0.4);
    }

    // Far misty mountain silhouettes
    c.fillStyle = hillFar;
    c.beginPath(); c.moveTo(0, horizon + 10);
    const peaks = [0, 0.14, 0.28, 0.44, 0.62, 0.78, 0.92, 1];
    const pH = [12, 34, 18, 42, 20, 38, 22, 14];
    for (let i = 0; i < peaks.length; i++) c.lineTo(peaks[i] * w, horizon - pH[i]);
    c.lineTo(w, horizon + 14); c.closePath(); c.fill();

    // Midground rolling hills
    c.fillStyle = hillNear;
    c.beginPath(); c.moveTo(0, horizon + 18);
    c.quadraticCurveTo(w * 0.22, horizon - 14, w * 0.48, horizon + 4);
    c.quadraticCurveTo(w * 0.75, horizon - 18, w, horizon + 2);
    c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.fill();

    // Atmospheric mist band at horizon
    const mist = c.createLinearGradient(0, horizon - 8, 0, horizon + 24);
    mist.addColorStop(0, 'rgba(230,245,250,0)');
    mist.addColorStop(0.5, night > 0.4 ? 'rgba(60,82,126,.22)' : 'rgba(240,250,246,.34)');
    mist.addColorStop(1, 'rgba(230,245,250,0)');
    c.fillStyle = mist; c.fillRect(0, horizon - 8, w, 32);

    // Foreground sunlit meadow plateau
    const meadow = c.createLinearGradient(0, horizon + 4, 0, h);
    meadow.addColorStop(0, night > 0.4 ? '#355c3c' : '#6cb654');
    meadow.addColorStop(0.55, night > 0.4 ? '#2b4d34' : '#5aa146');
    meadow.addColorStop(1, night > 0.4 ? '#203b2a' : '#437d3a');
    c.fillStyle = meadow;
    c.beginPath();
    c.moveTo(0, horizon + 18);
    c.quadraticCurveTo(w * 0.5, horizon - 4, w, horizon + 18);
    c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.fill();

    // Framing pine & oak trees on outer hillside edges
    const edgeTrees = [[0.04, 0.46, 9], [0.09, 0.52, 7.5], [0.95, 0.46, 9.5], [0.90, 0.52, 7.5], [0.06, 0.84, 8], [0.94, 0.85, 8]];
    for (let i = 0; i < edgeTrees.length; i++) {
      const [fx, fy, sz] = edgeTrees[i];
      if (i % 2 === 0) pineTree(c, w * fx, h * fy, sz);
      else oakTree(c, w * fx, h * fy, sz * 0.85, i === 5 ? 2 : 0);
    }
  }

  function lerpHex(a, b, t) {
    const [r1, g1, b1] = hexRGB(a), [r2, g2, b2] = hexRGB(b);
    return 'rgb(' + (lerp(r1, r2, t) | 0) + ',' + (lerp(g1, g2, t) | 0) + ',' + (lerp(b1, b2, t) | 0) + ')';
  }

  F.drawHoldScene = function (c, w, h, S, t, selKey) {
    const hits = [];
    const time = t || 0;
    const dayFrac = clamp(((S && S.t) || 0) / (F.DAY || 90), 0, 1);
    const light = 0.35 + 0.65 * Math.sin(Math.PI * dayFrac);
    const night = clamp((0.68 - light) / 0.35, 0, 1);

    drawSkyAndBackdrop(c, w, h, dayFrac, night, time);

    const B = (S && S.b) || { hall: 1 };
    const hallRank = clamp(B.hall || 1, 1, 7);
    const wallsLvl = B.walls || 0;
    const towersLvl = B.towers || 0;

    const X = w / 2, Y = h * 0.63;
    const Rx = Math.min(w * 0.45, h * 0.90);
    const Ry = Math.min(Rx * 0.36, h * 0.30);
    const sc = clamp(Math.min(w / 410, h / 235), 0.72, 1.18);

    // Courtyard plaza: packed earth -> warm flagstone cobbles at higher ranks
    const plazaR = 0.66 + 0.04 * hallRank;
    const pg = c.createRadialGradient(X, Y, Rx * 0.1, X, Y, Rx * plazaR);
    if (hallRank >= 4) {
      pg.addColorStop(0, 'rgba(222,212,190,.75)');
      pg.addColorStop(0.75, 'rgba(186,172,146,.55)');
      pg.addColorStop(1, 'rgba(160,145,115,0)');
    } else {
      pg.addColorStop(0, 'rgba(202,170,118,.68)');
      pg.addColorStop(0.75, 'rgba(176,144,96,.45)');
      pg.addColorStop(1, 'rgba(160,130,80,0)');
    }
    c.fillStyle = pg; ell(c, X, Y, Rx * plazaR, Ry * plazaR);

    // Subtle cobbled rings for Town+
    if (hallRank >= 4) {
      c.strokeStyle = 'rgba(110,98,82,.22)'; c.lineWidth = 1;
      c.beginPath(); c.ellipse(X, Y, Rx * 0.48, Ry * 0.48, 0, 0, TAU); c.stroke();
      c.beginPath(); c.ellipse(X, Y, Rx * 0.26, Ry * 0.26, 0, 0, TAU); c.stroke();
    }

    // Perimeter walls (wooden palisade for lvl 1..2, crenellated stone wall for lvl 3+)
    const wallH = wallsLvl ? (6 + Math.min(wallsLvl, 10) * 1.45) * sc : 0;
    function wallArc(a0, a1, front) {
      if (!wallsLvl) {
        c.strokeStyle = 'rgba(105,78,46,.55)'; c.setLineDash([5, 5]); c.lineWidth = 1.8;
        c.beginPath(); c.ellipse(X, Y, Rx * 0.98, Ry * 0.98, 0, a0, a1); c.stroke();
        c.setLineDash([]);
        return;
      }
      const stone = wallsLvl >= 3;
      const step = stone ? 0.055 : 0.042;
      for (let a = a0; a < a1; a += step) {
        // Leave an arched gate opening in the bottom front center
        if (front && Math.abs(a - Math.PI * 0.5) < 0.14) continue;
        const a2 = Math.min(a1, a + step);
        const x1 = X + Math.cos(a) * Rx, y1 = Y + Math.sin(a) * Ry;
        const x2 = X + Math.cos(a2) * Rx, y2 = Y + Math.sin(a2) * Ry;
        if (stone) {
          c.fillStyle = Math.cos(a) < 0 ? '#dcd4c4' : '#b2a998';
          c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2);
          c.lineTo(x2, y2 - wallH); c.lineTo(x1, y1 - wallH); c.closePath(); c.fill();
          c.strokeStyle = 'rgba(55,46,38,.25)'; c.lineWidth = 0.6; c.stroke();
          // Crenellation merlon
          c.fillStyle = Math.cos(a) < 0 ? '#ece5d6' : '#c7beb0';
          c.fillRect(x1 - 1.5, y1 - wallH - 2.8, 3.6, 2.8);
        } else {
          // Pointed timber palisade stakes
          c.fillStyle = Math.cos(a) < 0 ? '#9c6f44' : '#7a5432';
          c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2);
          c.lineTo(x2, y2 - wallH); c.lineTo((x1 + x2) / 2, (y1 + y2) / 2 - wallH - 3.2);
          c.lineTo(x1, y1 - wallH); c.closePath(); c.fill();
        }
      }
      // Front gatehouse arch when walls built
      if (front) {
        const gx = X, gy = Y + Ry;
        const gw = 18 * sc, gh = (wallH + 6 * sc);
        c.fillStyle = stone ? '#d2c9b8' : '#8d623b';
        c.fillRect(gx - gw / 2, gy - gh, gw, gh);
        c.fillStyle = '#38261a';
        c.beginPath(); c.arc(gx, gy - gh * 0.42, gw * 0.28, Math.PI, 0);
        c.lineTo(gx + gw * 0.28, gy); c.lineTo(gx - gw * 0.28, gy); c.closePath(); c.fill();
        c.strokeStyle = INK_SOFT; c.lineWidth = 0.9; c.strokeRect(gx - gw / 2, gy - gh, gw, gh);
      }
    }

    // Back half of perimeter wall
    wallArc(Math.PI, TAU, false);

    // Collect slots (standard F.HOLDSLOTS + graceful extra slots for unknown S.b keys)
    const slotMap = {};
    for (const k in F.HOLDSLOTS) slotMap[k] = F.HOLDSLOTS[k];
    let extraIdx = 0;
    for (const k in B) {
      if (slotMap[k] || k === 'walls' || k === 'towers') continue;
      if (extraIdx < EXTRA_SLOTS.length) { slotMap[k] = EXTRA_SLOTS[extraIdx++]; }
    }

    const items = [];
    for (const k in slotMap) {
      const [u, v] = slotMap[k];
      items.push({ k, x: X + u * Rx * 0.84, y: Y + v * Ry * 0.84 });
    }

    // Arrow towers placed around wall perimeter (offset away from front gatehouse at a = PI/2)
    const nt = Math.min(12, towersLvl);
    for (let i = 0; i < nt; i++) {
      let a = Math.PI + (i + 0.5) / nt * TAU;
      const aMod = ((a % TAU) + TAU) % TAU;
      if (Math.abs(aMod - Math.PI * 0.5) < 0.18) a += 0.22;
      items.push({ k: 'towers', tower: true, x: X + Math.cos(a) * Rx, y: Y + Math.sin(a) * Ry });
    }

    // Wandering animated garrison troops & villagers
    const dots = [];
    let left = 56;
    if (S && S.troops && F.TYPES) {
      for (let ti = 6; ti >= 0 && left > 0; ti--) {
        for (const ty of F.TYPES) {
          const arr = S.troops[ty];
          if (!arr) continue;
          let n = Math.min(arr[ti] || 0, ti >= 4 ? 7 : 16, left);
          left -= n;
          while (n-- > 0) dots.push(ti);
        }
      }
    }
    dots.forEach((ti, i) => {
      const a = i * 2.39996 + time / (8500 + (i % 7) * 950) * (i % 2 ? 1 : -1);
      const r = 0.24 + ((i * 37) % 48) / 100;
      items.push({ dot: ti, idx: i, x: X + Math.cos(a) * Rx * r * 0.72, y: Y + Math.sin(a) * Ry * r * 0.72 });
    });

    items.sort((a, b) => a.y - b.y);

    function drawTower(it) {
      const th = 19 * sc;
      c.fillStyle = 'rgba(18,22,34,.28)'; ell(c, it.x + 1.5, it.y + 1, 6.5 * sc, 2.5 * sc);
      stoneWallRect(c, it.x - 4.5 * sc, it.y - th, 9 * sc, th, '#e5ddcc', '#bcb3a2');
      spireRoof(c, it.x, it.y - th, 12.5 * sc, 9 * sc, '#b04034');
      c.fillStyle = night > 0.25 ? '#ffe480' : '#3a2d24';
      c.fillRect(it.x - 1 * sc, it.y - th + 4 * sc, 2 * sc, 3.5 * sc);
    }

    // Collect warm glowing light sources to bloom gently after twilight glaze
    const glows = [];

    for (const it of items) {
      if (it.dot !== undefined) {
        // Tiny animated villager/soldier figure
        const hop = Math.abs(Math.sin(time / 180 + it.idx * 1.7)) * 1.3;
        const sz = 1.6 + Math.min(it.dot, 6) * 0.25;
        c.fillStyle = 'rgba(16,20,28,.28)'; ell(c, it.x, it.y + 1, sz * 1.2, sz * 0.5);
        c.fillStyle = (F.TCOL && F.TCOL[it.dot]) || '#a4adb3';
        ell(c, it.x, it.y - sz - hop, sz, sz * 1.25);
        c.fillStyle = '#fae6c6'; ell(c, it.x, it.y - sz * 2.3 - hop, sz * 0.68, sz * 0.68);
        continue;
      }
      if (it.tower) {
        if (it.y < Y) drawTower(it);
        continue;
      }
      if (it.k === 'hall') {
        const r = hallRank;
        const kw = (24 + r * 3.8) * sc, kh = (18 + r * 4.4) * sc;
        c.fillStyle = 'rgba(16,20,30,.28)'; ell(c, it.x + 2, it.y + 2, kw * 0.85, kw * 0.26);
        if (it.k === selKey) drawSelRing(c, it.x, it.y + 1, kw * 0.88, kw * 0.3, time);

        // Side turrets for Village+ (rank >= 3)
        if (r >= 3) {
          for (const sx of [-1, 1]) {
            const tx = it.x + sx * (kw * 0.56), th = kh * 0.86, tw = 8.5 * sc;
            stoneWallRect(c, tx - tw / 2, it.y - th, tw, th, r >= 5 ? '#f0ece2' : '#dfd6c4', '#b8afa0');
            spireRoof(c, tx, it.y - th, tw + 4.5 * sc, 9.5 * sc, r >= 4 ? '#3566a8' : '#8a522e');
            c.fillStyle = night > 0.25 ? '#ffe378' : '#587898';
            c.fillRect(tx - 1.1 * sc, it.y - th + 4.5 * sc, 2.2 * sc, 3.6 * sc);
          }
        }
        // Main Keep hall
        isoHouse(c, it.x, it.y, kw, kh, r >= 4 ? '#eee8da' : '#c9a67a', r >= 4 ? '#3a6eb5' : '#8a522e', night, { timber: r < 4 });
        // Ornate stone masonry band, stained rose window & twin banners for Town+ (rank >= 4)
        if (r >= 4) {
          c.fillStyle = '#e5b94c'; c.fillRect(it.x - kw / 2, it.y - kh + 1.5, kw, 2);
          c.fillStyle = night > 0.25 ? '#9ce6ff' : '#5aa6e0';
          ell(c, it.x, it.y - kh * 0.72, 3.5 * sc, 3.5 * sc);
          c.strokeStyle = '#e5b94c'; c.lineWidth = 1; c.beginPath(); c.arc(it.x, it.y - kh * 0.72, 3.5 * sc, 0, TAU); c.stroke();
          // Vertical royal tapestries flanking doorway
          for (const sx of [-1, 1]) {
            c.fillStyle = '#3a6eb5';
            c.fillRect(it.x + sx * kw * 0.28 - 2 * sc, it.y - kh * 0.45, 4 * sc, kh * 0.34);
            c.fillStyle = '#f2c14e';
            c.fillRect(it.x + sx * kw * 0.28 - 0.8 * sc, it.y - kh * 0.42, 1.6 * sc, kh * 0.25);
          }
        }
        // Fluttering golden banner on keep
        const topY = it.y - kh - kw * 0.48;
        const wv = Math.sin(time / 230) * 1.5;
        c.strokeStyle = '#382a20'; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(it.x + kw * 0.18, topY + 3); c.lineTo(it.x + kw * 0.18, topY - 8 * sc); c.stroke();
        c.fillStyle = '#f2c14e';
        c.beginPath(); c.moveTo(it.x + kw * 0.18, topY - 8 * sc);
        c.lineTo(it.x + kw * 0.18 + 8 * sc, topY - 6 * sc + wv);
        c.lineTo(it.x + kw * 0.18, topY - 3.5 * sc); c.closePath(); c.fill();

        // Floating Fusion Crystal with glowing aura & orbiting motes
        const cy = topY - 15 * sc + Math.sin(time / 480) * 2.4;
        glows.push({ x: it.x, y: cy, r: 20 * sc, col: '255,224,102', a: 0.42 + night * 0.35 });
        const cg = c.createRadialGradient(it.x, cy, 2, it.x, cy, 17 * sc);
        cg.addColorStop(0, 'rgba(255,228,110,.55)');
        cg.addColorStop(0.5, 'rgba(242,193,78,.22)');
        cg.addColorStop(1, 'rgba(242,193,78,0)');
        c.fillStyle = cg; ell(c, it.x, cy, 17 * sc, 17 * sc);

        // Crystal facets
        c.fillStyle = '#e5a828';
        c.beginPath(); c.moveTo(it.x, cy - 10 * sc); c.lineTo(it.x + 6 * sc, cy);
        c.lineTo(it.x, cy + 8.5 * sc); c.lineTo(it.x - 6 * sc, cy); c.closePath(); c.fill();
        c.fillStyle = '#ffe066';
        tri(c, it.x, cy - 10 * sc, it.x, cy + 8.5 * sc, it.x - 6 * sc, cy);
        c.fillStyle = 'rgba(255,255,245,.75)';
        tri(c, it.x, cy - 10 * sc, it.x + 2.5 * sc, cy - 1 * sc, it.x - 1.5 * sc, cy);
        // Tiny orbiting crystal sparks
        for (let i = 0; i < 2; i++) {
          const a = time / 700 + i * Math.PI;
          c.fillStyle = '#fff5bd';
          ell(c, it.x + Math.cos(a) * 10 * sc, cy + Math.sin(a) * 4 * sc, 1.3, 1.3);
        }

        hits.push({ k: 'hall', x: it.x, y: it.y - kh / 2, r: kw * 0.72 });
        continue;
      }

      const lvl = B[it.k] || 0;
      if (!lvl) {
        const isSel = it.k === selKey;
        c.fillStyle = isSel ? 'rgba(242,193,78,.16)' : 'rgba(28,36,24,.18)';
        ell(c, it.x, it.y, 16 * sc, 6.2 * sc);
        c.strokeStyle = isSel ? '#f2c14e' : 'rgba(55,44,32,.52)';
        c.setLineDash([4, 3]); c.lineWidth = isSel ? 2 : 1.4;
        c.beginPath(); c.ellipse(it.x, it.y, 16 * sc, 6.2 * sc, 0, 0, TAU); c.stroke();
        c.setLineDash([]);
        c.fillStyle = isSel ? '#f2c14e' : 'rgba(55,44,32,.65)';
        c.fillRect(it.x - 4.5, it.y - 1.1, 9, 2.2);
        c.fillRect(it.x - 1.1, it.y - 4.5, 2.2, 9);
        hits.push({ k: it.k, x: it.x, y: it.y - 4, r: 20 * sc });
        continue;
      }

      // Built structure
      c.fillStyle = 'rgba(16,22,30,.24)'; ell(c, it.x + 1.5, it.y + 1.2, 19 * sc, 5.5 * sc);
      if (it.k === selKey) drawSelRing(c, it.x, it.y + 1, 23 * sc, 7.6 * sc, time);
      const top = drawBuilding(c, it.k, it.x, it.y, lvl, sc, time, night);
      if (it.k === 'forge') glows.push({ x: it.x, y: it.y - 4 * sc, r: 15 * sc, col: '255,140,45', a: 0.35 + night * 0.35 });
      else if (it.k === 'alchemy') glows.push({ x: it.x, y: it.y - top * 0.45, r: 15 * sc, col: '125,255,200', a: 0.3 + night * 0.38 });
      else if (it.k === 'lookout') glows.push({ x: it.x, y: it.y - top + 12 * sc, r: 14 * sc, col: '255,225,115', a: 0.25 + night * 0.45 });
      else if (night > 0.25 && (it.k === 'tavern' || it.k === 'houses' || it.k === 'barracks')) {
        glows.push({ x: it.x, y: it.y - 8 * sc, r: 16 * sc, col: '255,205,95', a: 0.36 * night });
      }
      badge(c, it.x + 14 * sc, it.y - top - 2, lvl, it.k === selKey);
      hits.push({ k: it.k, x: it.x, y: it.y - top / 2, r: Math.max(20 * sc, top * 0.6) });
    }

    // Front half of perimeter wall & front towers
    wallArc(0, Math.PI, true);
    for (const it of items) {
      if (it.tower && it.y >= Y) drawTower(it);
    }

    // Soft twilight glaze + luminous warm night blooms & fireflies
    if (night > 0.15) {
      c.fillStyle = 'rgba(12,20,48,' + (0.38 * night).toFixed(2) + ')';
      c.fillRect(0, 0, w, h);
      c.save();
      c.globalCompositeOperation = 'lighter';
      for (const g of glows) {
        const rg = c.createRadialGradient(g.x, g.y, 1, g.x, g.y, g.r);
        rg.addColorStop(0, 'rgba(' + g.col + ',' + (g.a * 0.85).toFixed(2) + ')');
        rg.addColorStop(1, 'rgba(' + g.col + ',0)');
        c.fillStyle = rg; ell(c, g.x, g.y, g.r, g.r);
      }
      c.restore();
      for (let i = 0; i < 8; i++) {
        const fx = X + Math.sin(time / (1400 + i * 210) + i * 2.1) * Rx * 0.9;
        const fy = Y + Math.cos(time / (1100 + i * 170) + i * 1.4) * Ry * 0.8 - 10;
        const glow = 0.4 + 0.6 * Math.sin(time / 320 + i * 3);
        c.fillStyle = 'rgba(255,238,136,' + (night * glow * 0.9).toFixed(2) + ')';
        ell(c, fx, fy, 1.9, 1.9);
      }
    }

    return hits;
  };

  function drawSelRing(c, x, y, rx, ry, t) {
    const pulse = 0.72 + 0.28 * Math.sin(t / 280);
    c.save();
    c.fillStyle = 'rgba(242,193,78,' + (0.14 * pulse).toFixed(2) + ')';
    ell(c, x, y, rx, ry);
    c.strokeStyle = 'rgba(255,222,110,' + pulse.toFixed(2) + ')';
    c.lineWidth = 2.2;
    c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.stroke();
    c.restore();
  }
})(FH);
