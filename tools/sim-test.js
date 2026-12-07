// Headless balance test: plays 30 days with a scripted player and prints a daily summary.
// Usage: node tools/sim-test.js [seed] [style]   style: greedy (default) | idle
const fs = require('fs'), path = require('path'), vm = require('vm');
// Loads every script index.html lists, except the ones that need a browser.
const DOM = ['art', 'portraits', 'battleview', 'ui', 'fx'];
const order = [...fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').matchAll(/<script src="js\/(\w+)\.js"/g)].map(m => m[1]).filter(f => !DOM.includes(f));
for (const f of order) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), { filename: f + '.js' });
const F = FH, seed = +(process.argv[2] || 12345), style = process.argv[3] || 'greedy';
const S = F.newGame(seed), W = F.world();
F.pick('heavy');
const events = [];
F.ev = (t, d) => { if (['siege', 'defend', 'report', 'grow', 'end'].includes(t)) events.push([S.day, t, d]); };
function ensure(m, g, n) { // make sure n units of grade g exist, buying grade I and fusing upward
  for (let k = g; k > 0 && S.mats[m][g] < n; k--) {}
  const needI = (n - S.mats[m][g]) * Math.pow(3, g);
  if (needI <= 0) return true;
  let have = 0; for (let i = 0; i < g; i++) have += S.mats[m][i] * Math.pow(3, i);
  if (have < needI) { const buy = Math.ceil(needI - have); if (S.gold < buy / 10) return false; F.buyMat(m, buy); }
  for (let i = 0; i < g; i++) F.fuseMat(m, i);
  return S.mats[m][g] >= n;
}
function play() {
  if (style === 'idle') { F.recruit(S.starter, 'max'); F.fuse(); return; }
  if (F.questDone()) F.claim();
  for (const id of ['drill', 'tax', 'march', 'counter', 'fortify', 'garrison', 'plunder', 'prospect', 'trade', 'builder', 'warlord', 'golden', 'surge', 'refine', 'crafts', 'deep', 'ascend']) while (F.canLearn(id)) F.learn(id);
  if (S.pending) F.choose(0);
  F.fuseRelics(); for (const h of S.heroes) if (!h.relic) { const r = S.relics.find(x => !S.heroes.some(o => o.relic === x.id)); if (r) F.equip(h.id, r.id); }
  const q = F.growReq();
  if (S.b.hall < 7 && S.stats.maxLair >= q.lair && S.renown >= q.renown && S.gold >= q.gold * 0.5) {
    for (const m of F.MATS) ensure(m, q.g, q.n);
    if (F.canGrow()) F.grow();
    if (S.gold < q.gold * 1.1) { sendParty(); return; }
  }
  for (const k of ['barracks', 'totem', 'walls', 'towers', 'forge', 'houses', 'tavern', 'training', 'market', 'alchemy', 'lookout']) {
    const c = F.bCost(k); if (S.b[k] >= c.max || c.gold > S.gold * 0.35) continue;
    if (ensure(c.mat, c.g, c.n) && F.canBuild(k)) F.build(k);
  }
  F.fuse(); F.recruit(S.starter, Math.floor(S.gold * 0.8 / 2)); F.fuse();
  if (S.b.forge) { F.recruitWorkers(Math.floor(S.gold * 0.1 / 5)); F.fuseWorkers(); F.fuseGoods('blade'); F.fuseGoods('potion'); if (F.goodsValue('blade') > 50) F.sell('blade'); if (F.goodsValue('potion') > 50) F.sell('potion'); }
  if (S.heroes.length < F.heroSlots() && S.gold > F.hireCost() * 2) F.hire();
  sendParty();
}
function sendParty() {
  const hero = S.heroes.find(h => !h.busy); if (!hero) return;
  let best = null, bs = -1;
  for (const e of W.ents) {
    if (e.id === 'h0' || !F.seen(e.x, e.y)) continue;
    const st = S.ent[e.id];
    if (e.kind === 'lair' && st.cd > 0) continue;
    if (e.kind === 'node' && st.owner === 'p') continue;
    if (e.kind === 'hold' && (S.day <= F.PROTECT || F.bot(e.owner).shield > 0)) continue;
    const pr = F.predict(e.id, 0.5, hero.id);
    if (pr.ratio < 1.4) continue;
    const val = e.kind === 'lair' ? F.LAIRPOW[e.tier] : e.kind === 'node' ? F.NODEPOW[e.tier] * 3 : 3000;
    const sc = val / (10 + pr.eta);
    if (sc > bs) { bs = sc; best = e; }
  }
  if (best) F.send(best.id, hero.id, 0.5);
}
let acc = 0;
const dt = 0.25;
let lastDay = 1;
while (S.day <= 30) {
  F.tick(dt); acc += dt;
  if (acc >= 1) { acc = 0; play(); }
  if (S.day !== lastDay) {
    lastDay = S.day;
    const st = F.standings();
    const ev = events.filter(e => e[0] === S.day - 1 || e[0] === S.day).map(e => e[1] === 'siege' ? 'siege:' + (e[2].win ? e[2].grade : 'LOST') + '(' + e[2].dr.toFixed(2) + ')' : e[1] === 'defend' ? 'defend:' + (e[2].win ? 'held' : 'LOST') : e[1] === 'report' ? (e[2].win ? 'W' : 'L') : e[1]).join(' ');
    events.length = 0;
    console.log('d' + (S.day - 1), 'gold', F.fmt(S.gold), 'pow', F.fmt(F.power()), 'hall', S.b.hall, 'ren', S.renown, 'lvl', S.lvl, 'maxT', F.maxTier(S.troops), 'horde', F.fmt(F.siegeStr(S.day)), '|', st.map(r => (r.who === 'p' ? 'P' : r.name.split(' ')[1][0]) + r.rank + '/' + r.renown + '/' + F.fmt(r.power)).join(' '), '|', ev);
  }
}
