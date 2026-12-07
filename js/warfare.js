'use strict';
/* Fusehold module: warfare. Horde traits, tide forecast, tower loadout, garrison stance,
   strongholds and blueprints, siege aftermath and counter-raids. No DOM at load time. */
(function (F) {
  const st = () => F.state();
  const ok = () => { const S = st(); return !!(S && S.x && S.x.warfare); };

  /* ---------- data ---------- */
  // Tower types. Each Arrow towers level is one slot. bonus(type) is the per-slot general defense bonus against a horde of that main type.
  const TOWERS = {
    arrow: { name: 'Arrow', col: '#8cc8ff', txt: '+3% siege defense', bonus: () => 0.03 },
    boulder: { name: 'Boulder', col: '#c9a27a', txt: '+5% vs heavy and swift hordes', bonus: t => (t === 'heavy' || t === 'swift') ? 0.05 : 0 },
    lightning: { name: 'Lightning', col: '#b48cff', txt: '+5% vs archer and flyer hordes', bonus: t => (t === 'archer' || t === 'flyer') ? 0.05 : 0 },
    flame: { name: 'Flame', col: '#f39043', txt: '+2% siege defense, +5% siege gold', bonus: () => 0.02 }
  };
  const TKEYS = Object.keys(TOWERS);
  // Horde traits. ctr: the tower type that cancels it. Effects are applied in battleCalc (side 'siege').
  const TRAITS = {
    giants: { name: 'Drowned giants', adj: 'Giant', ctr: 'boulder', min: 6, desc: 'The brutes swell into giants at your gate: horde attack +35%.' },
    skyborne: { name: 'Skyborne', adj: 'Skyborne', ctr: 'arrow', min: 4, desc: 'Half of them fly over the wall: walls count for 60% (at least -8% defense, at most -28%).' },
    swarm: { name: 'Swarm', adj: 'Swarming', ctr: 'flame', min: 4, desc: 'Endless small bodies: horde attack +25%. Flame towers shred them for +10% defense.' },
    ironhide: { name: 'Ironhide', adj: 'Ironhide', ctr: 'lightning', min: 7, desc: 'Barnacle-plated hides shrug off your blows: your defense -22%.' },
    frenzied: { name: 'Frenzied', adj: 'Frenzied', ctr: 'arrow', min: 5, desc: 'Marches 70% faster (less warning) and hits 15% harder.' },
    tunnelers: { name: 'Tunnelers', adj: 'Burrowing', ctr: 'boulder', min: 8, desc: 'Digs under your walls: walls count for half (at most -30% defense).' },
    twintide: { name: 'Twin tide', adj: 'Twin', ctr: 'flame', min: 9, desc: 'Two opposed peoples at once, so no single counter people works. Horde attack +10%.' },
    mutating: { name: 'Mutating', adj: 'Mutating', ctr: 'lightning', min: 10, desc: 'Often mutates at the walls: if it does, horde attack +40%.' }
  };
  const TIDS = Object.keys(TRAITS);
  const BOSS_EXTRA = ['giants', 'skyborne', 'ironhide', 'frenzied', 'tunnelers', 'mutating'];
  const MUT_CHANCE = 0.6;
  const BP = {
    palisade: { name: 'Palisade plans', gate: 3, desc: 'Needed to grow to a ' + F.RANKS[3] + '.' },
    stonewall: { name: 'Stonewall plans', gate: 5, desc: 'Needed to grow to a ' + F.RANKS[5] + '.' },
    citadel: { name: 'Citadel plans', gate: 7, desc: 'Needed to grow to a ' + F.RANKS[7] + '.' },
    heartspire: { name: 'Heartspire', desc: 'A fifth tower that doubles every tower bonus. Countered traits also give +5% defense.' },
    gate: { name: 'Reinforced gate', desc: 'A breach steals half as much gold.' },
    signal: { name: 'Signal fires', desc: 'Parties in the field count 30% of their power for siege defense.' }
  };
  const GATING = ['palisade', 'stonewall', 'citadel'];
  const EXTRAS = ['heartspire', 'gate', 'signal'];
  // Strongholds: one lair each of tier 2, 4 and 6 (e.tier 1, 3, 5). Defenders fight at MULT.
  const SH_TIER = [1, 3, 5];
  const SH_MULT = [1.3, 1.35, 1.25];
  const SH_DROP = 0.3;            // chance of a non-gating blueprint on a stronghold re-clear
  const SH_REOPEN = F.DAY * 0.5;   // a stronghold still holding your blueprint reopens fast after a rival clears it
  const BOSSES = ['Brinejaw the Unsunk', 'Mother Silt', 'Gullet, Thrice-Drowned', 'Archdeacon Kelpmaw', 'The Barnacle Bishop', 'Saint Undertow', 'Lady Bilgewater', 'Choir-Captain Murk'];
  const STANCES = {
    wall: { name: 'Hold the wall', def: 1.1, txt: '+10% defense against hordes and rivals.' },
    sally: { name: 'Sally out', def: 0.9, txt: '-10% defense. Repelled sieges pay +50% gold and +2 renown; counter-raids open from grade A.' },
    shelter: { name: 'Shelter', def: 0.95, txt: '-5% defense. If a siege breaks in, half the fallen troops survive in the cellars.' }
  };
  const SKEYS = Object.keys(STANCES);
  const STANCE_CD = F.DAY * 0.5;
  const RAID_TIME = F.DAY * 0.5;
  const GMULT = { S: 3, A: 2, B: 1.4, C: 1 };

  F.ext('warfare', () => ({ v: 1, fc: null, tw: { boulder: 0, lightning: 0, flame: 0 }, stance: 'wall', stanceAt: -1e9, bp: {}, sh: [], log: [], streak: 0, raid: null, spawnDay: 0 }));
  function my() {
    const w = st().x.warfare;
    if (!w.tw) w.tw = { boulder: 0, lightning: 0, flame: 0 };
    if (!STANCES[w.stance]) w.stance = 'wall';
    if (typeof w.stanceAt !== 'number') w.stanceAt = -1e9;
    w.bp = w.bp || {}; w.sh = w.sh || []; w.log = w.log || []; w.streak = w.streak || 0;
    return w;
  }

  /* ---------- helpers ---------- */
  const rngFor = (day, salt) => F.rng(((st().seed >>> 0) * 2654435761 + day * 40503 + (salt || 0x3a7)) >>> 0);
  const has = id => ok() && !!my().bp[id];
  const shList = () => ok() ? my().sh : [];
  const shOf = id => { const L = shList(); for (let i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; };
  const beater = t => F.TYPES.find(x => F.BEATS[x] === t);
  const opposite = t => F.BEATS[F.BEATS[t]];
  // Tower slot counts. Arrow is the remainder of the Arrow towers level.
  function towerCounts() {
    const S = st(), w = my(), n = S.b.towers || 0, out = { arrow: 0, boulder: 0, lightning: 0, flame: 0 };
    let left = n;
    for (const k of ['boulder', 'lightning', 'flame']) { const v = Math.max(0, Math.min(left, w.tw[k] | 0)); out[k] = v; left -= v; }
    out.arrow = left;
    return out;
  }
  const heartOn = () => has('heartspire') && (st().b.towers || 0) > 0;
  const countered = (trait, cnt) => { const T = TRAITS[trait]; return !!T && (cnt || towerCounts())[T.ctr] > 0; };
  const wallsF = k => { const w = st().b.walls || 0; return (1 + 0.15 * w * k) / (1 + 0.15 * w); };
  const traitName = id => TRAITS[id] ? TRAITS[id].name : String(id);
  const traitsOf = p => (p && Array.isArray(p.traits)) ? p.traits.filter(t => TRAITS[t]) : [];

  /* ---------- forecast ---------- */
  function traitCount(day, r) {
    const x = r();
    if (day < 6) return x < 0.4 ? 1 : 0;
    if (day < 10) return 1;
    if (day < 16) return x < 0.5 ? 1 : 2;
    if (day < 23) return 2;
    return x < 0.5 ? 2 : 3;
  }
  function pickTraits(pool, n, r, have) {
    const out = (have || []).slice(), cand = pool.filter(t => !out.includes(t));
    while (n-- > 0 && cand.length) out.push(cand.splice(Math.floor(r() * cand.length), 1)[0]);
    return out;
  }
  function rollForecast(day) {
    const r = rngFor(day), type = F.siegeType(day);
    const traits = pickTraits(TIDS.filter(t => TRAITS[t].min <= day), traitCount(day, r), r);
    const mult = Math.round((0.9 + 0.25 * r()) * 100) / 100;
    return { day, type, type2: traits.includes('twintide') ? opposite(type) : null, traits, mult, E: F.siegeStr(day) * mult, mut: r() < MUT_CHANCE };
  }
  function ensureForecast() {
    const S = st(), w = my(), d = Math.max(S.day + 1, F.PROTECT + 1);
    if (!w.fc || w.fc.day !== d) w.fc = rollForecast(d);
    return w.fc;
  }
  // A horde army built from the type, strength and traits. Swarm uses lower tiers (more bodies), Twin tide splits two opposed peoples.
  function makeArmy(type, E, traits, type2, r) {
    const a = F.army(); let t = 0;
    for (let i = 6; i >= 0; i--) if (E / F.TPOW[i] >= 14) { t = i; break; }
    if (traits.includes('swarm')) t = Math.max(0, t - 1);
    if (type2) {
      a[type][t] = Math.max(1, Math.round(E * 0.5 / F.TPOW[t]));
      a[type2][t] = Math.max(1, Math.round(E * 0.5 / F.TPOW[t]));
    } else {
      const other = F.TYPES[(F.TYPES.indexOf(type) + 1 + Math.floor(r() * 3)) % 4];
      a[type][t] = Math.max(1, Math.round(E * 0.78 / F.TPOW[t]));
      a[other][t] = Math.round(E * 0.22 / F.TPOW[t]);
    }
    return a;
  }
  const fcArmy = fc => makeArmy(fc.type, fc.E, fc.traits, fc.type2, rngFor(fc.day, 0x51));

  /* ---------- siege math ---------- */
  // Returns the horde attack and your defense multipliers for a siege. expected: use the average for Mutating (UI projections).
  function siegeMods(p, expected, traitsOverride, typeOverride) {
    const cnt = towerCounts(), heart = heartOn(), k = heart ? 2 : 1, w = my();
    const traits = traitsOverride || traitsOf(p), type = typeOverride || (p && p.type) || 'heavy';
    let am = 1, dm = 1;
    for (const tr of traits) {
      if (countered(tr, cnt)) { if (tr === 'swarm') dm *= 1.1; if (heart) dm *= 1.05; continue; }
      if (tr === 'giants') am *= 1.35;
      else if (tr === 'skyborne') dm *= Math.max(0.72, Math.min(0.92, wallsF(0.6)));
      else if (tr === 'swarm') am *= 1.25;
      else if (tr === 'ironhide') dm *= 0.78;
      else if (tr === 'frenzied') am *= 1.15;
      else if (tr === 'tunnelers') dm *= Math.max(0.7, wallsF(0.5));
      else if (tr === 'twintide') am *= 1.1;
      else if (tr === 'mutating') am *= expected ? 1 + 0.4 * MUT_CHANCE : (p && p.wfMut ? 1.4 : 1);
    }
    let gen = 0;
    for (const t of TKEYS) gen += cnt[t] * TOWERS[t].bonus(type);
    dm *= 1 + gen * k;
    dm *= STANCES[w.stance].def;
    if (has('signal')) dm *= 1 + Math.min(1, 0.3 * awayPow() / Math.max(1, F.pow(st().troops)));
    return { am, dm };
  }
  function awayPow() { let s = 0; for (const q of st().parties) if (q.owner === 'p') s += F.pow(q.army); return s; }
  function gradeOf(dr) { return dr >= 3 ? 'S' : dr >= 2 ? 'A' : dr >= 1.3 ? 'B' : dr >= 1 ? 'C' : 'X'; }
  // Projected defense ratio against a horde army (base multipliers plus this module's, no randomness).
  function project(army, am0, traits, type, p) {
    const S = st(), m = siegeMods(p || null, true, traits, type);
    const A = F.effPow(army, S.troops, am0 * m.am), D = F.effPow(S.troops, army, F.dMult() * m.dm);
    return { A, D, dr: A > 0 ? D / A : 99 };
  }

  /* ---------- strongholds ---------- */
  function pickStrongholds() {
    const S = st(), W = F.world(), w = my(), home = W.byId.h0, r = rngFor(0, 0x5b0);
    const used = new Set(), bosses = BOSSES.slice();
    w.sh = [];
    SH_TIER.forEach((tier, i) => {
      let cands = [];
      for (let dt = 0; dt < 6 && !cands.length; dt++) for (const tt of [tier + dt, tier - dt]) {
        if (tt < 0 || tt > 5) continue;
        cands = cands.concat(W.lairs.filter(e => e.tier === tt && !used.has(e.id)));
        if (cands.length) break;
      }
      if (!cands.length) return;
      cands.sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y));
      if (cands.length > 1) cands.shift();   // never the one on your doorstep
      cands = cands.slice(0, 3);             // but still within a sensible march
      const e = cands[Math.floor(r() * cands.length)]; used.add(e.id);
      w.sh.push({ id: e.id, bp: GATING[i], i, boss: bosses.splice(Math.floor(r() * bosses.length), 1)[0] });
    });
    revealStrongholds();
  }
  // The priests' banners are seen from afar: strongholds are always visible on the map.
  function revealStrongholds() {
    const S = st(), W = F.world(), N = F.N;
    if (!S.fog) return;
    for (const s of my().sh) {
      const e = W.byId[s.id]; if (!e) continue;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const X = e.x + i, Y = e.y + j;
        if (X >= 0 && Y >= 0 && X < N && Y < N) S.fog[Y * N + X] = 1;
      }
    }
    F.fogDirty = true;
  }
  const shMult = s => SH_MULT[s.i] || SH_MULT[0];
  function grant(id, why) {
    const w = my(); if (w.bp[id]) return false;
    w.bp[id] = st().day;
    F.log('Blueprint found: ' + BP[id].name + (why ? ' (' + why + ')' : '') + '.', 'me');
    F.emit('warfare:blueprint', { id });
    return true;
  }

  /* ---------- events ---------- */
  F.on('newgame', () => { pickStrongholds(); });
  F.on('load', () => {
    const S = st(), w = my();
    if (!w.sh.length || w.sh.some(s => !F.world().byId[s.id])) pickStrongholds(); else revealStrongholds();
    // never gate ranks an old save already passed
    if (S.b.hall >= 3) w.bp.palisade = w.bp.palisade || S.day;
    if (S.b.hall >= 5) w.bp.stonewall = w.bp.stonewall || S.day;
    if (S.b.hall >= 7) w.bp.citadel = w.bp.citadel || S.day;
    if (S.day >= F.PROTECT) ensureForecast();
  });
  F.on('dawn', day => { if (day >= F.PROTECT) ensureForecast(); });

  F.on('hordeSpawn', p => {
    if (!ok()) return;
    const S = st(), w = my();
    p.traits = Array.isArray(p.traits) ? p.traits : [];
    const dawn = S.t === 0 && w.spawnDay !== S.day && S.day > F.PROTECT;
    let rebuild = false;
    if (dawn) {
      w.spawnDay = S.day;
      const fc = w.fc && w.fc.day === S.day ? w.fc : rollForecast(S.day);
      p.type = fc.type; p.E = p.E * fc.mult; p.wfType2 = fc.type2; p.wfMut = fc.mut;
      for (const t of fc.traits) if (!p.traits.includes(t)) p.traits.push(t);
      rebuild = true;
    } else if (p.wfMut === undefined) p.wfMut = F.rand() < MUT_CHANCE;
    if (p.boss) {
      const extra = p.traits.length >= 3 ? 1 : 2;
      const before = p.traits.length;
      p.traits = pickTraits(BOSS_EXTRA, extra, F.rand, p.traits);
      if (p.traits.length === before) p.traits = pickTraits(TIDS, 1, F.rand, p.traits);
    }
    if (rebuild) p.army = makeArmy(p.type, p.E, p.traits, p.wfType2, rngFor(S.day, 0x51));
    if (p.traits.includes('frenzied')) p.speed = (p.speed || 1.3) * 1.7;
    if (!p.name && p.traits.length) p.name = 'The ' + TRAITS[p.traits[0]].adj + ' Tide';
  });

  F.on('battleCalc', c => {
    if (!ok()) return;
    if (c.side === 'siege' && c.party) {
      const m = siegeMods(c.party, false);
      c.am *= m.am; c.dm *= m.dm;
      if (!c.preview && c.party.wfMut && traitsOf(c.party).includes('mutating') && !countered('mutating')) c.party.wfMutated = true;
    } else if (c.side === 'defend') c.dm *= STANCES[my().stance].def;
    else if (c.side === 'attack' && c.kind === 'lair' && c.e) { const s = shOf(c.e.id); if (s) c.dm *= shMult(s); }
  });

  F.on('lairCleared', d => {
    if (!ok() || !d || !d.e) return;
    const s = shOf(d.e.id); if (!s) return;
    if (!has(s.bp)) {
      grant(s.bp, s.boss + ' falls');
      d.loot.push('Blueprint: ' + BP[s.bp].name + '. ' + BP[s.bp].desc);
      if (F.ui.sfx) F.ui.sfx('level');
    } else {
      const left = EXTRAS.filter(x => !has(x));
      if (left.length && F.rand() < SH_DROP) {
        const id = left[Math.floor(F.rand() * left.length)];
        grant(id, 'looted from ' + d.e.name);
        d.loot.push('Rare blueprint: ' + BP[id].name + '. ' + BP[id].desc);
      } else d.loot.push(s.boss + ' is back, and slightly embarrassed.');
    }
  });

  F.on('siegeWon', d => {
    if (!ok() || !d || !d.party) return;
    const S = st(), w = my(), p = d.party, n = traitsOf(p).length, cnt = towerCounts(), k = heartOn() ? 2 : 1;
    const base = (p.R || p.E || 0) * 4 * (GMULT[d.grade] || 1);
    const bountyF = 0.3 * n + (p.boss ? 0.5 : 0);
    const flameF = 0.05 * cnt.flame * k;
    const sallyF = w.stance === 'sally' ? 0.5 : 0;
    if (bountyF > 0) { const g = base * bountyF; S.gold += g; d.loot.push(F.fmt(g) + ' gold: tide bounty for ' + traitsOf(p).map(traitName).join(', ')); }
    if (flameF > 0) { const g = base * flameF; S.gold += g; d.loot.push(F.fmt(g) + ' gold: melted horde-gear from your flame towers'); }
    if (sallyF > 0) { const g = base * sallyF; S.gold += g; const rn = F.gainRenown(2); d.loot.push(F.fmt(g) + ' gold and +' + Math.round(rn) + ' renown: the sally out'); }
    if (n >= 3 && (d.grade === 'S' || d.grade === 'A')) d.loot.push(...F.chest(Math.min(5, Math.floor(S.day / 6))));
    if (d.grade === 'S' || (d.grade === 'A' && w.stance === 'sally')) {
      w.raid = { until: S.clock + RAID_TIME, gold: Math.round((p.R || p.E || 0) * 2 * (1 + 0.3 * n) * (w.stance === 'sally' ? 1.5 : 1)), day: S.day, tier: Math.min(4, Math.floor(S.day / 6)) };
      d.loot.push('Their landing camp lies open. Counter-raid it from the top bar.');
    }
  });

  F.on('siege', d => {
    if (!ok() || !d || !d.party) return;
    const S = st(), w = my(), p = d.party, traits = traitsOf(p);
    const grade = d.win ? d.grade : 'X';
    w.log.unshift({ d: S.day, type: p.type, type2: p.wfType2 || null, traits: traits.slice(), grade, boss: !!p.boss });
    if (w.log.length > 10) w.log.length = 10;
    const prevStreak = w.streak;
    w.streak = (grade === 'S' || grade === 'A') ? w.streak + 1 : 0;
    if (w.streak >= 2 && w.streak > prevStreak) F.log('Siege streak ' + w.streak + ': renown gains +' + Math.round(streakBonus() * 100 - 100) + '% while it lasts.', 'me');
    if (prevStreak >= 2 && !w.streak) F.log('Your siege streak ended. The bards stop writing songs about you.', 'warn');
    if (p.wfMutated && d.loot) d.loot.unshift('The horde mutated at your walls. Lightning towers would have fried that.');
    if (!d.win) {
      if (w.stance === 'shelter' && d.snap && d.snap.def) {
        let back = 0;
        for (const t of F.TYPES) for (let i = 0; i < 7; i++) { const lost = d.snap.def[t][i] - S.troops[t][i]; if (lost > 0) { const k = Math.floor(lost * 0.5); S.troops[t][i] += k; back += k; } }
        if (back) { if (typeof d.lost === 'number') d.lost -= back; if (d.loot) d.loot.push(back + ' troops hid in the cellars and survived (Shelter)'); }
      }
      if (has('gate')) {
        const kf = 0.15 * (F.sk('bastion') ? 0.5 : 1), g = S.gold * kf / (1 - kf) * 0.5;
        if (g > 0) { S.gold += g; if (d.loot) d.loot.push('Reinforced gate: ' + F.fmt(g) + ' gold stayed behind it'); }
      }
    }
  });

  F.on('tick', () => {
    if (!ok()) return;
    const S = st(), w = my();
    // While a stronghold still holds your blueprint: it reopens fast after a rival clears it, and rival clears do not
    // pile extra monsters into it (its fortification already makes it a hurdle).
    for (const s of w.sh) if (!w.bp[s.bp]) {
      const e = S.ent[s.id], en = F.world().byId[s.id]; if (!e || !en) continue;
      if (e.cd > SH_REOPEN) e.cd = SH_REOPEN;
      const cap = F.LAIRPOW[en.tier], pw = F.pow(e.army);
      if (pw > cap * 1.02 && F.count(e.army) > 2) { const f = cap / pw; for (const t of F.TYPES) for (let i = 0; i < 7; i++) e.army[t][i] = Math.round(e.army[t][i] * f); if (!F.count(e.army)) e.army[en.type][0] = 1; }
    }
    if (w.raid && S.clock > w.raid.until) w.raid = null;
  });

  /* ---------- modifiers and gates ---------- */
  function streakBonus() { if (!ok()) return 1; const s = my().streak; return s >= 2 ? 1 + 0.04 * Math.min(5, s) : 1; }
  F.mod('renown', streakBonus);
  const gateFor = r => r === 3 ? 'palisade' : r === 5 ? 'stonewall' : r === 7 ? 'citadel' : null;
  F.gate('grow', () => {
    if (!ok()) return null;
    const id = gateFor(st().b.hall + 1); if (!id) return null;
    return { ok: has(id), label: BP[id].name };
  });

  /* ---------- actions ---------- */
  function setTower(v) {
    const [t, dir] = String(v).split(','), S = st(), w = my();
    if (!TOWERS[t]) return 'Unknown tower.';
    if (!S.b.towers) return 'Build Arrow towers first. Each level is a tower slot.';
    const cnt = towerCounts();
    if (dir === '+') {
      if (t === 'arrow') { const from = ['flame', 'lightning', 'boulder'].filter(k => cnt[k] > 0).sort((a, b) => cnt[b] - cnt[a])[0]; if (!from) return 'Every slot is already Arrow.'; w.tw[from] = cnt[from] - 1; }
      else {
        if (cnt.arrow <= 0) { const from = ['boulder', 'lightning', 'flame'].filter(k => k !== t && cnt[k] > 0).sort((a, b) => cnt[b] - cnt[a])[0]; if (!from) return 'All slots are already ' + TOWERS[t].name + '.'; w.tw[from] = cnt[from] - 1; }
        w.tw[t] = cnt[t] + 1;
      }
    } else {
      if (t === 'arrow') return 'Add another tower type instead: that turns an Arrow slot.';
      if (cnt[t] <= 0) return 'No ' + TOWERS[t].name + ' slots to remove.';
      w.tw[t] = cnt[t] - 1;
    }
    return null;
  }
  F.ui.act('war-tw', v => setTower(v));
  F.ui.act('war-stance', v => {
    const S = st(), w = my();
    if (!STANCES[v]) return 'Unknown stance.';
    if (w.stance === v) return null;
    const left = w.stanceAt + STANCE_CD - S.clock;
    if (left > 0) return 'Your garrison is still reorganizing. ' + F.ui.secs(left) + ' left.';
    w.stance = v; w.stanceAt = S.clock;
    F.ui.toast('Stance: ' + STANCES[v].name);
    return null;
  });
  F.ui.act('war-raid', () => {
    const S = st(), w = my(), r = w.raid;
    if (!r || S.clock > r.until) { w.raid = null; return 'The landing camp has packed up and sailed off.'; }
    w.raid = null;
    S.gold += r.gold;
    const m = F.MATS[Math.floor(F.rand() * 3)], n = 12 + Math.floor(F.rand() * 12); S.mats[m][r.tier] += n;
    const rn = F.gainRenown(1);
    F.log('Counter-raid on the landing camp: +' + F.fmt(r.gold) + ' gold, ' + n + ' ' + F.MATNAME[m] + ' ' + F.ROM[r.tier] + ', +' + Math.round(rn) + ' renown.', 'me');
    F.ui.toast('Counter-raid: +' + F.fmt(r.gold) + ' gold');
    F.ui.sfx('coin');
    return null;
  });
  F.ui.act('war-focus', v => { F.ui.focus(v); });
  F.ui.act('war-def', () => { F.ui.goto('hold', 'defense'); });

  /* ---------- UI ---------- */
  const esc = s => F.ui.esc(s);
  const round1 = n => { if (n <= 0) return '0'; const p = Math.pow(10, Math.floor(Math.log10(n))); return '~' + F.fmt(Math.round(n / p) * p); };
  const peopleTxt = (t, t2) => F.ui.svg(t, 14) + ' ' + F.SPECIES[t].role + (t2 ? ' + ' + F.ui.svg(t2, 14) + ' ' + F.SPECIES[t2].role : '');
  function traitRow(tr, cnt) {
    const T = TRAITS[tr], c = countered(tr, cnt);
    return '<div class="warfare-trait"><div class="row between"><b>' + T.name + '</b>' +
      '<span class="tag ' + (c ? 'ok' : 'bad') + '">' + (c ? 'countered by ' + TOWERS[T.ctr].name : 'needs a ' + TOWERS[T.ctr].name + ' tower') + '</span></div>' +
      '<span class="dim">' + T.desc + '</span></div>';
  }
  function hordeMarching() { const S = st(); return S.parties.find(p => p.owner === 'm' && p.mode === 'go' && p.target === 'h0') || null; }
  function forecastPanel() {
    const S = st(), L = S.b.lookout || 0;
    if (S.day < F.PROTECT) return '<div class="panel"><h2>Tide forecast</h2><p class="dim">The wards hold until day ' + (F.PROTECT + 1) + '. Your scouts will read the tide the day before it lands. The drowned priests are still rehearsing.</p></div>';
    const fc = ensureForecast(), cnt = towerCounts();
    let h = '<div class="panel warfare-fc"><div class="row between"><h2>Tide forecast <span class="dim">day ' + fc.day + '</span></h2><span class="tag">lands in ' + F.ui.secs((fc.day - S.day - 1) * F.DAY + F.DAY - S.t) + '</span></div>';
    h += '<div class="row between"><span class="warfare-type">' + peopleTxt(fc.type, fc.type2) + ' horde</span>' +
      '<span class="dim">' + (fc.type2 ? 'mix your people' : 'counter with ' + F.ui.svg(beater(fc.type), 13) + ' ' + F.SPECIES[beater(fc.type)].name) + '</span></div>';
    if (L < 1) h += '<p class="dim">Traits hidden. Build a Lookout to read the tide: level 1 shows traits, level 2 the exact strength.</p>';
    else if (!fc.traits.length) h += '<p class="dim">No traits. A plain, honest horde. Suspicious.</p>';
    else h += fc.traits.map(t => traitRow(t, cnt)).join('');
    if (L >= 2) {
      const pr = project(fcArmy(fc), 1, fc.traits, fc.type, { wfMut: fc.mut });
      const g = gradeOf(pr.dr);
      h += '<div class="row between"><span>Strength <b>' + F.fmt(fc.E) + '</b></span><span class="tag ' + (g === 'X' ? 'bad' : g === 'S' || g === 'A' ? 'ok' : 'warn') + '">' + (g === 'X' ? 'breach likely' : 'projected ' + g) + ' · ' + pr.dr.toFixed(1) + 'x</span></div>';
    } else h += '<p class="dim">Strength about ' + round1(fc.E) + (L < 2 ? '. Lookout level 2 shows the exact count and a projected grade.' : '') + '</p>';
    h += '</div>';
    const p = hordeMarching();
    if (p) {
      const tr = traitsOf(p), pr = project(p.army, p.am || 1, tr, p.type, p);
      h += '<div class="panel warfare-now"><div class="row between"><h2>' + esc(p.name || 'Horde') + ' <span class="dim">at the gates</span></h2><span class="tag bad">' + F.ui.secs(F.eta(p)) + '</span></div>' +
        '<div class="row between"><span class="warfare-type">' + peopleTxt(p.type, p.wfType2) + '</span><span class="tag ' + (pr.dr >= 1 ? 'ok' : 'bad') + '">' + F.fmt(pr.A) + ' vs ' + F.fmt(pr.D) + '</span></div>' +
        (tr.length ? tr.map(t => traitRow(t, cnt)).join('') : '<p class="dim">No traits.</p>') + '</div>';
    }
    return h;
  }
  function towerPanel() {
    const S = st(), cnt = towerCounts(), n = S.b.towers || 0, heart = heartOn();
    let h = '<div class="panel"><div class="row between"><h2>Tower loadout</h2><span class="tag">' + n + ' slot' + (n === 1 ? '' : 's') + (heart ? ' + Heartspire' : '') + '</span></div>';
    if (!n) return h + '<p class="dim">Each Arrow towers level is one tower slot. Build some in the Hold tab, then pick what each slot throws at the tide.</p></div>';
    h += '<div class="warfare-pips">';
    for (const t of TKEYS) for (let i = 0; i < cnt[t]; i++) h += '<i style="background:' + TOWERS[t].col + '" title="' + TOWERS[t].name + '"></i>';
    if (heart) h += '<i class="warfare-heart"></i>';
    h += '</div><p class="dim">Free to swap, works at once. One slot of a type counters its traits; more slots stack the general bonus' + (heart ? ', doubled by the Heartspire' : '') + '.</p>';
    for (const t of TKEYS) {
      const T = TOWERS[t], ctr = TIDS.filter(x => TRAITS[x].ctr === t).map(traitName).join(', ');
      h += '<div class="warfare-tw"><i class="warfare-dot" style="background:' + T.col + '"></i><div class="grow"><b>' + T.name + '</b> <span class="dim">' + T.txt + '. Counters ' + ctr + '.</span></div>' +
        '<button class="sm" data-act="war-tw:' + t + ',-"' + F.ui.dis(t === 'arrow' || cnt[t] <= 0) + ' aria-label="One less ' + T.name + '">−</button><b class="warfare-n">' + cnt[t] + '</b>' +
        '<button class="sm" data-act="war-tw:' + t + ',+"' + F.ui.dis(cnt[t] >= n) + ' aria-label="One more ' + T.name + '">+</button></div>';
    }
    h += has('heartspire') ? '<p class="warfare-hs"><b>Heartspire</b> <span class="dim">' + (heart ? 'humming: every tower bonus doubled, countered traits +5% defense.' : 'needs at least one tower slot.') + '</span></p>' : '';
    return h + '</div>';
  }
  function stancePanel() {
    const S = st(), w = my(), left = w.stanceAt + STANCE_CD - S.clock;
    let h = '<div class="panel"><div class="row between"><h2>Garrison stance</h2>' + (left > 0 ? '<span class="tag warn">switch in ' + F.ui.secs(left) + '</span>' : '<span class="tag ok">ready</span>') + '</div><div class="warfare-stances">';
    for (const k of SKEYS) h += '<button class="' + (w.stance === k ? 'go on' : '') + '" data-act="war-stance:' + k + '"' + F.ui.dis(w.stance !== k && left > 0) + '><b>' + STANCES[k].name + '</b><span class="dim">' + STANCES[k].txt + '</span></button>';
    return h + '</div></div>';
  }
  function bpPanel() {
    const S = st(), W = F.world(), w = my();
    let h = '<div class="panel"><div class="row between"><h2>Blueprints</h2><span class="tag">' + Object.keys(w.bp).filter(k => BP[k]).length + ' / ' + Object.keys(BP).length + '</span></div>';
    for (const id of GATING) {
      const s = w.sh.find(x => x.bp === id), e = s && W.byId[s.id], own = has(id);
      h += '<div class="warfare-bp"><div class="grow"><b>' + BP[id].name + '</b> <span class="dim">' + BP[id].desc + (own ? '' : e ? ' Held by ' + esc(s.boss) + ' in ' + esc(e.name) + ' (tier ' + (e.tier + 1) + ', fortified x' + shMult(s) + ').' : '') + '</span></div>' +
        (own ? '<span class="tag ok">owned</span>' : e ? '<button class="sm" data-act="war-focus:' + e.id + '">Show</button>' : '<span class="tag">lost</span>') + '</div>';
    }
    for (const id of EXTRAS) h += '<div class="warfare-bp"><div class="grow"><b>' + BP[id].name + '</b> <span class="dim">' + BP[id].desc + (has(id) ? '' : ' Rare drop when you clear a stronghold again.') + '</span></div>' + (has(id) ? '<span class="tag ok">owned</span>' : '<span class="tag">rare</span>') + '</div>';
    return h + '</div>';
  }
  const GCLS = { S: 'ok', A: 'ok', B: 'warn', C: 'warn', X: 'bad' };
  function logPanel() {
    const w = my();
    let h = '<div class="panel"><div class="row between"><h2>Siege log</h2>' + (w.streak >= 2 ? '<span class="tag ok">streak ' + w.streak + ': +' + Math.round(streakBonus() * 100 - 100) + '% renown</span>' : '<span class="dim">A or S twice in a row starts a renown streak</span>') + '</div>';
    if (!w.log.length) return h + '<p class="dim">No sieges yet. Enjoy it.</p></div>';
    for (const L of w.log) h += '<div class="warfare-log"><span class="dim">D' + L.d + '</span><span class="grow">' + peopleTxt(L.type, L.type2) + (L.boss ? ' <b>boss</b>' : '') + ' <span class="dim">' + (L.traits.length ? L.traits.map(traitName).join(', ') : 'no traits') + '</span></span><span class="tag ' + GCLS[L.grade] + '">' + (L.grade === 'X' ? 'breach' : L.grade) + '</span></div>';
    return h + '</div>';
  }
  function defenseTab() { return forecastPanel() + towerPanel() + stancePanel() + bpPanel() + logPanel(); }
  F.ui.sub('hold', 'defense', 'Defense', () => ok() ? defenseTab() : '', {
    order: 5,
    badge: () => {
      if (!ok()) return false;
      const S = st(); if (S.day < F.PROTECT || (S.b.lookout || 0) < 1) return false;
      const fc = my().fc; if (!fc || fc.day !== S.day + 1) return false;
      const cnt = towerCounts(); return fc.traits.some(t => !countered(t, cnt));
    }
  });

  // One compact line under the HUD while a horde with traits marches, plus the counter-raid button.
  F.ui.strip(() => {
    if (!ok()) return '';
    const S = st(), w = my(); let h = '';
    const p = hordeMarching(), tr = traitsOf(p);
    if (p && tr.length) {
      const cnt = towerCounts();
      h += '<button class="warfare-strip" data-act="war-def" aria-label="Open the Defense tab"><span class="dim">Tide traits</span>' + tr.map(t => '<span class="tag ' + (countered(t, cnt) ? 'ok' : 'bad') + '">' + (countered(t, cnt) ? '✓ ' : '✗ ') + TRAITS[t].name + '</span>').join('') + '<span class="warfare-go">›</span></button>';
    }
    if (w.raid && S.clock <= w.raid.until) h += '<div class="goal warfare-raid"><span class="grow">Their landing camp lies open <span class="dim">' + F.ui.secs(w.raid.until - S.clock) + '</span></span><button class="go sm" data-act="war-raid">Raid +' + F.fmt(w.raid.gold) + 'g</button></div>';
    return h;
  });

  F.ui.sheet(e => {
    if (!ok() || !e) return '';
    const s = shOf(e.id); if (!s) return '';
    const S = st(), own = has(s.bp), m = shMult(s), lst = S.ent[e.id];
    return '<div class="warfare-sheet"><div class="row between"><b>Stronghold of ' + esc(s.boss) + '</b><span class="tag warn">fortified x' + m + '</span></div>' +
      '<p class="dim">The drowned priests walled this lair in. Its defenders fight at x' + m + ' (about ' + F.fmt(F.pow(lst.army) * m) + ' strength). The odds shown when you send a party include it.</p>' +
      (own ? '<p class="dim">You hold the ' + BP[s.bp].name + '. Clearing it again has a ' + Math.round(SH_DROP * 100) + '% chance of a rare blueprint.</p>'
        : '<p>Clear it to take the <b>' + BP[s.bp].name + '</b>. ' + BP[s.bp].desc + (lst.cd > 0 ? ' <span class="dim">Someone got here first; the boss is back in ' + F.ui.secs(lst.cd) + '.</span>' : '') + '</p>') + '</div>';
  });

  F.ui.mapLayer((c, t, o) => {
    if (!ok()) return;
    const W = F.world(), TS = o.TS;
    for (const s of shList()) {
      const e = W.byId[s.id]; if (!e) continue;
      const seen = F.seen(e.x + 0.5, e.y + 0.5), own = has(s.bp), col = own ? '#f2c14e' : '#e8605f';
      const x = (e.x + 0.5) * TS, y = (e.y + 0.5) * TS;
      c.globalAlpha = seen ? 1 : 0.55;
      c.strokeStyle = col; c.lineWidth = 2; c.setLineDash([4, 3]);
      c.beginPath(); c.arc(x, y + 6, 17, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
      const px = x + 11, py = y - 20, wv = Math.sin(t / 300 + e.x) * 2;
      c.strokeStyle = '#2a1d00'; c.lineWidth = 2; c.beginPath(); c.moveTo(px, py + 18); c.lineTo(px, py); c.stroke();
      c.fillStyle = col; c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px + 6, py + 2 + wv, px + 12, py + 3); c.lineTo(px, py + 8); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 1; c.stroke();
      c.globalAlpha = 1;
    }
  });

  /* ---------- public API ---------- */
  F.warfare = {
    forecast() { if (!ok() || st().day < F.PROTECT) return null; const fc = ensureForecast(); return { type: fc.type, type2: fc.type2, traits: fc.traits.slice(), strength: fc.E, day: fc.day }; },
    traitName,
    has,
    strongholds: () => shList().map(s => s.id),
    // extras for tests and other modules
    traits: () => TIDS.slice(),
    towers: () => ok() ? towerCounts() : null,
    stance: () => ok() ? my().stance : null,
    siegeMods: (p, expected) => siegeMods(p, expected),
    mult: id => { const s = shOf(id); return s ? shMult(s) : 1; }
  };
})(FH);
