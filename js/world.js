'use strict';
/* Fusehold world: island generation, entity placement and pathfinding. No DOM. */
(function (F) {
  const N = 48; F.N = N;
  F.COST = [Infinity, 1.2, 1, 1.6, 2.2, 1.8, 3, Infinity];
  F.TERR = ['Sea', 'Beach', 'Meadow', 'Forest', 'Marsh', 'Hills', 'Mountains', 'Peaks'];
  const HOLDNAMES = ['Fusehold', 'Orlmark', 'Kress Hall', 'Vaskreach', 'Marrowgate', 'Bellan Keep'];
  const NODENAMES = { wood: 'Timber camp', stone: 'Stone quarry', iron: 'Iron mine', gold: 'Gold vein' };

  F.genWorld = function (seed) {
    const rnd = F.rng(seed * 7 + 13);
    const lat = s => { const g = new Float32Array((s + 2) * (s + 2)); for (let i = 0; i < g.length; i++) g[i] = rnd(); return { g, s }; };
    const L = [lat(4), lat(8), lat(16), lat(24)], M = [lat(5), lat(11)];
    const sm = t => t * t * (3 - 2 * t);
    const smp = (l, x, y) => {
      const fx = x / N * l.s, fy = y / N * l.s, ix = Math.floor(fx), iy = Math.floor(fy);
      const tx = sm(fx - ix), ty = sm(fy - iy), w = l.s + 2, g = l.g;
      const a = g[iy * w + ix], b = g[iy * w + ix + 1], c = g[(iy + 1) * w + ix], d = g[(iy + 1) * w + ix + 1];
      return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    };
    const terr = new Uint8Array(N * N), hgt = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const e = 0.5 * smp(L[0], x, y) + 0.28 * smp(L[1], x, y) + 0.14 * smp(L[2], x, y) + 0.08 * smp(L[3], x, y);
      const dx = (x + 0.5) / N * 2 - 1, dy = (y + 0.5) / N * 2 - 1, d = Math.sqrt(dx * dx + dy * dy);
      const v = e + 0.3 - 0.95 * d * d, mo = 0.65 * smp(M[0], x, y) + 0.35 * smp(M[1], x, y);
      let t;
      if (v < 0.3) t = 0;
      else if (v < 0.35) t = 1;
      else if (v < 0.58) t = (mo > 0.62 && v < 0.45) ? 4 : mo > 0.5 ? 3 : 2;
      else if (v < 0.68) t = 5;
      else if (v < 0.79) t = 6;
      else t = 7;
      terr[y * N + x] = t; hgt[y * N + x] = v;
    }
    // keep the largest connected landmass as the playable island
    const comp = new Int32Array(N * N).fill(-1); let best = -1, bestN = 0, cid = 0;
    const pass = k => isFinite(F.COST[terr[k]]);
    for (let k = 0; k < N * N; k++) {
      if (comp[k] >= 0 || !pass(k)) continue;
      let n = 0; const st = [k]; comp[k] = cid;
      while (st.length) {
        const c = st.pop(); n++;
        const cx = c % N, cy = (c / N) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
          const nk = ny * N + nx;
          if (comp[nk] >= 0 || !pass(nk)) continue;
          comp[nk] = cid; st.push(nk);
        }
      }
      if (n > bestN) { bestN = n; best = cid; }
      cid++;
    }
    const reach = new Uint8Array(N * N);
    for (let k = 0; k < N * N; k++) reach[k] = comp[k] === best ? 1 : 0;
    const at = k => ({ x: k % N, y: (k / N) | 0 });
    const cands = list => { const a = []; for (let k = 0; k < N * N; k++) if (reach[k] && list.includes(terr[k])) a.push(k); return a; };
    const flat = cands([1, 2, 3, 5]), any = cands([1, 2, 3, 4, 5, 6]);
    if (flat.length < 200) return { seed, ok: false };

    const ents = [], holds = [];
    const far = (x, y, m) => ents.every(e => Math.hypot(e.x - x, e.y - y) >= m);
    for (let i = 0; i < 6; i++) {
      let bp = null, bs = -1;
      for (let s = 0; s < 400; s++) {
        const p = at(flat[Math.floor(rnd() * flat.length)]);
        let md = 40; for (const h of holds) md = Math.min(md, Math.hypot(h.x - p.x, h.y - p.y));
        const edge = Math.min(p.x, p.y, N - 1 - p.x, N - 1 - p.y);
        const sc = md + Math.min(edge, 8) * 0.3 + rnd();
        if (sc > bs) { bs = sc; bp = p; }
      }
      const e = { id: 'h' + i, kind: 'hold', x: bp.x, y: bp.y, owner: i ? 'b' + (i - 1) : 'p', name: HOLDNAMES[i] };
      holds.push(e); ents.push(e);
    }
    const nearHold = (x, y) => Math.min(...holds.map(h => Math.hypot(h.x - x, h.y - y)));
    const lairs = [];
    for (let g = 0; lairs.length < 28 && g < 5000; g++) {
      const p = at(any[Math.floor(rnd() * any.length)]);
      if (!far(p.x, p.y, 2.6) || nearHold(p.x, p.y) < 3.5) continue;
      const e = { id: 'l' + lairs.length, kind: 'lair', x: p.x, y: p.y, type: F.TYPES[Math.floor(rnd() * 4)], tier: 0, dn: nearHold(p.x, p.y) };
      lairs.push(e); ents.push(e);
    }
    const sorted = lairs.slice().sort((a, b) => a.dn - b.dn), cut = [0.28, 0.5, 0.68, 0.82, 0.92, 1];
    sorted.forEach((e, i) => { const q = (i + 0.5) / sorted.length; e.tier = cut.findIndex(c => q <= c); });
    for (const h of holds) {
      let n = null, nd = 99;
      for (const e of lairs) { const d = Math.hypot(e.x - h.x, e.y - h.y); if (d < nd) { nd = d; n = e; } }
      if (n) n.tier = 0;
    }
    for (const e of lairs) e.name = F.MON[e.type][e.tier] + ' ' + F.LAIRN[e.type];

    const nodes = [], want = { wood: [3], stone: [5], iron: [5, 6], gold: [1, 2] };
    for (const res of ['wood', 'stone', 'iron', 'gold']) {
      let list = cands(want[res]); if (list.length < 10) list = flat;
      let placed = 0;
      for (let g = 0; placed < 4 && g < 3000; g++) {
        const p = at(list[Math.floor(rnd() * list.length)]);
        if (!far(p.x, p.y, 2.6) || nearHold(p.x, p.y) < 3) continue;
        const e = { id: 'n' + nodes.length, kind: 'node', x: p.x, y: p.y, res, tier: Math.min(3, Math.floor(nearHold(p.x, p.y) / 5)), type: F.TYPES[Math.floor(rnd() * 4)], name: NODENAMES[res] };
        nodes.push(e); ents.push(e); placed++;
      }
    }
    const coast = cands([1]).map(at);
    const byId = {}; for (const e of ents) byId[e.id] = e;
    return { seed, ok: lairs.length >= 20 && coast.length > 10, terr, hgt, reach, ents, byId, holds, lairs, nodes, coast };
  };

  F.findPath = function (W, sx, sy, tx, ty) {
    const n = N * N, g = new Float32Array(n).fill(Infinity), came = new Int32Array(n).fill(-1), closed = new Uint8Array(n);
    const hp = [];
    const push = (k, f) => {
      hp.push([f, k]); let i = hp.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (hp[p][0] <= hp[i][0]) break; const t = hp[p]; hp[p] = hp[i]; hp[i] = t; i = p; }
    };
    const pop = () => {
      const top = hp[0], last = hp.pop();
      if (hp.length) {
        hp[0] = last; let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1; let m = i;
          if (l < hp.length && hp[l][0] < hp[m][0]) m = l;
          if (r < hp.length && hp[r][0] < hp[m][0]) m = r;
          if (m === i) break;
          const t = hp[m]; hp[m] = hp[i]; hp[i] = t; i = m;
        }
      }
      return top[1];
    };
    const s = sy * N + sx, t = ty * N + tx;
    g[s] = 0; push(s, 0);
    while (hp.length) {
      const c = pop(); if (c === t) break;
      if (closed[c]) continue; closed[c] = 1;
      const cx = c % N, cy = (c / N) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const k = ny * N + nx;
        let cost = F.COST[W.terr[k]]; if (k === t) cost = Math.min(cost, 1.5);
        if (!isFinite(cost)) continue;
        if (dx && dy && (!isFinite(F.COST[W.terr[cy * N + nx]]) || !isFinite(F.COST[W.terr[ny * N + cx]]))) continue;
        const ng = g[c] + cost * (dx && dy ? 1.414 : 1);
        if (ng < g[k]) { g[k] = ng; came[k] = c; push(k, ng + Math.hypot(nx - tx, ny - ty)); }
      }
    }
    const pt = k => ({ x: k % N + 0.5, y: ((k / N) | 0) + 0.5, c: Math.min(3, F.COST[W.terr[k]]) });
    if (s !== t && came[t] < 0) return [pt(s), { x: tx + 0.5, y: ty + 0.5, c: 1 }];
    const out = [];
    for (let c = t; c !== s; c = came[c]) out.push(pt(c));
    out.push(pt(s)); out.reverse();
    return out;
  };
  F.pathTime = function (path, speed) {
    let L = 0;
    for (let i = 1; i < path.length; i++) L += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y) * path[i].c;
    return L / speed;
  };
})(FH);
