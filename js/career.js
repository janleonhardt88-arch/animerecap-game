'use strict';
/* Fusehold module: career. Meta-progression across trials: the Arbiter's judgement, Legacy points, titles, boons, realms and origins.
   The profile lives in localStorage ('fusehold-career-v1'), apart from the run save. A running trial only reads S.x.career,
   which is frozen at the 'pick' event, so buying boons or changing the realm never alters a trial in progress. */
(function (F) {
  const KEY = 'fusehold-career-v1';
  const HAS_DOM = typeof document !== 'undefined';

  /* ---------- data ---------- */
  // Realms: difficulty tiers. horde/bot multipliers go through F.mod, mult scales the Legacy reward.
  const REALMS = [
    { name: 'Greenhorn Shore', horde: 1, botPower: 1, botIncome: 1, mult: 1, mut: null, mutTxt: 'No twist. The isle where everyone pretends they were never this bad.' },
    { name: 'Saltmarsh', horde: 1.15, botPower: 1.08, botIncome: 1.1, mult: 1.3, mut: 'Brine-soaked chests', mutTxt: 'Chests hold 25% less gold.' },
    { name: 'Ironwood', horde: 1.3, botPower: 1.16, botIncome: 1.2, mult: 1.6, mut: 'Forced marches', mutTxt: 'Hordes march 40% faster. Less time to call troops home.' },
    { name: 'Stormcoast', horde: 1.5, botPower: 1.25, botIncome: 1.3, mult: 2, mut: 'Gale tolls', mutTxt: 'Market prices are 20% lower.' },
    { name: 'Ashen Reach', horde: 1.75, botPower: 1.35, botIncome: 1.45, mult: 2.5, mut: 'Old money', mutTxt: 'Rivals start with 800 extra gold and 8 extra troops.' },
    { name: 'The Drowned March', horde: 2, botPower: 1.45, botIncome: 1.6, mult: 3, mut: 'Muffled heralds', mutTxt: 'You gain 15% less renown.' },
    { name: 'Godsgrave', horde: 2.4, botPower: 1.6, botIncome: 1.8, mult: 4, mut: 'Twin tides', mutTxt: 'From day 6, every third dawn a second horde lands.' }
  ];
  // Origins: starting talents. unlock: career rank index, or an achievement id.
  const ORIGINS = [
    { id: 'pure', name: 'Pure Fusion', desc: 'The classic. No twist, no excuses.', rank: 0 },
    { id: 'warborn', name: 'Warborn', desc: '+15% troop power, but 25% less lord XP.', rank: 1 },
    { id: 'goldfinger', name: 'Goldfinger', desc: '+25% hunting gold and +15% market prices, but 15% weaker hold defense.', rank: 2 },
    { id: 'deeproots', name: 'Deep Roots', desc: '+15 troop space and +6 worker space, but parties march 20% slower.', rank: 3 },
    { id: 'twinspark', name: 'Twinspark', desc: '+12% chance of an extra unit per fusion, but 2 fewer skill points.', rank: 5, ach: 'fuser' },
    { id: 'stone', name: 'Chosen of the Stone', desc: 'Fuse one tier higher than your hold allows, but hordes are 25% stronger.', rank: 7 }
  ];
  const OBY = {}; for (const o of ORIGINS) OBY[o.id] = o;
  const ORIGIN_FX = {
    warborn: { mul: { power: 1.15, xp: 0.75 } },
    goldfinger: { mul: { hunt: 1.25, price: 1.15, defense: 0.85 } },
    deeproots: { add: { cap: 15, wcap: 6 }, mul: { speed: 0.8 } },
    twinspark: { add: { fuseBonus: 0.12, skillPoints: -2 } },
    stone: { add: { fuseCap: 1 }, mul: { horde: 1.25 } }
  };
  // Career titles by lifetime Legacy.
  const TITLES = [
    { name: 'Nameless', at: 0, perk: 'Nobody. Yet.' },
    { name: 'Trial Lord', at: 25, perk: 'Unlocks the Warborn origin.' },
    { name: 'Baron', at: 75, perk: '+100 starting gold. Unlocks Goldfinger.' },
    { name: 'Viscount', at: 150, perk: '+10 troop space. Unlocks Deep Roots.' },
    { name: 'Count', at: 260, perk: '+5% Legacy from every judgement.' },
    { name: 'Marquis', at: 400, perk: 'Unlocks Twinspark.' },
    { name: 'Duke', at: 600, perk: '+1 skill point every trial.' },
    { name: 'Archduke', at: 850, perk: 'Unlocks Chosen of the Stone.' },
    { name: 'King', at: 1200, perk: '+10% more Legacy from every judgement.' },
    { name: 'Sovereign', at: 1700, perk: 'Start every trial with 5 renown. The others hate it.' }
  ];
  // Boons: permanent upgrades. cost of rank r (0-based) = round(base * 1.6^r).
  const GROUPS = [
    { id: 'inh', name: 'Inheritance', col: '#f2c14e', blurb: 'Gifts you start each trial with.' },
    { id: 'blood', name: 'Bloodline', col: '#e8605f', blurb: 'Stronger troops, walls and lords.' },
    { id: 'estate', name: 'Estate', col: '#5fbf6a', blurb: 'Gold, goods and cheaper stone.' },
    { id: 'ren', name: 'Renown', col: '#8cc8ff', blurb: 'Fame, focus and elbow room.' }
  ];
  const BOONS = [
    { id: 'purse', g: 'inh', name: 'Family purse', max: 5, base: 8, desc: r => '+' + 150 * r + ' starting gold' },
    { id: 'levy', g: 'inh', name: 'Old levy', max: 4, base: 10, desc: r => '+' + 5 * r + ' Common troops of your people at the start' },
    { id: 'squire', g: 'inh', name: 'Second squire', max: 1, base: 40, desc: () => 'Start with a second hero, a Pathfinder' },
    { id: 'crates', g: 'inh', name: 'Starter crates', max: 3, base: 10, desc: r => '+' + 40 * r + ' grade I and +' + 5 * r + ' grade II of every material' },
    { id: 'heirloom', g: 'inh', name: 'Heirloom relic', max: 3, base: 18, desc: r => 'Your first hero starts with a ' + F.TIERS[Math.max(0, r - 1)] + ' relic' },
    { id: 'blood', g: 'blood', name: 'Fusion blood', max: 5, base: 14, desc: r => '+' + 4 * r + '% troop power' },
    { id: 'walls', g: 'blood', name: 'Stubborn walls', max: 4, base: 12, desc: r => '+' + 5 * r + '% hold defense' },
    { id: 'tutor', g: 'blood', name: 'Tutored lord', max: 4, base: 9, desc: r => '+' + 8 * r + '% lord XP' },
    { id: 'spark', g: 'blood', name: 'Lucky spark', max: 4, base: 14, desc: r => '+' + 2 * r + '% chance of an extra unit per fusion' },
    { id: 'hunt', g: 'estate', name: 'Hunting grounds', max: 5, base: 9, desc: r => '+' + 6 * r + '% hunting gold' },
    { id: 'crafts', g: 'estate', name: 'Guild ties', max: 4, base: 8, desc: r => '+' + 8 * r + '% Forge and Alchemist output' },
    { id: 'haggle', g: 'estate', name: 'Haggler', max: 4, base: 8, desc: r => '+' + 4 * r + '% market prices' },
    { id: 'mason', g: 'estate', name: 'Family mason', max: 4, base: 10, desc: r => 'Buildings cost ' + 4 * r + '% less gold' },
    { id: 'loot', g: 'estate', name: 'Treasure nose', max: 4, base: 8, desc: r => '+' + 6 * r + '% chest gold' },
    { id: 'herald', g: 'ren', name: 'Paid heralds', max: 5, base: 15, desc: r => '+' + 3 * r + '% renown gain' },
    { id: 'insight', g: 'ren', name: 'Insight', max: 2, base: 30, desc: r => '+' + r + ' skill point' + (r === 1 ? '' : 's') },
    { id: 'quarters', g: 'ren', name: 'Wide quarters', max: 4, base: 9, desc: r => '+' + 8 * r + ' troop space' },
    { id: 'warchest', g: 'ren', name: 'War chest', max: 3, base: 10, desc: r => '+' + 10 * r + '% rewards from repelled sieges' }
  ];
  const BBY = {}; for (const b of BOONS) BBY[b.id] = b;
  const BOON_MUL = { blood: ['power', 0.04], walls: ['defense', 0.05], tutor: ['xp', 0.08], hunt: ['hunt', 0.06], crafts: ['work', 0.08], haggle: ['price', 0.04], mason: ['buildCost', -0.04], loot: ['chestGold', 0.06], herald: ['renown', 0.03], warchest: ['siegeReward', 0.1] };
  const BOON_ADD = { spark: ['fuseBonus', 0.02], insight: ['skillPoints', 1], quarters: ['cap', 8] };
  const boonCost = (b, r) => Math.round(b.base * Math.pow(1.6, r));
  // Career achievements: across trials, each pays a little Legacy once.
  const ACHS = [
    { id: 'verdict', name: 'First verdict', txt: 'Get judged once', lp: 5, ok: (p) => p.stats.trials >= 1 },
    { id: 'crown', name: 'Crowned', txt: 'Finish a trial first', lp: 15, ok: (p, r) => r && !r.retired && r.place === 1 },
    { id: 'podium', name: 'Podium regular', txt: 'Finish top three in 3 trials', lp: 10, ok: p => p.stats.podiums >= 3 },
    { id: 'kingdom', name: 'Mine, all mine', txt: 'Reach Kingdom in a trial', lp: 15, ok: (p, r) => r && r.hall >= 7 },
    { id: 'mythic', name: 'Myth maker', txt: 'Own a Mythic troop when judged', lp: 20, ok: (p, r) => r && r.maxTier >= 6 },
    { id: 'flawless', name: 'Not a scratch', txt: 'Finish a trial with no breach and 10+ sieges repelled', lp: 15, ok: (p, r) => r && !r.retired && r.breaches === 0 && r.repelled >= 10 },
    { id: 'fuser', name: 'Fusion addict', txt: 'Fuse 10K troops over your career', lp: 10, ok: p => p.stats.fused >= 10000 },
    { id: 'wall', name: 'Professional wall', txt: 'Repel 60 sieges over your career', lp: 10, ok: p => p.stats.repelled >= 60 },
    { id: 'iron', name: 'Splinters', txt: 'Unlock Ironwood', lp: 10, ok: p => p.realmMax >= 2 },
    { id: 'ashen', name: 'Ash in your boots', txt: 'Unlock Ashen Reach', lp: 20, ok: p => p.realmMax >= 4 },
    { id: 'grave', name: 'Grave business', txt: 'Unlock Godsgrave', lp: 40, ok: p => p.realmMax >= 6 },
    { id: 'godking', name: 'Godsgrave crown', txt: 'Finish first in Godsgrave', lp: 60, ok: (p, r) => r && !r.retired && r.realm === 6 && r.place === 1 },
    { id: 'tourist', name: 'Identity crisis', txt: 'Finish trials with 4 different origins', lp: 15, ok: p => Object.keys(p.used).length >= 4 },
    { id: 'quitter', name: 'Tactical retreat', txt: 'Retire a trial early', lp: 3, ok: (p, r) => r && r.retired }
  ];
  const PLACE_PTS = [60, 40, 28, 18, 10, 5];
  const RETIRE = 0.6, RETIRE_DAY = 10;
  const GRADES = [['S', 400], ['A', 300], ['B', 200], ['C', 120], ['D', 0]];
  const VERDICT = {
    S: ['Annoyingly competent. I came prepared to mock you and now I have nothing.', 'happy'],
    A: ['Good. Not legendary, but the bards will at least spell your name right.', 'happy'],
    B: ['Respectable. Your hold stood, mostly. The isles shrug in approval.', 'neutral'],
    C: ['You survived. That was the bar, and you stepped over it. Barely.', 'shock'],
    D: ['I have judged turnips with more ambition. Off you go anyway.', 'angry']
  };
  const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];

  /* ---------- persistent profile ---------- */
  let P = null;
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  function norm(p) {
    p = obj(p);
    const s = obj(p.stats);
    const out = {
      v: 1, legacy: Math.max(0, num(p.legacy, 0)), bank: Math.max(0, num(p.bank, 0)), boons: {}, realm: num(p.realm, 0), origin: typeof p.origin === 'string' ? p.origin : 'pure',
      realmMax: Math.max(0, Math.min(REALMS.length - 1, num(p.realmMax, 0))), origins: [], ach: obj(p.ach), used: obj(p.used),
      records: Array.isArray(p.records) ? p.records.filter(r => r && typeof r === 'object').slice(0, 30) : [],
      judged: Array.isArray(p.judged) ? p.judged.filter(x => typeof x === 'string').slice(-60) : [],
      stats: {}
    };
    for (const k of ['trials', 'wins', 'podiums', 'retired', 'fused', 'repelled', 'lairs', 'sacks', 'feats', 'bosses', 'days', 'best', 'renown', 'earned']) out.stats[k] = Math.max(0, num(s[k], 0));
    const bo = obj(p.boons);
    for (const b of BOONS) { const r = Math.floor(num(bo[b.id], 0)); if (r > 0) out.boons[b.id] = Math.min(b.max, r); }
    out.realm = Math.max(0, Math.min(out.realmMax, Math.floor(out.realm)));
    refreshUnlocks(out);
    if (!out.origins.includes(out.origin)) out.origin = 'pure';
    return out;
  }
  function refreshUnlocks(p) {
    const t = titleIdx(p.legacy);
    p.origins = ORIGINS.filter(o => t >= o.rank || (o.ach && p.ach[o.ach])).map(o => o.id);
  }
  function prof() {
    if (P) return P;
    let raw = null;
    try { if (typeof localStorage !== 'undefined' && localStorage) { const s = localStorage.getItem(KEY); if (s) raw = JSON.parse(s); } } catch (_) { raw = null; }
    P = norm(raw);
    return P;
  }
  function saveProf() {
    try { if (typeof localStorage !== 'undefined' && localStorage) localStorage.setItem(KEY, JSON.stringify(prof())); } catch (_) { /* storage can be blocked */ }
  }
  function titleIdx(lp) { let i = 0; for (let k = 0; k < TITLES.length; k++) if (lp >= TITLES[k].at) i = k; return i; }
  const originOk = id => prof().origins.includes(id);

  /* ---------- run state (frozen at pick) ---------- */
  const DEF = () => ({ v: 1, id: null, realm: 0, origin: 'pure', boons: {}, title: 0, judged: false, shown: false, boss: 0, breaches: 0, result: null });
  F.ext('career', DEF);
  function run() {
    const S = F.state(); if (!S) return null;
    if (!S.x) S.x = {};
    let c = S.x.career;
    if (!c || typeof c !== 'object') c = S.x.career = DEF();
    return c;
  }
  const realmOf = c => Math.max(0, Math.min(REALMS.length - 1, Math.floor(num(c && c.realm, 0))));
  const rank = (c, id) => { const b = c && c.boons && typeof c.boons === 'object' ? c.boons[id] : 0; return typeof b === 'number' && b > 0 ? b : 0; };

  // Effect cache, rebuilt when S.x.career is a different object. Modifiers are called often, so they only read this.
  const NONE = { mul: {}, add: {} };
  let cache = { ref: null, fx: NONE };
  function build(c) {
    const fx = { mul: {}, add: {} };
    const mul = (k, v) => { fx.mul[k] = (fx.mul[k] || 1) * v; };
    const add = (k, v) => { fx.add[k] = (fx.add[k] || 0) + v; };
    const R = REALMS[realmOf(c)];
    if (R.horde !== 1) mul('horde', R.horde);
    if (R.botPower !== 1) mul('botPower', R.botPower);
    if (R.botIncome !== 1) mul('botIncome', R.botIncome);
    const ri = realmOf(c);
    if (ri === 1) mul('chestGold', 0.75);
    if (ri === 3) mul('price', 0.8);
    if (ri === 5) mul('renown', 0.85);
    const O = ORIGIN_FX[c.origin];
    if (O) { for (const k in O.mul || {}) mul(k, O.mul[k]); for (const k in O.add || {}) add(k, O.add[k]); }
    for (const id in BOON_MUL) { const r = rank(c, id); if (r) mul(BOON_MUL[id][0], 1 + BOON_MUL[id][1] * r); }
    for (const id in BOON_ADD) { const r = rank(c, id); if (r) add(BOON_ADD[id][0], BOON_ADD[id][1] * r); }
    const t = num(c.title, 0);
    if (t >= 3) add('cap', 10);
    if (t >= 6) add('skillPoints', 1);
    return fx;
  }
  function fx() {
    const S = F.state(); if (!S || !S.x) return NONE;
    const c = S.x.career; if (!c) return NONE;
    if (cache.ref !== c) { let f = NONE; try { f = build(c); } catch (_) { f = NONE; } cache = { ref: c, fx: f }; }
    return cache.fx;
  }
  for (const k of ['power', 'defense', 'speed', 'hunt', 'xp', 'chestGold', 'price', 'work', 'siegeReward', 'buildCost', 'renown', 'horde', 'botIncome', 'botPower']) F.mod(k, () => fx().mul[k] || 1);
  for (const k of ['cap', 'wcap', 'fuseCap', 'fuseBonus', 'skillPoints']) F.bonus(k, () => fx().add[k] || 0);

  /* ---------- hooks ---------- */
  F.on('pick', type => {
    const S = F.state(), p = prof();
    const realm = Math.max(0, Math.min(p.realmMax, p.realm)), origin = originOk(p.origin) ? p.origin : 'pure';
    const c = S.x.career = Object.assign(DEF(), {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),   // not F.rand: keeps the game's random stream unchanged
      realm, origin, boons: Object.assign({}, p.boons), title: titleIdx(p.legacy)
    });
    // Starting gifts from boons and titles.
    const purse = rank(c, 'purse') * 150 + (c.title >= 2 ? 100 : 0);
    if (purse) S.gold += purse;
    if (rank(c, 'levy')) S.troops[type][0] += 5 * rank(c, 'levy');
    if (rank(c, 'crates')) for (const m of F.MATS) { S.mats[m][0] += 40 * rank(c, 'crates'); S.mats[m][1] += 5 * rank(c, 'crates'); }
    if (rank(c, 'squire') && F.addHero) F.addHero('pathfinder');
    if (rank(c, 'heirloom') && F.addRelic && S.heroes[0]) { const r = F.addRelic(null, rank(c, 'heirloom') - 1); S.heroes[0].relic = r.id; }
    if (c.title >= 9) S.renown += 5;
    if (realm === 4) for (const b of S.bots) { b.gold += 800; b.army[b.type][0] += 8; }
    if (realm || origin !== 'pure') F.log('The Arbiter files you under ' + REALMS[realm].name + (origin !== 'pure' ? ', origin ' + OBY[origin].name : '') + '.' + (REALMS[realm].mut ? ' Twist: ' + REALMS[realm].mut + '.' : ''), 'sys');
  });
  F.on('hordeSpawn', p => {
    const c = run(); if (!c || realmOf(c) !== 2 || !p) return;
    p.speed = (p.speed || 1.3) * 1.4;
    if (Array.isArray(p.traits)) p.traits.push('Forced march');
  });
  F.on('dawn', day => {
    const c = run(); if (!c || realmOf(c) !== 6 || !F.spawnHorde) return;
    if (day >= 6 && day % 3 === 0 && day <= F.LAST) F.spawnHorde({ mult: 0.6, name: 'The Restless Tide' });
  });
  F.on('siege', d => {
    const c = run(); if (!c || !d) return;
    if (!d.win) c.breaches = (c.breaches || 0) + 1;
    else if (d.party && d.party.boss) c.boss = (c.boss || 0) + 1;
  });
  F.on('end', () => { const c = run(); if (c && !c.judged) { judge(false); show(); } });
  F.on('load', S => {
    const c = run(); if (!c) return;
    if (S && S.ended && S.starter && !c.judged) judge(false);
    if (c.judged && !c.shown && c.result) show();
  });

  /* ---------- judgement ---------- */
  function maxTierNow(S) {
    let m = F.maxTier(S.troops);
    for (const q of S.parties) if (q.owner === 'p') m = Math.max(m, F.maxTier(q.army));
    return m;
  }
  function score(retired) {
    const S = F.state(), c = run(), st = F.standings();
    const place = Math.max(1, st.findIndex(r => r.who === 'p') + 1);
    const feats = Object.keys(S.feats || {}).length, rep = num(S.stats.repelled, 0), gS = num(S.stats.gradeS, 0), mt = maxTierNow(S);
    const items = [
      ['Placement', ORD[place - 1] + ' of ' + st.length, PLACE_PTS[place - 1] || 0],
      ['Renown', F.fmt(S.renown), Math.min(180, Math.round(4 * Math.sqrt(Math.max(0, S.renown))))],
      ['Hold', F.RANKS[S.b.hall], S.b.hall * 8],
      ['Lord level', 'level ' + S.lvl, S.lvl * 2],
      ['Feats', feats + ' earned', feats * 5],
      ['Sieges repelled', rep + (gS ? ', ' + gS + ' grade S' : ''), rep * 2 + gS],
      ['Strongest troop', mt >= 0 ? F.TIERS[mt] : 'none', (mt + 1) * 6]
    ];
    try { if (F.story && typeof F.story.act === 'function') { const a = num(F.story.act(), 0); if (a > 0) items.push(['Story', 'act ' + a, a * 8]); } } catch (_) { /* optional */ }
    if (c.boss > 0) items.push(['Bosses beaten', '' + c.boss, c.boss * 15]);
    let raw = items.reduce((a, it) => a + it[2], 0);
    if (retired) raw = Math.round(raw * RETIRE);
    const grade = GRADES.find(g => raw >= g[1])[0];
    const ri = realmOf(c), mult = REALMS[ri].mult;
    const total = Math.round(raw * mult);
    const tb = (c.title >= 4 ? 0.05 : 0) + (c.title >= 8 ? 0.1 : 0);
    const legacy = Math.max(1, Math.round(total / 8 * (1 + tb)));
    return { items, raw, grade, mult, total, tb, legacy, place, retired: !!retired, day: Math.min(S.day, F.LAST), realm: ri, origin: c.origin,
      hall: S.b.hall, maxTier: mt, breaches: c.breaches || 0, repelled: rep };
  }
  function judge(retired) {
    const S = F.state(), c = run();
    if (!S || !c || c.judged || !S.starter) return null;
    if (!c.id) c.id = 'old' + S.seed + '-' + Math.floor(S.clock);
    const p = prof(), r = score(retired);
    const dup = p.judged.includes(c.id);   // a reloaded save that was already judged: show it, pay nothing
    r.news = [];
    if (dup) { r.legacy = 0; r.news.push('This trial was already judged. The Arbiter does not pay twice.'); }
    else {
      const t0 = titleIdx(p.legacy), o0 = p.origins.slice();
      p.legacy += r.legacy; p.bank += r.legacy; p.stats.earned += r.legacy;
      const s = p.stats;
      s.trials++; if (r.place === 1 && !retired) s.wins++; if (r.place <= 3 && !retired) s.podiums++; if (retired) s.retired++;
      s.fused += num(S.stats.fused, 0); s.repelled += r.repelled; s.lairs += num(S.stats.lairs, 0); s.sacks += num(S.stats.sacks, 0);
      s.feats += Object.keys(S.feats || {}).length; s.bosses += c.boss || 0; s.days += r.day; s.renown += Math.round(S.renown); s.best = Math.max(s.best, r.total);
      if (!retired) p.used[c.origin] = 1;
      if (!retired && r.place <= 3 && r.realm === p.realmMax && p.realmMax < REALMS.length - 1) {
        p.realmMax++; r.news.push('New realm unlocked: ' + REALMS[p.realmMax].name + '.');
      }
      for (const a of ACHS) if (!p.ach[a.id]) {
        let ok = false; try { ok = a.ok(p, r); } catch (_) { ok = false; }
        if (ok) { p.ach[a.id] = r.day; p.legacy += a.lp; p.bank += a.lp; r.news.push('Achievement: ' + a.name + ' (+' + a.lp + ' Legacy)'); }
      }
      const t1 = titleIdx(p.legacy);
      if (t1 > t0) r.news.push('New title: ' + TITLES[t1].name + '. ' + TITLES[t1].perk);
      refreshUnlocks(p);
      for (const id of p.origins) if (!o0.includes(id)) r.news.push('New origin: ' + OBY[id].name + '.');
      p.records.unshift({ d: new Date().toISOString().slice(0, 10), realm: r.realm, origin: c.origin, place: r.place, grade: r.grade, score: r.total, lp: r.legacy, day: r.day, ret: r.retired });
      p.records = p.records.slice(0, 30);
      p.judged.push(c.id); p.judged = p.judged.slice(-60);
      saveProf();
    }
    r.title = TITLES[titleIdx(p.legacy)].name;
    c.judged = true; c.shown = false; c.result = r;
    F.log('The Arbiter judged your trial: grade ' + r.grade + ', ' + F.fmt(r.total) + ' points, +' + r.legacy + ' Legacy.', 'me');
    F.emit('career:judged', r);
    return r;
  }

  /* ---------- judgement screen ---------- */
  let poll = 0;
  function show() {
    if (!HAS_DOM || poll) return;
    poll = setInterval(() => {
      const m = document.getElementById('modal'), o = document.getElementById('overlay'), st = document.getElementById('start');
      if (!m || !o) { clearInterval(poll); poll = 0; return; }
      if (!m.hidden || !o.hidden || (st && !st.hidden)) return;   // wait for open dialogs and other overlays
      clearInterval(poll); poll = 0;
      const c = run(); if (!c || !c.result || c.shown) return;
      c.shown = true;
      F.ui.overlay(judgeHTML(c.result));
      F.ui.sfx(c.result.grade === 'D' ? 'lose' : 'win');
    }, 350);
  }
  function judgeHTML(r) {
    const esc = F.ui.esc, v = VERDICT[r.grade] || VERDICT.C;
    let img = '';
    try { if (F.portraitURL) { const u = F.portraitURL('arbiter', v[1], 160); if (u) img = '<img class="career-arb" src="' + u + '" alt="The Arbiter">'; } } catch (_) { img = ''; }
    let h = '<div class="career-judge gut"><div class="career-jhead">' + img + '<div class="grow"><p class="eyebrow">The Arbiter\'s judgement</p>' +
      '<p class="career-verdict">"' + esc((r.retired ? 'Quitting on day ' + r.day + '? Bold. Docked. ' : '') + v[0]) + '"</p></div>' +
      '<div class="career-grade g' + r.grade + '"><b>' + r.grade + '</b><span>grade</span></div></div>';
    h += '<div class="row"><span class="tag">' + esc(REALMS[r.realm].name) + '</span><span class="tag">' + esc((OBY[r.origin] || OBY.pure).name) + '</span><span class="tag">' + (r.retired ? 'retired, day ' + r.day : 'day ' + r.day) + '</span></div>';
    h += '<div class="panel"><table class="career-score"><tbody>';
    for (const it of r.items) h += '<tr><td>' + esc(it[0]) + '<span class="dim"> ' + esc(it[1]) + '</span></td><td class="n">' + F.fmt(it[2]) + '</td></tr>';
    if (r.retired) h += '<tr><td>Retired early</td><td class="n">x' + RETIRE + '</td></tr>';
    h += '<tr class="career-sum"><td>Trial score</td><td class="n">' + F.fmt(r.raw) + '</td></tr>';
    if (r.mult !== 1) h += '<tr><td>Realm reward</td><td class="n">x' + r.mult + '</td></tr>';
    h += '<tr class="career-sum"><td>Final score</td><td class="n">' + F.fmt(r.total) + '</td></tr></tbody></table>';
    h += '<div class="career-lp"><span>Legacy earned</span><b>+' + r.legacy + '</b></div>';
    if (r.tb) h += '<p class="dim">Includes +' + Math.round(r.tb * 100) + '% from your title.</p>';
    h += '</div>';
    if (r.news && r.news.length) h += '<div class="panel"><h3>Also</h3><ul class="loot">' + r.news.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>';
    h += '<p class="dim">You are now known as <b>' + esc(r.title) + '</b>. Spend Legacy in Lord, Career. Boons apply from your next trial.</p>';
    h += '<div class="col0"><button class="go wide career-big" data-act="career-next">Begin the next trial</button><button class="wide" data-act="career-stay">Stay a while <span class="dim">the trial goes on, but earns nothing more</span></button></div></div>';
    return h;
  }
  F.ui.act('career-next', () => { F.ui.overlayClose(); F.ui.newGame(); });
  F.ui.act('career-stay', () => { F.ui.overlayClose(); });
  F.ui.act('career-show', () => { const c = run(); if (c && c.result) F.ui.overlay(judgeHTML(c.result)); });

  /* ---------- actions ---------- */
  let retireArm = false;
  F.ui.act('career-retire', () => {
    const S = F.state(), c = run();
    if (!S.starter || c.judged) return 'This trial was already judged.';
    if (S.day < RETIRE_DAY) return 'The Arbiter hears retirements from day ' + RETIRE_DAY + '.';
    if (!retireArm) { retireArm = true; return; }
    retireArm = false;
    judge(true); show();
  });
  F.ui.act('career-buy', id => {
    const p = prof(), b = BBY[id]; if (!b) return 'Unknown boon.';
    const r = p.boons[id] || 0; if (r >= b.max) return 'Already at the top rank.';
    const cost = boonCost(b, r); if (p.bank < cost) return 'Not enough Legacy.';
    p.bank -= cost; p.boons[id] = r + 1; saveProf();
    F.ui.sfx('level'); F.ui.toast(b.name + ' rank ' + (r + 1) + '. Applies from your next trial.');
  });
  F.ui.act('career-realm', v => {
    const p = prof(), i = +v;
    if (!(i >= 0 && i <= p.realmMax)) return 'Finish top three in ' + REALMS[Math.max(0, i - 1)].name + ' to unlock this realm.';
    p.realm = i; saveProf();
  });
  F.ui.act('career-origin', id => {
    const p = prof(), o = OBY[id]; if (!o) return;
    if (!originOk(id)) return 'Locked. ' + unlockTxt(o);
    p.origin = id; saveProf();
  });

  /* ---------- UI ---------- */
  const LOCK = '<svg class="ic" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3h1.5v11h-13V10zm2.5 0h5V7a2.5 2.5 0 0 0-5 0z" fill="currentColor"/></svg>';
  function unlockTxt(o) { return 'Needs the title ' + TITLES[o.rank].name + (o.ach ? ' or the ' + ACHS.find(a => a.id === o.ach).name + ' achievement' : '') + '.'; }
  function realmLine(i) {
    const R = REALMS[i];
    if (!i) return '<b>' + R.name + '</b>. ' + R.mutTxt;
    return '<b>' + R.name + '</b>. Hordes +' + Math.round((R.horde - 1) * 100) + '%, rivals +' + Math.round((R.botPower - 1) * 100) + '% power and +' + Math.round((R.botIncome - 1) * 100) + '% income. <b>' + R.mut + ':</b> ' + R.mutTxt + ' Legacy x' + R.mult + '.';
  }
  const cheapest = () => { const p = prof(); let m = Infinity; for (const b of BOONS) { const r = p.boons[b.id] || 0; if (r < b.max) m = Math.min(m, boonCost(b, r)); } return m; };
  F.ui.startSection(() => {
    const p = prof(), t = titleIdx(p.legacy);
    let h = '<div class="panel career-start"><div class="row between"><span><span class="eyebrow">Career</span> <b class="career-title">' + TITLES[t].name + '</b></span><span class="tag' + (p.bank >= cheapest() ? ' ok' : '') + '">' + F.fmt(p.bank) + ' Legacy to spend</span></div>';
    if (!p.stats.trials) h += '<p class="dim">Finish a trial and the Arbiter pays you Legacy for permanent boons. Harsher realms pay more.</p>';
    h += '<div class="sub">Realm</div><div class="career-realms">';
    REALMS.forEach((R, i) => { const lk = i > p.realmMax; h += '<button class="chip' + (i === p.realm ? ' on' : '') + (lk ? ' career-lk' : '') + '" data-act="career-realm:' + i + '" aria-label="' + R.name + (lk ? ', locked' : '') + '">' + (lk ? LOCK : '') + F.ROM[i] + '</button>'; });
    h += '</div><p class="dim">' + realmLine(p.realm) + '</p>';
    h += '<div class="sub">Origin</div><div class="career-origins">';
    for (const o of ORIGINS) { const lk = !originOk(o.id); h += '<button class="chip' + (o.id === p.origin ? ' on' : '') + (lk ? ' career-lk' : '') + '" data-act="career-origin:' + o.id + '">' + (lk ? LOCK + ' ' : '') + o.name + '</button>'; }
    const so = OBY[p.origin] || OBY.pure;
    h += '</div><p class="dim"><b>' + so.name + ':</b> ' + so.desc + '</p></div>';
    return h;
  });

  function vCareer() {
    const S = F.state(), c = run(), p = prof(), esc = F.ui.esc;
    const t = titleIdx(p.legacy), nx = TITLES[t + 1];
    let h = '<div class="panel career-top"><div class="row between"><h2 class="career-title">' + TITLES[t].name + '</h2><span class="tag">title ' + (t + 1) + ' of ' + TITLES.length + '</span></div>';
    if (nx) h += '<div class="xpbar"><i style="width:' + Math.min(100, (p.legacy - TITLES[t].at) / (nx.at - TITLES[t].at) * 100).toFixed(1) + '%"></i></div><p class="dim">' + F.fmt(p.legacy) + ' / ' + F.fmt(nx.at) + ' lifetime Legacy. Next: <b>' + nx.name + '</b>, ' + nx.perk + '</p>';
    else h += '<p class="dim">' + F.fmt(p.legacy) + ' lifetime Legacy. There is no higher title. There is barely a higher chair.</p>';
    h += '<div class="career-lp"><span>Legacy to spend</span><b>' + F.fmt(p.bank) + '</b></div></div>';

    // This trial
    const R = REALMS[realmOf(c)], O = OBY[c.origin] || OBY.pure;
    h += '<div class="panel"><div class="row between"><h2>This trial</h2><span class="tag">' + (c.judged ? 'judged' : 'day ' + S.day + ' of ' + F.LAST) + '</span></div>';
    h += '<p>' + realmLine(realmOf(c)) + '</p><p><b>' + O.name + ':</b> <span class="dim">' + O.desc + '</span></p>';
    const nb = Object.keys(c.boons || {}).reduce((a, k) => a + rank(c, k), 0);
    h += '<p class="dim">' + (nb ? nb + ' boon rank' + (nb === 1 ? '' : 's') + ' and the perks of ' + TITLES[num(c.title, 0)].name + ' carried in.' : 'No boons carried in.') + ' Changes in the shop apply from your next trial.</p>';
    if (c.judged && c.result) h += '<div class="row between"><span>Grade <b>' + c.result.grade + '</b>, ' + F.fmt(c.result.total) + ' points, +' + c.result.legacy + ' Legacy</span><button class="sm" data-act="career-show">Review</button></div>';
    else if (S.starter) {
      const can = S.day >= RETIRE_DAY;
      h += '<div class="row between"><span class="dim grow">' + (can ? 'Retire now for a judgement at ' + Math.round(RETIRE * 100) + '% score. No realm unlocks.' : 'From day ' + RETIRE_DAY + ' you may retire early at reduced score.') + '</span><button class="sm' + (retireArm ? ' go' : '') + '" data-act="career-retire"' + F.ui.dis(!can) + '>' + (retireArm ? 'Tap again to retire' : 'Retire this trial') + '</button></div>';
    }
    h += '</div>';

    // Boon shop
    h += '<div class="panel"><div class="row between"><h2>Legacy boons</h2><span class="tag' + (p.bank >= cheapest() ? ' ok' : '') + '">' + F.fmt(p.bank) + ' Legacy</span></div><p class="dim">Permanent. Bought here, packed for your next trial.</p></div>';
    for (const G of GROUPS) {
      h += '<div class="panel skbr" style="--bc:' + G.col + '"><div class="row between"><h2>' + G.name + '</h2><span class="dim">' + G.blurb + '</span></div>';
      for (const b of BOONS.filter(x => x.g === G.id)) {
        const r = p.boons[b.id] || 0, max = r >= b.max, cost = max ? 0 : boonCost(b, r);
        const pips = '<span class="pips">' + Array.from({ length: b.max }, (_, k) => '<i class="' + (k < r ? 'on' : '') + '"></i>').join('') + '</span>';
        h += '<div class="sknode' + (r ? ' have' : '') + '"><div class="grow"><b>' + b.name + '</b> ' + pips + '<span class="dim">' + (r ? 'Now: ' + b.desc(r) + '. ' : '') + (max ? 'Top rank.' : 'Next: ' + b.desc(r + 1) + '.') + '</span></div>' +
          '<button class="sm career-buy' + (!max && p.bank >= cost ? ' go' : '') + '" data-act="career-buy:' + b.id + '"' + F.ui.dis(max || p.bank < cost) + ' aria-label="Buy ' + b.name + '">' + (max ? 'Max' : F.fmt(cost) + ' LP') + '</button></div>';
      }
      h += '</div>';
    }

    // Titles
    h += '<div class="panel"><h2>Titles</h2><div class="career-titles">';
    TITLES.forEach((T, i) => { h += '<div class="career-trow' + (i <= t ? ' done' : '') + (i === t ? ' cur' : '') + '"><b>' + T.name + '</b><span class="dim">' + F.fmt(T.at) + ' LP</span><span class="dim">' + T.perk + '</span></div>'; });
    h += '</div></div>';

    // Origins and realms overview
    h += '<div class="panel"><h2>Origins</h2><p class="dim">Pick one on the new-trial screen.</p><div class="feats">';
    for (const o of ORIGINS) { const ok = originOk(o.id); h += '<div class="feat' + (ok ? ' done' : '') + '"><b>' + (ok ? '' : LOCK + ' ') + o.name + '</b><span class="dim">' + (ok ? o.desc : unlockTxt(o)) + '</span></div>'; }
    h += '</div></div>';

    // Achievements
    const nA = ACHS.filter(a => p.ach[a.id]).length;
    h += '<div class="panel"><div class="row between"><h2>Career achievements</h2><span class="tag">' + nA + ' / ' + ACHS.length + '</span></div><div class="feats">';
    for (const a of ACHS) h += '<div class="feat' + (p.ach[a.id] ? ' done' : '') + '"><b>' + a.name + '</b><span class="dim">' + a.txt + ', +' + a.lp + ' LP</span></div>';
    h += '</div></div>';

    // Hall of records
    h += '<div class="panel"><h2>Hall of records</h2>';
    if (!p.records.length) h += '<p class="dim">Empty. The Arbiter keeps a very clean hall.</p>';
    else {
      h += '<div class="tablewrap"><table class="career-rec"><thead><tr><th>Realm</th><th>Place</th><th>Grade</th><th class="n">Score</th><th class="n">LP</th></tr></thead><tbody>';
      for (const r of p.records.slice(0, 12)) h += '<tr><td>' + esc((REALMS[r.realm] || REALMS[0]).name) + '<span class="dim"> ' + esc((OBY[r.origin] || OBY.pure).name) + '</span></td><td>' + (ORD[(r.place || 1) - 1] || r.place) + (r.ret ? ' <span class="dim">ret.</span>' : '') + '</td><td><b class="career-g g' + esc(r.grade) + '">' + esc(r.grade) + '</b></td><td class="n">' + F.fmt(r.score || 0) + '</td><td class="n">+' + (r.lp || 0) + '</td></tr>';
      h += '</tbody></table></div>';
    }
    h += '</div>';

    // Lifetime stats
    const s = p.stats;
    const rows = [['Trials judged', s.trials], ['Wins', s.wins], ['Top three', s.podiums], ['Retired early', s.retired], ['Best score', s.best], ['Days survived', s.days], ['Troops fused', s.fused], ['Sieges repelled', s.repelled], ['Lairs cleared', s.lairs], ['Holds sacked', s.sacks], ['Feats', s.feats], ['Renown won', s.renown], ['Legacy earned', s.earned], ['Hardest realm open', REALMS[p.realmMax].name]];
    h += '<div class="panel"><h2>Lifetime</h2><div class="career-stats">' + rows.map(x => '<div><span class="dim">' + x[0] + '</span><b>' + (typeof x[1] === 'number' ? F.fmt(x[1]) : esc(x[1])) + '</b></div>').join('') + '</div></div>';
    return h;
  }
  F.ui.sub('lord', 'career', 'Career', vCareer, { order: 20, badge: () => prof().bank >= cheapest() });

  /* ---------- public API ---------- */
  F.career = {
    realm: () => { const c = run(); return c ? realmOf(c) : 0; },
    origin: () => { const c = run(); return c && OBY[c.origin] ? c.origin : 'pure'; },
    has: id => { const c = run(); return c ? rank(c, id) : 0; },
    title: () => TITLES[titleIdx(prof().legacy)].name,
    profile: () => prof(),
    // extras for tools and other modules
    judge: retired => judge(!!retired),
    realmName: i => (REALMS[i === undefined ? F.career.realm() : i] || REALMS[0]).name,
    REALMS, ORIGINS, BOONS, TITLES, ACHS,
    _reset: data => { P = norm(data); return P; }
  };
})(FH);
