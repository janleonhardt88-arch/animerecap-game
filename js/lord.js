'use strict';
/* Fusehold lord systems: skill tree, relics, feats, pacts and daily events. No DOM. Loaded after sim.js. */
(function (F) {
  const st = () => F.state();
  const R = Math.random;

  /* ---------- skill tree ---------- */
  // Each branch has five skills. A skill unlocks once the branch has NEED[i] points spent in it.
  F.SKNEED = [0, 1, 2, 4, 6];
  F.SKILLS = {
    war: { name: 'War', col: '#e8605f', nodes: [
      { id: 'drill', name: 'Drill', max: 3, desc: '+6% troop power per rank' },
      { id: 'march', name: 'Forced march', max: 2, desc: '+15% party speed per rank' },
      { id: 'counter', name: 'Read the field', max: 2, desc: '+15% counter bonus per rank when you attack' },
      { id: 'plunder', name: 'Plunder', max: 3, desc: '+20% gold from chests and sacks per rank' },
      { id: 'warlord', name: 'Warlord', max: 1, desc: '+30% power against rival holds, heroes gain 50% more XP' }
    ] },
    fusion: { name: 'Fusion', col: '#f2c14e', nodes: [
      { id: 'surge', name: 'Fusion surge', max: 3, desc: 'Each troop fusion has a 8% chance per rank to make one extra unit' },
      { id: 'refine', name: 'Refinement', max: 2, desc: 'Material fusion yields 20% more per rank' },
      { id: 'crafts', name: 'Master crafts', max: 3, desc: '+20% Forge and Alchemist output per rank' },
      { id: 'deep', name: 'Deep fusion', max: 1, desc: 'Fuse troops one tier beyond your hold limit' },
      { id: 'ascend', name: 'Ascension', max: 1, desc: '+15% power for all troops, at home and in the field' }
    ] },
    economy: { name: 'Economy', col: '#5fbf6a', nodes: [
      { id: 'tax', name: 'Hunting rights', max: 3, desc: '+20% hunting gold per rank' },
      { id: 'prospect', name: 'Prospector', max: 3, desc: '+30% resource site yield per rank' },
      { id: 'trade', name: 'Silver tongue', max: 3, desc: '+8% sale prices and 10% cheaper materials per rank' },
      { id: 'builder', name: 'Master builder', max: 3, desc: 'Buildings cost 10% less gold per rank' },
      { id: 'golden', name: 'Golden age', max: 1, desc: 'Earn half a gold per second times your hold rank squared' }
    ] },
    defense: { name: 'Defense', col: '#8cc8ff', nodes: [
      { id: 'fortify', name: 'Fortify', max: 3, desc: '+10% hold defense per rank' },
      { id: 'garrison', name: 'Garrison', max: 3, desc: '+20 barracks space per rank' },
      { id: 'watch', name: 'Watchfires', max: 2, desc: '+2 sight radius per rank' },
      { id: 'siegecraft', name: 'Siegecraft', max: 3, desc: '+30% rewards from repelled sieges per rank' },
      { id: 'bastion', name: 'Bastion', max: 1, desc: 'Breaches cost half as much, every repelled siege gives +1 renown' }
    ] }
  };
  F.SKBR = Object.keys(F.SKILLS);
  F.sk = id => { const S = st(); return (S && S.sk && S.sk[id]) || 0; };
  F.spSpent = () => { const S = st(); let n = 0; for (const k in S.sk) n += S.sk[k]; return n; };
  F.spBranch = br => F.SKILLS[br].nodes.reduce((a, n) => a + F.sk(n.id), 0);
  F.spTotal = () => { const S = st(); return S.lvl + S.bonusSp + S.b.academy + Math.round(F.sum('skillPoints')); };
  F.spFree = () => F.spTotal() - F.spSpent();
  function skNode(id) { for (const br of F.SKBR) { const i = F.SKILLS[br].nodes.findIndex(n => n.id === id); if (i >= 0) return { br, i, n: F.SKILLS[br].nodes[i] }; } return null; }
  F.skOpen = id => { const f = skNode(id); return !!f && F.spBranch(f.br) >= F.SKNEED[f.i]; };
  F.canLearn = id => { const f = skNode(id); return !!f && F.spFree() > 0 && F.skOpen(id) && F.sk(id) < f.n.max; };
  F.learn = function (id) {
    const S = st(), f = skNode(id); if (!f) return 'Unknown skill.';
    if (F.spFree() <= 0) return 'No skill points left. Level up your lord, earn feats or build an Academy.';
    if (!F.skOpen(id)) return 'Spend ' + F.SKNEED[f.i] + ' points in ' + F.SKILLS[f.br].name + ' first.';
    if (F.sk(id) >= f.n.max) return 'Already at the top rank.';
    S.sk[id] = F.sk(id) + 1;
    if (id === 'watch') F.revealHome();
    F.fire('toast', f.n.name + ' rank ' + S.sk[id]);
    return null;
  };
  F.respecCost = () => Math.round(60 * Math.pow(st().lvl, 2));
  F.respec = function () {
    const S = st(), c = F.respecCost();
    if (!F.spSpent()) return 'Nothing to reset.';
    if (S.gold < c) return 'Not enough gold.';
    S.gold -= c; S.sk = {}; return null;
  };

  /* ---------- relics ---------- */
  F.RELICS = {
    blade: { name: 'War blade', desc: t => '+' + 8 * (t + 1) + '% party power' },
    boots: { name: 'Wind boots', desc: t => '+' + 12 * (t + 1) + '% march speed' },
    banner: { name: 'Gilded banner', desc: t => '+' + 15 * (t + 1) + '% chest gold' },
    charm: { name: 'Sage charm', desc: t => '+' + 25 * (t + 1) + '% hero XP' }
  };
  F.RKINDS = Object.keys(F.RELICS);
  F.relicName = r => F.TIERS[r.tier] + ' ' + F.RELICS[r.kind].name;
  F.relicOf = h => h && h.relic ? st().relics.find(r => r.id === h.relic) || null : null;
  F.relicVal = (h, kind) => { const r = F.relicOf(h); return r && r.kind === kind ? r.tier + 1 : 0; };
  F.addRelic = function (kind, tier) {
    const S = st(), r = { id: S.nextId++, kind: kind || F.RKINDS[Math.floor(R() * 4)], tier: Math.min(4, tier || 0) };
    S.relics.push(r); S.stats.relicMax = Math.max(S.stats.relicMax || 0, r.tier); return r;
  };
  const equipped = id => st().heroes.some(h => h.relic === id);
  F.canFuseRelics = () => { const S = st(), seen = {}; for (const r of S.relics) { if (equipped(r.id) || r.tier >= 4) continue; const k = r.kind + r.tier; if (seen[k]) return true; seen[k] = 1; } return false; };
  // Two loose relics of the same kind and tier fuse into one of the next tier.
  F.fuseRelics = function () {
    const S = st(); let made = 0, again = true;
    while (again) {
      again = false;
      for (const kind of F.RKINDS) for (let t = 0; t < 4; t++) {
        const loose = S.relics.filter(r => r.kind === kind && r.tier === t && !equipped(r.id));
        while (loose.length >= 2) {
          const a = loose.pop(), b = loose.pop();
          S.relics = S.relics.filter(r => r !== a && r !== b);
          F.addRelic(kind, t + 1); made++; again = true;
        }
      }
    }
    return made;
  };
  F.equip = function (heroId, relicId) {
    const S = st(), h = S.heroes.find(x => x.id === heroId); if (!h) return 'No such hero.';
    if (relicId && !S.relics.some(r => r.id === relicId)) return 'No such relic.';
    for (const o of S.heroes) if (relicId && o.relic === relicId) o.relic = null;
    h.relic = relicId || null; return null;
  };

  /* ---------- feats: one-time goals that each give a skill point ---------- */
  F.FEATS = [
    { id: 'hunter', name: 'Monster hunter', txt: 'Clear 10 lairs', ok: S => S.stats.lairs >= 10 },
    { id: 'slayer', name: 'Giant slayer', txt: 'Clear a tier 4 lair', ok: S => S.stats.maxLair >= 3 },
    { id: 'baron', name: 'Land baron', txt: 'Hold 4 resource sites at once', ok: S => F.world().nodes.filter(e => S.ent[e.id].owner === 'p').length >= 4 },
    { id: 'fuser', name: 'Fusion adept', txt: 'Fuse 500 troops in total', ok: S => S.stats.fused >= 500 },
    { id: 'wall', name: 'Unbreakable', txt: 'Repel 3 sieges with grade S', ok: S => (S.stats.gradeS || 0) >= 3 },
    { id: 'survivor', name: 'Survivor', txt: 'Repel 12 sieges', ok: S => (S.stats.repelled || 0) >= 12 },
    { id: 'conqueror', name: 'Conqueror', txt: 'Sack 3 rival holds', ok: S => (S.stats.sacks || 0) >= 3 },
    { id: 'tycoon', name: 'Tycoon', txt: 'Sell goods worth 50K gold', ok: S => S.stats.sold >= 50000 },
    { id: 'smith', name: 'Relic smith', txt: 'Fuse a relic up to Superior', ok: S => (S.stats.relicMax || 0) >= 3 },
    { id: 'diplomat', name: 'Diplomat', txt: 'Sign 2 pacts', ok: S => (S.stats.pacts || 0) >= 2 },
    { id: 'legend', name: 'Living legend', txt: 'Own a Legendary troop', ok: S => F.maxTier(S.troops) >= 5 },
    { id: 'sage', name: 'Sage lord', txt: 'Reach lord level 12', ok: S => S.lvl >= 12 }
  ];
  function checkFeats() {
    const S = st();
    for (const f of F.FEATS) if (!S.feats[f.id] && f.ok(S)) {
      S.feats[f.id] = S.day; S.bonusSp++; F.gainRenown(2);
      F.log('Feat earned: ' + f.name + '. +1 skill point, +2 renown.', 'me');
      F.fire('feat', f);
    }
  }

  /* ---------- pacts ---------- */
  F.PACTDAYS = 5;
  F.pactLeft = id => { const S = st(), u = S.pacts[id]; return u && u > S.clock ? u - S.clock : 0; };
  F.hasPact = id => F.pactLeft(id) > 0;
  F.pactCost = b => Math.round(150 + F.RANKG[Math.min(6, b.rank)] * 0.3);
  // Will this lord sign? Peaceful lords sign readily, raiders only with a much stronger neighbour.
  F.pactWill = function (b) {
    const need = { merchant: 0, turtle: 0, rusher: 0.6, opportunist: 0.9, raider: 1.6 }[b.pers];
    return (b.grudge || 0) <= 0 && F.power() >= F.bPow(b) * need;
  };
  F.pact = function (id) {
    const S = st(), b = F.bot(id); if (!b) return 'No such lord.';
    if (F.hasPact(id)) return 'You already have a pact.';
    if (!F.pactWill(b)) return F.bn(b) + ' refuses. Grow stronger first.';
    const c = F.pactCost(b); if (S.gold < c) return 'Not enough gold.';
    S.gold -= c; b.gold += c; S.pacts[id] = S.clock + F.PACTDAYS * F.DAY; S.stats.pacts = (S.stats.pacts || 0) + 1;
    F.log('You signed a ' + F.PACTDAYS + '-day pact with ' + F.bn(b) + '.', 'me');
    return null;
  };

  /* ---------- daily events ---------- */
  const dayGold = () => Math.max(120, F.huntRate() * 60 * (1 + 0.2 * F.sk('tax')));
  const EVENTS = [
    { id: 'merchant', when: S => S.day >= 2, make(S) {
      const t = Math.min(F.fuseCap(), Math.max(1, S.b.hall - 1)), k = 3 + Math.floor(R() * 4), price = Math.round(F.DIRECT[t] * k * 0.6);
      return { title: 'A wandering summoner', text: 'A hooded summoner offers ' + k + ' ' + F.TIERS[t] + ' ' + F.SPECIES[S.starter].name + ' for ' + F.fmt(price) + ' gold.',
        choices: [{ label: 'Buy them', cost: price, run() { S.gold -= price; S.troops[S.starter][t] += k; return k + ' ' + F.TIERS[t] + ' troops join you.'; } }, { label: 'Send them away', run: () => 'The summoner shrugs and leaves.' }] };
    } },
    { id: 'refugees', when: S => S.day >= 2, make(S) {
      const n = 6 + Math.floor(R() * 10) + 4 * S.b.hall;
      return { title: 'Refugees at the gate', text: n + ' villagers fled a burned farm. They ask for shelter.',
        choices: [{ label: 'Make them workers', run() { const k = Math.max(0, Math.min(n, F.wcap() - F.workCount())); S.workers[0] += k; return k ? k + ' peasants join your workforce.' : 'Your cottages are full. They camp outside and move on.'; } },
          { label: 'Arm them', run() { const k = Math.max(0, Math.min(n, F.cap() - F.troopsTotal())); S.troops[S.starter][0] += k; return k ? k + ' recruits join your garrison.' : 'Your barracks are full.'; } }] };
    } },
    { id: 'shrine', when: S => S.day >= 3, make(S) {
      const g = Math.round(dayGold() * 0.8);
      return { title: 'A forgotten shrine', text: 'Scouts found a moss-covered shrine humming with old fusion magic.',
        choices: [{ label: 'Meditate (60%: +1 skill point)', run() { if (R() < 0.6) { S.bonusSp++; return 'Insight floods you. +1 skill point.'; } return 'The hum fades. Nothing happens.'; } },
          { label: 'Strip its gold (+' + F.fmt(g) + ')', run() { S.gold += g; return '+' + F.fmt(g) + ' gold.'; } }] };
    } },
    { id: 'envoy', when: S => S.day > F.PROTECT, make(S) {
      const b = S.bots[Math.floor(R() * S.bots.length)], g = Math.round(dayGold() * 0.6);
      return { title: 'An envoy from ' + F.bn(b), text: b.name + ' demands ' + F.fmt(g) + ' gold as tribute. Pay, and they sign a pact for ' + F.PACTDAYS + ' days.',
        choices: [{ label: 'Pay tribute', cost: g, run() { S.gold -= g; b.gold += g; S.pacts[b.id] = S.clock + F.PACTDAYS * F.DAY; S.stats.pacts = (S.stats.pacts || 0) + 1; return 'Pact signed with ' + F.bn(b) + '.'; } },
          { label: 'Refuse', run() { b.grudge = F.DAY * 2; return F.bn(b) + ' swears revenge. Expect an attack.'; } }] };
    } },
    { id: 'storm', when: S => S.day >= 4, make(S) {
      const g = Math.round(dayGold() * 0.35);
      return { title: 'A storm rolls in', text: 'A gale threatens your stockpiles of grade I materials.',
        choices: [{ label: 'Pay workers to cover them', cost: g, run() { S.gold -= g; return 'The stockpiles stay dry.'; } },
          { label: 'Let it blow', run() { for (const m of F.MATS) S.mats[m][0] = Math.floor(S.mats[m][0] * 0.7); return 'You lost 30% of your grade I materials.'; } }] };
    } },
    { id: 'festival', when: S => S.day >= 5, make(S) {
      const g = Math.round(dayGold() * 1.2), ren = 2 + S.b.hall;
      return { title: 'Harvest festival', text: 'Your people want a feast. Lords across the island would hear of it.',
        choices: [{ label: 'Host it (+' + ren + ' renown)', cost: g, run() { S.gold -= g; F.gainRenown(ren); return '+' + ren + ' renown.'; } },
          { label: 'Not this year', run: () => 'The people grumble, then go back to work.' }] };
    } },
    { id: 'meteor', when: S => S.day >= 3, make(S) {
      const gr = Math.min(4, Math.max(0, S.b.hall - 1)), n = 10 + Math.floor(R() * 15);
      return { title: 'A falling star', text: 'A meteor struck the hills near Fusehold. It glows with ore.',
        choices: [{ label: 'Mine it', run() { S.mats.iron[gr] += n; return '+' + n + ' Iron ' + F.ROM[gr] + '.'; } },
          { label: 'Forge a relic from it', run() { const r = F.addRelic(null, Math.max(0, S.b.hall - 3)); return 'You forged a ' + F.relicName(r) + '.'; } }] };
    } },
    { id: 'trainer', when: S => S.day >= 3, make(S) {
      const g = Math.round(dayGold() * 0.7), h = S.heroes[Math.floor(R() * S.heroes.length)];
      return { title: 'A retired champion', text: 'An old champion offers to train ' + h.name + ' for ' + F.fmt(g) + ' gold.',
        choices: [{ label: 'Train ' + h.name + ' (+2 levels)', cost: g, run() { S.gold -= g; h.lvl += 2; return h.name + ' is now level ' + h.lvl + '.'; } },
          { label: 'Decline', run: () => 'The champion wanders off toward a rival hold.' }] };
    } }
  ];
  F.choose = function (i) {
    const S = st(), e = S.pending; if (!e) return null;
    const c = e.choices[i]; if (!c) return null;
    if (c.cost && S.gold < c.cost) return { err: 'Not enough gold.' };
    S.pending = null;
    const msg = c.run();
    F.log(e.title + ': ' + msg, 'me');
    return { msg };
  };
  function rollEvent() {
    const S = st();
    const pool = EVENTS.filter(e => e.when(S) && e.id !== S.lastEv);
    if (!pool.length) return;
    const e = pool[Math.floor(R() * pool.length)];
    S.lastEv = e.id;
    S.pending = e.make(S);
    F.fire('event', S.pending);
  }

  /* ---------- hooks called from sim.js ---------- */
  F.lordTick = function (dt) {
    const S = st();
    if (F.sk('golden')) S.gold += 0.5 * S.b.hall * S.b.hall * dt;
    for (const b of S.bots) if (b.grudge > 0) b.grudge -= dt;
    S.featT = (S.featT || 0) - dt;
    if (S.featT <= 0) { S.featT = 1; checkFeats(); }
    if (!S.evDay || S.evDay < S.day) {
      if (S.t >= 30) { S.evDay = S.day; if (S.day >= 2 && !S.pending && R() < 0.75) rollEvent(); }
    }
  };
  F.lordDawn = function () {
    const S = st();
    if (S.b.shrine) { F.gainRenown(S.b.shrine); F.log('Your shrine draws pilgrims. +' + S.b.shrine + ' renown.', 'me'); }
  };
  // Upgrades a save from v3 (before the lord update).
  F.upgradeSave = function (S) {
    S.sk = S.sk || {}; S.bonusSp = S.bonusSp || 0; S.relics = S.relics || []; S.pacts = S.pacts || {}; S.feats = S.feats || {};
    S.b.academy = S.b.academy || 0; S.b.shrine = S.b.shrine || 0;
    for (const h of S.heroes) if (h.relic === undefined) h.relic = null;
    S.pending = null; S.v = 4;
  };
})(FH);
