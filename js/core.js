'use strict';
/* Fusehold core: game data, random numbers, armies and battle math. No DOM. */
var FH = {};
(function (F) {
  /* ---------- module API: events, modifiers, saved module state, UI registries ---------- */
  // Events. Handlers never break the game: errors are caught and logged.
  const handlers = {};
  F.on = function (name, fn) { (handlers[name] = handlers[name] || []).push(fn); };
  F.emit = function (name, data) {
    const L = handlers[name]; if (!L) return data;
    for (const fn of L) { try { fn(data); } catch (err) { if (typeof console !== 'undefined') console.error('[' + name + ']', err); } }
    return data;
  };
  // Modifiers. F.mod(key, fn) registers a multiplier, F.bonus(key, fn) an additive bonus. The sim reads F.mul(key) and F.sum(key).
  const mods = {}, adds = {};
  F.mod = function (key, fn) { (mods[key] = mods[key] || []).push(fn); };
  F.bonus = function (key, fn) { (adds[key] = adds[key] || []).push(fn); };
  F.mul = function (key) { const L = mods[key]; if (!L) return 1; let m = 1; for (const fn of L) { try { const v = fn(); if (isFinite(v) && v > 0) m *= v; } catch (err) { /* ignore a broken modifier */ } } return m; };
  F.sum = function (key) { const L = adds[key]; if (!L) return 0; let s = 0; for (const fn of L) { try { const v = fn(); if (isFinite(v)) s += v; } catch (err) { /* ignore */ } } return s; };
  // Saved per-module state lives in S.x[name]. F.ext(name, init) makes sure it exists on new game and load.
  F.exts = {};
  F.ext = function (name, init) { F.exts[name] = init; };
  // Gates: extra requirements, for example F.gate('grow', () => ({ ok: bool, label: 'text' })) or return null for none.
  F.gates = {};
  F.gate = function (kind, fn) { (F.gates[kind] = F.gates[kind] || []).push(fn); };
  F.gateList = function (kind) { const out = []; for (const fn of F.gates[kind] || []) { try { const g = fn(); if (g) out.push(g); } catch (err) { /* ignore */ } } return out; };
  // UI registries. Modules register at load time, ui.js fills in the real functions later. In Node these stay harmless stubs.
  const noop = function () {};
  F.ui = {
    subs: [], sections: [], acts: {}, badges: [], mapLayers: [], screenLayers: [], startSections: [], strips: [], sheets: [],
    sub(tab, id, label, fn, opts) { F.ui.subs.push(Object.assign({ tab, id, label, fn }, opts || {})); },   // opts: { order, badge: () => bool }
    section(tab, sub, fn, order) { F.ui.sections.push({ tab, sub, fn, order: order || 0 }); },
    act(name, fn) { F.ui.acts[name] = fn; },
    badge(tab, fn) { F.ui.badges.push({ tab, fn }); },
    mapLayer(fn) { F.ui.mapLayers.push(fn); },
    screenLayer(fn) { F.ui.screenLayers.push(fn); },
    startSection(fn) { F.ui.startSections.push(fn); },
    strip(fn) { F.ui.strips.push(fn); },          // html line under the HUD
    sheet(fn) { F.ui.sheets.push(fn); },          // fn(entity, entityState) -> html added to the map sheet of a selected place
    toast: noop, modal: noop, next: noop, overlay: noop, overlayClose: noop, sfx: noop, render: noop, goto: noop, focus: noop, newGame: noop, save: noop,
    esc: s => String(s), svg: () => '', tiers: () => '', chip: () => '', dis: () => '', secs: s => Math.ceil(s) + 's', tab: () => 'map', curSub: () => null, selected: () => null
  };
  // The cast. Portrait ids are shared by the story, the chat and the portrait painter.
  F.CAST = {
    lord: { name: 'You', role: 'Lord of Fusehold' },
    lt: { name: 'Kaya', role: 'Your first soldier and lieutenant' },
    brann: { name: 'Brann', role: 'Loud second-in-command' },
    henk: { name: 'Old Henk', role: 'Steward and master craftsman' },
    arbiter: { name: 'The Arbiter', role: 'Voice of the Trial' },
    quillon: { name: 'Madam Quillon', role: 'Auctioneer of the Exchange' },
    prophet: { name: 'The Tide Prophet', role: 'High priest of the hordes' },
    b0: { name: 'Vesna Orl', role: 'Raider lady' }, b1: { name: 'Tadeo Kress', role: 'Flamboyant merchant baron' },
    b2: { name: 'Imre Vask', role: 'Old-money heir, polite and dangerous' }, b3: { name: 'Lio Marrow', role: 'Fortress countess' }, b4: { name: 'Osk Bellan', role: 'Opportunist warden' }
  };
  F.TIERS = ['Common', 'Uncommon', 'Rare', 'Superior', 'Epic', 'Legendary', 'Mythic'];
  F.TCOL = ['#a4adb3', '#62c370', '#4b9ff2', '#ad74ec', '#f39043', '#ec5453', '#f4d04f'];
  F.NEED = [2, 3, 4, 5, 6, 7];               // units of tier i fused into one of tier i+1
  F.TPOW = [1, 2.6, 10, 52, 340, 2700, 25000]; // power of one unit per tier
  F.DIRECT = [2, 6, 30, 120, 600, 3500, 22000]; // gold per unit when a rival buys that tier outright
  F.TYPES = ['heavy', 'archer', 'swift', 'flyer'];
  F.BEATS = { heavy: 'swift', swift: 'archer', archer: 'flyer', flyer: 'heavy' };
  F.SPECIES = {
    heavy: { name: 'Boarguard', role: 'Heavy', blurb: 'Tusked shield-wall. Crushes swift raiders, but cannot reach flyers.' },
    archer: { name: 'Stagfolk', role: 'Archers', blurb: 'Antlered longbows. Shoot flyers from the sky, but get run down by swift troops.' },
    swift: { name: 'Foxblades', role: 'Swift', blurb: 'Fast duelists. Cut archers apart, but break on a shield-wall.' },
    flyer: { name: 'Owlkin', role: 'Flyers', blurb: 'Night-winged hunters. Strike heavy troops from above, but archers shoot them down.' }
  };
  F.ICON = {
    heavy: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z',
    archer: 'M6 2c7 3 9 7 9 10s-2 7-9 10c4-4 5-7 5-10S10 6 6 2zM2 11h16l-3-3h3l4 4-4 4h-3l3-3H2z',
    swift: 'M2 4h5l7 8-7 8H2l7-8zM10 4h5l7 8-7 8h-5l7-8z',
    flyer: 'M1 7c5 0 8 2 11 7 3-5 6-7 11-7-2 6-6 10-11 11C7 17 3 13 1 7z'
  };
  F.RANKS = ['', 'Camp', 'Hamlet', 'Village', 'Town', 'City', 'Citadel', 'Kingdom'];
  F.ROM = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  F.MATS = ['wood', 'stone', 'iron'];
  F.MATNAME = { wood: 'Timber', stone: 'Stone', iron: 'Iron' };
  F.WORKER = ['Peasant', 'Apprentice', 'Journeyman', 'Artisan', 'Master'];
  F.WNEED = [2, 3, 4, 5];
  F.WPOW = [1, 2.6, 8, 30, 120];
  F.GOODS = {
    blade: { name: 'Blades', price: [2, 6, 20, 70, 260, 1000, 4000], bld: 'forge' },
    potion: { name: 'Potions', price: [3, 8, 26, 90, 330, 1300, 5000], bld: 'alchemy' }
  };
  F.DAY = 90; F.PROTECT = 3; F.LAST = 30;
  F.MON = {
    heavy: ['Mud Trolls', 'Stonehide Brutes', 'Bog Ogres', 'Ironback Golems', 'Ash Giants', 'Titan Husks'],
    archer: ['Thorn Sprites', 'Briar Hunters', 'Bone Archers', 'Hex Slingers', 'Storm Callers', 'Star Weavers'],
    swift: ['Ridge Wolves', 'Ghoul Pack', 'Blink Stalkers', 'Shade Panthers', 'Dusk Reavers', 'Void Hounds'],
    flyer: ['Bat Swarm', 'Frostwing Harpies', 'Crag Wyverns', 'Thunder Rocs', 'Cinder Drakes', 'Sky Leviathans']
  };
  F.LAIRN = { heavy: 'Den', archer: 'Grove', swift: 'Warren', flyer: 'Roost' };
  F.LAIRPOW = [30, 260, 2000, 14000, 95000, 600000];
  F.NODEPOW = [25, 180, 1300, 9000];
  F.HERONAMES = ['Maren', 'Tollo', 'Iskra', 'Bram', 'Seyla', 'Quill', 'Dova', 'Rook', 'Ansel', 'Yara', 'Fenn', 'Liss'];
  F.TRAITS = {
    vanguard: { name: 'Vanguard', desc: '+20% party power' },
    pathfinder: { name: 'Pathfinder', desc: 'Marches 50% faster' },
    plunderer: { name: 'Plunderer', desc: '+60% gold from chests' },
    tactician: { name: 'Tactician', desc: 'Counter bonus raised from 50% to 100%' }
  };
  F.BOTS = [
    { name: 'Vesna Orl', title: 'Lady', pers: 'raider', color: '#e0533d' },
    { name: 'Tadeo Kress', title: 'Baron', pers: 'merchant', color: '#3fb6a8' },
    { name: 'Imre Vask', title: 'Highlord', pers: 'rusher', color: '#9a7cf4' },
    { name: 'Lio Marrow', title: 'Countess', pers: 'turtle', color: '#e39a2f' },
    { name: 'Osk Bellan', title: 'Warden', pers: 'opportunist', color: '#5b9be6' }
  ];
  F.PERS = {
    // Nobody else can fuse. Every rival lord has a talent of their own, and plays by it.
    raider: { label: 'Raider', inc: .65, aggr: .9, build: .7, gold0: 300, def: 1, talent: 'Blood Tithe', tdesc: 'Poor in gold. Every lair she clears and every hold she sacks swells her warband with fresh fighters.' },
    merchant: { label: 'Merchant', inc: 1.5, aggr: .15, build: .85, gold0: 300, def: .8, talent: 'Sellswords', tdesc: 'His army is hired. He buys off the dawn horde instead of fighting it, and a tenth of his men desert every dawn his purse is empty.' },
    rusher: { label: 'Old money', inc: 1.15, aggr: .3, build: 1.2, gold0: 900, def: 1, talent: 'Inheritance', tdesc: 'Lands with a Rare household guard on day one, but every replacement costs him far more than anyone else.' },
    turtle: { label: 'Fortress', inc: 1, aggr: 0, build: .9, gold0: 300, def: 2, talent: 'Stonewarden', tdesc: 'Never raids. Her walls count double, and every dawn they hold earns her extra renown.' },
    opportunist: { label: 'Opportunist', inc: 1.1, aggr: .5, build: .85, gold0: 400, def: 1, talent: 'Carrion Eye', tdesc: 'Watches for wounds. He marches on any hold that was breached or sacked that day, and hits it harder.' }
  };

  F.rng = function (seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  F.fmt = function (n) {
    if (!isFinite(n)) return '∞';
    n = Math.floor(n);
    if (n < 1000) return '' + n;
    const u = ['K', 'M', 'B', 'T']; let i = -1;
    while (n >= 1000 && i < u.length - 1) { n /= 1000; i++; }
    return (n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : n.toFixed(0)) + u[i];
  };
  F.army = function () { const a = {}; for (const t of F.TYPES) a[t] = [0, 0, 0, 0, 0, 0, 0]; return a; };
  F.cloneArmy = function (a) { const b = {}; for (const t of F.TYPES) b[t] = a[t].slice(); return b; };
  F.count = function (a) { let c = 0; for (const t of F.TYPES) for (const v of a[t]) c += v; return c; };
  F.rawPow = function (a, t) { let p = 0; for (let i = 0; i < 7; i++) p += a[t][i] * F.TPOW[i]; return p; };
  F.pow = function (a) { let p = 0; for (const t of F.TYPES) p += F.rawPow(a, t); return p; };
  F.maxTier = function (a) { let m = -1; for (const t of F.TYPES) for (let i = 0; i < 7; i++) if (a[t][i] > 0 && i > m) m = i; return m; };
  F.share = function (a) {
    const s = {}; let tot = 0;
    for (const t of F.TYPES) { s[t] = F.rawPow(a, t); tot += s[t]; }
    if (tot) for (const t of F.TYPES) s[t] /= tot;
    return s;
  };
  F.mainType = function (a) { const s = F.share(a); let best = F.TYPES[0]; for (const t of F.TYPES) if (s[t] > s[best]) best = t; return best; };
  // tact: extra counter bonus for the attacker (true means the Tactician trait, +0.5).
  F.counter = (a, d, tact) => F.BEATS[a] === d ? 1.5 + (tact === true ? 0.5 : (tact || 0)) : F.BEATS[d] === a ? 0.67 : 1;
  F.effPow = function (a, enemy, mult, tact) {
    const es = F.share(enemy); let tot = 0, p = 0;
    for (const t of F.TYPES) tot += es[t];
    for (const t of F.TYPES) {
      const r = F.rawPow(a, t); if (!r) continue;
      let m = 1;
      if (tot > 0) { m = 0; for (const e of F.TYPES) m += es[e] * F.counter(t, e, tact); }
      p += r * m;
    }
    return p * mult;
  };
  F.add = function (a, b) { for (const t of F.TYPES) for (let i = 0; i < 7; i++) a[t][i] += b[t][i]; };
  F.take = function (a, frac) {
    const b = F.army();
    for (const t of F.TYPES) for (let i = 0; i < 7; i++) {
      const n = frac >= 1 ? a[t][i] : Math.round(a[t][i] * frac);
      b[t][i] = n; a[t][i] -= n;
    }
    return b;
  };
  F.loss = function (a, frac, rnd) {
    if (frac <= 0) return 0;
    let lost = 0;
    for (const t of F.TYPES) for (let i = 0; i < 7; i++) {
      const n = a[t][i]; if (!n) continue;
      const k = Math.min(n, Math.floor(n * frac + rnd()));
      a[t][i] -= k; lost += k;
    }
    return lost;
  };
  /* Returns the outcome and the share of each side's troops lost. Losses are applied by the caller. */
  F.battle = function (att, am, def, dm, rnd, tact) {
    const A = F.effPow(att, def, am, tact), D = F.effPow(def, att, dm);
    if (D <= 0) return { win: true, A, D, ratio: 99, aL: 0, dL: 1 };
    if (A <= 0) return { win: false, A, D, ratio: 0, aL: 1, dL: 0 };
    const r = A * (0.9 + 0.2 * rnd()) / D, win = r >= 1, q = win ? 1 / r : r;
    const loserL = Math.min(1, 0.5 + 0.5 * (1 - q)), winnerL = 0.32 * q * q;
    return win ? { win, A, D, ratio: r, aL: winnerL, dL: loserL } : { win, A, D, ratio: r, aL: loserL, dL: winnerL };
  };
  F.monsterArmy = function (type, power, rnd) {
    const a = F.army(); let t = 0;
    for (let i = 6; i >= 0; i--) if (power / F.TPOW[i] >= 14) { t = i; break; }
    const other = F.TYPES[(F.TYPES.indexOf(type) + 1 + Math.floor(rnd() * 3)) % 4];
    a[type][t] = Math.max(1, Math.round(power * 0.78 / F.TPOW[t]));
    a[other][t] = Math.round(power * 0.22 / F.TPOW[t]);
    return a;
  };
})(FH);
