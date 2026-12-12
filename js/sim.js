'use strict';
/* Fusehold simulation: game state, player actions, parties, battles, rival lords, quests. No DOM. */
(function (F) {
  const N = F.N;
  let S = null, W = null, rnd = Math.random;
  const pathCache = {};
  F.ev = function () {};   // the UI replaces this to show reports
  F.fire = function (type, d) { F.emit(type, d); F.ev(type, d); };   // modules listen with F.on(type, fn)
  F.rand = () => rnd();
  function initExt() { S.x = S.x || {}; for (const k in F.exts) if (S.x[k] === undefined) S.x[k] = F.exts[k](); }
  F.gainRenown = function (n) { n *= F.mul('renown'); S.renown += n; return n; };
  F.paused = false;
  F.fogDirty = true;
  F.state = () => S;
  F.world = () => W;
  const ent = id => W.byId[id];
  const bot = id => S.bots.find(b => b.id === id);
  F.bot = bot;
  F.bn = b => b.title + ' ' + b.name;
  F.ownerName = o => o === 'p' ? 'You' : o === 'm' ? 'Monster horde' : o ? F.bn(bot(o)) : 'Wild';
  F.ownerColor = o => o === 'p' ? '#f2c14e' : o === 'm' ? '#d9473f' : o ? bot(o).color : '#9aa3a8';
  const ord = n => ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'][n - 1] || n + 'th';
  F.log = (txt, cls) => { S.feed.push({ d: S.day, txt, cls: cls || '' }); if (S.feed.length > 90) S.feed.shift(); };

  /* ---------- setup ---------- */
  F.newGame = function (seed) {
    let s = seed >>> 0, w = null;
    for (let k = 0; k < 30; k++) { w = F.genWorld(s); if (w.ok) break; s = (s * 31 + 7) >>> 0; }
    W = w;
    S = {
      v: 4, seed: s, day: 1, t: 12, clock: 0, gold: 250, renown: 0, lvl: 1, xp: 0, starter: null,
      troops: F.army(), workers: [0, 0, 0, 0, 0],
      mats: { wood: [60, 0, 0, 0, 0], stone: [40, 0, 0, 0, 0], iron: [40, 0, 0, 0, 0] },
      goods: { blade: [0, 0, 0, 0, 0, 0, 0], potion: [0, 0, 0, 0, 0, 0, 0] }, sat: { blade: 1, potion: 1 },
      b: { hall: 1, barracks: 0, houses: 0, walls: 0, towers: 0, totem: 0, training: 0, forge: 0, alchemy: 0, tavern: 0, market: 0, lookout: 0, academy: 0, shrine: 0 },
      sk: {}, bonusSp: 0, relics: [], pacts: {}, feats: {}, pending: null,
      heroes: [], parties: [], ent: {}, bots: [], feed: [], fog: new Array(N * N).fill(0), quest: 0, firsts: {},
      stats: { fused: 0, lairs: 0, maxLair: -1, sold: 0, nodes: 0, rivalWins: 0, gradeA: 0, gradeS: 0, repelled: 0, sacks: 0, pacts: 0, relicMax: 0, sieges: 0 },
      nextId: 1, ended: false, x: {}
    };
    rnd = F.rng(S.seed ^ 0x5bd1);
    for (const e of W.ents) {
      if (e.kind === 'lair') S.ent[e.id] = { cd: 0, clears: 0, first: null, army: F.monsterArmy(e.type, F.LAIRPOW[e.tier], rnd) };
      else if (e.kind === 'node') S.ent[e.id] = { owner: null, army: F.monsterArmy(e.type, F.NODEPOW[e.tier], rnd) };
    }
    F.BOTS.forEach((d, i) => {
      const P = F.PERS[d.pers];
      const b = { id: 'b' + i, name: d.name, title: d.title, pers: d.pers, color: d.color, type: F.TYPES[(i + 1) % 4],
        hold: 'h' + (i + 1), gold: P.gold0, army: F.army(), rank: 1, renown: 0, maxLair: -1, out: 0, think: 1 + rnd() * 2, lvl: 1 };
      b.army[b.type][0] = 12;
      if (d.pers === 'rusher') b.army[b.type][2] = 10;   // Inheritance: a Rare household guard
      S.bots.push(b);
    });
    const h = ent('h0'); reveal(h.x + 0.5, h.y + 0.5, F.visionR());
    F.log('The trial begins. A ward protects every hold until day ' + (F.PROTECT + 1) + '.', 'sys');
    initExt(); F.emit('newgame', S);
    return S;
  };
  F.load = function (data) {
    if (!data || (data.v !== 3 && data.v !== 4) || !data.bots) return false;
    const w = F.genWorld(data.seed); if (!w.ok) return false;
    W = w; S = data; if (S.v === 3 || S.pending) F.upgradeSave(S); rnd = F.rng((S.seed ^ 0x5bd1) + Math.floor(S.clock * 10));
    for (const k in pathCache) delete pathCache[k];
    F.fogDirty = true;
    initExt(); F.emit('load', S);
    return true;
  };

  /* ---------- fog ---------- */
  function reveal(x, y, r) {
    let ch = false;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      if (i * i + j * j > r * r + r) continue;
      const X = Math.floor(x) + i, Y = Math.floor(y) + j;
      if (X < 0 || Y < 0 || X >= N || Y >= N) continue;
      const k = Y * N + X; if (!S.fog[k]) { S.fog[k] = 1; ch = true; }
    }
    if (ch) F.fogDirty = true;
  }
  F.visionR = () => Math.round(5 + S.b.hall + 2 * S.b.lookout + 2 * F.sk('watch') + F.sum('vision'));
  F.revealHome = () => { const h = ent('h0'); reveal(h.x + 0.5, h.y + 0.5, F.visionR()); };
  F.seen = (x, y) => S.fog[Math.floor(y) * N + Math.floor(x)] === 1;

  /* ---------- derived numbers ---------- */
  F.heroOf = p => S.heroes.find(h => h.id === p.hero);
  F.heroMult = h => h ? (1 + 0.06 * (h.lvl - 1)) * (h.trait === 'vanguard' ? 1.2 : 1) * (1 + 0.08 * F.relicVal(h, 'blade')) : 1;
  F.pMult = () => (1 + 0.05 * S.b.totem) * (1 + 0.03 * (S.lvl - 1)) * (1 + 0.1 * (S.b.hall - 1)) * (1 + 0.06 * F.sk('drill')) * (1 + 0.15 * F.sk('ascend')) * F.mul('power');
  F.dMult = () => F.pMult() * (1 + 0.15 * S.b.walls) * (1 + 0.1 * S.b.towers) * (1 + 0.1 * F.sk('fortify')) * F.mul('defense');
  F.bMult = b => (1 + 0.1 * (b.rank - 1)) * (1 + 0.03 * (b.lvl - 1)) * (1 + 0.02 * S.day) * F.mul('botPower');   // rivals learn too
  F.bDef = b => F.bMult(b) * (1 + 0.15 * b.rank) * F.PERS[b.pers].def;
  F.bCap = b => Math.round(40 * Math.pow(b.rank, 1.5));
  F.cap = () => Math.round(30 + 20 * S.b.barracks + 20 * F.sk('garrison') + F.sum('cap'));
  F.wcap = () => Math.round(6 + 6 * S.b.houses + F.sum('wcap'));
  F.heroSlots = () => Math.min(6, 1 + S.b.tavern + F.sum('heroSlots'));
  F.workCount = () => S.workers.reduce((a, v) => a + v, 0);
  F.workPow = () => S.workers.reduce((a, v, i) => a + v * F.WPOW[i], 0);
  F.workRate = k => 0.025 * S.b[k] * Math.pow(F.workPow(), 0.6) * (1 + 0.1 * (S.b.hall - 1)) * (1 + 0.2 * F.sk('crafts')) * F.mul('work');
  F.troopsTotal = () => F.count(S.troops) + S.parties.filter(p => p.owner === 'p').reduce((a, p) => a + F.count(p.army), 0);
  F.power = () => { let p = F.pow(S.troops); for (const q of S.parties) if (q.owner === 'p') p += F.pow(q.army); return p * F.pMult(); };
  F.garrisonDef = () => F.pow(S.troops) * F.dMult();
  F.bPow = b => { let p = F.pow(b.army); for (const q of S.parties) if (q.owner === b.id) p += F.pow(q.army); return p * F.bMult(b); };
  F.huntRate = () => { const g = F.pow(S.troops) * F.pMult(); return g > 0 ? (1 + 0.05 * Math.pow(g, 0.7)) * (1 + 0.2 * F.sk('tax')) * F.mul('hunt') : 0; };
  F.nodeRate = e => 0.5 * (1 + e.tier);
  F.lvlNeed = () => 80 * Math.pow(1.75, S.lvl - 1);
  F.heroNeed = h => 20 * Math.pow(h.lvl, 1.8);
  F.siegeBase = d => 60 * Math.pow(1.55, d - F.PROTECT - 1) * F.mul('horde');
  // The Tide answers strength: a horde is never weaker than a share of everything you could field at home. The share grows through the trial.
  F.tideShare = d => Math.max(0, Math.min(0.25, 0.06 + 0.008 * (d - F.PROTECT - 1)));
  F.siegeStr = d => Math.max(F.siegeBase(d), F.tideShare(d) * F.power() * (F.dMult() / F.pMult()) * F.mul('horde'));
  F.siegeType = d => F.TYPES[d % 4];

  /* ---------- troops and workers ---------- */
  F.recruitCost = t => t === S.starter ? 2 : 6;
  F.canRecruit = t => t === S.starter || S.b.hall >= 2;
  F.recruit = function (type, n) {
    if (!F.canRecruit(type)) return 'Grow to a Hamlet to recruit other peoples.';
    const c = F.recruitCost(type), room = F.cap() - F.troopsTotal();
    if (n === 'max') n = Math.min(Math.floor(S.gold / c), room);
    n = Math.min(+n, room, Math.floor(S.gold / c));
    if (n <= 0) return room <= 0 ? 'Barracks are full. Fuse troops or build more barracks.' : 'Not enough gold.';
    S.gold -= n * c; S.troops[type][0] += n; return null;
  };
  F.fuseCap = () => Math.min(6, Math.round(S.b.hall + 1 + F.sk('deep') + F.sum('fuseCap')));   // highest tier your hold can fuse into
  F.fuseArmy = function (a, cap, bonus) {
    let made = 0, used = 0;
    const top = cap === undefined ? 6 : cap;
    for (const t of F.TYPES) for (let i = 0; i < top; i++) {
      const n = Math.floor(a[t][i] / F.NEED[i]);
      if (n) { const x = bonus ? Math.floor(n * bonus + rnd()) : 0; a[t][i] -= n * F.NEED[i]; a[t][i + 1] += n + x; made += n + x; used += n * F.NEED[i]; }
    }
    return { made, used };
  };
  F.canFuse = a => F.TYPES.some(t => a[t].some((v, i) => i < F.fuseCap() && v >= F.NEED[i]));
  F.fuse = function (auto) { if (!F.canChannel()) return { made: 0, used: 0, blocked: true }; const r = F.fuseArmy(S.troops, F.fuseCap(), 0.08 * F.sk('surge') + F.sum('fuseBonus')); if (r.made) { S.stats.fused += r.made; if (auto === true) r.auto = true; F.fire('fuse', r); } return r; };
  F.recruitWorkers = function (n) {
    const room = F.wcap() - F.workCount();
    if (n === 'max') n = Math.min(Math.floor(S.gold / 5), room);
    n = Math.min(+n, room, Math.floor(S.gold / 5));
    if (n <= 0) return room <= 0 ? 'Cottages are full. Fuse workers or build cottages.' : 'Not enough gold.';
    S.gold -= n * 5; S.workers[0] += n; return null;
  };
  F.canFuseWorkers = () => S.workers.some((v, i) => i < 4 && v >= F.WNEED[i]);
  F.fuseWorkers = function () {
    if (!F.canChannel()) return 0;
    let made = 0;
    for (let i = 0; i < 4; i++) { const n = Math.floor(S.workers[i] / F.WNEED[i]); if (n) { S.workers[i] -= n * F.WNEED[i]; S.workers[i + 1] += n; made += n; } }
    if (made) F.fire('fuse', { made, used: 0 });
    return made;
  };

  /* ---------- heroes ---------- */
  function newHero(trait) {
    const used = S.heroes.map(h => h.name);
    const free = F.HERONAMES.filter(n => !used.includes(n));
    const keys = Object.keys(F.TRAITS);
    return { id: S.nextId++, name: free[Math.floor(rnd() * free.length)] || 'Hero', trait: trait || keys[Math.floor(rnd() * keys.length)], lvl: 1, xp: 0, busy: false, relic: null };
  }
  F.hireCost = () => Math.round(150 * Math.pow(4, S.heroes.length - 1));
  F.hire = function () {
    if (S.heroes.length >= F.heroSlots()) return 'Upgrade the Tavern to hire more heroes.';
    const c = F.hireCost(); if (S.gold < c) return 'Not enough gold.';
    S.gold -= c; const h = newHero(); S.heroes.push(h);
    F.fire('toast', h.name + ' joins you: ' + F.TRAITS[h.trait].name);
    return null;
  };
  function heroXp(p, enemyPow) {
    const h = F.heroOf(p); if (!h) return;
    h.xp += Math.sqrt(enemyPow) * (1 + 0.15 * S.b.training) * (1 + 0.25 * F.relicVal(h, 'charm')) * (1 + 0.5 * F.sk('warlord')) * F.mul('heroXp');
    while (h.xp >= F.heroNeed(h)) { h.xp -= F.heroNeed(h); h.lvl++; F.fire('toast', h.name + ' reached level ' + h.lvl); F.emit('heroLevel', h); }
  }
  function lordXp(x) {
    S.xp += x * (1 + 0.15 * S.b.training) * F.mul('xp');
    while (S.xp >= F.lvlNeed()) { S.xp -= F.lvlNeed(); S.lvl++; F.fire('toast', 'Lord level ' + S.lvl + ': +1 skill point, troops +3% power'); F.emit('levelup', S.lvl); }
  }
  F.lordXp = lordXp;
  F.addHero = function (trait) { const h = newHero(trait); S.heroes.push(h); return h; };
  F.addTroops = function (type, tier, n) { S.troops[type][tier] += n; };

  F.pick = function (type) {
    S.starter = type; S.troops[type][0] = 10;
    const h = newHero('vanguard'); S.heroes.push(h);
    const others = F.TYPES.filter(t => t !== type);
    S.bots.forEach((b, i) => { b.type = others[i % 3]; b.army = F.army(); b.army[b.type][0] = 12; });
    F.log('You lead the ' + F.SPECIES[type].name + '. ' + h.name + ' will command your first party.', 'me');
    F.emit('pick', type);
  };

  /* ---------- buildings and growth ---------- */
  F.BLD = {
    barracks: { name: 'Barracks', mat: 'wood', g0: 30, gr: 1.7, eff: () => 'Holds ' + F.cap() + ' troops' },
    houses: { name: 'Cottages', mat: 'wood', g0: 25, gr: 1.6, eff: () => 'Room for ' + F.wcap() + ' workers' },
    walls: { name: 'Walls', mat: 'stone', g0: 60, gr: 1.9, eff: () => '+' + 15 * S.b.walls + '% hold defense' },
    towers: { name: 'Arrow towers', mat: 'stone', g0: 80, gr: 1.95, eff: () => '+' + 10 * S.b.towers + '% hold defense' },
    totem: { name: 'War totem', mat: 'iron', g0: 120, gr: 2.1, eff: () => '+' + 5 * S.b.totem + '% troop power' },
    training: { name: 'Training yard', mat: 'wood', g0: 70, gr: 1.9, eff: () => '+' + 15 * S.b.training + '% lord and hero XP' },
    forge: { name: 'Forge', mat: 'iron', g0: 60, gr: 1.9, eff: () => (S.b.forge ? (F.workRate('forge') * 60).toFixed(1) + ' blades a minute' : 'Makes blades to sell') },
    alchemy: { name: 'Alchemist', mat: 'stone', g0: 80, gr: 1.9, eff: () => (S.b.alchemy ? (F.workRate('alchemy') * 60).toFixed(1) + ' potions a minute' : 'Brews potions to sell') },
    tavern: { name: 'Tavern', mat: 'wood', g0: 150, gr: 3, max: 4, eff: () => F.heroSlots() + ' hero slots' },
    market: { name: 'Market hall', mat: 'stone', g0: 100, gr: 2, eff: () => '+' + 6 * S.b.market + '% sale prices' },
    lookout: { name: 'Lookout', mat: 'wood', g0: 50, gr: 2, eff: () => 'Sight radius ' + F.visionR() + ' leagues' },
    academy: { name: 'Academy', mat: 'iron', g0: 600, gr: 4, max: 3, eff: () => '+' + S.b.academy + ' skill points' },
    shrine: { name: 'Shrine', mat: 'stone', g0: 500, gr: 4, max: 3, eff: () => '+' + S.b.shrine + ' renown each dawn' }
  };
  F.BORDER = ['barracks', 'houses', 'walls', 'towers', 'totem', 'training', 'forge', 'alchemy', 'tavern', 'market', 'lookout', 'academy', 'shrine'];
  F.bCost = function (k) {
    const d = F.BLD[k], L = S.b[k];
    return { gold: Math.round(d.g0 * Math.pow(d.gr, L) * (1 - 0.1 * F.sk('builder')) * F.mul('buildCost')), mat: d.mat, g: Math.min(4, Math.floor(L / 2)), n: 15 + 10 * (L % 2), max: Math.min(d.max || 99, 2 * S.b.hall) };
  };
  F.canBuild = k => { const c = F.bCost(k); return S.b[k] < c.max && S.gold >= c.gold && S.mats[c.mat][c.g] >= c.n; };
  F.build = function (k) {
    const c = F.bCost(k);
    if (S.b[k] >= c.max) return 'Grow your hold to build higher.';
    if (S.gold < c.gold || S.mats[c.mat][c.g] < c.n) return 'Not enough resources.';
    S.gold -= c.gold; S.mats[c.mat][c.g] -= c.n; S.b[k]++;
    if (k === 'lookout') F.revealHome();
    F.fire('built', k); return null;
  };
  F.RANKG = [0, 200, 1500, 12000, 90000, 600000, 4000000];
  F.RENREQ = [0, 0, 0, 25, 80, 200, 450];
  F.growReq = () => { const r = S.b.hall; return { gold: F.RANKG[r], g: Math.min(4, r - 1), n: 20 * r, lair: r === 1 ? 0 : -1, renown: F.RENREQ[r] }; };
  F.canGrow = function () {
    if (S.b.hall >= 7) return false;
    const q = F.growReq();
    return S.gold >= q.gold && F.MATS.every(m => S.mats[m][q.g] >= q.n) && S.stats.maxLair >= q.lair && S.renown >= q.renown && F.gateList('grow').every(g => g.ok);
  };
  F.grow = function () {
    if (!F.canGrow()) return 'Requirements not met.';
    const q = F.growReq(); S.gold -= q.gold; for (const m of F.MATS) S.mats[m][q.g] -= q.n;
    S.b.hall++;
    const h = ent('h0'); reveal(h.x + 0.5, h.y + 0.5, F.visionR());
    F.fire('grow', rankReached('p', S.b.hall)); return null;
  };
  function rankReached(who, r) {
    const place = S.firsts[r] = (S.firsts[r] || 0) + 1;
    const ren = Math.max(1, Math.round(12 * r / place));
    let loot = null;
    if (who === 'p') { F.gainRenown(ren); if (place === 1) loot = F.chest(Math.min(5, r - 1)); }
    else { const b = bot(who); b.renown += ren; if (place === 1) b.gold += F.LAIRPOW[Math.min(5, r - 1)] * 2; }
    F.log((who === 'p' ? 'You are' : F.bn(bot(who)) + ' is') + ' ' + ord(place) + ' to grow to a ' + F.RANKS[r] + '. +' + ren + ' renown.', who === 'p' ? 'me' : 'rival');
    if (who === 'p' && place === 1 && r >= 2) say(S.bots[Math.floor(rnd() * S.bots.length)], 'first');
    return { rank: r, place, ren, loot };
  }

  /* ---------- materials, goods, market ---------- */
  F.buyMat = function (m, n) { const c = n / 10 * (1 - 0.1 * F.sk('trade')); if (S.gold < c) return 'Not enough gold.'; S.gold -= c; S.mats[m][0] += n; return null; };
  F.fuseMat = function (m, g) {
    const n = Math.floor(S.mats[m][g] / 3);
    if (g < 0 || g > 3 || !n) return 0;
    const y = Math.floor(n * (1 + 0.2 * F.sk('refine')) + rnd() * 0.999); S.mats[m][g] -= n * 3; S.mats[m][g + 1] += y; return y;
  };
  F.trend = g => 1 + 0.25 * Math.sin(S.clock / 41 + (g === 'potion' ? 2 : 0));
  F.price = (g, t) => F.GOODS[g].price[t] * S.sat[g] * F.trend(g) * (1 + 0.06 * S.b.market) * (1 + 0.08 * F.sk('trade')) * F.mul('price') * (S.day >= 8 ? 0.85 : 1);
  F.goodsValue = g => { let v = 0; for (let t = 0; t < 7; t++) v += Math.floor(S.goods[g][t]) * F.price(g, t); return v; };
  F.fuseGoods = function (g) {
    if (!F.canChannel()) return 0;
    let made = 0;
    for (let t = 0; t < 6; t++) { const n = Math.floor(Math.floor(S.goods[g][t]) / 2); if (n) { S.goods[g][t] -= n * 2; S.goods[g][t + 1] += n; made += n; } }
    return made;
  };
  F.canFuseGoods = g => S.goods[g].some((v, t) => t < 6 && v >= 2);
  F.sell = function (g) {
    let total = 0; const depth = 3000 * (1 + S.day) * (1 + 0.3 * S.b.market);
    for (let t = 0; t < 7; t++) {
      const n = Math.floor(S.goods[g][t]); if (!n) continue;
      const v = n * F.price(g, t); total += v; S.goods[g][t] -= n;
      S.sat[g] = Math.max(0.35, S.sat[g] - v / depth);
    }
    S.gold += total; S.stats.sold += total; if (total > 0) F.emit('sold', { g, gold: total }); return total;
  };

  /* ---------- chests ---------- */
  F.chest = function (tier, goldMult) {
    const out = [];
    const g = Math.round(F.LAIRPOW[tier] * (0.25 + rnd() * 0.35) * (goldMult || 1) * (1 + 0.2 * F.sk('plunder')) * F.mul('chestGold')); S.gold += g; out.push(F.fmt(g) + ' gold');
    const m = F.MATS[Math.floor(rnd() * 3)], gr = Math.min(4, tier), n = 10 + Math.floor(rnd() * 25);
    S.mats[m][gr] += n; out.push(n + ' ' + F.MATNAME[m] + ' ' + F.ROM[gr]);
    const r = rnd();
    if (r < 0.18 && S.heroes.length < 6) { const h = newHero(); S.heroes.push(h); out.push('Hero: ' + h.name + ' the ' + F.TRAITS[h.trait].name); }
    else if (r < 0.4) {
      const t = F.TYPES[Math.floor(rnd() * 4)], ti = Math.min(6, tier + 1), k = 3 + Math.floor(rnd() * 4);
      S.troops[t][ti] += k; out.push('Summon scroll: ' + k + ' ' + F.TIERS[ti] + ' ' + F.SPECIES[t].name);
    } else if (r < 0.55) {
      const k = ['walls', 'towers', 'totem'][Math.floor(rnd() * 3)];
      S.b[k]++; out.push('Blueprint: ' + F.BLD[k].name + ' +1 level');
    } else if (r < 0.72) {
      const rl = F.addRelic(null, Math.min(4, Math.floor(tier * 0.8))); out.push('Relic: ' + F.relicName(rl));
    }
    F.emit('chest', { tier, out });   // modules may add loot lines to out
    return out;
  };

  /* ---------- parties ---------- */
  F.pSpeed = hero => (1 + 0.15 * F.sk('march')) * (1 + 0.12 * F.relicVal(hero, 'boots')) * F.mul('speed');
  F.partySpeed = (army, hero) => 1.3 * (hero && hero.trait === 'pathfinder' ? 1.5 : 1) * (1 + 0.4 * (F.share(army).flyer || 0));
  function cachedPath(from, to) {
    const key = from + '>' + to;
    if (!pathCache[key]) { const a = ent(from), b = ent(to); pathCache[key] = F.findPath(W, a.x, a.y, b.x, b.y); }
    return pathCache[key].map(p => ({ x: p.x, y: p.y, c: p.c }));
  }
  function makeParty(owner, army, from, to, hero) {
    const path = cachedPath(from, to);
    const p = { id: S.nextId++, owner, army, hero: hero ? hero.id : null, path, seg: 0, u: 0, x: path[0].x, y: path[0].y, from, target: to, mode: 'go', speed: F.partySpeed(army, hero) * (owner === 'p' ? F.pSpeed(hero) : 1) };
    S.parties.push(p); return p;
  }
  F.targetArmy = function (id) {
    const e = ent(id), st = S.ent[id];
    if (e.kind === 'hold') { if (e.owner === 'p') return { army: S.troops, mult: F.dMult() }; const b = bot(e.owner); return { army: b.army, mult: F.bDef(b) }; }
    return { army: st.army, mult: 1 };
  };
  // Every battle that involves the player passes through here. Modules may change c.am (attack multiplier) and c.dm (defense multiplier).
  // c.side: 'attack' (your party), 'defend' (a rival attacks Fusehold), 'siege' (a horde). c.preview is true for odds shown before sending.
  // The Lord. Fusion is your gift alone and only works where you stand: at home, unhurt.
  // Lead a party in person and it fights far harder and you learn faster, but nothing fuses until you are back,
  // the hold loses your presence on the wall, and a routed party leaves you wounded.
  F.lordAway = () => !!S.lordParty;
  F.lordHurt = () => S.lordHurt > 0 ? S.lordHurt : 0;
  F.canChannel = () => !S.lordParty && !(S.lordHurt > 0);
  F.lordLead = () => 0.25 + 0.02 * S.lvl;      // attack bonus when you lead
  F.lordAura = () => 0.10 + 0.01 * S.lvl;      // defense bonus while you are home
  F.lordState = () => S.lordHurt > 0 ? 'hurt' : S.lordParty ? 'away' : 'home';
  F.on('battleCalc', c => {
    if (c.side === 'attack') { if (c.party && c.party.lord) c.am *= 1 + F.lordLead(); }
    else if (F.canChannel()) c.dm *= 1 + F.lordAura();
  });
  function bctx(side, kind, e, party, hero, am, dm, preview) { return F.emit('battleCalc', { side, kind, e, party, hero, am, dm, preview: !!preview }); }
  F.predict = function (id, frac, heroId, lead) {
    const hero = S.heroes.find(h => h.id === heroId);
    const part = F.take(F.cloneArmy(S.troops), frac), tg = F.targetArmy(id);
    const c = bctx('attack', W.byId[id].kind, W.byId[id], { army: part, owner: 'p', lord: !!lead && F.canChannel() }, hero, F.pMult() * F.heroMult(hero) * (W.byId[id].kind === 'hold' ? 1 + 0.3 * F.sk('warlord') : 1), tg.mult, true);
    const A = F.effPow(part, tg.army, c.am, tactBonus(hero));
    const D = F.effPow(tg.army, part, c.dm);
    return { A, D, ratio: D > 0 ? A / D : 99, n: F.count(part), eta: F.pathTime(cachedPath('h0', id), F.partySpeed(part, hero) * F.pSpeed(hero)) };
  };
  F.send = function (id, heroId, frac, lead) {
    const e = ent(id); if (!e || id === 'h0') return 'Pick a target on the map.';
    if (e.kind === 'hold' && bot(e.owner).dead) return 'Nothing is left there but ash.';
    const hero = S.heroes.find(h => h.id === heroId && !h.busy); if (!hero) return 'Pick a hero who is at home.';
    if (e.kind === 'hold' && S.day <= F.PROTECT) return 'Holds are warded until day ' + (F.PROTECT + 1) + '.';
    if ((e.kind === 'hold' && F.hasPact(e.owner)) || (e.kind === 'node' && S.ent[id].owner && F.hasPact(S.ent[id].owner))) return 'You have a pact with ' + F.ownerName(e.kind === 'hold' ? e.owner : S.ent[id].owner) + '.';
    if (e.kind === 'hold' && bot(e.owner).shield > 0) return 'This hold was sacked recently and is shielded for ' + Math.ceil(bot(e.owner).shield) + 's.';
    if (e.kind === 'node' && S.ent[id].owner === 'p') return 'You already hold this site.';
    if (e.kind === 'lair' && S.ent[id].cd > 0) return 'This lair is empty for now.';
    const army = F.take(S.troops, frac);
    if (!F.count(army)) { F.add(S.troops, army); return 'No troops at home.'; }
    if (lead && !F.canChannel()) { F.add(S.troops, army); return S.lordHurt > 0 ? 'You are wounded and cannot ride yet.' : 'You are already in the field.'; }
    hero.busy = true; const p = makeParty('p', army, 'h0', id, hero);
    if (lead) { p.lord = true; S.lordParty = p.id; S.stats.led = (S.stats.led || 0) + 1; }
    return null;
  };
  function turnBack(p) {
    p.path = [{ x: p.x, y: p.y, c: 1 }].concat(p.path.slice(0, p.seg + 1).reverse());
    p.seg = 0; p.u = 0; p.mode = 'back';
  }
  F.recall = function (id) { const p = S.parties.find(q => q.id === id && q.owner === 'p'); if (p && p.mode === 'go') turnBack(p); };
  F.eta = function (p) {
    let L = 0; const P = p.path;
    if (p.seg < P.length - 1) {
      const b = P[p.seg + 1]; L += Math.hypot(b.x - p.x, b.y - p.y) * b.c;
      for (let i = p.seg + 2; i < P.length; i++) L += Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y) * P[i].c;
    }
    return L / p.speed;
  };
  function move(p, dt) {
    let rem = dt * p.speed; const P = p.path;
    while (rem > 0 && p.seg < P.length - 1) {
      const a = P[p.seg], b = P[p.seg + 1];
      const L = Math.max(0.001, Math.hypot(b.x - a.x, b.y - a.y) * (b.c || 1)), left = (1 - p.u) * L;
      if (rem >= left) { rem -= left; p.seg++; p.u = 0; } else { p.u += rem / L; rem = 0; }
    }
    if (p.seg >= P.length - 1) { const e = P[P.length - 1]; p.x = e.x; p.y = e.y; return true; }
    const a = P[p.seg], b = P[p.seg + 1]; p.x = a.x + (b.x - a.x) * p.u; p.y = a.y + (b.y - a.y) * p.u;
    return false;
  }
  const ownerType = o => o === 'p' ? S.starter : bot(o).type;
  // Rival talents. Nobody but the player can fuse; each rival lord plays by a gift of their own.
  function bloodTithe(b, share) {   // Vesna: victories recruit for her
    if (b.pers !== 'raider') return;
    b.army[b.type][Math.max(0, Math.min(5, b.rank - 2))] += Math.max(1, Math.round(F.bCap(b) * share));
  }
  const hurtToday = id => id === 'h0' ? S.hurtDay === S.day : (S.bots.find(x => x.hold === id) || {}).hurtDay === S.day;
  function attMult(p) {
    if (p.owner === 'p') return F.pMult() * F.heroMult(F.heroOf(p));
    const b = bot(p.owner);
    return F.bMult(b) * (b.pers === 'opportunist' && hurtToday(p.target) ? 1.25 : 1);   // Osk: strikes the wounded harder
  }
  const tactBonus = h => (h && h.trait === 'tactician' ? 0.5 : 0) + 0.15 * F.sk('counter');
  const tactOf = p => p.owner === 'p' ? tactBonus(F.heroOf(p)) : 0;
  function freeHero(p) { const h = F.heroOf(p); if (h) h.busy = false; }

  function arrive(p) {
    if (p.mode === 'back') {
      if (p.owner === 'p') { F.add(S.troops, p.army); freeHero(p); if (p.lord) { S.lordParty = null; F.emit('lordHome', p); } }
      else if (p.owner !== 'm') { const b = bot(p.owner); F.add(b.army, p.army); b.out--; }
      return true;
    }
    const e = ent(p.target);
    if (e.kind === 'lair') fightLair(p, e, S.ent[e.id]);
    else if (e.kind === 'node') fightNode(p, e, S.ent[e.id]);
    else if (e.kind === 'hold') { if (p.owner === 'm') { siege(p); return true; } fightHold(p, e); }
    if (F.count(p.army) === 0) {
      if (p.owner === 'p') { freeHero(p); if (p.lord) { S.lordParty = null; S.lordHurt = 120; F.log('Your party was routed. You were carried home wounded: no fusion for a while.', 'bad'); F.fire('toast', 'You are wounded. Fusion is silent until you recover.'); F.emit('lordWounded', p); } } else bot(p.owner).out--;
      return true;
    }
    turnBack(p); return false;
  }
  function fightLair(p, e, st) {
    if (st.cd > 0) { if (p.owner === 'p') F.fire('toast', e.name + ' was already cleared. Your party turns back.'); return; }
    const before = F.count(p.army), ep = F.pow(st.army), snap = p.owner === 'p' ? { att: F.cloneArmy(p.army), def: F.cloneArmy(st.army) } : null;
    const c = p.owner === 'p' ? bctx('attack', 'lair', e, p, F.heroOf(p), attMult(p), 1) : { am: attMult(p), dm: 1 };
    const r = F.battle(p.army, c.am, st.army, c.dm, rnd, tactOf(p));
    F.loss(p.army, r.aL, rnd);
    if (p.owner === 'p') { heroXp(p, ep); lordXp(ep * (p.lord ? 0.9 : 0.3)); }
    if (r.win) {
      const first = !st.first; if (first) st.first = p.owner;
      st.cd = F.DAY * 2; st.clears++;
      st.army = F.monsterArmy(e.type, F.LAIRPOW[e.tier] * Math.min(3, 1 + 0.15 * st.clears), rnd);
      if (p.owner === 'p') {
        S.stats.lairs++; S.stats.maxLair = Math.max(S.stats.maxLair, e.tier);
        const h = F.heroOf(p);
        const loot = F.chest(e.tier, (h && h.trait === 'plunderer' ? 1.6 : 1) * (1 + 0.15 * F.relicVal(h, 'banner')));
        if (first) { F.gainRenown(e.tier + 1); loot.push('+' + (e.tier + 1) + ' renown for the first clear'); }
        F.log('Your party cleared ' + e.name + '.', 'me');
        F.emit('lairCleared', { e, first, loot, hero: h, party: p });   // modules may add loot lines
        F.fire('report', { kind: 'lair', e, snap, win: true, title: e.name + ' cleared', r, lost: before - F.count(p.army), sent: before, loot });
      } else {
        const b = bot(p.owner); b.gold += F.LAIRPOW[e.tier] * 0.4; b.maxLair = Math.max(b.maxLair, e.tier); bloodTithe(b, 0.05);
        if (first) b.renown += e.tier + 1;
        if (e.tier >= 2 && F.seen(e.x, e.y)) F.log(F.bn(b) + ' cleared ' + e.name + '.', 'rival');
      }
    } else {
      F.loss(st.army, r.dL, rnd);
      if (p.owner === 'p') F.fire('report', { kind: 'lair', e, snap, win: false, title: 'Driven back from ' + e.name, r, lost: before - F.count(p.army), sent: before, loot: [] });
    }
  }
  function fightNode(p, e, st) {
    if (st.owner === p.owner) return;
    const before = F.count(p.army), ep = F.pow(st.army), prev = st.owner, snap = p.owner === 'p' ? { att: F.cloneArmy(p.army), def: F.cloneArmy(st.army) } : null;
    const c = p.owner === 'p' ? bctx('attack', 'node', e, p, F.heroOf(p), attMult(p), 1) : { am: attMult(p), dm: 1 };
    const r = F.battle(p.army, c.am, st.army, c.dm, rnd, tactOf(p));
    F.loss(p.army, r.aL, rnd);
    if (p.owner === 'p') { heroXp(p, ep); lordXp(ep * (p.lord ? 0.9 : 0.3)); }
    if (r.win) {
      st.owner = p.owner;
      st.army = F.monsterArmy(ownerType(p.owner), Math.max(F.NODEPOW[e.tier], F.pow(p.army) * attMult(p) * 0.3), rnd);
      if (p.owner === 'p') {
        S.stats.nodes++;
        F.log('You captured the ' + e.name + (prev && prev !== 'm' ? ' from ' + F.ownerName(prev) : '') + '.', 'me');
        F.emit('nodeCaptured', { e, prev });
        F.fire('report', { kind: 'node', e, snap, win: true, title: e.name + ' captured', r, lost: before - F.count(p.army), sent: before, loot: ['It now yields ' + (e.res === 'gold' ? (F.nodeRate(e) * 3 * 60).toFixed(0) + ' gold' : (F.nodeRate(e) * 60).toFixed(0) + ' ' + F.MATNAME[e.res] + ' I') + ' a minute'] });
        if (prev && prev !== 'p') say(bot(prev), 'beaten');
      } else {
        if (prev === 'p') { F.emit('nodeLost', { e, by: p.owner }); F.log(F.ownerName(p.owner) + ' took your ' + e.name + '.', 'warn'); F.fire('toast', F.ownerName(p.owner) + ' took your ' + e.name); }
        else if (F.seen(e.x, e.y)) F.log(F.ownerName(p.owner) + ' captured a ' + e.name + '.', 'rival');
      }
    } else {
      F.loss(st.army, r.dL, rnd);
      if (p.owner === 'p') F.fire('report', { kind: 'node', e, snap, win: false, title: 'Repelled at the ' + e.name, r, lost: before - F.count(p.army), sent: before, loot: [] });
    }
  }
  // Only the Lord in person can tear down a rival's hold. Each win he leads razes it one rank (two if the
  // defenders are routed); a win against a Camp ends that lord for good.
  F.canRaze = b => !!b && !b.dead;
  function razeHold(p, b, r) {
    const e = ent(b.hold);
    if (b.rank <= 1) {
      b.dead = true; b.army = F.army(); b.gold = 0; b.renown = Math.round(b.renown * 0.5);
      for (const q of S.parties) if (q.owner === b.id) { q.army = F.army(); }
      for (const n of W.nodes) if (S.ent[n.id].owner === b.id) S.ent[n.id] = { owner: null, army: F.monsterArmy(n.type, F.NODEPOW[n.tier], rnd) };
      const ren = 20 + Math.round(b.renown * 0.3);
      F.gainRenown(ren); S.stats.razed = (S.stats.razed || 0) + 1;
      F.log('You burned ' + e.name + ' to the ground. ' + F.bn(b) + ' is finished. +' + ren + ' renown.', 'me');
      F.fire('toast', F.bn(b) + ' is destroyed. +' + ren + ' renown');
      F.emit('rivalDestroyed', { bot: b, e });
      return;
    }
    const routed = r.ratio > 2.5, drop = Math.min(b.rank - 1, routed ? 2 : 1);
    b.rank -= drop; b.razed = (b.razed || 0) + drop; b.ruinUntil = S.clock + F.DAY * 2;   // rubble takes two days to clear
    F.log('You razed ' + e.name + ': it falls to a ' + F.RANKS[b.rank] + '.' + (b.rank === 1 ? ' One more victory and ' + F.bn(b) + ' is finished.' : ''), 'me');
    F.emit('holdRazed', { bot: b, e, drop });
  }
  function fightHold(p, e) {
    const dOwner = e.owner; if (dOwner === p.owner) return;
    const defB = dOwner === 'p' ? null : bot(dOwner);
    const defArmy = defB ? defB.army : S.troops, dm = defB ? F.bDef(defB) : F.dMult();
    const before = F.count(p.army), defBefore = F.count(defArmy), mine = p.owner === 'p' || dOwner === 'p', snap = mine ? { att: F.cloneArmy(p.army), def: F.cloneArmy(defArmy) } : null;
    const c = mine ? bctx(p.owner === 'p' ? 'attack' : 'defend', 'hold', e, p, F.heroOf(p), attMult(p) * (p.owner === 'p' ? 1 + 0.3 * F.sk('warlord') : 1), dm) : { am: attMult(p), dm };
    const r = F.battle(p.army, c.am, defArmy, c.dm, rnd, tactOf(p));
    F.loss(p.army, r.aL, rnd); F.loss(defArmy, Math.min(0.6, r.dL), rnd);
    let take = 0;
    if (r.win && p.owner === 'p' && p.lord && defB) razeHold(p, defB, r);
    if (r.win) {
      if (defB) { take = defB.gold * 0.2; defB.gold -= take; defB.shield = F.DAY; defB.hurtDay = S.day; } else { take = S.gold * 0.2; S.gold -= take; S.shield = F.DAY; S.hurtDay = S.day; }
      const ren = 3 + 2 * (defB ? defB.rank : S.b.hall);
      if (p.owner === 'p') { take *= 1 + 0.2 * F.sk('plunder'); S.gold += take; F.gainRenown(ren); S.stats.rivalWins++; S.stats.sacks++; F.emit('holdSacked', { e, bot: defB, take }); } else { const ab = bot(p.owner); ab.gold += take; ab.renown += ren; bloodTithe(ab, 0.12); }
    }
    if (p.owner === 'p') {
      heroXp(p, F.pow(defArmy)); lordXp(F.pow(defArmy) * (p.lord ? 0.9 : 0.3));
      F.log(r.win ? 'You sacked ' + e.name + ' and took ' + F.fmt(take) + ' gold.' : 'Your attack on ' + e.name + ' failed.', 'me');
      F.fire('report', { kind: 'hold', e, snap, win: r.win, title: r.win ? e.name + ' sacked' : 'Your attack on ' + e.name + ' failed', r, lost: before - F.count(p.army), sent: before, loot: r.win ? [F.fmt(take) + ' gold', '+' + (3 + 2 * defB.rank) + ' renown', 'Defenders lost ' + F.fmt(defBefore - F.count(defArmy)) + ' troops'] : ['Defenders lost ' + F.fmt(defBefore - F.count(defArmy)) + ' troops'] });
      say(defB, r.win ? 'beaten' : 'won');
    } else if (dOwner === 'p') {
      const ab = bot(p.owner);
      F.log(r.win ? F.bn(ab) + ' broke into Fusehold and took ' + F.fmt(take) + ' gold.' : 'Fusehold threw back ' + F.bn(ab) + '.', r.win ? 'warn' : 'me');
      if (!r.win) { F.gainRenown(2 + ab.rank); S.stats.rivalWins++; }
      F.fire('defend', { bot: ab, snap, attacker: F.bn(ab), win: !r.win, r, lost: defBefore - F.count(defArmy), take, ren: 2 + ab.rank });
      say(ab, r.win ? 'won' : 'beaten');
    } else if (F.seen(e.x, e.y) || rnd() < 0.4) {
      F.log(F.bn(bot(p.owner)) + (r.win ? ' sacked ' : ' failed to take ') + e.name + '.', 'rival');
    }
  }
  function siege(p) {
    const before = F.count(S.troops), snap = { att: F.cloneArmy(p.army), def: F.cloneArmy(S.troops) };
    const c = bctx('siege', 'hold', ent('h0'), p, null, p.am || 1, F.dMult());
    const r = F.battle(p.army, c.am, S.troops, c.dm, rnd);
    const dr = r.ratio > 0 ? 1 / r.ratio : 99;
    S.stats.sieges++;
    if (!r.win) {
      const grade = dr >= 3 ? 'S' : dr >= 2 ? 'A' : dr >= 1.3 ? 'B' : 'C', m = { S: 3, A: 2, B: 1.4, C: 1 }[grade];
      F.loss(S.troops, r.dL * 0.5, rnd);
      const g = (p.R || p.E) * 4 * m * (1 + 0.3 * F.sk('siegecraft')) * F.mul('siegeReward'), ren = { S: 6, A: 4, B: 2, C: 1 }[grade] + F.sk('bastion');
      S.gold += g; F.gainRenown(ren); if (grade === 'S' || grade === 'A') S.stats.gradeA++; if (grade === 'S') S.stats.gradeS++; S.stats.repelled++;
      lordXp(F.pow(p.army) * 0.5);
      const loot = [F.fmt(g) + ' gold', '+' + ren + ' renown'];
      if (grade === 'S') loot.push(...F.chest(Math.min(5, Math.floor(S.day / 6))));
      F.log('Day ' + S.day + ' siege repelled with grade ' + grade + '.', 'me');
      F.emit('siegeWon', { party: p, grade, loot });   // modules may add loot lines
      F.fire('siege', { party: p, snap, r, win: true, grade, dr, E: r.A, D: r.D, lost: before - F.count(S.troops), loot });
    } else {
      F.loss(S.troops, Math.min(0.35, r.dL) * (F.sk('bastion') ? 0.5 : 1), rnd);
      const g = S.gold * 0.15 * (F.sk('bastion') ? 0.5 : 1); S.gold -= g;
      F.log('The day ' + S.day + ' horde breached Fusehold.', 'warn');
      F.fire('siege', { party: p, snap, r, win: false, dr, E: r.A, D: r.D, lost: before - F.count(S.troops), loot: ['Lost ' + F.fmt(g) + ' gold'] });
    }
  }
  // opts: { mult, type, name, boss, am } . Returns the horde party. Modules may change it in the 'hordeSpawn' event (army, name, am, traits).
  function spawnHorde(opts) {
    opts = opts || {};
    const home = ent('h0'), type = opts.type || F.siegeType(S.day), E = F.siegeStr(S.day) * (opts.mult || 1);
    const near = W.coast.filter(c => { const d = Math.hypot(c.x - home.x, c.y - home.y); return d > 7 && d < 18; });
    const list = near.length ? near : W.coast, c = list[Math.floor(rnd() * list.length)];
    let path = F.findPath(W, c.x, c.y, home.x, home.y);
    if (path.length > 20) path = path.slice(path.length - 20);
    const p = { id: S.nextId++, owner: 'm', army: F.monsterArmy(type, E, rnd), hero: null, path, seg: 0, u: 0, x: path[0].x, y: path[0].y, from: null, target: 'h0', mode: 'go', speed: 1.3, E, R: Math.min(E, F.siegeBase(S.day) * 8 * (opts.mult || 1)), type, name: opts.name || null, boss: !!opts.boss, am: opts.am || 1, traits: [] };
    S.parties.push(p);
    F.emit('hordeSpawn', p);
    F.log(p.name ? p.name + ' comes ashore and marches on Fusehold.' : 'A ' + F.SPECIES[type].role.toLowerCase() + ' horde comes ashore and marches on Fusehold.', 'warn');
    return p;
  }
  F.spawnHorde = spawnHorde;

  /* ---------- rival lords ---------- */
  const CHAT = {
    idle: ['Anyone selling grade III stone?', 'The hordes get nastier every dawn.', 'Found a Roost near the coast. Big birds.', 'Looking for allies. Write me.', 'Blade prices keep dropping.', 'Who keeps clearing the lairs near me?', 'My scouts saw giants in the hills.', 'Trading iron for timber, fair rates.'],
    first: ['Who is the Fusehold lord?', 'Fusehold again? Do they ever sleep?', 'Must be old family money.', 'Share your secret, Fusehold!', 'Luck runs out eventually.', 'That pace is not natural.'],
    threat: ['Your walls look thin, Fusehold.', 'Fusehold. I am coming for your gold.', 'Nothing personal, Fusehold. Just business.'],
    beaten: ['This is not over, Fusehold.', 'Lucky. Next time.', 'Fine. I will remember this.'],
    won: ['Thanks for the gold, Fusehold.', 'Build better walls.', 'Too easy.']
  };
  function say(b, kind) { const L = CHAT[kind]; F.log(b.name + ': ' + L[Math.floor(rnd() * L.length)], 'chat'); }
  const botOut = b => S.parties.filter(p => p.owner === b.id).reduce((a, p) => a + F.count(p.army), 0);
  const targeted = id => S.parties.some(p => p.target === id && p.mode === 'go' && p.owner !== 'm');
  function dismissBelow(a, n, t) {
    let freed = 0;
    for (let i = 0; i < t && freed < n; i++) for (const ty of F.TYPES) {
      const k = Math.min(a[ty][i], n - freed); a[ty][i] -= k; freed += k; if (freed >= n) break;
    }
    return freed;
  }
  function botIncome(b, dt) {
    const P = F.PERS[b.pers];
    // Rivals who fall far behind the player pool their backers' gold to catch up.
    const lag = Math.max(0, Math.min(2, (S.renown - b.renown) / (b.renown + 60) - 0.5));
    // ...and their armies track a share of the player's strength, so late raids still matter.
    const weak = Math.max(0, Math.min(3, F.power() * 0.25 / (F.pow(b.army) * F.bMult(b) + 50) - 1));
    let inc = (4 + 4 * b.rank + 0.15 * Math.pow(F.pow(b.army) * F.bMult(b), 0.72)) * P.inc * F.mul('botIncome') * (1 + 0.6 * lag + 1.5 * weak);
    for (const e of W.nodes) if (S.ent[e.id].owner === b.id) inc += F.nodeRate(e) * (e.res === 'gold' ? 3 : 1.5);
    b.gold += inc * dt;
  }
  function botThink(b) {
    const P = F.PERS[b.pers], r = b.rank;
    const cost = r < 7 ? F.RANKG[r] * 1.4 / P.build : Infinity;
    const ready = (r > 1 || b.maxLair >= 0) && b.renown >= F.RENREQ[r] && !(b.ruinUntil > S.clock);
    if (r < 7 && ready && b.gold >= cost) { b.gold -= cost; b.rank++; rankReached(b.id, b.rank); return; }
    const reserve = ready && b.gold > cost * 0.4 ? cost : 0;
    const budget = (b.gold - reserve) * 0.7 * (b.pers === 'rusher' ? 0.55 : 1);   // Imre: replacements are dear
    if (budget > F.DIRECT[0] * 5) {
      let t = 0; for (let i = Math.min(6, r); i >= 0; i--) if (F.DIRECT[i] * 5 <= budget) { t = i; break; }
      let room = F.bCap(b) - F.count(b.army) - botOut(b);
      let k = Math.floor(budget / F.DIRECT[t]);
      if (room < k && t > 0) room += dismissBelow(b.army, k - Math.max(0, room), t);
      k = Math.min(k, Math.max(0, room));
      if (k > 0) { const ty = rnd() < 0.75 ? b.type : F.TYPES[Math.floor(rnd() * 4)]; b.army[ty][t] += k; b.gold -= k * F.DIRECT[t]; }
    }
    const maxOut = r >= 4 ? 2 : 1;
    if (b.out < maxOut && F.count(b.army) >= 6) plan(b, P);
    if (rnd() < 0.015) say(b, 'idle');
  }
  function plan(b, P) {
    const home = ent(b.hold), send = 0.6, pp = F.pow(b.army) * send * F.bMult(b);
    let best = null, bs = -Infinity;
    for (const e of W.lairs) {
      const st = S.ent[e.id]; if (st.cd > 0 || targeted(e.id)) continue;
      if (F.pow(st.army) > pp * 0.7) continue;
      const sc = e.tier * 10 - Math.hypot(e.x - home.x, e.y - home.y) * 0.4 + rnd() * 3;
      if (sc > bs) { bs = sc; best = e; }
    }
    if (rnd() < 0.35) for (const e of W.nodes) {
      const st = S.ent[e.id]; if (st.owner === b.id || targeted(e.id) || (st.owner === 'p' && F.hasPact(b.id))) continue;
      if (F.pow(st.army) > pp * 0.6) continue;
      const sc = 8 + e.tier * 6 - Math.hypot(e.x - home.x, e.y - home.y) * 0.4 + (st.owner === 'p' ? P.aggr * 6 : 0);
      if (sc > bs) { bs = sc; best = e; }
    }
    if (S.day > F.PROTECT && rnd() < P.aggr * 0.3 + (b.grudge > 0 ? 0.5 : 0)) {
      const topRen = Math.max(...S.bots.filter(x => !x.dead).map(x => x.renown));
      const cands = (S.shield > 0 || F.hasPact(b.id) ? [] : [{ id: 'h0', def: F.garrisonDef(), w: b.grudge > 0 ? 3 : S.renown >= topRen ? 2 : 1 }])
        .concat(S.bots.filter(x => x !== b && !x.dead && !(x.shield > 0)).map(x => ({ id: x.hold, def: F.pow(x.army) * F.bDef(x), w: 1 })));
      for (const c of cands) {
        const hurt = b.pers === 'opportunist' && hurtToday(c.id);
        if (targeted(c.id) || c.def > pp * (hurt ? 1.05 : 0.75)) continue;
        const sc = 30 * c.w * (hurt ? 3 : 1) + rnd() * 5;
        if (sc > bs) { bs = sc; best = ent(c.id); }
      }
    }
    if (!best) return;
    const army = F.take(b.army, send); b.out++;
    makeParty(b.id, army, b.hold, best.id, null);
    if (best.id === 'h0') { F.log(F.bn(b) + ' marches on Fusehold!', 'warn'); say(b, 'threat'); F.fire('incoming', b); }
  }
  function botSieges() {
    for (const b of S.bots) {
      if (b.dead) continue;
      const E = F.siegeBase(S.day) * (0.3 + 0.08 * b.rank), def = F.pow(b.army) * F.bDef(b);
      if (b.pers === 'merchant') {   // Tadeo: pays the horde off, loses men when the purse is empty
        if (def >= E) { b.gold += E * 3; b.renown += 2; }
        else if (b.gold >= E * 2) { b.gold -= E * 2; if (rnd() < 0.3) F.log(F.bn(b) + ' paid the dawn horde to walk past.', 'rival'); }
        else { F.loss(b.army, 0.25, rnd); b.hurtDay = S.day; }
        if (b.gold < 40 * b.rank) { F.loss(b.army, 0.1, rnd); if (rnd() < 0.5) F.log('Unpaid sellswords are leaving ' + ent(b.hold).name + '.', 'rival'); }
      } else if (def < E) { F.loss(b.army, 0.25, rnd); b.hurtDay = S.day; if (rnd() < 0.6) F.log('The dawn horde breached ' + ent(b.hold).name + '.', 'rival'); }
      else { b.gold += E * 3; b.renown += b.pers === 'turtle' ? 5 : 2; }   // Lio: every dawn her walls hold is worth more
    }
    // The race stays a race: the crowd backs whoever chases the leader. Rivals close part of the renown gap each dawn,
    // the strongest of them aiming past the player by the end of the trial.
    const AIM = [0.8, 0.68, 0.56, 0.45, 0.35], late = 1 + 0.008 * S.day;
    S.bots.filter(b => !b.dead).sort((a, b) => b.renown - a.renown).forEach((b, i) => {
      const gap = S.renown * AIM[i] * late * F.mul('rivalChase') - b.renown;
      if (gap > 0) b.renown += Math.round(gap * 0.3);
    });
  }

  /* ---------- quests ---------- */
  F.QUESTS = [
    { txt: 'Fuse your troops', need: 1, prog: () => S.stats.fused, gold: 40 },
    { txt: 'Clear a monster lair', need: 1, prog: () => S.stats.lairs, gold: 100 },
    { txt: 'Build Barracks', need: 1, prog: () => S.b.barracks, gold: 80 },
    { txt: 'Capture a resource site', need: 1, prog: () => S.stats.nodes, gold: 150 },
    { txt: 'Grow your hold to a Hamlet', need: 2, prog: () => S.b.hall, gold: 250 },
    { txt: 'Build a Forge and hire 6 workers', need: 1, prog: () => (S.b.forge && F.workCount() >= 6) ? 1 : 0, gold: 300 },
    { txt: 'Sell goods worth 300 gold', need: 300, prog: () => S.stats.sold, gold: 400 },
    { txt: 'Own a Rare troop', need: 2, prog: () => Math.max(0, F.maxTier(S.troops)), gold: 300 },
    { txt: 'Hire a second hero', need: 2, prog: () => S.heroes.length, gold: 800 },
    { txt: 'Repel a siege with grade A or S', need: 1, prog: () => S.stats.gradeA, gold: 1500 },
    { txt: 'Beat a rival lord in battle', need: 1, prog: () => S.stats.rivalWins, gold: 3000 },
    { txt: 'Grow your hold to a Village', need: 3, prog: () => S.b.hall, gold: 4000 },
    { txt: 'Own an Epic troop', need: 4, prog: () => Math.max(0, F.maxTier(S.troops)), gold: 6000 },
    { txt: 'Grow your hold to a Town', need: 4, prog: () => S.b.hall, gold: 15000 },
    { txt: 'Own a Legendary troop', need: 5, prog: () => Math.max(0, F.maxTier(S.troops)), gold: 20000 },
    { txt: 'Lead the renown table', need: 1, prog: () => F.standings()[0].who === 'p' ? 1 : 0, gold: 25000 },
    { txt: 'Grow your hold to a City', need: 5, prog: () => S.b.hall, gold: 60000 },
    { txt: 'Own a Mythic troop', need: 6, prog: () => Math.max(0, F.maxTier(S.troops)), gold: 120000 }
  ];
  F.quest = () => F.QUESTS[S.quest] || null;
  F.questDone = () => { const q = F.quest(); return !!q && q.prog() >= q.need; };
  F.claim = function () { if (!F.questDone()) return; const q = F.quest(); S.gold += q.gold; S.quest++; F.emit('questClaim', q); F.fire('toast', 'Goal complete: +' + F.fmt(q.gold) + ' gold'); };

  F.standings = function () {
    const rows = [{ who: 'p', name: 'You', hold: 'Fusehold', rank: S.b.hall, renown: S.renown, power: F.power(), color: '#f2c14e' }]
      .concat(S.bots.map(b => ({ who: b.id, name: F.bn(b), hold: ent(b.hold).name, rank: b.rank, renown: b.renown, power: F.bPow(b), color: b.color, pers: F.PERS[b.pers].label })));
    rows.forEach(r => { const b = r.who !== 'p' && bot(r.who); if (b && b.dead) { r.dead = true; r.rank = 0; } });
    rows.sort((a, b) => (!!a.dead - !!b.dead) || (b.renown + b.rank * 15) - (a.renown + a.rank * 15));
    return rows;
  };

  /* ---------- main loop ---------- */
  function newDay() {
    S.day++; S.t = 0;
    F.log('Dawn of day ' + S.day + '.', 'sys');
    for (const b of S.bots) b.lvl = 1 + Math.floor(S.day * 0.6);
    if (S.day === F.PROTECT + 1) F.log('The wards have fallen. Hordes and rival lords can now reach every hold.', 'warn');
    if (S.day > F.PROTECT) { spawnHorde(); botSieges(); }
    F.lordDawn();
    F.emit('dawn', S.day);
    if (S.day === 8) F.log('Rival forges copy your goods. Market prices drop 15%.', 'sys');
    if (S.day === F.LAST + 1 && !S.ended) { S.ended = true; F.fire('end', F.standings()); }
  }
  // Auto-fusion: on unless the player switches it off (S.auto === false), so nobody has to keep tapping.
  // Troops, workers and goods only: materials are spent at specific grades, relics are a choice.
  F.autoFuse = () => !!S && S.auto !== false;
  F.setAutoFuse = on => { S.auto = !!on; };
  // Auto-recruit: spend a share of newly earned gold on your own people (cheapest troops), up to barracks room.
  F.autoBuy = () => (S && S.autoBuy) || 0;
  F.autoMix = () => (S && S.autoMix) || 'mine';
  F.setAutoMix = v => { S.autoMix = v === 'all' ? 'all' : 'mine'; };
  F.setAutoBuy = v => { S.autoBuy = Math.max(0, Math.min(1, +v || 0)); S.autoPot = S.gold * S.autoBuy; lastGold = S.gold; };   // the chosen share of the gold you already have goes in at once
  let lastGold = null;
  F.on('newgame', () => { lastGold = null; }); F.on('load', () => { lastGold = null; });
  let autoT = 0;
  function autoFuse(dt) {
    autoT += dt; if (autoT < 1.5) return; autoT = 0;
    if (!F.autoFuse() || !F.canChannel()) { autoBuy(); return; }
    if (F.canFuse(S.troops)) { const r = F.fuseArmy(S.troops, F.fuseCap(), 0.08 * F.sk('surge') + F.sum('fuseBonus')); if (r.made) { S.stats.fused += r.made; r.auto = true; F.fire('fuse', r); } }
    for (let i = 0; i < 4; i++) { const n = Math.floor(S.workers[i] / F.WNEED[i]); if (n) { S.workers[i] -= n * F.WNEED[i]; S.workers[i + 1] += n; } }
    for (const g in S.goods) F.fuseGoods(g);
    autoBuy();
  }
  function autoBuy() {
    if (lastGold === null) lastGold = S.gold;
    const gain = S.gold - lastGold, share = F.autoBuy();
    if (share > 0 && gain > 0) S.autoPot = Math.min(S.gold, (S.autoPot || 0) + gain * share);
    if (share > 0 && S.autoPot >= 1) {
      // 'mine': only your own people. 'all': split evenly across every people you can recruit.
      const types = S.autoMix === 'all' ? F.TYPES.filter(t => F.canRecruit(t)) : [S.starter];
      const pot0 = S.autoPot, room0 = F.cap() - F.troopsTotal();
      let bought = false;
      for (const t of types) {
        const cost = F.recruitCost(t), room = Math.min(F.cap() - F.troopsTotal(), Math.ceil(room0 / types.length));
        const n = Math.min(room, Math.floor(Math.min(S.autoPot, pot0 / types.length) / cost), Math.floor(S.gold / cost));
        if (n > 0 && !F.recruit(t, n)) { S.autoPot -= n * cost; S.autoSpent = (S.autoSpent || 0) + n * cost; bought = true; }
      }
      if (bought && F.autoFuse() && F.canFuse(S.troops)) F.fuse(true);
    }
    lastGold = S.gold;
  }
  F.tick = function (dt) {
    if (!S || !S.starter || F.paused) return;
    S.clock += dt; S.t += dt;
    const hunt = F.huntRate() * dt; S.gold += hunt; lordXp(hunt * 0.6);
    F.lordTick(dt);
    if (S.lordHurt > 0) { S.lordHurt -= dt; if (S.lordHurt <= 0) { S.lordHurt = 0; F.fire('toast', 'You are back on your feet. Fusion answers again.'); } }
    if (S.lordParty && !S.parties.some(q => q.id === S.lordParty)) S.lordParty = null;
    autoFuse(dt);
    for (const e of W.nodes) if (S.ent[e.id].owner === 'p') {
      const y = F.nodeRate(e) * dt * (1 + 0.3 * F.sk('prospect')) * F.mul('nodeYield'); if (e.res === 'gold') S.gold += y * 3; else S.mats[e.res][0] += y;
    }
    S.goods.blade[0] += F.workRate('forge') * dt; S.goods.potion[0] += F.workRate('alchemy') * dt;
    for (const g in S.sat) S.sat[g] = Math.min(1, S.sat[g] + dt * 0.004 * (1 + 0.3 * S.b.market));
    if (S.shield > 0) S.shield -= dt;
    for (const b of S.bots) { if (b.dead) continue; if (b.shield > 0) b.shield -= dt; botIncome(b, dt); b.think -= dt; if (b.think <= 0) { b.think = 2 + rnd(); botThink(b); } }
    for (const e of W.lairs) { const st = S.ent[e.id]; if (st.cd > 0) st.cd -= dt; }
    for (const p of S.parties.slice()) {
      if (F.paused) break;
      if (move(p, dt)) { if (arrive(p)) S.parties.splice(S.parties.indexOf(p), 1); }
      else if (p.owner === 'p') reveal(p.x, p.y, 2);
    }
    F.emit('tick', dt);
    if (S.t >= F.DAY) newDay();
  };
})(FH);
