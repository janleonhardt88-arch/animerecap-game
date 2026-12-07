'use strict';
/* Fusehold module: arcana. The shared item bag (F.inv), lord cultivation (Body and Spirit), spells,
   manuals and fragments, hero skill books, summon cards and the Tidebreaker set. No DOM at load time. */
(function (F) {
  const ST = () => F.state();
  const A = () => { const S = F.state(); return S && S.x ? S.x.arcana : null; };
  const R = () => F.rand();
  const esc = s => F.ui.esc(s);
  const fresh = () => ({ v: 1, bag: {}, ess: 0, essTot: 0, body: 0, spirit: 0, mana: 0, med: false, arts: {}, focus: null, cd: {}, fx: {}, lost: null, hs: {}, auras: {}, got: {}, casts: 0 });
  function norm(a) {
    const d = fresh();
    for (const k in d) if (a[k] === undefined || (a[k] === null && d[k] !== null && typeof d[k] === 'object')) a[k] = d[k];
    for (const k of ['bag', 'arts', 'cd', 'fx', 'hs', 'auras', 'got']) if (typeof a[k] !== 'object' || Array.isArray(a[k])) a[k] = {};
    for (const k of ['ess', 'essTot', 'body', 'spirit', 'mana', 'casts']) if (!isFinite(a[k])) a[k] = 0;
    return a;
  }
  F.ext('arcana', fresh);
  F.on('newgame', () => { const S = ST(); S.x.arcana = norm(S.x.arcana || fresh()); });
  F.on('load', () => { const S = ST(); S.x.arcana = norm(S.x.arcana || fresh()); });

  /* ---------- the bag: F.inv ---------- */
  const DEFS = {};
  const TVAL = [15, 60, 250, 1000, 4000, 15000, 60000];
  const KORD = { fragment: 0, book: 1, card: 2, set: 3, pill: 4 };
  const pretty = id => String(id).replace(/^[a-z]+:/i, '').replace(/[_:.-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) || 'Odd trinket';
  const clampT = t => Math.max(0, Math.min(6, Math.round(+t || 0)));
  function idef(id) { return DEFS[id] || { name: pretty(id), desc: '', tier: 0, kind: 'misc', unknown: true }; }
  F.inv = {
    ids: () => Object.keys(DEFS),
    def(id, d) { if (!id) return null; const o = Object.assign({ name: pretty(id), desc: '', tier: 0, kind: 'misc' }, DEFS[id] || {}, d || {}); o.tier = clampT(o.tier); DEFS[id] = o; return o; },
    info: id => idef(id),
    add(id, n) {
      const a = A(); if (!a || !id) return 0;
      n = n === undefined ? 1 : Math.floor(+n) || 0;
      if (n > 0) { a.bag[id] = (a.bag[id] || 0) + n; F.emit('inv:add', { id, n }); }
      return a.bag[id] || 0;
    },
    count(id) { const a = A(); return (a && a.bag[id]) || 0; },
    take(id, n) {
      const a = A(); n = n === undefined ? 1 : Math.floor(+n) || 0;
      if (!a || n < 0 || (a.bag[id] || 0) < n) return false;
      a.bag[id] -= n; if (a.bag[id] <= 0) delete a.bag[id];
      return true;
    },
    name: id => idef(id).name,
    all() {
      const a = A(); if (!a) return [];
      return Object.keys(a.bag).filter(id => a.bag[id] > 0).map(id => ({ id, n: a.bag[id], def: idef(id) }))
        .sort((x, y) => ((KORD[x.def.kind] ?? 9) - (KORD[y.def.kind] ?? 9)) || (y.def.tier - x.def.tier) || (x.def.name < y.def.name ? -1 : 1));
    },
    value(id) { const d = idef(id); return d.value != null ? +d.value || 0 : TVAL[d.tier] || 10; }
  };

  /* ---------- manuals and fragments ---------- */
  const MAN = {
    hide: { name: 'Boar-Hide Patience', path: 'body', eff: l => '+' + 5 * l + '% hold defense', lore: 'Stand in the rain until the rain gives up.' },
    pushup: { name: 'The Thousand Grudging Push-ups', path: 'body', eff: l => '+' + 4 * l + '% troop power', lore: 'Page one: do a push-up. Page two: see page one.' },
    marrow: { name: 'Riverstone Marrow Canon', path: 'body', eff: l => '+' + 10 * l + '% Essence gain', unl: 'Mend', lore: 'Soak your bones in cold rivers. Complain less.' },
    lantern: { name: 'Lantern-Skull Sutra', path: 'spirit', eff: l => '+' + 10 * l + '% spell power, +' + 10 * l + ' max mana', lore: 'Light a lamp behind your eyes. Do not blink.' },
    breath: { name: 'Ledger of Borrowed Breath', path: 'spirit', eff: l => '+' + 20 * l + '% mana regeneration', unl: 'Windstep', lore: 'Inhale on credit. Exhale with interest.' },
    echo: { name: 'The Ninefold Echo', path: 'spirit', eff: l => '-' + 10 * l + '% spell cooldowns', unl: 'Overfuse', lore: 'Say it once. The world says it eight more times.' }
  };
  const MKEYS = Object.keys(MAN);
  const artTxt = m => MAN[m].eff(1) + ' per reading, up to 3' + (MAN[m].unl ? '; the first unlocks ' + MAN[m].unl : '');
  const THICK = ['Scrap', 'Chapter', 'Volume', 'Complete'];
  const fragId = (m, k) => 'frag:' + m + ':' + k;
  MKEYS.forEach(m => THICK.forEach((t, k) => F.inv.def(fragId(m, k), {
    name: k === 3 ? MAN[m].name : t + ' of ' + MAN[m].name, tier: k + 1, kind: 'fragment', value: [40, 120, 400, 1500][k],
    desc: k === 3 ? 'Read it: ' + artTxt(m) + '.' : 'Two ' + t.toLowerCase() + 's of the same manual fuse into a ' + THICK[k + 1].toLowerCase() + '.'
  })));
  const art = m => { const a = A(); return (a && a.arts[m]) || 0; };
  const pathArts = p => MKEYS.filter(m => MAN[m].path === p).reduce((s, m) => s + art(m), 0);
  const manProgress = m => F.inv.count(fragId(m, 0)) + 2 * F.inv.count(fragId(m, 1)) + 4 * F.inv.count(fragId(m, 2)) + 8 * F.inv.count(fragId(m, 3));
  function canFuseFrags() { return MKEYS.some(m => [0, 1, 2].some(k => F.inv.count(fragId(m, k)) >= 2)); }
  function fuseFrags() {
    let made = 0;
    for (const m of MKEYS) for (let k = 0; k < 3; k++) {
      const n = Math.floor(F.inv.count(fragId(m, k)) / 2);
      if (n) { F.inv.take(fragId(m, k), n * 2); F.inv.add(fragId(m, k + 1), n); made += n; }
    }
    if (made) F.emit('arcana:fuse', made);
    return made;
  }
  const canRead = m => F.inv.count(fragId(m, 3)) > 0 && art(m) < 3;
  function readManual(m) {
    const a = A(); if (!a || !MAN[m]) return 'No such manual.';
    if (art(m) >= 3) return 'You have read it three times. It has nothing left to say. Sell it.';
    if (!F.inv.take(fragId(m, 3), 1)) return 'You need the complete manual first.';
    a.arts[m] = art(m) + 1;
    F.log('You read ' + MAN[m].name + ' (rank ' + a.arts[m] + '): ' + MAN[m].eff(a.arts[m]) + '.', 'me');
    F.emit('arcana:read', { id: m, lvl: a.arts[m] });
    return null;
  }

  /* ---------- cultivation ---------- */
  const STAGES = ['Rabbit-bait', 'Kindling', 'Ember', 'Flame', 'Blaze', 'Furnace', 'Wildfire', 'Starfire', 'Sunheart'];
  const QUIP = ['', 'A rabbit could still take you, but it would have to try.', 'You can open stuck jars now. The court applauds.', 'Small dogs no longer follow you home.',
    'You sneezed and a door opened. On its own. Probably.', 'Your aura is visible. Mostly as a faint smell of toast.', 'Birds land on you out of respect, not pity.',
    'Rival lords mention you in their prayers. Not kindly.', 'The rabbit has formally apologised.'];
  const ECOST = [20, 45, 90, 180, 330, 600, 1000, 1700];
  const PATHS = { body: { name: 'Body', col: '#e8605f' }, spirit: { name: 'Spirit', col: '#8cc8ff' } };
  const stage = p => { const a = A(); return a ? Math.max(0, Math.min(8, a[p] | 0)) : 0; };
  const harmony = () => Math.min(stage('body'), stage('spirit'));
  const essMul = () => (1 + 0.04 * harmony()) * (1 + 0.1 * art('marrow'));
  function gate(p, to) {   // breakthrough requirement for reaching stage `to`
    if (to === 5) return { need: 1, label: 'one ' + PATHS[p].name + ' manual reading' };
    if (to === 8) return { need: 2, label: 'two ' + PATHS[p].name + ' manual readings' };
    return null;
  }
  function breakInfo(p) {
    const s = stage(p); if (s >= 8) return { max: true };
    const g = gate(p, s + 1), gOk = !g || pathArts(p) >= g.need, pill = !gOk && F.inv.count('pill:heart') > 0;
    const cost = ECOST[s], a = A();
    return { cost, g, gOk, pill, ok: !!a && a.ess >= cost && (gOk || pill) };
  }
  function breakthrough(p) {
    const a = A(); if (!a || !PATHS[p]) return 'Unknown path.';
    const b = breakInfo(p); if (b.max) return 'You are already at the peak. Show-off.';
    if (a.ess < b.cost) return 'Not enough Essence. Fight, meditate, or both.';
    if (!b.gOk) { if (!b.pill) return 'This breakthrough needs ' + b.g.label + ', or a Heartfire Pill.'; F.inv.take('pill:heart', 1); }
    a.ess -= b.cost; a[p] = stage(p) + 1;
    if (p === 'spirit') a.mana = Math.min(manaMax(), a.mana + 20);
    F.log(PATHS[p].name + ' breakthrough: ' + STAGES[a[p]] + '. ' + QUIP[a[p]], 'me');
    F.ui.toast(PATHS[p].name + ' reached ' + STAGES[a[p]]); F.ui.sfx('level');
    F.emit('arcana:breakthrough', { path: p, stage: a[p] });
    return null;
  }
  const MED = 0.09;
  const medRate = () => { const S = ST(); return MED * (1 + S.day / 4) * essMul(); };
  function gainEss(n) { const a = A(); if (!a || !(n > 0)) return 0; n *= essMul(); a.ess += n; a.essTot += n; return n; }
  const battleEss = pw => 0.38 * Math.pow(Math.max(0, pw), 0.37);

  /* ---------- spells ---------- */
  const manaMax = () => 30 + 12 * stage('spirit') + 10 * art('lantern');
  const manaRegen = () => { const a = A(); return (0.25 + 0.06 * stage('spirit')) * (1 + 0.2 * art('breath')) * (a && a.med ? 2 : 1); };
  const spellPow = () => 1 + 0.06 * stage('spirit') + 0.1 * art('lantern');
  const cdMul = () => 1 - 0.1 * art('echo');
  const rallyM = () => 1 + 0.4 * spellPow();
  const warM = () => 1 + 0.3 * spellPow();
  const WINDM = 1.6;
  const smiteF = boss => Math.min(0.5, 0.18 * spellPow()) * (boss ? 0.5 : 1);
  const mendF = () => Math.min(0.6, 0.3 * spellPow());
  const overB = () => Math.min(0.8, 0.4 * spellPow());
  const pct = m => Math.round(m * 100) + '%';
  const SPELLS = [
    { id: 'rally', name: 'Rally', cost: 30, cd: 120, col: '#f2c14e', need: { spirit: 1 }, desc: () => 'Hold defense +' + pct(rallyM() - 1) + ' for 30s. Cast it when a horde is close.' },
    { id: 'warcry', name: 'Warcry', ab: 'Cry', cost: 25, cd: 90, col: '#e8605f', need: { spirit: 2 }, desc: () => 'The next party you send fights +' + pct(warM() - 1) + '. Spent in its first real battle.' },
    { id: 'wind', name: 'Windstep', ab: 'Wind', cost: 20, cd: 100, col: '#5fbf6a', need: { spirit: 3, art: 'breath' }, desc: () => 'Your parties in the field march 60% faster for 20s.' },
    { id: 'smite', name: 'Smite', cost: 45, cd: 150, col: '#ad74ec', need: { spirit: 4 }, desc: () => 'Strike the nearest horde marching on Fusehold: it loses ' + pct(smiteF(false)) + ' of its troops (half on bosses).' },
    { id: 'midas', name: 'Midas', cost: 35, cd: 180, col: '#f4d04f', need: { spirit: 5 }, desc: () => 'Double hunting gold for 30s.' },
    { id: 'mend', name: 'Mend', cost: 40, cd: 150, col: '#62c370', need: { spirit: 6, art: 'marrow' }, desc: () => 'Bring back ' + pct(mendF()) + ' of the troops lost in your last battle.' },
    { id: 'over', name: 'Overfuse', ab: 'Fuse', cost: 40, cd: 200, col: '#f39043', need: { spirit: 7, art: 'echo' }, desc: () => 'Your next troop fusion has a +' + pct(overB()) + ' chance of an extra unit per fusion.' }
  ];
  const SP = {}; for (const s of SPELLS) SP[s.id] = s;
  const known = s => stage('spirit') >= s.need.spirit || (s.need.art && art(s.need.art) > 0);
  const cdLeft = id => { const a = A(), S = ST(); return a && a.cd[id] ? Math.max(0, a.cd[id] - S.clock) : 0; };
  const fxLeft = k => { const a = A(), S = ST(), f = a && a.fx[k]; return f && f.end ? Math.max(0, f.end - S.clock) : 0; };
  const hordes = () => ST().parties.filter(p => p.owner === 'm' && p.mode === 'go' && p.target === 'h0');
  function cast(id) {
    const a = A(), S = ST(), s = SP[id];
    if (!a || !S || !S.starter) return 'Not now.';
    if (!s) return 'No such spell.';
    if (!known(s)) return s.name + ' is not unlocked yet.';
    if (cdLeft(id) > 0) return s.name + ' is recharging: ' + F.ui.secs(cdLeft(id)) + '.';
    if (a.mana < s.cost) return 'Not enough mana. You need ' + s.cost + '.';
    const fx = a.fx; let msg = '';
    if (id === 'rally') { fx.rally = { end: S.clock + 30, m: rallyM() }; msg = 'Rally! Fusehold stands ' + pct(fx.rally.m - 1) + ' firmer for 30s.'; }
    else if (id === 'warcry') {
      if (fx.warcry) return 'Your last Warcry is still ringing.';
      fx.warcry = { m: warM(), after: S.nextId, pid: null }; msg = 'Warcry! The next party you send fights ' + pct(fx.warcry.m - 1) + ' harder.';
    } else if (id === 'wind') {
      const mine = S.parties.filter(p => p.owner === 'p');
      if (!mine.length) return 'No party in the field to hurry along.';
      if (fx.wind) restoreWind();
      fx.wind = { end: S.clock + 20, list: mine.map(p => { p.speed *= WINDM; return [p.id, WINDM]; }) };
      msg = 'Windstep! ' + mine.length + ' part' + (mine.length > 1 ? 'ies' : 'y') + ' break into a jog.';
    } else if (id === 'smite') {
      const H = hordes(); if (!H.length) return 'No horde is marching on Fusehold.';
      const p = H.reduce((b, q) => (F.eta(q) < F.eta(b) ? q : b), H[0]);
      const before = F.count(p.army), pw0 = F.pow(p.army);
      F.loss(p.army, smiteF(p.boss), R);
      msg = 'Smite! The horde lost ' + F.fmt(before - F.count(p.army)) + ' troops (' + Math.round((1 - F.pow(p.army) / Math.max(1, pw0)) * 100) + '% of its strength).';
    } else if (id === 'midas') { fx.midas = { end: S.clock + 30 }; msg = 'Midas! Hunting gold doubles for 30s.'; }
    else if (id === 'mend') {
      const L = a.lost; if (!L || !L.army) return 'Nobody to mend. Lose some troops first (please do not).';
      const f = mendF(); let n = 0;
      for (const t of F.TYPES) for (let i = 0; i < 7; i++) { const k = Math.floor(((L.army[t] || [])[i] || 0) * f + R()); if (k > 0) { F.addTroops(t, i, k); n += k; } }
      a.lost = null; msg = 'Mend! ' + F.fmt(n) + ' fallen troops get up, embarrassed.';
    } else if (id === 'over') {
      if (fx.over) return 'Overfuse is already primed.';
      fx.over = { b: overB() }; msg = 'Overfuse primed. Your next troop fusion runs hot.';
    }
    a.mana -= s.cost; a.cd[id] = S.clock + s.cd * cdMul(); a.casts++;
    F.log(msg, 'me'); F.ui.toast(msg); F.ui.sfx('event');
    F.emit('arcana:cast', { id });
    return null;
  }
  function restoreWind() {
    const a = A(), S = ST(), w = a.fx.wind; if (!w) return;
    for (const [id, m] of w.list || []) { const p = S.parties.find(q => q.id === id); if (p && m > 0) p.speed /= m; }
    a.fx.wind = null;
  }

  /* ---------- hero skills (skill books) ---------- */
  const SKL = {
    giant: { name: 'Giant Slayer', desc: '+25% power against lairs' },
    breaker: { name: 'Siegebreaker', desc: '+30% power against rival holds' },
    claimer: { name: 'Claim Jumper', desc: '+30% power against resource sites' },
    duelist: { name: 'Duelist', desc: '+12% party power everywhere' },
    guardian: { name: 'Guardian', desc: '+8% hold defense while at home' },
    looter: { name: 'Looter', desc: '+50% gold from lair chests' },
    ghost: { name: 'Ghost March', desc: 'Parties march 40% faster' },
    scholar: { name: 'Scholar', desc: '+50% Essence and better finds from their battles' }
  };
  const SKEYS = Object.keys(SKL);
  SKEYS.forEach(k => F.inv.def('book:' + k, { name: 'Skill book: ' + SKL[k].name, tier: 3, kind: 'book', value: 900, desc: 'Teaches one hero: ' + SKL[k].desc + '. A hero holds 2 skills.' }));
  const skillsOf = h => { const a = A(), L = h && a && a.hs[h.id]; return Array.isArray(L) ? L.filter(k => SKL[k]) : []; };
  const hasSkill = (h, k) => skillsOf(h).includes(k);
  function teach(k, heroId) {
    const a = A(), S = ST(), h = S.heroes.find(x => x.id === heroId);
    if (!SKL[k]) return 'No such skill.';
    if (!h) return 'No such hero.';
    if (hasSkill(h, k)) return h.name + ' already knows ' + SKL[k].name + '.';
    if (!F.inv.take('book:' + k, 1)) return 'You have no such book.';
    const L = (a.hs[h.id] = skillsOf(h).slice());
    let forgot = '';
    if (L.length >= 2) forgot = SKL[L.shift()].name;
    L.push(k);
    F.log(h.name + ' learned ' + SKL[k].name + (forgot ? ' and promptly forgot ' + forgot : '') + '.', 'me');
    return null;
  }

  /* ---------- summon cards ---------- */
  const CARDS = {
    gravel: { name: 'Ommu the Gravelord', type: 'heavy', aura: '+5% hold defense', lore: 'A giant who makes the ground heavier out of spite. Near him, rabbits weigh a ton. You have never felt safer.' },
    roc: { name: 'Kirrae, the Storm Roc', type: 'flyer', aura: '+8% march speed', lore: 'Her wingbeat is a weather report. The forecast: your enemies, flattened.' },
    bone: { name: 'Hollowmere, the Bone Colossus', type: 'archer', aura: '+4% troop power', lore: 'A walking ossuary with archers nesting in its ribs. Rent is cheap. Morale is oddly high.' },
    fox: { name: 'The Lantern Foxes of Saint Vell', type: 'swift', aura: '+10% hunting gold', lore: 'A hundred foxes carrying tiny lanterns. Nobody knows who Saint Vell was. The foxes are not telling.' },
    choir: { name: 'The Choir of Rust', type: null, aura: '+5% fusion bonus chance', lore: 'Iron soldiers that hum in four-part harmony. When they fuse, they hit the high note.' }
  };
  const CKEYS = Object.keys(CARDS);
  CKEYS.forEach(k => F.inv.def('card:' + k, { name: 'Summon card: ' + CARDS[k].name, tier: 5, kind: 'card', value: 12000, desc: 'Summons a unique legion and grants a lasting aura: ' + CARDS[k].aura + '.' }));
  const aura = k => { const a = A(); return !!(a && a.auras[k]); };
  function summon(k) {
    const a = A(), S = ST(), c = CARDS[k]; if (!c) return 'No such card.';
    if (!S.starter) return 'Not now.';
    if (!F.inv.take('card:' + k, 1)) return 'You do not have that card.';
    const raw = F.power() / Math.max(0.01, F.pMult()), P = 250 + raw * 0.15, types = c.type ? [c.type] : F.TYPES, each = P / types.length;
    const parts = [];
    for (const t of types) {
      let ti = 0; for (let i = 6; i >= 0; i--) if (each / F.TPOW[i] >= 5) { ti = i; break; }
      const n = Math.max(1, Math.round(each / F.TPOW[ti]));
      F.addTroops(t, ti, n); parts.push(n + ' ' + F.TIERS[ti] + ' ' + F.SPECIES[t].name);
    }
    const fresh1 = !a.auras[k]; a.auras[k] = 1;
    F.log('You summoned ' + c.name + ': ' + parts.join(', ') + '.', 'me');
    F.emit('arcana:summon', { id: k });
    F.ui.sfx('win');
    F.ui.modal('<p class="eyebrow">Summon card</p><h2 class="win">' + esc(c.name) + '</h2><p>' + esc(c.lore) + '</p><ul class="loot"><li>' + parts.map(esc).join('</li><li>') + '</li><li>' + (fresh1 ? 'Aura for the rest of the trial: ' + c.aura : 'Aura already active') + '</li></ul>');
    return null;
  }

  /* ---------- the Tidebreaker set ---------- */
  const PIECES = { helm: 'Tidebreaker Helm', mantle: 'Tidebreaker Mantle', gauntlets: 'Tidebreaker Gauntlets', sigil: 'Tidebreaker Anchor-Sigil' };
  const PKEYS = Object.keys(PIECES);
  PKEYS.forEach(k => F.inv.def('set:tide:' + k, { name: PIECES[k], tier: 4, kind: 'set', value: 3000, desc: 'Tidebreaker regalia. 2 pieces: +8% hold defense, +10% siege rewards. 4 pieces: +6% troop power, hordes 6% weaker. Spare copies sell.' }));
  const setCount = () => PKEYS.filter(k => F.inv.count('set:tide:' + k) > 0).length;

  /* ---------- pills ---------- */
  F.inv.def('pill:heart', { name: 'Heartfire Pill', tier: 4, kind: 'pill', value: 2500, desc: 'Forces one gated breakthrough. Used automatically when a gate blocks you.' });
  F.inv.def('pill:ess', { name: 'Essence Pill', tier: 2, kind: 'pill', value: 300, desc: 'Swallow for a burst of Essence. Tastes of pennies.',
    use() { const S = ST(), n = gainEss(30 * (1 + S.day / 4)); return '+' + F.fmt(n) + ' Essence.'; } });
  F.inv.def('pill:mana', { name: 'Mana Draught', tier: 1, kind: 'pill', value: 80, desc: 'Refills your mana. Fizzy.',
    use() { const a = A(); a.mana = manaMax(); return 'Mana full.'; } });
  function useItem(id) {
    const d = idef(id); if (typeof d.use !== 'function') return 'You cannot use that here.';
    if (!F.inv.take(id, 1)) return 'You have none left.';
    let msg = ''; try { msg = d.use() || ''; } catch (e) { F.inv.add(id, 1); return 'That did nothing. Refunded.'; }
    if (msg) F.ui.toast(d.name + ': ' + msg);
    return null;
  }

  /* ---------- drops ---------- */
  const TARGET = { frag: 22, book: 4, card: 1.5, set: 3.5, pill: 3 };   // rough yield by day 30
  function pace(cat) {
    const a = A(), S = ST(), exp = TARGET[cat] * Math.min(1.2, Math.max(0.05, (S.day - 0.5) / 30)), gap = exp - (a.got[cat] || 0);
    return gap > 1 ? Math.min(1.8, 1 + gap * 0.3) : gap < -0.5 ? Math.max(0.05, 1 + gap * 0.5) : 1;
  }
  const pickR = L => L[Math.floor(R() * L.length)];
  function pickManual() {
    const a = A(), open = MKEYS.filter(m => art(m) < 3), L = open.length ? open : MKEYS;
    if (R() < 0.55) {
      if (a.focus && L.includes(a.focus)) return a.focus;
      let best = null, bp = -1; for (const m of L) { const p = manProgress(m) + R() * 0.5; if (p > bp) { bp = p; best = m; } }
      return best;
    }
    return pickR(L);
  }
  function give(kind, tier, out) {
    const a = A(); if (!a) return '';
    let id = null;
    if (kind === 'frag') {
      const k = tier >= 5 && R() < 0.15 ? 2 : tier >= 3 && R() < 0.3 ? 1 : 0;
      id = fragId(pickManual(), k); a.got.frag = (a.got.frag || 0) + (1 << k);
    } else if (kind === 'book') {
      const learned = {}; for (const h in a.hs) if (Array.isArray(a.hs[h])) for (const k of a.hs[h]) learned[k] = 1;
      const fresh2 = SKEYS.filter(k => !learned[k] && !F.inv.count('book:' + k));
      id = 'book:' + (fresh2.length && R() < 0.7 ? pickR(fresh2) : pickR(SKEYS)); a.got.book = (a.got.book || 0) + 1;
    } else if (kind === 'card') {
      const fresh3 = CKEYS.filter(k => !a.auras[k] && !F.inv.count('card:' + k));
      id = 'card:' + pickR(fresh3.length ? fresh3 : CKEYS); a.got.card = (a.got.card || 0) + 1;
    } else if (kind === 'set') {
      const miss = PKEYS.filter(k => !F.inv.count('set:tide:' + k));
      id = 'set:tide:' + (miss.length && R() < 0.6 ? pickR(miss) : pickR(PKEYS)); a.got.set = (a.got.set || 0) + 1;
    } else if (kind === 'pill') {
      const r = R(); id = r < 0.4 ? 'pill:heart' : r < 0.8 ? 'pill:ess' : 'pill:mana'; a.got.pill = (a.got.pill || 0) + 1;
    }
    if (!id) return '';
    F.inv.add(id, 1);
    const line = ({ frag: 'Fragment: ', book: '', card: '', set: 'Set piece: ', pill: '' }[kind]) + idef(id).name;
    if (out) out.push(line);
    F.emit('arcana:drop', { id, kind });
    return line;
  }
  const roll = (p, cat) => R() < p * pace(cat);
  function lairDrops(t, hero, first, out) {
    const sch = hasSkill(hero, 'scholar') ? 1.5 : 1;
    if (roll((0.1 + 0.05 * t) * sch, 'frag') || (first && t >= 1 && R() < 0.5)) give('frag', t, out);
    if (roll((0.02 + 0.012 * t) * sch, 'book')) give('book', t, out);
    if (t >= 2 && roll(0.006 * t * sch, 'card')) give('card', t, out);
    if (t >= 3 && roll(0.035 * (t - 2), 'set')) give('set', t, out);
    if (t >= 2 && roll(0.025 * sch, 'pill')) give('pill', t, out);
  }
  function siegeDrops(grade, out) {
    const S = ST(), t = Math.min(5, Math.floor(S.day / 6));
    const P = { S: [0.4, 0.1, 0.03, 0.15, 0.08], A: [0.25, 0.06, 0.01, 0.05, 0.04], B: [0.1, 0.02, 0, 0, 0.02], C: [0.05, 0, 0, 0, 0] }[grade] || [0, 0, 0, 0, 0];
    if (roll(P[0], 'frag')) give('frag', t, out);
    if (roll(P[1], 'book')) give('book', t, out);
    if (roll(P[2], 'card')) give('card', t, out);
    if (S.day >= 8 && roll(P[3], 'set')) give('set', t, out);
    if (roll(P[4], 'pill')) give('pill', t, out);
  }

  /* ---------- hooks ---------- */
  let pend = null, inLair = false, inSiege = false;
  function lostSince(before, now) {
    const L = F.army(); let n = 0;
    for (const t of F.TYPES) for (let i = 0; i < 7; i++) { const k = Math.max(0, before[t][i] - now[t][i]); L[t][i] = k; n += k; }
    return n ? { army: L, n } : null;
  }
  F.on('battleCalc', c => {
    const a = A(), S = ST(); if (!a || !c) return;
    if (c.side === 'attack') {
      const h = c.hero;
      if (h) {
        if (hasSkill(h, 'giant') && c.kind === 'lair') c.am *= 1.25;
        if (hasSkill(h, 'breaker') && c.kind === 'hold') c.am *= 1.3;
        if (hasSkill(h, 'claimer') && c.kind === 'node') c.am *= 1.3;
        if (hasSkill(h, 'duelist')) c.am *= 1.12;
      }
      const w = a.fx.warcry;
      if (w) {
        if (c.preview) { if (!w.pid) c.am *= w.m; }
        else if (c.party && c.party.id != null && c.party.id === w.pid) { c.am *= w.m; a.fx.warcry = null; }
      }
      if (!c.preview && c.party && c.party.owner === 'p' && c.party.army) { pend = { p: c.party, before: F.cloneArmy(c.party.army) }; inLair = c.kind === 'lair'; }
    } else if (!c.preview && (c.side === 'siege' || c.side === 'defend')) {
      pend = { home: true, before: F.cloneArmy(S.troops) }; inSiege = c.side === 'siege';
    }
  });
  F.on('report', d => {
    const a = A(); inLair = false; if (!a || !d) return;
    let sch = 1;
    if (pend && pend.p) { const L = lostSince(pend.before, pend.p.army); if (L) a.lost = L; sch = hasSkill(F.heroOf(pend.p), 'scholar') ? 1.5 : 1; }
    pend = null;
    const ep = d.snap && d.snap.def ? F.pow(d.snap.def) : 0;
    gainEss(battleEss(ep) * (d.win ? 1 : 0.35) * sch);
  });
  F.on('siege', d => {
    const a = A(), S = ST(); inSiege = false; if (!a || !d) return;
    if (pend && pend.home) { const L = lostSince(pend.before, S.troops); if (L) a.lost = L; }
    pend = null;
    const E = (d.party && d.party.E) || 0;
    gainEss(0.3 * Math.pow(E, 0.37) * (d.win ? { S: 1.6, A: 1.3, B: 1.1, C: 1 }[d.grade] || 1 : 0.3));
  });
  F.on('defend', d => {
    const a = A(), S = ST(); if (!a || !d) return;
    if (pend && pend.home) { const L = lostSince(pend.before, S.troops); if (L) a.lost = L; }
    pend = null;
    if (d.win && d.snap && d.snap.att) gainEss(battleEss(F.pow(d.snap.att)) * 0.8);
  });
  F.on('lairCleared', d => {
    inLair = false; const a = A(); if (!a || !d || !d.e) return;
    const out = d.loot || [];
    if (d.hero && hasSkill(d.hero, 'looter')) { const g = Math.round(F.LAIRPOW[d.e.tier] * 0.21 * (0.8 + 0.4 * R()) * F.mul('chestGold')); ST().gold += g; out.push('Looter: +' + F.fmt(g) + ' gold'); }
    lairDrops(d.e.tier, d.hero, d.first, out);
  });
  F.on('siegeWon', d => { inSiege = false; if (!A() || !d) return; siegeDrops(d.grade, d.loot || []); });
  F.on('chest', d => {
    if (inLair || inSiege || !A() || !d) return;   // lair and siege chests roll in their own hooks
    const t = d.tier || 0;
    if (roll(0.35, 'frag')) give('frag', t, d.out);
    if (roll(0.15, 'book')) give('book', t, d.out);
  });
  F.on('fuse', d => { const a = A(); if (a && a.fx.over && d && d.used > 0) { a.fx.over = null; F.log('Overfuse burned out. Worth it.', 'me'); } });
  F.on('tick', dt => {
    const a = A(), S = ST(); if (!a || !S) return;
    a.mana = Math.min(manaMax(), (a.mana || 0) + manaRegen() * dt);
    if (a.med) gainEss(MED * (1 + S.day / 4) * dt);
    const fx = a.fx;
    if (fx.wind && !(S.clock < fx.wind.end)) restoreWind();
    if (fx.rally && !(S.clock < fx.rally.end)) fx.rally = null;
    if (fx.midas && !(S.clock < fx.midas.end)) fx.midas = null;
    for (const p of S.parties) {
      if (p.owner !== 'p' || p.arcG) continue;
      p.arcG = 1;
      if (hasSkill(F.heroOf(p), 'ghost')) p.speed *= 1.4;
      if (fx.warcry && !fx.warcry.pid && p.mode === 'go' && p.id >= fx.warcry.after) fx.warcry.pid = p.id;
    }
    if (fx.warcry && fx.warcry.pid && !S.parties.some(p => p.id === fx.warcry.pid)) { fx.warcry.pid = null; fx.warcry.after = S.nextId; }
  });

  /* ---------- modifiers ---------- */
  F.mod('power', () => {
    const a = A(); if (!a) return 1;
    return (1 + 0.025 * stage('body') + 0.015 * harmony()) * (1 + 0.04 * art('pushup')) * (aura('bone') ? 1.04 : 1) * (setCount() >= 4 ? 1.06 : 1);
  });
  F.mod('defense', () => {
    const a = A(), S = ST(); if (!a || !S) return 1;
    let g = 0; for (const h of S.heroes) if (!h.busy && hasSkill(h, 'guardian')) g++;
    return (1 + 0.025 * stage('body') + 0.015 * harmony()) * (1 + 0.05 * art('hide')) * (1 + 0.08 * g) * (aura('gravel') ? 1.05 : 1) *
      (setCount() >= 2 ? 1.08 : 1) * (a.fx.rally && S.clock < a.fx.rally.end ? a.fx.rally.m : 1);
  });
  F.mod('hunt', () => {
    const a = A(), S = ST(); if (!a || !S) return 1;
    return (a.med ? 0.6 : 1) * (a.fx.midas && S.clock < a.fx.midas.end ? 2 : 1) * (aura('fox') ? 1.1 : 1);
  });
  F.mod('speed', () => (aura('roc') ? 1.08 : 1));
  F.mod('siegeReward', () => (A() && setCount() >= 2 ? 1.1 : 1));
  F.mod('horde', () => (A() && setCount() >= 4 ? 0.94 : 1));
  F.bonus('fuseBonus', () => { const a = A(); if (!a) return 0; return (a.fx.over ? a.fx.over.b || 0 : 0) + (aura('choir') ? 0.05 : 0); });

  /* ---------- public API ---------- */
  F.arcana = {
    mana: () => { const a = A(); return a ? Math.floor(a.mana) : 0; },
    manaMax,
    cast,
    stage: p => stage(p === 'spirit' ? 'spirit' : 'body'),
    essence: () => { const a = A(); return a ? a.ess : 0; },
    gainEssence: n => gainEss(+n || 0),
    grant: (kind, tier) => give(kind, tier || 0, null),   // kind: frag | book | card | set | pill. Returns the loot line.
    skills: h => skillsOf(h).slice(),
    spells: SPELLS,
    STAGES
  };

  /* ---------- UI ---------- */
  const anyKnown = () => SPELLS.some(known);
  const short = s => (s >= 60 ? Math.floor(s / 60) + 'm' + String(Math.floor(s % 60)).padStart(2, '0') : Math.ceil(s) + 's');
  F.ui.strip(() => {
    const a = A(), S = ST(); if (!a || !S || !S.starter || !anyKnown()) return '';
    let h = '<div class="arc-bar"><span class="arc-mana" aria-label="Mana"><b>' + Math.floor(a.mana) + '</b><i style="width:' + Math.min(100, a.mana / manaMax() * 100).toFixed(0) + '%"></i></span>';
    for (const s of SPELLS) {
      if (!known(s)) continue;
      const cd = cdLeft(s.id), live = (s.id === 'rally' && fxLeft('rally')) || (s.id === 'midas' && fxLeft('midas')) || (s.id === 'wind' && fxLeft('wind')) || 0,
        armed = (s.id === 'warcry' && a.fx.warcry) || (s.id === 'over' && a.fx.over), off = cd > 0 || a.mana < s.cost;
      const sub = live ? short(live) : armed ? 'ready' : cd > 0 ? short(cd) : s.cost;
      h += '<button class="arc-sp' + (live || armed ? ' on' : '') + (off ? ' off' : '') + '" style="--sc:' + s.col + '" data-act="arc-cast:' + s.id + '" aria-label="Cast ' + s.name + '"><b>' + (s.ab || s.name) + '</b><i>' + sub + '</i></button>';
    }
    return h + '</div>';
  });
  const badge = () => { const a = A(); return !!a && (breakInfo('body').ok || breakInfo('spirit').ok || canFuseFrags() || MKEYS.some(canRead)); };
  function pipBar(n, max, cls) { let h = '<span class="arc-pips ' + (cls || '') + '">'; for (let i = 0; i < max; i++) h += '<i class="' + (i < n ? 'on' : '') + '"></i>'; return h + '</span>'; }
  function trackHTML(p) {
    const s = stage(p), b = breakInfo(p), P = PATHS[p];
    const eff = p === 'body' ? '+' + (2.5 * s).toFixed(1).replace('.0', '') + '% troop power and hold defense' : manaMax() + ' mana, ' + manaRegen().toFixed(2) + '/s, spells x' + spellPow().toFixed(2);
    let h = '<div class="arc-track" style="--pc:' + P.col + '"><div class="row between"><h3>' + P.name + ' <span class="arc-st">' + STAGES[s] + '</span></h3><span class="dim">stage ' + s + ' of 8</span></div>' + pipBar(s, 8, 'big') + '<p class="dim">' + eff + '</p>';
    if (b.max) h += '<p class="dim">Peak reached. The sun asks you for tips.</p>';
    else {
      if (b.g) h += '<div class="row">' + F.ui.chip(b.gOk, 'needs ' + b.g.label) + (b.gOk ? '' : b.pill ? '<span class="tag warn">or a Heartfire Pill (you have one)</span>' : '<span class="dim">or a Heartfire Pill</span>') + '</div>';
      h += '<div class="row between"><span class="dim grow">Next: <b>' + STAGES[s + 1] + '</b></span>' +
        '<button class="sm' + (b.ok ? ' go' : '') + '" data-act="arc-break:' + p + '"' + F.ui.dis(!b.ok) + '>Break through · ' + F.fmt(b.cost) + '</button></div>';
    }
    return h + '</div>';
  }
  function vArcana() {
    const a = A(), S = ST(); if (!a || !S) return '';
    const hm = harmony();
    let h = '<div class="panel arc-cult"><div class="row between"><h2>Cultivation</h2><span class="tag ok">' + F.fmt(a.ess) + ' Essence</span></div>' +
      '<p class="dim">Personally, you are weak. A rabbit could take you. Cultivate Body and Spirit with Essence from battles, sieges and meditation. Even growth pays: Harmony rises with your weaker path.</p>' +
      trackHTML('body') + trackHTML('spirit') +
      '<div class="arc-harm row between"><span><b>Harmony ' + hm + '</b> <span class="dim">+' + (1.5 * hm).toFixed(1).replace('.0', '') + '% power and defense, +' + 4 * hm + '% Essence</span></span>' + pipBar(hm, 8, 'gold') + '</div>' +
      '<div class="row between"><span class="dim grow"><b class="' + (a.med ? 'arc-on' : '') + '">Meditate ' + (a.med ? 'on' : 'off') + '</b>: +' + medRate().toFixed(2) + ' Essence/s and double mana regen, but hunting gold -40%.</span><button class="sm' + (a.med ? ' go' : '') + '" data-act="arc-med">' + (a.med ? 'Stop' : 'Meditate') + '</button></div></div>';
    // spells
    h += '<div class="panel"><div class="row between"><h2>Spells</h2><span class="tag">' + Math.floor(a.mana) + ' / ' + manaMax() + ' mana</span></div><div class="arc-manabar"><i style="width:' + Math.min(100, a.mana / manaMax() * 100).toFixed(1) + '%"></i></div>';
    const act = [];
    if (fxLeft('rally')) act.push('Rally ' + F.ui.secs(fxLeft('rally')));
    if (fxLeft('midas')) act.push('Midas ' + F.ui.secs(fxLeft('midas')));
    if (fxLeft('wind')) act.push('Windstep ' + F.ui.secs(fxLeft('wind')));
    if (a.fx.warcry) act.push(a.fx.warcry.pid ? 'Warcry riding with a party' : 'Warcry waiting for a party');
    if (a.fx.over) act.push('Overfuse primed');
    if (act.length) h += '<p class="arc-act">Active: ' + act.join(' · ') + '</p>';
    for (const s of SPELLS) {
      const k = known(s), cd = cdLeft(s.id);
      const lock = 'Unlocks at Spirit ' + STAGES[s.need.spirit] + (s.need.art ? ' or by reading ' + MAN[s.need.art].name : '');
      h += '<div class="arc-spell' + (k ? '' : ' locked') + '" style="--sc:' + s.col + '"><div class="grow"><b>' + s.name + '</b> <span class="dim">' + s.cost + ' mana · ' + F.ui.secs(s.cd * cdMul()) + ' cooldown</span><span class="dim">' + (k ? s.desc() : lock) + '</span></div>' +
        (k ? '<button class="sm' + (!cd && a.mana >= s.cost ? ' go' : '') + '" data-act="arc-cast:' + s.id + '"' + F.ui.dis(cd > 0 || a.mana < s.cost) + '>' + (cd > 0 ? F.ui.secs(cd) : 'Cast') + '</button>' : '') + '</div>';
    }
    if (a.lost && known(SP.mend)) h += '<p class="dim">Mend can bring back troops from your last battle (' + F.fmt(a.lost.n) + ' lost).</p>';
    h += '</div>';
    // manuals
    h += '<div class="panel"><div class="row between"><h2>Manuals</h2><span class="tag">' + MKEYS.reduce((s2, m) => s2 + art(m), 0) + ' readings</span></div>' +
      '<p class="dim">Manuals drop in pieces from lairs and sieges. Two of the same thickness fuse into the next: Scrap, Chapter, Volume, Complete. Read a complete manual to learn its art for this trial. Set a focus and finds lean toward it.</p>' +
      '<button class="fuse" data-act="arc-ffuse"' + F.ui.dis(!canFuseFrags()) + '>Fuse fragments</button>';
    for (const m of MKEYS) {
      const M = MAN[m], l = art(m), P = PATHS[M.path], foc = a.focus === m, prog = manProgress(m);
      const head = '<div class="row between"><h3>' + esc(M.name) + '</h3><span class="tag" style="color:' + P.col + ';border-color:' + P.col + '">' + P.name + (l ? ' ' + pipBar(l, 3, '') : '') + '</span></div>';
      const focusBtn = '<button class="sm' + (foc ? ' go' : '') + '" data-act="arc-focus:' + m + '">' + (foc ? 'Focused' : 'Focus') + '</button>';
      if (!prog && !l) { h += '<div class="arc-man" style="--pc:' + P.col + '">' + head + '<div class="row between"><span class="dim grow">' + artTxt(m) + '. No pages yet.</span>' + focusBtn + '</div></div>'; continue; }
      h += '<div class="arc-man" style="--pc:' + P.col + '">' + head + '<p class="dim">' + esc(M.lore) + ' ' + artTxt(m) + '.' + (l ? ' Read ' + l + ' of 3 times.' : '') + '</p>' +
        F.ui.tiers([0, 1, 2, 3].map(k => F.inv.count(fragId(m, k))), THICK, 4) +
        '<div class="row">' + focusBtn.replace('class="sm', 'class="sm grow') + '<button class="sm grow' + (canRead(m) ? ' go' : '') + '" data-act="arc-read:' + m + '"' + F.ui.dis(!canRead(m)) + '>' + (l >= 3 ? 'Mastered' : 'Read') + '</button></div></div>';
    }
    h += '</div>';
    // heroes and skill books
    const books = SKEYS.filter(k => F.inv.count('book:' + k));
    h += '<div class="panel"><div class="row between"><h2>Hero skills</h2><span class="tag">' + books.reduce((s2, k) => s2 + F.inv.count('book:' + k), 0) + ' books</span></div><p class="dim">Skill books teach one hero a skill. Each hero holds 2; a third pushes out the oldest.</p>';
    for (const hr of S.heroes) {
      const L = skillsOf(hr);
      h += '<div class="arc-hero row between"><span class="grow"><b>' + esc(hr.name) + '</b> <span class="dim">L' + hr.lvl + (hr.busy ? ', marching' : '') + '</span></span><span class="row">' + (L.length ? L.map(k => '<span class="tag ok" title="' + esc(SKL[k].desc) + '">' + SKL[k].name + '</span>').join('') : '<span class="dim">no skills</span>') + '</span></div>';
    }
    for (const k of books) h += '<div class="arc-item row between"><span class="grow"><b style="color:' + F.TCOL[3] + '">' + SKL[k].name + '</b> <span class="dim">x' + F.inv.count('book:' + k) + ' · ' + SKL[k].desc + '</span></span><button class="sm go" data-act="arc-teachpick:' + k + '">Teach</button></div>';
    if (!books.length) h += '<p class="dim">No skill books. Lairs drop them, bigger lairs more often.</p>';
    h += '</div>';
    // cards
    const cards = CKEYS.filter(k => F.inv.count('card:' + k)), auras = CKEYS.filter(aura);
    h += '<div class="panel"><div class="row between"><h2>Summon cards</h2><span class="tag">' + auras.length + ' / ' + CKEYS.length + ' auras</span></div><p class="dim">Rare cards that call a unique legion you cannot recruit, plus an aura for the rest of the trial. They scale with your army: summon when it counts.</p>';
    for (const k of cards) h += '<div class="arc-card"><div class="row between"><h3 style="color:' + F.TCOL[5] + '">' + esc(CARDS[k].name) + '</h3><span class="dim">x' + F.inv.count('card:' + k) + '</span></div><p class="dim">' + esc(CARDS[k].lore) + ' Aura: ' + CARDS[k].aura + '.</p><button class="go" data-act="arc-summon:' + k + '">Summon</button></div>';
    if (!cards.length) h += '<p class="dim">No cards in hand. Deep lairs and flawless sieges sometimes cough one up.</p>';
    if (auras.length) h += '<div class="row">' + auras.map(k => '<span class="tag ok">' + esc(CARDS[k].name.split(',')[0]) + ': ' + CARDS[k].aura + '</span>').join('') + '</div>';
    h += '</div>';
    // set
    const sc = setCount();
    h += '<div class="panel"><div class="row between"><h2>Tidebreaker regalia</h2><span class="tag' + (sc >= 2 ? ' ok' : '') + '">' + sc + ' / 4</span></div><p class="dim">Pieces drop from tier 4+ lairs and grade S sieges. Owning a piece is wearing it. Spares can be sold.</p><div class="arc-set">';
    for (const k of PKEYS) { const n = F.inv.count('set:tide:' + k); h += '<div class="arc-piece' + (n ? ' have' : '') + '"><b>' + PIECES[k].replace('Tidebreaker ', '') + '</b><span class="dim">' + (n ? (n > 1 ? 'x' + n : 'owned') : 'missing') + '</span></div>'; }
    h += '</div><p>' + F.ui.chip(sc >= 2, '2: +8% defense, +10% siege rewards') + ' ' + F.ui.chip(sc >= 4, '4: +6% power, hordes -6%') + '</p></div>';
    // bag
    const all = F.inv.all();
    h += '<div class="panel"><div class="row between"><h2>Bag</h2><span class="tag">' + all.reduce((s2, x) => s2 + x.n, 0) + ' items · ~' + F.fmt(all.reduce((s2, x) => s2 + x.n * F.inv.value(x.id), 0)) + ' gold</span></div>';
    if (!all.length) h += '<p class="dim">Empty, apart from lint.</p>';
    for (const x of all) {
      h += '<div class="arc-item row between"><span class="grow"><b style="color:' + F.TCOL[x.def.tier] + '">' + esc(x.def.name) + '</b> <span class="dim">x' + F.fmt(x.n) + ' · ~' + F.fmt(F.inv.value(x.id)) + 'g' + (x.def.desc && !(x.def.kind in KORD && x.def.kind !== 'pill') ? ' · ' + esc(x.def.desc) : '') + '</span></span>' +
        (typeof x.def.use === 'function' ? '<button class="sm go" data-act="arc-use:' + esc(x.id) + '">Use</button>' : '') + '</div>';
    }
    return h + '</div>';
  }
  F.ui.sub('lord', 'arcana', 'Arcana', vArcana, { order: 5, badge });
  const ok = r => { if (!r) F.ui.sfx('coin'); return r || undefined; };
  F.ui.act('arc-cast', v => cast(v) || undefined);
  F.ui.act('arc-break', v => breakthrough(v) || undefined);
  F.ui.act('arc-med', () => { const a = A(); if (!a) return; a.med = !a.med; F.ui.toast(a.med ? 'You sit cross-legged and hum. The tax collectors sigh.' : 'You stand up. Your knees crack audibly.'); });
  F.ui.act('arc-ffuse', () => { const n = fuseFrags(); if (!n) return 'Nothing to fuse yet. You need two of the same.'; F.ui.sfx('fuse'); F.ui.toast(n + ' fragment' + (n > 1 ? 's' : '') + ' fused'); });
  F.ui.act('arc-read', v => { const r = readManual(v); if (!r) { F.ui.sfx('level'); F.ui.toast('You read ' + MAN[v].name + '. Your eyebrows tingle.'); } return r || undefined; });
  F.ui.act('arc-focus', v => { const a = A(); if (a && MAN[v]) a.focus = a.focus === v ? null : v; });
  F.ui.act('arc-use', v => ok(useItem(v)));
  F.ui.act('arc-summon', v => summon(v) || undefined);
  F.ui.act('arc-teachpick', k => {
    const S = ST(); if (!SKL[k]) return;
    if (!S.heroes.length) return 'You have no heroes to teach.';
    F.ui.modal('<h2>Teach ' + SKL[k].name + '</h2><p class="dim">' + SKL[k].desc + '.</p><div class="col0">' + S.heroes.map(hr => {
      const L = skillsOf(hr), has = L.includes(k);
      return '<button class="wide" data-act="arc-teach:' + k + ',' + hr.id + '"' + F.ui.dis(has) + '><b>' + esc(hr.name) + '</b> <span class="dim">L' + hr.lvl + (has ? ', knows it' : L.length >= 2 ? ', forgets ' + SKL[L[0]].name : L.length ? ', knows ' + SKL[L[0]].name : '') + '</span></button>';
    }).join('') + '<button class="wide" data-act="arc-close">Not now</button></div>', true);
  });
  F.ui.act('arc-teach', v => { const [k, id] = v.split(','); const r = teach(k, +id); F.ui.next(); if (!r) { F.ui.sfx('level'); F.ui.toast('Lesson learned. Mostly.'); } return r || undefined; });
  F.ui.act('arc-close', () => { F.ui.next(); });
})(FH);
