'use strict';
/* Fusehold module: exchange. Madam Quillon's live auction house (Trade > Exchange) and the isle's world chat (World > Chat).
   Everything runs on the 'tick' event, so auctions pause with the game and resolve headlessly in Node. */
(function (F) {
  const R = () => F.rand();          // game-relevant randomness (prices, outcomes)
  const M = Math.random;             // cosmetic randomness (who talks, which line)
  const pick = (a, r) => a[Math.floor((r || M)() * a.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const FEE = 0.01, CUT = 0.12, SAT_MIN = 0.45, CHAT_MAX = 80;
  const CATS = ['blade', 'potion', 'mat', 'relic', 'troops', 'item'];

  /* ---------- saved state ---------- */
  function fresh() {
    return { v: 1, buzz: 18, lots: [], done: [], shop: [], shopT: 3, sat: {}, nid: 1, chat: [], q: [], next: 5, clk: 0, ranks: null,
      ctx: null, rcd: 0, soldTab: false, soldSub: false, mentTab: false, mentSub: false, fav: 0, schemes: 0, schemeCd: 150, offer: null,
      snipes: 0, grudgeAt: -999, seen: {}, lastQ: 0, greeted: false, stats: { sold: 0, gold: 0, bought: 0, spent: 0, best: 0 } };
  }
  F.ext('exchange', fresh);
  function X() {
    const S = F.state(); if (!S) return null;
    S.x = S.x || {};
    let x = S.x.exchange;
    if (!x || typeof x !== 'object') x = S.x.exchange = fresh();
    if (!x._ok) {   // tolerate old or partial saves
      const d = fresh(); for (const k in d) if (x[k] === undefined || x[k] === null && Array.isArray(d[k])) x[k] = d[k];
      for (const k of ['lots', 'done', 'shop', 'chat', 'q']) if (!Array.isArray(x[k])) x[k] = [];
      if (!x.sat || typeof x.sat !== 'object') x.sat = {};
      if (!x.stats || typeof x.stats !== 'object') x.stats = d.stats;
      Object.defineProperty(x, '_ok', { value: true, enumerable: false, configurable: true });   // not saved
    }
    return x;
  }
  let lastFeed = null, feedInit = false, secAcc = 0;
  F.on('newgame', () => { lastFeed = null; feedInit = false; X(); });
  F.on('inv:add', d => { const x = X(); if (x && d && d.id) { x.seen = x.seen || {}; x.seen[d.id] = 1; } });
  F.on('load', () => { lastFeed = null; feedInit = false; X(); });

  /* ---------- small helpers ---------- */
  const sat = c => { const x = X(); const v = x.sat[c]; return typeof v === 'number' && isFinite(v) ? v : 1; };
  const buzzMult = () => clamp(1 + 0.12 * (X().buzz - 30) / 70, 0.95, 1.12);
  const depth = () => { const S = F.state(); return 2500 * (1 + S.day) * (1 + 0.3 * S.b.market); };
  const slots = () => Math.min(5, 2 + Math.floor(F.state().b.market / 2));
  const room = () => Math.max(0, F.cap() - F.troopsTotal());
  const GN = { blade: ['Blade', 'Blades'], potion: ['Potion', 'Potions'] };
  const routeCost = (type, t) => { let c = F.recruitCost ? F.recruitCost(type) : 2; for (let i = 0; i < t; i++) c *= F.NEED[i]; return c; };
  const goodsUnit = (g, t) => F.price(g, t) / Math.max(0.35, F.state().sat[g] || 1);        // unsaturated market price
  const matUnit = g => 0.1 * (1 - 0.1 * F.sk('trade')) * Math.pow(3 / (1 + 0.2 * F.sk('refine')), g) * 0.75;
  const troopUnit = t => F.DIRECT[t] * 0.32;
  const relicUnit = t => 120 * Math.pow(2, t) * (1 + 0.2 * t);
  const equipped = id => F.state().heroes.some(h => h.relic === id);
  const standing = () => { const b = F.bot('b1'); return !!b && !(b.grudge > 0) && (F.hasPact('b1') || X().fav >= 3); };
  const firstName = n => String(n).split(' ')[0];
  const isUI = () => typeof document !== 'undefined';
  const esc = s => F.ui.esc ? F.ui.esc(s) : String(s);
  const money = n => F.fmt(Math.round(n));

  /* ---------- the shared bag (arcana.js), feature-detected ---------- */
  function invOwned() {
    const I = F.inv; if (!I || typeof I.all !== 'function') return [];
    let a; try { a = I.all(); } catch (e) { return []; }
    const out = [];
    if (Array.isArray(a)) for (const v of a) {
      if (typeof v === 'string') out.push({ id: v, n: I.count ? I.count(v) : 1 });
      else if (v && v.id) out.push({ id: v.id, n: v.n != null ? v.n : v.count != null ? v.count : (I.count ? I.count(v.id) : 1) });
    } else if (a && typeof a === 'object') for (const k in a) out.push({ id: k, n: typeof a[k] === 'number' ? a[k] : (a[k] && (a[k].n || a[k].count)) || 0 });
    return out.filter(o => o.n >= 1 && invTradable(o.id));
  }
  function invDefs() {
    const I = F.inv; if (!I) return [];
    let d = null;
    try { d = typeof I.defs === 'function' ? I.defs() : I.defs || (typeof I.ids === 'function' ? I.ids() : null) || (typeof I.list === 'function' ? I.list() : null) || I.DEFS || null; } catch (e) { d = null; }
    let ids = d ? (Array.isArray(d) ? d.map(v => typeof v === 'string' ? v : v && v.id).filter(Boolean) : Object.keys(d)) : [];
    // no registry listing: fall back to every id we have seen pass through the bag
    if (!ids.length) { const x = X(); ids = Object.keys(x.seen || {}); for (const o of invOwned()) if (ids.indexOf(o.id) < 0) ids.push(o.id); }
    const hall = F.state().b.hall;
    return ids.filter(id => { const df = invDef(id); return !df.unknown && invTradable(id) && (+df.tier || 0) <= hall + 1; });
  }
  function invDef(id) {
    const I = F.inv; let d = null;
    try { d = typeof I.info === 'function' ? I.info(id) : typeof I.get === 'function' ? I.get(id) : null; } catch (e) { d = null; }
    if (!d || typeof d !== 'object') { try { const all = typeof I.defs === 'function' ? I.defs() : I.defs; if (all && !Array.isArray(all)) d = all[id]; } catch (e) { d = null; } }
    return d && typeof d === 'object' ? d : {};
  }
  function invTradable(id) { const d = invDef(id); return d.trade !== false && d.kind !== 'quest' && d.kind !== 'key'; }
  const invName = id => { try { return (F.inv.name && F.inv.name(id)) || invDef(id).name || String(id); } catch (e) { return String(id); } };
  function invValue(id) {
    let v = 0;
    try { if (typeof F.inv.value === 'function') v = +F.inv.value(id) || 0; } catch (e) { v = 0; }
    if (!(v > 0)) { const t = +invDef(id).tier || 0; v = 80 * Math.pow(3, clamp(t, 0, 6)); }
    return v;
  }
  function invTake(id, n) {
    const I = F.inv; if (!I || typeof I.take !== 'function') return false;
    const before = I.count ? I.count(id) : null;
    let r; try { r = I.take(id, n); } catch (e) { return false; }
    if (before != null && I.count) return I.count(id) <= before - n;
    return r !== false;
  }
  const invAdd = (id, n) => { try { if (F.inv && F.inv.add) { F.inv.add(id, n); return true; } } catch (e) { /* ignore */ } return false; };

  /* ---------- what the player can list ---------- */
  function listable() {
    const S = F.state(); if (!S || !S.goods) return [];
    const out = [];
    for (const g of ['blade', 'potion']) {
      let V = 0, mkt = 0, cnt = 0, kinds = 0;
      for (let t = 0; t < 7; t++) {
        const n = Math.floor(S.goods[g][t]); if (n < 1) continue;
        const v = n * goodsUnit(g, t), m = n * F.price(g, t);
        V += v; mkt += m; cnt += n; kinds++;
        out.push({ key: 'goods:' + g + ':' + t, kind: 'goods', cat: g, tier: t, n, V, mkt, name: n + ' ' + F.TIERS[t] + ' ' + GN[g][n === 1 ? 0 : 1] });
      }
      if (kinds >= 2) out.push({ key: 'goods:' + g + ':all', kind: 'goods', cat: g, tier: -1, n: cnt, V, mkt, name: 'Crate of ' + cnt + ' mixed ' + GN[g][1].toLowerCase() });
    }
    for (const m of F.MATS) for (let gr = 1; gr < 5; gr++) {
      const n = Math.floor(S.mats[m][gr]); if (n < 1) continue;
      const V = n * matUnit(gr); if (V < 3) continue;
      out.push({ key: 'mat:' + m + ':' + gr, kind: 'mat', cat: 'mat', tier: gr, n, V, name: n + ' ' + F.MATNAME[m] + ' ' + F.ROM[gr] });
    }
    for (const r of S.relics) if (!equipped(r.id)) out.push({ key: 'relic:' + r.id, kind: 'relic', cat: 'relic', tier: r.tier, n: 1, V: relicUnit(r.tier), name: F.relicName(r) });
    for (const ty of F.TYPES) for (let t = 0; t < 7; t++) {
      const have = S.troops[ty][t]; if (have < 1) continue;
      const n = have === 1 ? 1 : Math.floor(have / 2), V = n * troopUnit(t);
      if (V < 10) continue;
      out.push({ key: 'troops:' + ty + ':' + t, kind: 'troops', cat: 'troops', tier: t, n, V, name: 'Contract: ' + n + ' ' + F.TIERS[t] + ' ' + F.SPECIES[ty].name });
    }
    for (const it of invOwned()) {
      const v = invValue(it.id); if (!(v > 0)) continue;
      out.push({ key: 'item:' + it.id, kind: 'item', cat: 'item', tier: +invDef(it.id).tier || 0, n: 1, V: v, name: invName(it.id) });
    }
    return out.sort((a, b) => b.V - a.V);
  }

  /* ---------- bidders ---------- */
  const ANON = [
    ['GrimTallow', 'hater'], ['SaltyBaron', 'hater'], ['Wexley_Unimpressed', 'hater'], ['Mordrake', 'hater'],
    ['Pell_of_Pudding', 'boot'], ['SirKneelsworth', 'boot'], ['LadyBrightcoin', 'boot'], ['HumbleHob', 'boot'],
    ['TruthInTheTide', 'consp'], ['NotASpy', 'consp'], ['CassUnderroot', 'consp'], ['OwlEye_Hidden', 'consp'],
    ['IronmongerRuff', 'trader'], ['QuickDalla', 'trader'], ['BulkBarrow', 'trader'], ['TessTollgate', 'trader'],
    ['Lordling_Day1', 'newbie'], ['Pim_new', 'newbie'], ['BertilTheLost', 'newbie'], ['Sprout', 'newbie'],
    ['AbbotLastBell', 'doom'], ['GreyOssian', 'doom'], ['MotherAshwake', 'doom'], ['DoomDrummer', 'doom']
  ];
  const ACOL = { hater: '#e8605f', boot: '#f4d04f', consp: '#ad74ec', trader: '#62c370', newbie: '#8cc8ff', doom: '#a4adb3' };
  const ALABEL = { hater: 'hater', boot: 'fan', consp: 'theorist', trader: 'trader', newbie: 'newbie', doom: 'doom-sayer' };
  const BIDX = ['Vask_AutoBidder', 'GildedHeir_77', 'Lady Oxmere', 'Baron Pettigrew', 'Coinfolk Guild', 'a masked buyer', 'Saltmarsh Syndicate', 'Brother Ledger', 'Dame Vellichor', 'Count Puddle'];
  function bidderPool() {
    const S = F.state(), a = BIDX.concat(ANON.filter(v => v[1] === 'trader' || v[1] === 'boot' || v[1] === 'newbie').map(v => v[0]));
    for (const b of S.bots) a.push(b.name, b.name);
    return a;
  }
  const pickBidder = not => { const p = bidderPool(); let w = pick(p, R); for (let i = 0; i < 4 && w === not; i++) w = pick(p, R); return w; };

  /* ---------- selling: player lots ---------- */
  function takeEscrow(e) {
    const S = F.state(), p = e.key.split(':');
    if (e.kind === 'goods') {
      const g = p[1], tiers = p[2] === 'all' ? [0, 1, 2, 3, 4, 5, 6] : [+p[2]], esc = [0, 0, 0, 0, 0, 0, 0];
      for (const t of tiers) { const n = Math.floor(S.goods[g][t]); if (n > 0) { S.goods[g][t] -= n; esc[t] = n; } }
      return { g, tiers: esc };
    }
    if (e.kind === 'mat') { const m = p[1], gr = +p[2]; S.mats[m][gr] -= e.n; return { m, gr, n: e.n }; }
    if (e.kind === 'relic') { const id = +p[1], r = S.relics.find(x => x.id === id); if (!r || equipped(id)) return null; S.relics = S.relics.filter(x => x !== r); return { relic: r }; }
    if (e.kind === 'troops') { const ty = p[1], t = +p[2]; if (S.troops[ty][t] < e.n) return null; S.troops[ty][t] -= e.n; return { ty, t, n: e.n }; }
    if (e.kind === 'item') { const id = p.slice(1).join(':'); return invTake(id, 1) ? { id, n: 1 } : null; }
    return null;
  }
  function returnEscrow(l) {
    const S = F.state(), e = l.esc; if (!e) return;
    if (l.kind === 'goods') for (let t = 0; t < 7; t++) S.goods[e.g][t] += e.tiers[t] || 0;
    else if (l.kind === 'mat') S.mats[e.m][e.gr] += e.n;
    else if (l.kind === 'relic') S.relics.push(e.relic);
    else if (l.kind === 'troops') S.troops[e.ty][e.t] += e.n;
    else if (l.kind === 'item') invAdd(e.id, e.n);
  }
  function list(key) {
    const S = F.state(), x = X(); if (!S || !S.starter) return 'Pick your people first.';
    if (x.lots.length >= slots()) return 'All ' + slots() + ' auction slots are busy. Upgrade the Market hall for more.';
    const e = listable().find(v => v.key === key); if (!e) return 'You no longer have that.';
    const esc = takeEscrow(e); if (!esc) return 'You no longer have that.';
    const s = sat(e.cat), V = e.V;
    const D = V * 1.32 * s * buzzMult() * (0.88 + 0.24 * R());
    const reserve = Math.max(1, Math.round(V * 0.75));
    let mode, P, r = R();
    const snapC = e.kind === 'mat' ? 0 : 0.03 + 0.025 * Math.max(0, e.tier);
    if (D < reserve * 1.03) { mode = 'dud'; P = R() < 0.5 ? null : reserve; }
    else if (r < snapC) { mode = 'snap'; P = D * 1.06; }
    else if (r < snapC + 0.16) { mode = 'war'; P = D * (1.12 + 0.23 * R()); }
    else if (r < snapC + 0.30) { mode = 'flat'; P = Math.max(reserve, V * (0.85 + 0.15 * R())); }
    else { mode = 'normal'; P = Math.max(reserve, D * (0.9 + 0.12 * R())); }
    const dur = Math.round(20 + 20 * R());
    const lot = { id: x.nid++, key, kind: e.kind, cat: e.cat, tier: e.tier, name: e.name, n: e.n, V: Math.round(V), mkt: e.mkt ? Math.round(e.mkt) : null, reserve,
      P: P ? Math.round(P) : null, D: Math.round(D), mode, bid: 0, who: null, t: dur, dur, el: 0, ext: 0, bids: [], esc, shill: false, warOn: false, wa: null, wb: null,
      nb: mode === 'flat' || mode === 'dud' ? dur * (0.4 + 0.3 * R()) : 2 + 3 * R() };
    x.sat[e.cat] = Math.max(SAT_MIN, s - 0.1 - V / depth());
    x.lots.push(lot);
    F.emit('exchange:listed', lot);
    if (M() < 0.35) queue(qLine('listed', { item: lot.name }), 1.5);
    return null;
  }
  function stepLot(l, dt) {
    l.el += dt; l.t -= dt;
    let guard = 0;
    while (l.P && l.el >= l.nb && l.bid < l.P && guard++ < 4) {
      let amt;
      const warPhase = l.mode === 'war' && l.bid >= l.P * 0.55;
      if (!l.bid) amt = l.mode === 'snap' ? l.P : l.reserve;
      else if (l.t < 3.5) amt = l.P;                                   // the last-second sniper
      else { amt = l.bid + (l.P - l.bid) * (warPhase ? 0.1 + 0.15 * R() : 0.25 + 0.35 * R()); amt = Math.max(amt, l.bid * 1.02 + 1); if (amt > l.P * 0.985) amt = l.P; }
      amt = Math.min(l.P, Math.round(amt));
      let who;
      if (warPhase) {
        if (!l.warOn) { l.warOn = true; l.wa = l.shill ? F.bot('b1').name : pickBidder(l.who); l.wb = pickBidder(l.wa); onWar(l); }
        who = l.who === l.wa ? l.wb : l.wa;
      } else who = l.mode === 'snap' ? pick(['Vask_AutoBidder', 'GildedHeir_77', 'Imre Vask'], R) : pickBidder(l.who);
      l.bid = amt; l.who = who; l.bids.push([who, amt]); if (l.bids.length > 5) l.bids.shift();
      if (l.t < 4 && l.ext < 5) { l.t = 4; l.ext++; }
      if (l.mode === 'snap') { l.t = Math.min(l.t, 2); onSnap(l); }
      const iv = warPhase ? 0.6 + 1.2 * R() : l.mode === 'flat' ? l.dur : l.dur * (0.12 + 0.2 * R());
      l.nb = l.el + iv;
      if (l.t > 1.5 && l.nb > l.el + l.t - 1) l.nb = l.el + Math.max(0.5, l.t - 1 - 2 * R());
    }
    if (l.t <= 0) finishLot(l);
  }
  function finishLot(l) {
    const S = F.state(), x = X();
    x.lots = x.lots.filter(v => v !== l);
    if (l.bid > 0) {
      let price = l.bid, exposed = false;
      if (l.shill && R() < 0.2) { exposed = true; price = Math.round(price * 0.85); }
      const fee = Math.ceil(price * FEE), cut = l.shill ? Math.round(price * CUT) : 0, net = Math.max(0, price - fee - cut);
      S.gold += net;
      if (cut) { const b = F.bot('b1'); if (b) b.gold += cut; }
      if (l.kind === 'goods') { S.stats.sold += net; F.emit('sold', { g: l.cat, gold: net, exchange: true }); }
      x.stats.sold++; x.stats.gold += net; x.stats.best = Math.max(x.stats.best, price);
      x.soldTab = true; x.soldSub = true; x.fav = Math.min(10, x.fav + 1);
      x.done.unshift({ name: l.name, ok: true, price, net, fee, cut, who: l.who, d: S.day, V: l.V, mkt: l.mkt, mode: l.mode, exposed });
      if (x.done.length > 4) x.done.length = 4;
      const big = (price >= 120 * (1 + S.day) || l.mode === 'war' || l.mode === 'snap') && x.clk - (x.bigAt || -99) > 45;
      if (big) x.bigAt = x.clk;
      x.buzz = clamp(x.buzz + (big ? 2 : 0.4), 0, 100);
      if (isUI()) { F.ui.toast('Sold at the Exchange: ' + l.name + ' for ' + money(net) + ' gold'); F.ui.sfx('coin'); }
      F.emit('exchange:sold', { lot: l, price, net, fee, cut });
      onSale(l, price, big, exposed);
    } else {
      returnEscrow(l);
      x.done.unshift({ name: l.name, ok: false, d: S.day, V: l.V });
      if (x.done.length > 4) x.done.length = 4;
      if (isUI()) F.ui.toast('No takers: ' + l.name + ' came back to you');
      queue(qLine('unsold', { item: l.name }), 1);
    }
    if (x.offer && x.offer.lot === l.id) x.offer = null;
  }

  /* ---------- buying: lots from other lords ---------- */
  function shopTarget() { const S = F.state(); return clamp(4 + (S.b.hall >= 3 ? 1 : 0) + (S.b.market >= 2 ? 1 : 0), 4, 6); }
  function makeShop() {
    const S = F.state(), x = X(), hall = S.b.hall, kinds = [['mat', 0.2], ['troops', 0.27], ['relic', 0.18], ['chest', 0.2]];
    const defs = invDefs(); if (defs.length) kinds.push(['item', 0.18]);
    const have = {}; for (const l of x.shop) have[l.kind] = (have[l.kind] || 0) + 1;
    let tot = 0; for (const k of kinds) if ((have[k[0]] || 0) < 2) tot += k[1];
    let r = R() * tot, kind = 'chest';
    for (const k of kinds) { if ((have[k[0]] || 0) >= 2) continue; r -= k[1]; if (r <= 0) { kind = k[0]; break; } }
    const seller = R() < 0.4 ? pick(S.bots, R).name : pick(ANON, R)[0];
    let l = null;
    if (kind === 'mat') {
      const m = pick(F.MATS, R), gr = clamp(hall - 2 + Math.floor(R() * 3), 1, 4), n = 15 + Math.floor(R() * 30) + 5 * hall, fair = n * 0.1 * Math.pow(3, gr) * 1.6;
      l = { kind, name: n + ' ' + F.MATNAME[m] + ' ' + F.ROM[gr], desc: 'High-grade material, no fusing needed', fair, pay: { m, gr, n }, startF: 0.6 };
    } else if (kind === 'troops') {
      const cap = F.fuseCap(), lo = Math.max(0, cap - 2), hi = Math.min(6, cap + 1);
      let t = lo + Math.floor(R() * (hi - lo + 1)); if (t > cap && R() < 0.5) t = cap;
      const ty = R() < 0.55 ? S.starter : pick(F.TYPES, R), n = t > cap ? 1 + Math.floor(R() * 2) : t >= cap - 1 ? 2 + Math.floor(R() * 3) : 4 + Math.floor(R() * 6);
      const unit = Math.max(F.DIRECT[t], routeCost(ty, t) * 2.2), fair = unit * n;
      l = { kind, name: 'Contract: ' + n + ' ' + F.TIERS[t] + ' ' + F.SPECIES[ty].name, desc: (t > cap ? 'One tier above what your hold can fuse. ' : '') + 'Recruiting and fusing these yourself costs about ' + money(routeCost(ty, t) * n) + ' gold', fair, pay: { ty, t, n }, startF: 0.8 };
    } else if (kind === 'relic') {
      const t = clamp(Math.floor(R() * Math.min(5, hall)), 0, 4), k = pick(F.RKINDS, R), fair = relicUnit(t) * 1.4;
      l = { kind, name: F.TIERS[t] + ' ' + F.RELICS[k].name, desc: F.RELICS[k].desc(t), fair, pay: { k, t }, startF: 0.6 };
    } else if (kind === 'chest') {
      const t = clamp(hall - 2 + Math.floor(R() * 2), 0, 5), fair = F.LAIRPOW[t] * 0.75;
      l = { kind, name: 'Sealed chest, tier ' + (t + 1), desc: 'Gold, materials, maybe a hero, scroll, blueprint or relic. No refunds', fair, pay: { t }, startF: 0.5 };
    } else {
      const id = pick(defs, R), d = invDef(id), fair = invValue(id) * 1.3;
      l = { kind, name: invName(id), desc: d.desc || 'A curiosity from the bag of another lord', fair, pay: { id, n: 1 }, startF: 0.6 };
    }
    const dur = Math.round(45 + 40 * R());
    Object.assign(l, { id: x.nid++, seller, fair: Math.round(l.fair), start: Math.max(1, Math.round(l.fair * l.startF)), buyout: Math.max(2, Math.round(l.fair * 1.5)),
      cap: Math.round(l.fair * (0.85 + 0.4 * R())), bid: 0, who: null, held: 0, t: dur, dur, el: 0, ext: 0, nb: 3 + 8 * R(), bids: [], sniped: false });
    delete l.startF;
    x.shop.push(l);
  }
  function refund(l) { if (l.held > 0) { F.state().gold += l.held; l.held = 0; } }
  function stepShop(l, dt) {
    const x = X();
    l.el += dt; l.t -= dt;
    if (l.el >= l.nb) {
      const amt = l.bid ? Math.ceil(l.bid * (1.05 + 0.07 * R()) + 1) : l.start;
      if (amt <= l.cap && amt < l.buyout) {
        const mine = l.who === 'p';
        if (mine) { refund(l); if (isUI()) F.ui.toast('Outbid on ' + l.name); }
        l.bid = amt; l.who = pickBidder(l.who); l.bids.push([l.who, amt]); if (l.bids.length > 4) l.bids.shift();
        if (l.t < 5 && l.ext < 6) { l.t = 5; l.ext++; }
        l.nb = l.el + (mine ? 2 + 4 * R() : 5 + 10 * R());
      } else l.nb = 1e9;
    }
    // Tadeo snipes your buys when you have no standing with him
    if (l.who === 'p' && l.t < 3 && !l.sniped && x.snipes < 4 && !standing() && R() < 0.3 * dt * 4) {
      l.sniped = true;
      const amt = Math.ceil(l.bid * 1.1 + 1);
      if (amt < l.buyout) {
        refund(l); x.snipes++;
        l.bid = amt; l.who = F.bot('b1').name; l.bids.push([l.who, amt]); if (l.bids.length > 4) l.bids.shift();
        l.t = 6; l.nb = 1e9;
        if (isUI()) F.ui.toast('Tadeo Kress sniped ' + l.name + '. Bid again?');
        queue(botLine(F.bot('b1'), 'snipe', { item: l.name }), 0.5);
      }
    }
    if (l.t <= 0) finishShop(l);
  }
  function deliver(l, paid) {
    const S = F.state(), p = l.pay, x = X();
    let msg = l.name;
    if (l.kind === 'mat') S.mats[p.m][p.gr] += p.n;
    else if (l.kind === 'troops') {
      const k = Math.min(p.n, room());
      F.addTroops(p.ty, p.t, k);
      if (k < p.n) { const back = Math.floor(paid * (p.n - k) / p.n); S.gold += back; msg = k + ' of ' + p.n + ' troops (no room for the rest, ' + money(back) + ' gold refunded)'; }
    } else if (l.kind === 'relic') F.addRelic(p.k, p.t);
    else if (l.kind === 'chest') {
      const out = F.chest(p.t);
      if (isUI()) F.ui.modal('<p class="eyebrow">The Exchange</p><h2 class="win">You crack the ' + esc(l.name) + '</h2><ul class="loot"><li>' + out.map(esc).join('</li><li>') + '</li></ul>');
      msg = l.name + ': ' + out.join(', ');
    } else if (l.kind === 'item') invAdd(p.id, p.n);
    x.stats.bought++; x.stats.spent += paid;
    F.log('Won at the Exchange: ' + msg + ' for ' + money(paid) + ' gold.', 'me');
    if (isUI()) { F.ui.toast('Won: ' + l.name); F.ui.sfx('coin'); }
    F.emit('exchange:bought', { lot: l, paid });
  }
  function finishShop(l) {
    const x = X();
    x.shop = x.shop.filter(v => v !== l);
    if (l.who === 'p') { const paid = l.held; l.held = 0; deliver(l, paid); }
    else refund(l);
    x.shopT = Math.min(x.shopT > 0 ? x.shopT : 99, 4 + 10 * R());
  }
  function minBid(l) { return l.bid ? Math.ceil(l.bid * 1.08 + 1) : l.start; }
  function bid(id) {
    const S = F.state(), x = X(), l = x.shop.find(v => v.id === +id); if (!l) return 'That lot is gone.';
    if (l.who === 'p') return 'You are already the top bidder.';
    if (l.kind === 'troops' && room() < 1) return 'Your barracks are full.';
    const amt = minBid(l);
    if (amt >= l.buyout) return 'Bidding that high? Just buy it out.';
    if (S.gold < amt) return 'Not enough gold.';
    S.gold -= amt; l.held = amt; l.bid = amt; l.who = 'p'; l.bids.push(['p', amt]); if (l.bids.length > 4) l.bids.shift();
    if (l.t < 5 && l.ext < 6) { l.t = 5; l.ext++; }
    l.nb = l.el + 1.5 + 3 * R();
    return null;
  }
  function buyout(id) {
    const S = F.state(), x = X(), l = x.shop.find(v => v.id === +id); if (!l) return 'That lot is gone.';
    if (l.kind === 'troops' && room() < 1) return 'Your barracks are full.';
    if (S.gold + l.held < l.buyout) return 'Not enough gold.';
    refund(l); S.gold -= l.buyout;
    x.shop = x.shop.filter(v => v !== l);
    x.shopT = Math.min(x.shopT > 0 ? x.shopT : 99, 4 + 10 * R());
    deliver(l, l.buyout);
    if (M() < 0.5) queue(qLine('buyout', { item: l.name, price: money(l.buyout) }), 1);
    return null;
  }

  /* ---------- Tadeo's schemes ---------- */
  function schemeCheck() {
    const S = F.state(), x = X();
    if (x.offer) { const l = x.lots.find(v => v.id === x.offer.lot); if (!l || l.t < 6) x.offer = null; return; }
    if (x.schemes >= 3 || x.schemeCd > 0 || S.day < 3 || !standing()) return;
    const l = x.lots.find(v => v.t >= 14 && !v.shill && v.P && v.mode !== 'snap' && v.V >= 60);
    if (!l || R() > 0.08) return;
    x.offer = { lot: l.id, name: l.name };
    x.schemes++; x.schemeCd = F.DAY * 2;
    if (isUI()) {
      F.ui.modal('<div class="exch-modal">' + av('b1', 'Tadeo Kress', F.bot('b1').color, 'happy', true) + '<div><p class="eyebrow">A whisper from Tadeo Kress</p><h2>"Let me find your ' + esc(l.name) + ' a proper crowd, darling."</h2></div></div>' +
        '<p>Tadeo offers to plant a few friends in the bidding and stage a proper war. He keeps ' + Math.round(CUT * 100) + '% of the hammer price. If the crowd smells it, your Buzz takes a hit.</p>' +
        '<div class="col0"><button class="wide go" data-act="exch-scheme:yes">Shake his hand</button><button class="wide" data-act="exch-scheme:no">Politely decline</button></div>', true);
    }
  }
  function scheme(v) {
    const x = X(), o = x.offer; if (F.ui.next) F.ui.next();
    if (!o) return 'The offer has expired.';
    x.offer = null;
    const l = x.lots.find(q => q.id === o.lot);
    if (v !== 'yes') { x.fav = Math.max(0, x.fav - 1); queue(botLine(F.bot('b1'), 'declined', {}), 1); return null; }
    if (!l) return 'That lot has already closed.';
    l.shill = true; l.mode = 'war'; l.P = Math.round(Math.max(l.P || l.reserve, l.D * (1.35 + 0.25 * R())));
    if (l.bid >= l.P) l.P = Math.round(l.bid * 1.2);
    queue(botLine(F.bot('b1'), 'scheme', { item: l.name }), 1);
    return null;
  }

  /* ---------- chat: who says what ---------- */
  const A = {
    hater: {
      idle: ['Fusion is cheating and I will die on this hill.', 'Every day I check, and {me} is still here. Tragic.', 'I fused two pebbles once. Got a slightly bigger pebble. Where is MY parade?', 'Some of us earned our troops the slow way. With our fathers\' money.', 'This chat is just {me} fan mail with extra steps.', 'Day {d} and {me} still has not tripped over anything. Unfair.'],
      grow1: ['{me} a {rk} already? Bet the walls are painted cardboard.', 'First to {rk}. Wake me when they fall off it.', 'Grew first again. Must be nice to have a magic gift and zero shame.', 'Who approved {me} for {rk}? I want names.'],
      grow: ['Oh look, {me} grew. Alert the town crier.', 'A {rk}. Adorable. Mine has a moat. Somewhere. In my heart.'],
      siegeWin: ['Held the horde? The horde was clearly hungover.', 'Grade {grade}. The grading is rigged and I will prove it. Eventually.'],
      siegeLoss: ['Ha! The tide finally found {me}\'s cheap walls.', 'Breached! Somebody paint this day on a plate.', '{me} breached. I am not saying I prayed for it. I am saying it worked.'],
      sale: ['{price} gold for {item}? The crowd has lost its mind.', 'Whoever bought {me}\'s {item} deserves it.', 'Overpriced. Overhyped. Sold in seconds. I hate this market.'],
      war: ['A bidding war over {me}\'s junk. I weep for this island.'],
      lair: ['{me} cleared {place}. The monsters were asleep, obviously.'],
      boss: ['A boss horde. Finally, someone to root for.'],
      rival: ['{who} is a {rk} now. Still more likeable than {me}.'],
      end: ['Trial over. I demand a recount.', 'Congratulations to everyone except {me}.'],
      day: ['Day {d}. Still nobody has stopped {me}. Cowards, all of you.'],
      dump: ['Someone just dumped a cartload of {good} on the plain market. Prices in the mud, thanks a lot.'],
      toHumble: ['Fake modesty. Gross.', 'Humble? You? Did a horde hit you on the head?'],
      toCocky: ['Pride before the breach, {me}.', 'Somebody save that message for the funeral.'],
      toTroll: ['Blocked. Unblocked. Blocked again.', 'That is not even funny. ...Fine, it is a bit funny.']
    },
    boot: {
      idle: ['Good day to our future overlord in {me}!', 'I named my goat after the lord of {me}. The goat is thriving.', 'Selling portraits of {me}. Only slightly blurry.', 'If {me} needs a footstool, my back is available.', 'Remember who believed in {me} first. Me. It was me.'],
      grow1: ['{me} is first to {rk}! I knew it! I KNEW it!', 'A {rk}! Someone fetch a crown, any crown!', 'First to {rk}. History will be written in gold ink. I will hold the ink.'],
      grow: ['{me} grew to a {rk}. Glorious, as always.'],
      siegeWin: ['Grade {grade}! The hordes should simply apologise.', 'Another horde turned into a cautionary tale. Bravo, {me}.'],
      siegeLoss: ['A tactical breach! Clearly part of the plan.', 'They only got in because {me} was being polite.'],
      sale: ['I would have paid {price} twice. Three times. Take my house.', 'Sold for {price}! I am framing the receipt.'],
      war: ['A bidding war for {item}! Fight, you fools, it is worth it!'],
      lair: ['{place} cleared! The lairs tremble at the name {me}.'],
      boss: ['A boss? {me} will make a hat out of it.'],
      end: ['The trial is over and my heart belongs to {me}.'],
      day: ['Day {d}. Another blessed day in the shadow of {me}.'],
      sack: ['{me} sacked {who}! Poetry. Violent poetry.'],
      toHumble: ['So humble! So wise! I am weeping.', 'Humble AND fused. Unfair to the rest of us. I love it.'],
      toCocky: ['Say it louder, {me}! The back rows could not hear!', 'Yes! Tell them!'],
      toTroll: ['Hah! Comedy as well? Is there anything you cannot fuse?']
    },
    consp: {
      idle: ['The Exchange is run by three badgers in a long coat. Think about it.', 'Ever notice the hordes never land on Tuesdays? There are no Tuesdays. Exactly.', 'Madam Quillon has never been seen eating. Never.', 'Fusion is just two things standing very close together. Wake up.', '{me} and the Tide Prophet have never been seen in the same room.'],
      grow1: ['{me} first to {rk} AGAIN? Somebody is feeding them the answers.', 'Nobody grows that fast without a deal with the tide. Nobody.'],
      grow: ['{me} grew right after the market dipped. Coincidence? I think NOT.'],
      sale: ['The buyer of {item} was {me}\'s cousin in a fake moustache. I saw the glue.', 'Those bids were staged. Every last one. I have charts.'],
      war: ['A "bidding war". Sure. Two puppets and one hand.'],
      siegeWin: ['The horde lost on purpose. Ask yourself who profits.'],
      siegeLoss: ['A breach on day {d}? Insurance fraud, mark my words.'],
      boss: ['The boss horde is a cover story. For WHAT, you ask. Exactly.'],
      rival: ['{who} reached {rk} the same hour the Exchange went quiet. Draw your own lines.'],
      end: ['The trial was decided before it started. I have a napkin that proves it.'],
      shill: ['Called it. Staged bids on {me}\'s lot. I am never wrong. I am occasionally early.'],
      hintMarch: ['Not saying anything, but {who}\'s banners are on the road to {me} right now. Do with that what you will.', 'My cousin\'s goat saw {who}\'s army marching on {me}. The goat does not lie.'],
      toHumble: ['Humble, is it? That is exactly what a mastermind would say.'],
      toCocky: ['There it is. The confidence of someone with inside help.'],
      toTroll: ['That reply was in code. I am decoding it now. Give me three days.']
    },
    trader: {
      idle: ['Selling grade III stone, fair prices, no questions, some answers.', 'Buying iron in bulk. Will not say why. It is for a statue.', 'WTS: one slightly haunted war banner. Barely screams.', 'Anyone trading timber for potions? My keep is cold and sober.', 'House fee is 1%. Daylight robbery. I am still listing.', 'Blades up, potions down, my mood sideways.'],
      hint: ['Free tip: the Exchange crowd is hungry for {good} right now. Prices follow hunger.', 'Word on the floor: {good} are in demand. List them before the copycats wake up.', 'If you have {good}, now is the hour. Trust a merchant. Once.'],
      sale: ['{item} for {price}. I could not source that for twice the price. How do they DO it?', '{me} goods sell before the ink dries. I just want one. One!'],
      copycat: ['The copycat forges are open. Fake blades everywhere. Prices sliding.', 'Bought a "genuine {me} blade" off a cart. It bent when I looked at it.'],
      dump: ['Someone dumped {good} on the plain market. Rookie move. The Exchange pays better.'],
      day: ['Day {d}. Quarter-end stocktake. Everything must go. Except my dignity, that went long ago.'],
      rival: ['{who} is a {rk} now. Expect higher prices from that side of the island.'],
      end: ['Trial over. Closing-down sale! Everything half price, including me.'],
      toHumble: ['Humble seller, good seller. I would buy from you.'],
      toCocky: ['Confidence is a price signal. Prices just went up.'],
      toTroll: ['Heh. Marketing.']
    },
    newbie: {
      idle: ['how do I fuse a chicken', 'Is the Exchange free? It took 1% of my turnip.', 'which way is the sea. asking for my army', 'I clicked a lair and now I have no army. Is that normal?', 'just bought 10K timber by accident. anyone need a forest', 'Why does everyone talk about {me}?'],
      grow1: ['wait you can grow? mine is still a camp', 'how is {me} a {rk} already. I am still naming my soldiers'],
      grow: ['{me} grew again?? teach me pls'],
      sale: ['I bid on {item} and lost to someone called "auto". Who is auto.', 'is {price} gold a lot? it sounds like a lot'],
      siegeWin: ['the horde hit {me} and lost? the horde hit ME and I lost my shoes'],
      siegeLoss: ['oh no {me} got breached too. so we are friends now?'],
      boss: ['what is a boss horde and can I hide in a barrel'],
      wards: ['the wards fell?? nobody told me there were wards'],
      day: ['day {d}?? I thought it was day 2'],
      end: ['the trial is over? I just figured out the buttons'],
      toHumble: ['so nice! {me} is nice! can I have some troops'],
      toCocky: ['wow ok. writing that down'],
      toTroll: ['lol what does that mean']
    },
    doom: {
      idle: ['The sea is counting us. I heard it whisper our numbers.', 'Every coin you hoard will be wet by day 30.', 'I dreamt of a fish wearing a crown. Make of it what you will.', 'Build walls. Then build walls behind the walls.'],
      hint: ['The tide speaks to me. Tomorrow it sends {horde}. Do not say I never warned you.', 'Bones cast at dusk: {horde} at dawn. {counter} will feast, the rest will weep.', 'Mark me: {horde} come next. The gulls refuse to land.', 'The Tide Prophet\'s choir is rehearsing. Tomorrow: {horde}. Field your {counter}.'],
      boss: ['A beast with a name leads the horde. Named things hate you personally.', 'The boss comes. The bells have started ringing by themselves.'],
      wards: ['The wards are down. Now the island remembers what it is.', 'Wards fallen. Bar your doors, hug your goats.'],
      siegeLoss: ['{me} breached. The tide always collects.'],
      siegeWin: ['Held this time. The tide is patient, {me}.'],
      day: ['Day {d}. {left} days left. Fewer if you are unlucky.', 'Day {d}. The water is higher. I measured with my foot.'],
      end: ['The trial ends. The tide does not.'],
      toHumble: ['Humility will not stop the tide. But it is nice.'],
      toCocky: ['The sea heard that, {me}.'],
      toTroll: ['Laugh now.']
    }
  };
  const B = {
    raider: {
      idle: ['Who wants a fight? Anyone? I am bored.', 'Sharpened my axe. Then my other axe.', 'Gold is better when it used to be someone else\'s.'],
      grow1: ['First to {rk}, {me}? Bigger walls, bigger loot.', 'Grow all you like, {me}. I will visit.'],
      self: ['{rk}! Now I have room for more plunder.'],
      sale: ['{price} gold for {item}? I will take it off the buyer for free.'],
      threat: ['All this chatter about {me}. Maybe I should see for myself.', 'Loud lords make easy targets, {me}.'],
      defendWin: ['You got lucky at your gate, {me}. Next time I bring ladders.'],
      defendLoss: ['Thanks for the donation, {me}!'],
      sacked: ['You took my gold, {me}. I will take it back with interest.'],
      end: ['Next trial I start with the axe.'],
      toCocky: ['Big words. Come say that at my gate.']
    },
    merchant: {
      idle: ['Darlings! Tadeo Kress is buying, selling and occasionally singing.', 'Who wants to see a bidding war? I have tickets.', 'Everything has a price. Mine is just higher.', 'My ships are late and my accountant is crying. Normal day.'],
      grow1: ['A {rk}, {me}! Do you need a partner? I come with a fleet.'],
      self: ['Tadeo Kress is now a {rk}. Applause may be paid in gold.'],
      sale: ['{item} for {price}? Amateurs. I could have got you more.', 'Lovely sale, {me}. Next time, call me first.'],
      war: ['Now THAT is a bidding war. I would like to say I was not involved.'],
      sacked: ['You sacked me, {me}? That was my good carpet.'],
      defendWin: ['Business is business, {me}. That was a failed investment.'],
      defendLoss: ['Nothing personal, {me}. Purely commercial.'],
      threat: ['Fame is expensive, {me}. Somebody always sends the bill.'],
      end: ['Trial over. Final ledger: fabulous.'],
      snipe: ['Snatched {item}, {me}! Do not take it personally. Take it commercially.', 'Too slow, darling. Tadeo Kress always pays a coin more.'],
      scheme: ['Leave it to me, darling. The crowd will not know what hit it.', 'My friends are warming up their paddles.'],
      declined: ['Your loss, darling. Literally.'],
      shill: ['Oh, the crowd noticed. How rude of them to have eyes.'],
      toCocky: ['Confidence! I love it. Bill me for it.']
    },
    rusher: {
      idle: ['My auto-bidder bought a lighthouse again. I do not need a lighthouse.', 'Father says fusion is new money. Father is usually right.', 'One does not "grind". One inherits.'],
      grow1: ['How quaint. {me} is a {rk}. I had one for my birthday.'],
      self: ['A {rk}. Father will be mildly less disappointed.'],
      sale: ['My bidder bought {item}? Splendid. What is it?', 'Paying {price} for {item} is how one stays rich. Somehow.'],
      snap: ['My auto-bidder has excellent taste. Unlike me.'],
      sacked: ['You sacked a Vask, {me}. Our lawyers have lawyers.'],
      defendWin: ['A tactical withdrawal, {me}. We call it that in my family.'],
      defendLoss: ['Your gold looks better in my vault, {me}.'],
      threat: ['Such a loud little hold, {me}. Someone ought to buy it.'],
      end: ['A fine trial. I shall have it bronzed.'],
      toCocky: ['Charming. Truly. Like a dog that learned to bark in rhyme.']
    },
    turtle: {
      idle: ['Added another wall. Walls are friends.', 'Nobody needs to leave their hold. Ever. Trust me.', 'My towers have towers.'],
      grow1: ['Growing fast, {me}? Remember to build walls first.'],
      self: ['{rk}. More room for walls.'],
      siegeLoss: ['Told you. Walls, {me}. Walls.'],
      siegeWin: ['A clean defense. I approve, {me}.'],
      sacked: ['You got through my walls, {me}? I am adding three more.'],
      end: ['I survived. That was the plan all along.'],
      toCocky: ['Pride makes thin walls, {me}.']
    },
    opportunist: {
      idle: ['Watching. Waiting. Snacking.', 'Whoever falls first, I will be there with a cart.', 'Allies? Sure. Until Thursday.'],
      grow1: ['First to {rk}, {me}? I am right behind you. Very close behind.'],
      self: ['{rk}. Quietly. Like a cat on a roof.'],
      siegeLoss: ['Breached, {me}? Need help carrying anything? To my hold?'],
      sale: ['Nice price, {me}. Shame if someone noticed how rich you are.'],
      threat: ['All eyes on {me}. Mine too.'],
      sacked: ['That was rude, {me}. I keep lists.'],
      defendWin: ['Just testing your gate, {me}. It works. Congratulations.'],
      defendLoss: ['You left the door open, {me}. I took that as an invitation.'],
      end: ['Not first, not last. Exactly where I meant to be. Mostly.'],
      toCocky: ['Noted, {me}. Noted.']
    }
  };
  const Q = {
    greet: ['Welcome to the Exchange, darling. Everything sells. Eventually. Mostly.'],
    open: ['Fresh lots on the floor, darlings. Bid like you mean it.', 'New consignments in. Touch nothing you cannot pay for.'],
    listed: ['{item} on the block. Who will start me off?', 'Lovely piece, {item}. The vultures are circling.', 'Paddles up for {item}, darlings.'],
    sale: ['Sold! {item} to {buyer} for {price}. The house thanks you, darling.', 'And the hammer falls: {price} for {item}. Charming.', '{item}, gone at {price}. Next!'],
    unsold: ['No takers for {item}. The crowd is fickle, darling. So am I.', '{item} goes home unsold. Try again when they are hungry.'],
    buyout: ['{item} bought outright for {price}. Decisive. I adore decisive.'],
    war: ['Oh, a bidding war on {item}. My favourite kind of war. Only purses bleed.'],
    snap: ['{item}, snapped up by an auto-bidder. Old money moves fast, darling.'],
    copycat: ['Copycat forges, everywhere. Goods are cheaper now. Originals are still mine to sell.'],
    shill: ['Staged bids in MY house? I saw nothing. This time.'],
    end: ['The trial ends, the Exchange does not. Settle your accounts, darlings.']
  };
  const REPLIES = {
    idle: [['humble', 'Just a lord trying to keep the lights on.'], ['cocky', 'Fusehold sends its regards. And its prices.'], ['troll', 'Has anyone seen my other boot? Asking for a horde.']],
    grow: [['humble', 'Lucky timing, honestly. The walls are held up by hope.'], ['cocky', 'A {rk}. You may kneel in any order.'], ['troll', 'I just fused two huts. Anyone can do it. Try it.']],
    sale: [['humble', 'Thank you, every buyer. Please do not return them.'], ['cocky', 'Sold out again. Make more money, peasants.'], ['troll', 'Next lot: a jar of my breath. Starting bid 500.']],
    siegeWin: [['humble', 'The walls did the work. I just shouted.'], ['cocky', 'Send a bigger horde. That one was a snack.'], ['troll', 'The horde left a review: two stars.']],
    siegeLoss: [['humble', 'We will rebuild. Thanks for the kind words. Both of them.'], ['cocky', 'I let them in. Hospitality.'], ['troll', 'Breach? That was an open house.']],
    hate: [['humble', 'Fair. I will try to be less annoying. Slightly.'], ['cocky', 'Cry louder, I cannot hear you over my treasury.'], ['troll', 'Signed your complaint and sold it at the Exchange.']],
    praise: [['humble', 'Kind of you. Now please return my goat.'], ['cocky', 'Of course. Line up for autographs.'], ['troll', 'I accept tribute in potions.']],
    theory: [['humble', 'No conspiracy. Just a lot of fusing.'], ['cocky', 'The truth? I am simply better.'], ['troll', 'You found me out. I am three badgers.']],
    boss: [['humble', 'Wish us luck. Mostly the walls.'], ['cocky', 'Bring the boss. I need a new rug.'], ['troll', 'Is the boss single? Asking for the Tide Prophet.']],
    defend: [['humble', 'Close call. My troops earned their soup.'], ['cocky', 'Anyone else want to knock?'], ['troll', 'Return to sender.']]
  };

  /* ---------- chat: lines and the queue ---------- */
  function vars(v) {
    const S = F.state(), b = S.bots.length ? pick(S.bots) : null;
    return Object.assign({ me: 'Fusehold', d: S.day, left: Math.max(0, F.LAST - S.day), rk: F.RANKS[S.b.hall], who: b ? b.name : 'someone', good: hotGood(), horde: hordeHint(), counter: counterHint(), grade: 'B', item: 'that lot', price: 'a fortune', place: 'a lair', buyer: 'someone' }, v || {});
  }
  const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => v[k] != null ? v[k] : m);
  function mk(name, id, color, text, v, mood, kind) {
    const S = F.state(), vv = vars(v), t = fill(text, vv);
    return { n: name, id: id || null, c: color || '#93a0b4', t, d: S.day, me: /\{me\}/.test(text) || (id !== 'lord' && /Fusehold/.test(t)), mood: mood || 'neutral', k: kind || null };
  }
  function anonOf(att) { const L = ANON.filter(a => a[1] === att); return pick(L); }
  function aLine(att, topic, v, handle) {
    const L = A[att] && A[att][topic]; if (!L) return null;
    const h = handle || anonOf(att)[0];
    return mk(h, null, ACOL[att], pick(L), v, null, att);
  }
  function botLine(b, topic, v) {
    if (!b) return null;
    const L = B[b.pers] && B[b.pers][topic]; if (!L) return null;
    const mood = /threat|sacked|defendWin|toCocky/.test(topic) ? 'angry' : /sale|defendLoss|self|snipe|scheme/.test(topic) ? 'happy' : 'neutral';
    return mk(b.name, b.id, b.color, pick(L), v, mood, b.pers);
  }
  function qLine(topic, v) { const L = Q[topic]; if (!L) return null; return mk(F.CAST.quillon.name, 'quillon', '#f2c14e', pick(L), v, topic === 'unsold' ? 'neutral' : 'happy', 'quillon'); }
  // any line about a topic, from a random attitude that has something to say
  function anyLine(topic, v, atts) {
    const L = (atts || Object.keys(A)).filter(a => A[a][topic]);
    return L.length ? aLine(pick(L), topic, v) : null;
  }
  function queue(line, delay) {
    if (!line) return;
    const x = X(); if (x.q.length >= 8) return;
    x.q.push({ at: x.clk + (delay || 1) + M() * 1.5, l: line });
  }
  function burst(lines, gap) { let d = 0.8; for (const l of lines) { if (l) { queue(l, d); d += (gap || 2) + M() * 2; } } }
  function post(l) {
    const x = X(); if (!l) return;
    if (l.k !== 'me' && !l.queued) x.next = Math.max(x.next, 6);
    delete l.queued;
    x.chat.push(l); if (x.chat.length > CHAT_MAX) x.chat.splice(0, x.chat.length - CHAT_MAX);
    if (l.me && l.id !== 'lord') {
      const tab = F.ui.tab ? F.ui.tab() : 'map';
      if (tab !== 'rivals') x.mentTab = true;
      if (tab !== 'rivals' || (F.ui.curSub && F.ui.curSub('rivals') !== 'chat')) x.mentSub = true;
      if (l.k === 'hater') setCtx('hate'); else if (l.k === 'boot') setCtx('praise'); else if (l.k === 'consp') setCtx('theory');
    }
    F.emit('exchange:chat', l);
  }
  F.chat = function (who, text) {
    const S = F.state(); if (!S || !X()) return;
    let name = String(who || 'Someone'), id = null, color = '#93a0b4';
    const b = S.bots.find(v => v.id === who);
    if (b) { name = b.name; id = b.id; color = b.color; }
    else if (F.CAST[who]) { name = F.CAST[who].name; id = who; color = who === 'quillon' ? '#f2c14e' : who === 'prophet' ? '#5fc6d6' : '#e9edf3'; }
    post({ n: name, id, c: color, t: String(text), d: S.day, me: /Fusehold/.test(String(text)) && who !== 'lord', mood: 'neutral', k: 'ext' });
  };
  function setCtx(k) { const x = X(); x.ctx = k; }

  /* ---------- buzz and hints ---------- */
  const buzzLabel = b => b < 15 ? 'Anonymous' : b < 35 ? 'Whispered about' : b < 60 ? 'Talked about' : b < 80 ? 'Famous' : 'Notorious';
  function addBuzz(n) { const x = X(); x.buzz = clamp(x.buzz + n, 0, 100); }
  function hotGood() {
    let best = 'blade', bv = -1;
    for (const g of ['blade', 'potion']) { const v = sat(g) * (F.trend ? F.trend(g) : 1); if (v > bv) { bv = v; best = g; } }
    return GN[best][1].toLowerCase();
  }
  function hordeHint() {
    const S = F.state();
    try {
      if (F.warfare && typeof F.warfare.forecast === 'function') {
        const f = F.warfare.forecast();
        if (typeof f === 'string' && f) return f;
        if (f && typeof f === 'object') {
          const t = f.type && HNAME[f.type] ? HNAME[f.type] : null;
          const s = f.name || f.label || f.text || t; if (s) return (f.boss ? 'a boss and its ' : '') + s;
        }
      }
    } catch (e) { /* fall through */ }
    return HNAME[F.siegeType(S.day + 1)];
  }
  const HNAME = { heavy: 'heavy brutes', archer: 'archer packs', swift: 'swift raiders', flyer: 'flyers' };
  function counterHint() {
    let t = null;
    try { if (F.warfare && typeof F.warfare.forecast === 'function') { const f = F.warfare.forecast(); if (f && typeof f === 'object' && F.SPECIES[f.type]) t = f.type; } } catch (e) { t = null; }
    t = t || F.siegeType(F.state().day + 1);
    const b = F.TYPES.find(k => F.BEATS[k] === t); return b ? F.SPECIES[b].name : 'walls';
  }
  function maybeGrudge(reason) {
    const S = F.state(), x = X();
    if (x.buzz < 60 || S.day <= F.PROTECT || S.clock - x.grudgeAt < F.DAY * 3) return;
    const cands = S.bots.filter(b => F.PERS[b.pers].aggr >= 0.5 && !F.hasPact(b.id) && !(b.grudge > 0));
    if (!cands.length) return;
    const b = pick(cands, R);
    if (R() > 0.3 * F.PERS[b.pers].aggr * (x.buzz - 50) / 50) return;
    b.grudge = F.DAY; x.grudgeAt = S.clock;
    queue(botLine(b, 'threat', {}), 2);
    F.emit('exchange:grudge', { bot: b, reason });
  }

  /* ---------- chat: ambient lines and game reactions ---------- */
  function ambient() {
    const S = F.state(), x = X(), r = M();
    if (r < 0.1) {   // a true rumour
      const att = M() < 0.5 ? 'doom' : 'trader';
      if (att === 'doom' && S.day >= F.PROTECT) return aLine('doom', 'hint', {});
      return aLine('trader', 'hint', {});
    }
    if (r < 0.14) {
      const mar = S.parties.find(p => p.target === 'h0' && p.mode === 'go' && p.owner !== 'm' && p.owner !== 'p');
      if (mar) return aLine('consp', 'hintMarch', { who: F.bot(mar.owner).name });
    }
    if (r < 0.36 && S.bots.length) { const b = pick(S.bots); return botLine(b, 'idle', {}); }
    if (r < 0.4 && x.lots.length) return qLine('listed', { item: pick(x.lots).name });
    let att = pick(Object.keys(A));
    if (x.buzz < 15 && (att === 'hater' || att === 'boot')) att = pick(['newbie', 'doom', 'trader']);   // anonymous: nobody talks about you
    let l = aLine(att, 'idle', {});
    if (l && l.me && x.buzz < 15) l = aLine('newbie', 'idle', {});
    return l;
  }
  function onSale(l, price, big, exposed) {
    const v = { item: l.name, price: money(price), buyer: l.who || 'someone' };
    const L = [M() < 0.75 || big ? qLine('sale', v) : null];
    if (big) {
      L.push(anyLine('sale', v, ['hater', 'boot', 'consp', 'trader', 'newbie']));
      if (M() < 0.6) L.push(anyLine('sale', v, ['hater', 'boot', 'consp', 'trader']));
      const b = F.state().bots.find(q => q.name === l.who); if (b) L.push(botLine(b, 'sale', v)); else if (M() < 0.4) L.push(botLine(pick(F.state().bots), 'sale', v));
      setCtx('sale');
    }
    if (exposed) {
      addBuzz(-15);
      L.push(qLine('shill', v), aLine('consp', 'shill', v), botLine(F.bot('b1'), 'shill', v));
      if (isUI()) F.ui.toast('The crowd smelled Tadeo\'s staged bids. Buzz -15');
    }
    burst(L, 2);
  }
  function onWar(l) {
    const v = { item: l.name };
    burst([qLine('war', v), M() < 0.6 ? anyLine('war', v, ['hater', 'boot', 'consp']) : null, l.shill || M() < 0.3 ? botLine(F.bot('b1'), 'war', v) : null], 1.5);
  }
  function onSnap(l) { if (!l.snapSaid) { l.snapSaid = true; burst([qLine('snap', { item: l.name }), M() < 0.6 ? botLine(F.bot('b2'), 'snap', { item: l.name }) : null], 1.5); } }

  F.on('pick', () => { const x = X(); if (!x.greeted) { x.greeted = true; queue(qLine('greet', {}), 2); queue(aLine('newbie', 'idle', {}), 6); } });
  F.on('grow', d => {
    if (!d) return;
    const S = F.state(), v = { rk: F.RANKS[d.rank] };
    if (d.place === 1) {
      addBuzz(8);
      burst([aLine('hater', 'grow1', v), aLine('boot', 'grow1', v), M() < 0.7 ? aLine('consp', 'grow1', v) : aLine('newbie', 'grow1', v), botLine(pick(S.bots), 'grow1', v), M() < 0.5 ? botLine(pick(S.bots), 'grow1', v) : null], 2);
      maybeGrudge('grow');
    } else {
      addBuzz(3);
      burst([anyLine('grow', v, ['hater', 'boot', 'consp', 'newbie'])], 2);
    }
    setCtx('grow');
  });
  F.on('siege', d => {
    if (!d) return;
    if (d.win) {
      const v = { grade: d.grade || 'B' };
      addBuzz(d.grade === 'S' ? 3 : d.grade === 'A' ? 2 : 0.5);
      if (d.grade === 'S' || d.grade === 'A' || (d.party && d.party.boss) || M() < 0.4) burst([anyLine('siegeWin', v), M() < 0.5 ? anyLine('siegeWin', v) : null, M() < 0.25 ? botLine(F.bot('b3'), 'siegeWin', v) : null], 2);
      setCtx('siegeWin');
    } else {
      addBuzz(-3);
      burst([anyLine('siegeLoss', {}, ['hater', 'doom']), anyLine('siegeLoss', {}, ['boot', 'newbie', 'consp']), botLine(pick(F.state().bots.filter(b => b.pers === 'turtle' || b.pers === 'opportunist')), 'siegeLoss', {})], 2);
      setCtx('siegeLoss');
    }
  });
  F.on('hordeSpawn', p => {
    if (!p || !p.boss) return;
    burst([aLine('doom', 'boss', {}), anyLine('boss', {}, ['hater', 'boot', 'consp', 'newbie'])], 2.5);
    setCtx('boss');
  });
  F.on('lairCleared', d => {
    if (!d || !d.e) return;
    if (d.first && d.e.tier >= 2) { addBuzz(2); burst([anyLine('lair', { place: d.e.name }, ['hater', 'boot'])], 2); }
  });
  F.on('defend', d => {
    if (!d || !d.bot) return;
    addBuzz(d.win ? 2 : -2);
    burst([botLine(d.bot, d.win ? 'defendWin' : 'defendLoss', {}), M() < 0.5 ? anyLine(d.win ? 'siegeWin' : 'siegeLoss', { grade: 'A' }, ['boot', 'hater']) : null], 2);
    setCtx('defend');
  });
  F.on('holdSacked', d => {
    if (!d || !d.bot) return;
    addBuzz(4);
    burst([botLine(d.bot, 'sacked', {}), aLine('boot', 'sack', { who: d.bot.name })], 2);
    maybeGrudge('sack');
  });
  F.on('sold', d => { if (d && !d.exchange && d.gold > 60 && M() < 0.35) queue(anyLine('dump', { good: GN[d.g] ? GN[d.g][1].toLowerCase() : 'goods' }, ['hater', 'trader']), 2); });
  F.on('dawn', day => {
    const S = F.state(), L = [];
    if (day === F.PROTECT + 1) L.push(aLine('doom', 'wards', {}), aLine('newbie', 'wards', {}));
    if (day === 8) { L.push(qLine('copycat', {}), aLine('trader', 'copycat', {})); }
    if (day % 5 === 0 || day === F.LAST) L.push(anyLine('day', { d: day }));
    if (day >= F.PROTECT && M() < 0.45) L.push(aLine('doom', 'hint', {}));
    if (M() < 0.35) L.push(aLine('trader', 'hint', {}));
    burst(L, 3);
    maybeGrudge('dawn');
    // restock a lot or two each dawn
    const x = X(); if (S.starter && x.shop.length < shopTarget()) x.shopT = Math.min(x.shopT, 1);
  });
  F.on('end', () => {
    const S = F.state();
    burst([qLine('end', {}), aLine('hater', 'end', {}), aLine('boot', 'end', {}), botLine(pick(S.bots), 'end', {}), aLine('doom', 'end', {}), aLine('consp', 'end', {})], 2);
  });

  // watch rival ranks and the chronicle once a second
  function watch() {
    const S = F.state(), x = X();
    const ranks = S.bots.map(b => b.rank);
    if (!Array.isArray(x.ranks) || x.ranks.length !== ranks.length) x.ranks = ranks;
    S.bots.forEach((b, i) => {
      if (ranks[i] > x.ranks[i]) {
        const v = { rk: F.RANKS[b.rank], who: b.name };
        burst([botLine(b, 'self', v), M() < 0.6 ? anyLine('rival', v, ['hater', 'consp', 'trader']) : null], 2);
      }
    });
    x.ranks = ranks;
    const feed = S.feed; if (!feed || !feed.length) return;
    if (!feedInit || feed.indexOf(lastFeed) < 0) { feedInit = true; lastFeed = feed[feed.length - 1]; return; }
    for (let i = feed.indexOf(lastFeed) + 1; i < feed.length; i++) {
      const f = feed[i], t = String(f.txt || '');
      if (f.cls === 'chat') {   // mirror the rivals' chronicle chatter into the world chat
        const k = t.indexOf(': '), b = k > 0 ? S.bots.find(q => q.name === t.slice(0, k)) : null;
        if (b) post({ n: b.name, id: b.id, c: b.color, t: t.slice(k + 2), d: S.day, me: /Fusehold/.test(t), mood: 'neutral', k: b.pers });
      } else if (f.cls === 'rival' && / cleared /.test(t) && M() < 0.3) queue(aLine(pick(['trader', 'newbie', 'consp']), 'idle', {}), 3);
      else if (f.cls === 'rival' && /breached/.test(t) && M() < 0.35) queue(aLine('doom', 'idle', {}), 2);
    }
    lastFeed = feed[feed.length - 1];
  }

  /* ---------- replies ---------- */
  function replies() {
    const x = X(); if (x.rcd > 0) return null;
    const k = REPLIES[x.ctx] ? x.ctx : 'idle';
    return REPLIES[k].map(([tone, txt]) => ({ tone, t: fill(txt, vars({})) }));
  }
  function reply(i) {
    const x = X(), opts = replies(); if (!opts) return 'Let the chat breathe a moment.';
    const o = opts[+i]; if (!o) return null;
    const S = F.state();
    post({ n: 'You', id: 'lord', c: '#f2c14e', t: o.t, d: S.day, me: false, mood: o.tone === 'cocky' ? 'happy' : 'neutral', k: 'me' });
    const L = [];
    if (o.tone === 'humble') {
      addBuzz(2); x.fav = Math.min(10, x.fav + (x.ctx === 'sale' ? 1 : 0));
      L.push(aLine(M() < 0.5 ? 'boot' : 'newbie', 'toHumble', {}), M() < 0.4 ? aLine('hater', 'toHumble', {}) : null);
    } else if (o.tone === 'cocky') {
      addBuzz(5);
      L.push(aLine('hater', 'toCocky', {}), M() < 0.5 ? aLine('boot', 'toCocky', {}) : aLine('doom', 'toCocky', {}));
      const b = pick(S.bots.filter(q => B[q.pers].toCocky)); if (M() < 0.6) L.push(botLine(b, 'toCocky', {}));
      maybeGrudge('cocky');
    } else {
      const ok = M() < 0.6; addBuzz(ok ? 6 : -4);
      L.push(aLine(ok ? pick(['boot', 'trader', 'newbie']) : pick(['hater', 'consp']), 'toTroll', {}), M() < 0.5 ? aLine(pick(['hater', 'consp', 'newbie']), 'toTroll', {}) : null);
    }
    burst(L, 2);
    x.ctx = null; x.rcd = 12;
    return null;
  }

  /* ---------- the tick ---------- */
  F.on('tick', dt => {
    const S = F.state(); if (!S || !S.starter || !(dt > 0)) return;
    const x = X();
    x.clk += dt;
    for (const l of x.lots.slice()) stepLot(l, dt);
    for (const l of x.shop.slice()) stepShop(l, dt);
    if (x.shop.length < shopTarget()) {
      x.shopT -= dt;
      if (x.shopT <= 0) { makeShop(); x.shopT = x.shop.length < 3 ? 0.5 : 6 + 12 * R(); if (x.shop.length === shopTarget() && M() < 0.12) queue(qLine('open', {}), 1); }
    }
    const rec = dt * 0.0025 * (1 + 0.2 * S.b.market);
    for (const c of CATS) if (x.sat[c] !== undefined && x.sat[c] < 1) x.sat[c] = Math.min(1, x.sat[c] + rec);
    const base = 8 + 4 * S.b.hall;
    x.buzz = clamp(x.buzz + (base - x.buzz) * 0.004 * dt, 0, 100);
    if (x.schemeCd > 0) x.schemeCd -= dt;
    if (x.rcd > 0) x.rcd -= dt;
    // chat queue, at a readable pace
    if (x.q.length && x.clk - x.lastQ >= 1.2) {
      x.q.sort((a, b) => a.at - b.at);
      if (x.q[0].at <= x.clk) { const l = x.q.shift().l; l.queued = true; post(l); x.lastQ = x.clk; x.next = Math.max(x.next, 4); }
    }
    x.next -= dt;
    if (x.next <= 0) { x.next = 12 + 8 * M(); if (!x.q.length) post(ambient()); }
    secAcc += dt;
    if (secAcc >= 1) { secAcc = 0; watch(); schemeCheck(); }
  });

  /* ---------- public API ---------- */
  F.exchange = {
    buzz: () => (X() ? Math.round(X().buzz) : 0),
    listable,
    demand: c => Math.round(sat(c) * buzzMult() * 100) / 100,
    slots, list, bid, buyout, reply, replies, scheme,
    lots: () => X().lots, shop: () => X().shop, done: () => X().done, minBid
  };

  /* ---------- UI ---------- */
  let showAll = false, showOld = false;
  const pCache = {};
  function portraitClass(id, mood) {
    if (!isUI() || !F.portraitURL || !id) return '';
    const key = id + '-' + mood;
    const c = pCache[key];
    if (c === true) return ' exch-p-' + key;
    if (typeof c === 'number' && c > Date.now()) return '';
    let url = null;
    try { url = F.portraitURL(id, mood, 64) || (mood !== 'neutral' ? F.portraitURL(id, 'neutral', 64) : null); } catch (e) { url = null; }
    if (typeof url !== 'string' || !url) { pCache[key] = Date.now() + 5000; return ''; }
    let st = document.getElementById('exch-pstyle');
    if (!st) { st = document.createElement('style'); st.id = 'exch-pstyle'; document.head.appendChild(st); }
    st.appendChild(document.createTextNode('.exch-p-' + key + '{background-image:url("' + url.replace(/"/g, '%22') + '");color:transparent}'));
    pCache[key] = true;
    return ' exch-p-' + key;
  }
  function av(id, name, color, mood, big) {
    const ini = String(name).replace(/[^A-Za-z ]/g, ' ').trim().split(/\s+|(?=[A-Z][a-z])/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
    return '<span class="exch-av' + (big ? ' big' : '') + portraitClass(id, mood || 'neutral') + '" style="--c:' + color + '" aria-hidden="true">' + esc(ini) + '</span>';
  }
  function buzzHTML() {
    const b = X().buzz;
    return '<div class="exch-buzz"><span class="sub">Buzz</span><div class="exch-meter"><i style="width:' + b.toFixed(0) + '%"></i></div><b>' + Math.round(b) + '</b><span class="dim">' + buzzLabel(b) + '</span></div>';
  }
  function nameOf(w) { return w === 'p' ? 'You' : esc(w || '-'); }
  const quips = ['Everything sells, darling. Eventually.', 'The house takes one percent. The house is very modest.', 'Bid early, bid often, cry later.', 'Rich heirs\' auto-bidders never sleep. Neither do I.', 'Fused goods, darling? The crowd goes feral for them.'];
  function vExchange() {
    const S = F.state(), x = X(); if (!S || !x) return '';
    x.soldSub = false;
    const sl = slots();
    let h = '<div class="panel exch-head"><div class="exch-q">' + av('quillon', 'Madam Quillon', '#f2c14e', 'happy', true) + '<div class="grow"><h2>The Exchange</h2><p class="dim">' + esc(quips[Math.floor(x.clk / 20) % quips.length]) + ' Fee 1%.</p></div></div>' + buzzHTML() + '</div>';
    if (x.offer) {
      h += '<div class="panel exch-offer"><div class="row">' + av('b1', 'Tadeo Kress', F.bot('b1').color, 'happy') + '<span class="grow"><b>Tadeo Kress</b> offers to stage a bidding war on your ' + esc(x.offer.name) + ' for a ' + Math.round(CUT * 100) + '% cut.</span></div>' +
        '<div class="row"><button class="grow" data-act="exch-scheme:no">Decline</button><button class="grow go" data-act="exch-scheme:yes">Accept</button></div></div>';
    }
    // your lots
    h += '<div class="panel"><div class="row between"><h2>Your lots</h2><span class="tag">' + x.lots.length + ' / ' + sl + ' slots</span></div>';
    if (!x.lots.length) h += '<p class="dim">Nothing on the block. List something below: the crowd pays more than the plain market for patient sellers, less when you flood it.</p>';
    for (const l of x.lots) {
      const pct = clamp(l.t / l.dur * 100, 0, 100);
      h += '<div class="exch-lot' + (l.warOn ? ' war' : '') + '"><div class="row between"><b class="grow">' + esc(l.name) + '</b><span class="dim">' + F.ui.secs(Math.max(0, l.t)) + '</span></div>' +
        '<div class="exch-bar' + (l.t < 6 ? ' hot' : '') + '"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
        '<div class="row between"><span class="exch-big">' + (l.bid ? money(l.bid) : '<span class="dim">no bids yet</span>') + '</span><span class="dim">' + (l.bid ? 'by ' + nameOf(l.who) : 'reserve ' + money(l.reserve)) + (l.warOn ? ' <span class="tag warn">bidding war</span>' : '') + (l.shill ? ' <span class="tag">staged</span>' : '') + '</span></div>';
      if (l.bids.length) h += '<ul class="exch-bids">' + l.bids.slice(-3).reverse().map(b => '<li><span>' + nameOf(b[0]) + '</span><b>' + money(b[1]) + '</b></li>').join('') + '</ul>';
      h += '<p class="dim">Est. value ' + money(l.V) + (l.mkt != null ? ', plain market ' + money(l.mkt) : '') + '</p></div>';
    }
    if (x.done.length) {
      h += '<div class="exch-done">';
      for (const d of x.done.slice(0, 3)) h += '<div class="row between"><span class="grow dim">D' + d.d + ' ' + esc(d.name) + '</span>' + (d.ok ? '<span class="tag ok">+' + money(d.net) + (d.mkt ? ' vs ' + money(d.mkt) : '') + '</span>' : '<span class="tag bad">unsold</span>') + '</div>';
      h += '</div>';
    }
    h += '</div>';
    // list a lot
    const L = listable(), full = x.lots.length >= sl;
    h += '<div class="panel"><div class="row between"><h2>List a lot</h2>' + (full ? '<span class="tag warn">slots full</span>' : '') + '</div>';
    if (!L.length) h += '<p class="dim">Nothing to sell yet. Fused goods, high-grade materials, loose relics and surplus troops can all go under the hammer.</p>';
    const shown = showAll ? L : L.slice(0, 6);
    for (const e of shown) {
      const dm = sat(e.cat), hint = dm < 0.7 ? '<span class="tag bad">flooded</span>' : dm < 0.9 ? '<span class="tag warn">cooling</span>' : '<span class="tag ok">hungry</span>';
      h += '<div class="row between exch-li"><span class="grow"><b>' + esc(e.name) + '</b><br><span class="dim">worth ~' + money(e.V) + (e.mkt != null ? ', market ' + money(e.mkt) : '') + '</span> ' + hint + '</span><button class="sm go" data-act="exch-list:' + esc(e.key) + '"' + F.ui.dis(full) + '>List</button></div>';
    }
    if (L.length > 6) h += '<button class="sm" data-act="exch-all">' + (showAll ? 'Show fewer' : 'Show all ' + L.length) + '</button>';
    h += '</div>';
    // buy
    h += '<div class="panel"><div class="row between"><h2>Lots from other lords</h2><span class="tag">' + x.shop.length + ' on the floor</span></div>';
    if (!x.shop.length) h += '<p class="dim">The porters are hauling in new lots.</p>';
    for (const l of x.shop) {
      const mine = l.who === 'p', nb = minBid(l), pct = clamp(l.t / l.dur * 100, 0, 100);
      h += '<div class="exch-lot' + (mine ? ' mine' : '') + '"><div class="row between"><b class="grow">' + esc(l.name) + '</b><span class="dim">' + F.ui.secs(Math.max(0, l.t)) + '</span></div>' +
        '<p class="dim">' + esc(l.desc) + '. From ' + esc(l.seller) + '.</p>' +
        '<div class="exch-bar' + (l.t < 6 ? ' hot' : '') + '"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
        '<div class="row between"><span class="exch-big">' + (l.bid ? money(l.bid) : '<span class="dim">opens at ' + money(l.start) + '</span>') + '</span><span class="dim">' + (l.bid ? (mine ? '<span class="tag ok">you lead, ' + money(l.held) + ' held</span>' : 'by ' + nameOf(l.who)) : '') + '</span></div>' +
        '<div class="row"><button class="grow" data-act="exch-bid:' + l.id + '"' + F.ui.dis(mine || nb >= l.buyout || S.gold < nb) + '>' + (mine ? 'Leading' : 'Bid ' + money(nb)) + '</button><button class="grow go" data-act="exch-buy:' + l.id + '"' + F.ui.dis(S.gold + l.held < l.buyout) + '>Buy ' + money(l.buyout) + '</button></div></div>';
    }
    h += '<p class="dim">Your bid is held from your gold and returned if someone outbids you. Late bids add a few seconds to the clock.</p></div>';
    return h;
  }
  function vChat() {
    const x = X(); if (!x) return '';
    x.mentSub = false;
    const lines = x.chat.slice(showOld ? -60 : -16);
    let h = '<div class="panel exch-chat"><div class="row between"><h2>Isle chat</h2><span class="dim">' + x.chat.length + ' lines</span></div>' + buzzHTML();
    if (x.chat.length > 16) h += '<button class="sm" data-act="exch-old">' + (showOld ? 'Hide older lines' : 'Show older lines') + '</button>';
    h += '<ul class="exch-feed">';
    if (!lines.length) h += '<li class="dim">The isle is quiet. For now.</li>';
    for (const l of lines) {
      const me = l.id === 'lord', tag = l.k && ALABEL[l.k] ? ALABEL[l.k] : null;
      h += '<li class="' + (me ? 'mine' : '') + (l.me && !me ? ' ment' : '') + '">' + av(l.id, l.n, l.c, l.mood) + '<div class="grow"><b style="color:' + l.c + '">' + esc(l.n) + '</b>' + (tag ? ' <span class="dim">' + tag + '</span>' : '') + '<p>' + esc(l.t) + '</p></div></li>';
    }
    h += '</ul>';
    const r = replies();
    if (r) h += '<div class="exch-replies"><span class="sub">Answer the isle</span>' + r.map((o, i) => '<button class="exch-r ' + o.tone + '" data-act="exch-reply:' + i + '"><span class="tag">' + o.tone + '</span> ' + esc(o.t) + '</button>').join('') + '</div>';
    else h += '<p class="dim">You spoke. Let the isle chew on it for a moment.</p>';
    return h + '</div>';
  }
  F.ui.sub('trade', 'exchange', 'Exchange', vExchange, { order: 5, badge: () => { const x = X(); return !!x && x.soldSub && !(F.ui.tab() === 'trade' && F.ui.curSub('trade') === 'exchange'); } });
  F.ui.sub('rivals', 'chat', 'Chat', vChat, { order: 5, badge: () => { const x = X(); return !!x && x.mentSub && !(F.ui.tab() === 'rivals' && F.ui.curSub('rivals') === 'chat'); } });
  F.ui.badge('trade', () => { const x = X(); if (!x) return false; if (F.ui.tab() === 'trade') x.soldTab = false; return x.soldTab; });
  F.ui.badge('rivals', () => { const x = X(); if (!x) return false; if (F.ui.tab() === 'rivals') x.mentTab = false; return x.mentTab; });
  F.ui.act('exch-list', v => list(v));
  F.ui.act('exch-bid', v => bid(v));
  F.ui.act('exch-buy', v => buyout(v));
  F.ui.act('exch-reply', v => reply(v));
  F.ui.act('exch-scheme', v => scheme(v));
  F.ui.act('exch-all', () => { showAll = !showAll; });
  F.ui.act('exch-old', () => { showOld = !showOld; });
})(FH);
