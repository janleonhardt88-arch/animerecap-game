'use strict';
/* Fusehold UI: panels, map camera and input, modals, save and boot. */
(function (F) {
  const $ = id => document.getElementById(id);
  const KEY = 'fusehold-save-v3';
  const TAU = Math.PI * 2;
  let S = null, W = null;
  let tab = 'map', sel = null, comp = null, holdSel = 'barracks', resetArm = false;
  const views = {};
  const cam = { x: 0, y: 0, z: 1.5 };
  let terrain = null, fogCv = null, holdHits = [];
  const mapCv = $('map'), mc = mapCv.getContext('2d'), holdCv = $('holdCv'), hc = holdCv.getContext('2d');
  const SHORT = ['Com', 'Unc', 'Rare', 'Sup', 'Epic', 'Leg', 'Myth'];

  function set(id, html) { if (views[id] !== html) { views[id] = html; $(id).innerHTML = html; if (/P$/.test(id)) tidy($(id)); } }
  // Cleaner panels: a panel's long explanation moves behind a small "?" in its header. Open panels are remembered by title.
  const helpOpen = new Set();
  function tidy(root) {
    for (const p of root.querySelectorAll('.panel')) {
      const kids = [...p.children], d = kids.find(c => c.tagName === 'P' && c.classList.contains('dim'));
      if (!d || d.textContent.length < 70 || d.querySelector('button')) continue;
      if (kids.slice(0, kids.indexOf(d)).some(c => c.matches('button, .row:not(.between), table, .tiers, .tablewrap'))) continue;
      const head = p.querySelector('h2, h3'); if (!head) continue;
      const key = head.textContent.trim().slice(0, 40);
      d.classList.add('help-text');
      const b = document.createElement('button'); b.className = 'help-btn'; b.type = 'button'; b.textContent = '?'; b.setAttribute('aria-label', 'Explain'); b.dataset.help = key;
      head.appendChild(b);
      if (helpOpen.has(key)) p.classList.add('show-help');
    }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.help-btn'); if (!b) return;
    const p = b.closest('.panel'), k = b.dataset.help;
    if (p.classList.toggle('show-help')) helpOpen.add(k); else helpOpen.delete(k);
  });
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const svg = (t, s) => '<svg class="ic" viewBox="0 0 24 24" width="' + (s || 16) + '" height="' + (s || 16) + '" aria-hidden="true"><path d="' + F.ICON[t] + '" fill="currentColor"/></svg>';
  const dis = b => b ? ' disabled' : '';
  const secs = s => s >= 60 ? Math.floor(s / 60) + 'm ' + String(Math.floor(s % 60)).padStart(2, '0') + 's' : Math.max(0, Math.ceil(s)) + 's';
  const beater = t => F.TYPES.find(x => F.BEATS[x] === t);
  function tiers(arr, labels, n) {
    n = n || arr.length;
    let h = '<div class="tiers" style="--n:' + n + '">';
    for (let i = 0; i < n; i++) {
      const v = Math.floor(arr[i]);
      h += '<div class="tier' + (v ? '' : ' zero') + '" style="--c:' + F.TCOL[i] + '"><b>' + F.fmt(v) + '</b><span>' + (labels ? labels[i] : SHORT[i]) + '</span></div>';
    }
    return h + '</div>';
  }
  function safe(fn, ...a) { try { const r = fn(...a); return r == null ? '' : r; } catch (err) { console.error(err); return ''; } }
  const subSel = {};
  const chip = (ok, txt) => '<span class="tag ' + (ok ? 'ok' : 'bad') + '">' + txt + '</span>';
  function odds(r) { return r >= 1.6 ? ['Sure win', 'ok'] : r >= 1.15 ? ['Likely win', 'ok'] : r >= 0.9 ? ['Coin flip', 'warn'] : ['Likely defeat', 'bad']; }

  /* ---------- HUD and strip ---------- */
  function hud() {
    set('hGold', F.fmt(S.gold)); set('hPow', F.fmt(F.power())); set('hArmy', F.troopsTotal() + '/' + F.cap()); set('hRen', F.fmt(S.renown));
    set('hDay', 'Day ' + S.day);
    set('hPhase', S.ended ? 'Trial over' : S.day <= F.PROTECT ? 'Warded' : 'Horde at dawn');
    for (const t of TABS) $('t-' + t).classList.toggle('dotted', (t === 'lord' && F.spFree() > 0) || F.ui.badges.some(b => b.tab === t && safe(b.fn)) || F.ui.subs.some(x => x.tab === t && x.badge && safe(x.badge)));
    $('hBar').style.width = (S.t / F.DAY * 100).toFixed(1) + '%';
  }
  const LSTATE = { home: ['At home', 'fusion answers you'], away: ['In the field', 'nothing fuses until you return'], hurt: ['Wounded', 'fusion is silent'] };
  function lordChip() {
    const st = F.lordState(), L = LSTATE[st], lp = st === 'away' && S.parties.find(q => q.id === S.lordParty);
    return '<button class="lord-chip ' + st + '" data-act="' + (lp ? 'focusp:' + lp.id : 'tab:lord') + '"><img src="art/p/lord.jpg" alt="" onerror="this.remove()"><span class="grow"><b>You, Lord of Fusehold</b> <span class="dim">level ' + S.lvl + '</span><small>' + L[0] + ' · ' +
      (st === 'hurt' ? L[1] + ' for ' + secs(F.lordHurt()) : lp ? (lp.mode === 'go' ? 'marching on ' + esc(W.byId[lp.target].name) : 'riding home') + ', ' + secs(F.eta(lp)) : L[1]) + '</small></span></button>';
  }
  let stripOpen = false; try { stripOpen = localStorage.getItem('fh-strip') === '1'; } catch (e) {}
  function strip() {
    let h = '', top = '';
    const inc = S.parties.filter(p => p.target === 'h0' && p.mode === 'go');
    for (const p of inc.slice(0, 2)) {
      const m = p.owner === 'm' ? 1 : F.bMult(F.bot(p.owner));
      const bc = F.emit('battleCalc', { side: p.owner === 'm' ? 'siege' : 'defend', kind: 'hold', e: W.byId.h0, party: p, hero: null, am: m * (p.am || 1), dm: F.dMult(), preview: true });
      const A = F.effPow(p.army, S.troops, bc.am), D = F.effPow(S.troops, p.army, bc.dm);
      h += '<button class="alert" data-act="focusp:' + p.id + '"><b>' + (p.owner === 'm' ? F.SPECIES[p.type].role + ' horde' : esc(F.bn(F.bot(p.owner)))) + '</b> reaches Fusehold in ' + secs(F.eta(p)) +
        '. Attack ' + F.fmt(A) + ' vs your defense ' + F.fmt(D) + (D < A ? '. Bring troops home!' : '.') + '</button>';
    }
    top = h; h = lordChip();
    const q = F.quest();
    if (q) {
      const done = F.questDone();
      h += '<div class="goal' + (done ? ' done' : '') + '"><span class="grow">Goal: ' + q.txt + ' <span class="dim">' + F.fmt(Math.min(q.prog(), q.need)) + '/' + F.fmt(q.need) + ' · +' + F.fmt(q.gold) + ' gold</span></span>' + (done ? '<button class="go sm" data-act="claim">Claim</button>' : '') + '</div>';
    }
    for (const fn of F.ui.strips) h += safe(fn);
    // Collapsed by default: one slim line. Attack warnings always stay visible.
    const st = F.lordState(), done = q && F.questDone(), news = /saga-now/.test(h);
    const line = st !== 'home' ? LSTATE[st][0] + (st === 'hurt' ? ' · ' + secs(F.lordHurt()) : '') : q ? 'Goal: ' + q.txt + ' ' + F.fmt(Math.min(q.prog(), q.need)) + '/' + F.fmt(q.need) : 'Lord level ' + S.lvl;
    const bar = '<div class="strip-min ' + st + '"><button class="strip-tog" data-act="striptog" aria-expanded="' + stripOpen + '"><img src="art/p/lord.jpg" alt="" onerror="this.remove()"><span class="grow">' + (stripOpen ? 'Hide details' : line) + '</span>' + (news && !stripOpen ? '<i class="pip"></i>' : '') + '<span class="chev">' + (stripOpen ? '▴' : '▾') + '</span></button>' +
      (!stripOpen && done ? '<button class="go sm" data-act="claim">Claim</button>' : !stripOpen && news ? '<button class="go sm" data-act="saga-now">Play ▸</button>' : '') + '</div>';
    set('strip', top + bar + (stripOpen ? h : ''));
  }

  /* ---------- map sheet ---------- */
  function selPos() {
    if (!sel) return null;
    if (sel.kind === 'party') { const p = S.parties.find(q => q.id === sel.id); return p ? { x: p.x * F.TS, y: p.y * F.TS } : null; }
    const e = W.byId[sel.id]; return { x: (e.x + 0.5) * F.TS, y: (e.y + 0.5) * F.TS };
  }
  function composeHTML(e) {
    const can = F.canChannel(), lead = !!comp.lead && can, pr = F.predict(e.id, comp.frac, comp.hero, lead), [label, cls] = odds(pr.ratio);
    let h = '<div class="sub">Hero</div><div class="row">';
    for (const hr of S.heroes) h += '<button class="chip' + (hr.id === comp.hero ? ' on' : '') + '" data-act="chero:' + hr.id + '"' + dis(hr.busy) + '>' + esc(hr.name) + ' <span class="dim">L' + hr.lvl + ' ' + F.TRAITS[hr.trait].name + '</span></button>';
    h += '</div><div class="sub">Troops to send</div><div class="row">';
    for (const f of [0.25, 0.5, 0.75, 1]) h += '<button class="chip' + (f === comp.frac ? ' on' : '') + '" data-act="cfrac:' + f + '">' + (f * 100) + '%</button>';
    h += '</div><div class="pred"><div><span class="dim">Your party</span><b>' + F.fmt(pr.A) + '</b><span class="dim">' + F.fmt(pr.n) + ' troops</span></div><div><span class="dim">Enemy</span><b>' + F.fmt(pr.D) + '</b><span class="dim">' + secs(pr.eta) + ' march</span></div><div><span class="tag ' + cls + '">' + label + '</span></div></div>';
    h += '<div class="sub">Who leads</div><div class="row"><button class="chip' + (lead ? '' : ' on') + '" data-act="clead:0">The hero alone</button><button class="chip lead' + (lead ? ' on' : '') + '" data-act="clead:1"' + dis(!can) + '>You, in person <span class="dim">+' + Math.round(F.lordLead() * 100) + '%</span></button></div>';
    h += '<p class="dim">' + (lead ? 'With you at the front the party hits ' + Math.round(F.lordLead() * 100) + '% harder and you learn three times as fast. But nothing fuses until you are home, Fusehold loses your +' + Math.round(F.lordAura() * 100) + '% on the wall, and a routed party brings you back wounded.'
      : !can ? (F.lordHurt() ? 'You are wounded and cannot ride yet.' : 'You are already in the field with another party.') + ' Troops you send are not at home to defend Fusehold.'
      : 'Troops you send are not at home to defend Fusehold until they return.') + '</p>';
    h += '<div class="row"><button class="grow" data-act="cancel">Cancel</button><button class="grow go" data-act="send"' + dis(!pr.n) + '>' + (lead ? 'Ride out' : 'Send party') + '</button></div>';
    return h;
  }
  function sheetHTML() {
    let h = '<button class="x" data-act="desel" aria-label="Close">×</button>';
    if (sel.kind === 'party') {
      const p = S.parties.find(q => q.id === sel.id); if (!p) { sel = null; return ''; }
      const own = p.owner === 'p', tgt = W.byId[p.target];
      h += '<h2>' + (own ? (p.lord ? 'You ride with this party' : 'Your party') + (F.heroOf(p) ? ' under ' + esc(F.heroOf(p).name) : '') : p.owner === 'm' ? 'Monster horde' : esc(F.bn(F.bot(p.owner))) + "'s army") + '</h2>';
      h += '<p>' + (p.mode === 'go' ? 'Marching to ' + esc(tgt.name) : 'Returning home') + ', ' + secs(F.eta(p)) + ' left. ' + F.fmt(F.count(p.army)) + ' troops, ' + F.fmt(F.pow(p.army)) + ' raw power.</p>';
      h += tiersRow(p.army);
      if (own && p.mode === 'go') h += '<button data-act="recall:' + p.id + '">Recall</button>';
      return h;
    }
    const e = W.byId[sel.id], st = S.ent[e.id];
    if (comp && comp.target === e.id) return h + '<h2>' + esc(e.name) + '</h2>' + composeHTML(e);
    if (e.kind === 'hold') {
      if (e.owner === 'p') {
        return h + '<h2>Fusehold <span class="dim">your ' + F.RANKS[S.b.hall] + '</span></h2><p>Defense at home: <b>' + F.fmt(F.garrisonDef()) + '</b>. Walls and towers add ' + Math.round((F.dMult() / F.pMult() - 1) * 100) + '%.</p><button class="go" data-act="tab:hold">Open the hold</button>';
      }
      const b = F.bot(e.owner), ward = S.day <= F.PROTECT, sh = b.shield > 0;
      if (b.dead) return h + '<h2 style="color:' + b.color + '">' + esc(e.name) + '</h2><p>Ruins. ' + esc(F.bn(b)) + ' is finished.</p>';
      h += '<h2 style="color:' + b.color + '">' + esc(e.name) + '</h2><p>' + esc(F.bn(b)) + ', ' + F.PERS[b.pers].label.toLowerCase() + '. A ' + F.RANKS[b.rank] + ' with ' + b.renown + ' renown.</p><p class="talent"><b>' + F.PERS[b.pers].talent + '.</b> ' + F.PERS[b.pers].tdesc + '</p>';
      h += '<p>Defense at home: <b>' + F.fmt(F.pow(b.army) * F.bDef(b)) + '</b>, mostly ' + F.SPECIES[b.type].name + ' ' + svg(b.type) + '. Sacking it takes 20% of their gold.</p><p class="talent">' + (b.rank <= 1 ? '<b>Win here leading in person and ' + esc(F.bn(b)) + ' is destroyed.</b>' : 'Lead the attack in person and a win razes their hold one rank (two if you rout them). At Camp, the next win destroys them.') + '</p>';
      h += ward ? '<p class="dim">Warded until day ' + (F.PROTECT + 1) + '.</p>' : sh ? '<p class="dim">Shielded for ' + secs(b.shield) + ' after a recent sack.</p>' : '<button class="go" data-act="compose">Attack</button>';
      return h;
    }
    if (e.kind === 'lair') {
      const bt = beater(e.type);
      h += '<h2>' + esc(e.name) + ' <span class="tag" style="color:' + F.TCOL[e.tier] + ';border-color:' + F.TCOL[e.tier] + '">tier ' + (e.tier + 1) + '</span></h2>';
      h += '<p>' + svg(e.type) + ' ' + F.SPECIES[e.type].role + ' monsters. Send ' + F.SPECIES[bt].name + ' ' + svg(bt) + ' for a 50% edge.</p>';
      if (st.cd > 0) return h + '<p class="dim">Cleared. New monsters move in within ' + secs(st.cd) + '.</p>';
      h += '<p>Strength <b>' + F.fmt(F.pow(st.army)) + '</b>. Chest: about ' + F.fmt(F.LAIRPOW[e.tier] * 0.4) + ' gold, grade ' + F.ROM[Math.min(4, e.tier)] + ' materials, and a chance of a hero, scroll or blueprint.' + (st.first ? '' : ' First clear: +' + (e.tier + 1) + ' renown.') + '</p>';
      return h + '<button class="go" data-act="compose">Send a party</button>';
    }
    const ownTxt = st.owner === 'p' ? 'You hold it.' : st.owner ? 'Held by ' + esc(F.ownerName(st.owner)) + '.' : 'Guarded by wild monsters.';
    const yieldTxt = e.res === 'gold' ? (F.nodeRate(e) * 3 * 60).toFixed(0) + ' gold' : (F.nodeRate(e) * 60).toFixed(0) + ' ' + F.MATNAME[e.res] + ' I';
    h += '<h2>' + esc(e.name) + '</h2><p>Yields ' + yieldTxt + ' a minute to its owner. ' + ownTxt + '</p>';
    if (st.owner === 'p') return h + '<p class="dim">Rivals may try to take it. Its guard has ' + F.fmt(F.pow(st.army)) + ' strength.</p>';
    return h + '<p>Guard strength <b>' + F.fmt(F.pow(st.army)) + '</b>, mostly ' + F.SPECIES[F.mainType(st.army)].role + ' ' + svg(F.mainType(st.army)) + '.</p><button class="go" data-act="compose">Capture</button>';
  }
  function tiersRow(a) {
    let h = '<div class="armyrow">';
    for (const t of F.TYPES) { const n = a[t].reduce((x, y) => x + y, 0); if (n) h += '<span class="tag">' + svg(t, 13) + ' ' + F.fmt(n) + ' ' + F.SPECIES[t].name + '</span>'; }
    return h + '</div>';
  }

  /* ---------- tab panels ---------- */
  function vHold() {
    const q = F.growReq();
    let h = '<div class="panel' + (holdSel === 'hall' ? ' sel' : '') + '"><div class="row between"><h2>' + F.RANKS[S.b.hall] + '</h2><span class="tag">rank ' + S.b.hall + ' of 7</span></div>';
    if (S.b.hall < 7) {
      h += '<p>Next: <b>' + F.RANKS[S.b.hall + 1] + '</b>. +10% troop power, fusion up to ' + F.TIERS[Math.min(6, S.b.hall + 2)] + ', higher building limits, wider sight.</p><div class="row">' +
        chip(S.gold >= q.gold, F.fmt(q.gold) + ' gold') +
        F.MATS.map(m => chip(S.mats[m][q.g] >= q.n, q.n + ' ' + F.MATNAME[m] + ' ' + F.ROM[q.g])).join('') +
        (q.lair >= 0 ? chip(S.stats.maxLair >= q.lair, 'Clear any lair') : '') +
        (q.renown ? chip(S.renown >= q.renown, q.renown + ' renown') : '') + F.gateList('grow').map(g => chip(g.ok, esc(g.label))).join('') +
        '</div><button class="go" data-act="grow"' + dis(!F.canGrow()) + '>Grow the hold</button>';
      if (S.b.hall >= 1) h += '<p class="dim">Materials of higher grades come from fusing grade I in the Trade tab, or from chests.</p>';
    } else h += '<p>Your hold is a Kingdom, the highest rank.</p>';
    h += '</div>';
    const order = [holdSel].concat(F.BORDER.filter(k => k !== holdSel)).filter(k => F.BLD[k]);
    for (const k of order) {
      const d = F.BLD[k], c = F.bCost(k), lvl = S.b[k];
      h += '<div class="panel bld' + (k === holdSel ? ' sel' : '') + '"><div class="row between"><h3>' + d.name + ' <span class="dim">level ' + lvl + '</span></h3><span class="dim">' + d.eff() + '</span></div>';
      if (lvl >= c.max) h += '<p class="dim">At the limit for a ' + F.RANKS[S.b.hall] + '. Grow the hold to build higher.</p>';
      else h += '<div class="row between"><span>' + chip(S.gold >= c.gold, F.fmt(c.gold) + ' gold') + chip(S.mats[c.mat][c.g] >= c.n, c.n + ' ' + F.MATNAME[c.mat] + ' ' + F.ROM[c.g]) + '</span><button data-act="build:' + k + '"' + dis(!F.canBuild(k)) + '>' + (lvl ? 'Upgrade' : 'Build') + '</button></div>';
      h += '</div>';
    }
    const wroom = F.wcap() - F.workCount();
    h += '<div class="panel"><div class="row between"><h2>Workers</h2><span class="tag">' + F.workCount() + ' / ' + F.wcap() + '</span></div><p class="dim">Peasants cost 5 gold. Fuse them into skilled craftsmen: the Forge and Alchemist work faster with better workers. Work power ' + F.fmt(F.workPow()) + '.</p>' +
      tiers(S.workers, F.WORKER.map(w => w.slice(0, 6))) +
      '<div class="row"><button class="grow" data-act="wrec:1"' + dis(wroom < 1 || S.gold < 5) + '>+1</button><button class="grow" data-act="wrec:5"' + dis(wroom < 5 || S.gold < 25) + '>+5</button><button class="grow" data-act="wrec:max"' + dis(wroom < 1 || S.gold < 5) + '>Max</button>' + (F.autoFuse() ? '' : '<button class="grow go" data-act="wfuse"' + dis(!F.canFuseWorkers()) + '>Fuse</button>') + '</div></div>';
    return h;
  }
  function vArmy() {
    const cap = F.fuseCap();
    const ch = F.canChannel();
    let h = '<div class="panel"><div class="row between"><h2>Your gift: Fusion</h2><span class="tag">' + F.troopsTotal() + ' / ' + F.cap() + ' troops</span></div>' +
      '<div class="gift ' + F.lordState() + '"><img src="art/p/lord.jpg" alt="" onerror="this.remove()"><span>' + (ch ? 'No other lord can do this. It works wherever you stand, so it works here, while you are home.' : F.lordHurt() ? '<b>You are wounded.</b> Nothing fuses for another ' + secs(F.lordHurt()) + '.' : '<b>You are in the field.</b> Nothing fuses in Fusehold until you ride back.') + '</span></div>' +
      '<p class="dim">2 Common fuse into 1 Uncommon, then 3, 4, 5, 6 and 7 per step. Each step is about 30% stronger than what went in and frees barracks space. Your ' + F.RANKS[S.b.hall] + ' can fuse up to <b style="color:' + F.TCOL[cap] + '">' + F.TIERS[cap] + '</b>.</p>' +
      (F.autoFuse() ? '' : '<button class="fuse" data-act="fuse"' + dis(!ch || !F.canFuse(S.troops)) + '>Fuse all troops</button>') +
      '<div class="auto-row"><span class="auto-k">Auto-fuse</span><div class="seg mini"><button class="' + (F.autoFuse() ? 'on' : '') + '" data-act="autofuse:1">On</button><button class="' + (F.autoFuse() ? '' : 'on') + '" data-act="autofuse:0">Off</button></div></div>' +
      '<div class="auto-row"><span class="auto-k">Auto-recruit<small>share of your gold, now and as it comes in, spent on ' + (F.autoMix() === 'all' ? 'every people you can recruit, split evenly' : F.SPECIES[S.starter].name) + '</small></span><div class="seg mini">' +
      [0, 0.25, 0.5, 0.75, 1].map(v => '<button class="' + (F.autoBuy() === v ? 'on' : '') + '" data-act="autobuy:' + v + '">' + (v ? Math.round(v * 100) + '%' : 'Off') + '</button>').join('') + '</div></div>' +
      (F.autoBuy() ? '<div class="auto-row"><span class="auto-k">Recruit</span><div class="seg mini"><button class="' + (F.autoMix() === 'all' ? '' : 'on') + '" data-act="automix:mine">' + F.SPECIES[S.starter].name + '</button><button class="' + (F.autoMix() === 'all' ? 'on' : '') + '" data-act="automix:all">All peoples</button></div></div>' : '') +
      (F.autoBuy() ? '<p class="auto-note">Spent so far: ' + F.fmt(S.autoSpent || 0) + ' gold' + (F.troopsTotal() >= F.cap() ? ' · barracks full, waiting for fusion or more Barracks' : '') + '</p>' : '') + '</div>';
    for (const t of F.TYPES) {
      const sp = F.SPECIES[t], open = F.canRecruit(t), cost = F.recruitCost(t), room = F.cap() - F.troopsTotal(), mx = Math.max(0, Math.min(Math.floor(S.gold / cost), room));
      h += '<div class="panel troop-panel"><div class="troop-head"><img class="troop-art" src="art/t/' + t + '.jpg" alt="" loading="lazy" onerror="this.remove()"><div class="grow"><h3>' + sp.name + ' <span class="dim">' + sp.role + (t === S.starter ? ' · yours' : '') + '</span></h3><span class="dim small">beats ' + F.SPECIES[F.BEATS[t]].role + ' ' + svg(F.BEATS[t], 12) + '</span></div></div>';
      h += '<p class="dim">' + sp.blurb + ' Recruits cost ' + cost + ' gold each.</p>';
      h += tiers(S.troops[t]);
      if (!open) h += '<p class="locked-note">Grow to a Hamlet to recruit them (6 gold each).</p>';
      else h += '<div class="row"><button class="grow" data-act="rec:' + t + ',1"' + dis(mx < 1) + '>+1 <span class="dim">' + cost + 'g</span></button><button class="grow" data-act="rec:' + t + ',10"' + dis(mx < 10) + '>+10</button><button class="grow go" data-act="rec:' + t + ',max"' + dis(mx < 1) + '>Max +' + F.fmt(mx) + '</button></div>';
      h += '</div>';
    }
    h += '<div class="panel"><div class="row between"><h2>Heroes</h2><span class="tag">' + S.heroes.length + ' / ' + F.heroSlots() + ' slots</span></div><p class="dim">Every party needs a hero. Heroes level up from battle.</p>';
    for (const hr of S.heroes) {
      const rl = F.relicOf(hr);
      h += '<div class="hero"><div class="row between"><span><b>' + esc(hr.name) + '</b> <span class="dim">level ' + hr.lvl + ', ' + F.TRAITS[hr.trait].name + ': ' + F.TRAITS[hr.trait].desc + '</span></span><span class="tag ' + (hr.busy ? '' : 'ok') + '">' + (hr.busy ? 'marching' : 'at home') + '</span></div>' +
        '<div class="row between"><span class="dim">' + (rl ? '<b style="color:' + F.TCOL[rl.tier] + '">' + F.relicName(rl) + '</b> ' + F.RELICS[rl.kind].desc(rl.tier) : 'No relic') + '</span><button class="sm" data-act="relicpick:' + hr.id + '"' + dis(!S.relics.length) + '>' + (rl ? 'Change' : 'Equip') + '</button></div></div>';
    }
    if (S.heroes.length < F.heroSlots()) h += '<button data-act="hire"' + dis(S.gold < F.hireCost()) + '>Hire a hero for ' + F.fmt(F.hireCost()) + ' gold</button>';
    else h += '<p class="dim">Upgrade the Tavern for more hero slots.</p>';
    h += '</div>';
    const loose = S.relics.filter(r => !S.heroes.some(x => x.relic === r.id));
    h += '<div class="panel"><div class="row between"><h2>Relics</h2><span class="tag">' + S.relics.length + ' owned</span></div><p class="dim">Relics drop from chests and events. Each hero carries one. Fuse two loose relics of the same kind and tier into one of the next tier.</p>';
    const grid = {};
    for (const r of loose) { const k = r.kind; grid[k] = grid[k] || [0, 0, 0, 0, 0]; grid[k][r.tier]++; }
    for (const k of F.RKINDS) if (grid[k]) h += '<div class="mat"><h3>' + F.RELICS[k].name + ' <span class="dim">' + F.RELICS[k].desc(0) + ' per tier</span></h3>' + tiers(grid[k], null, 5) + '</div>';
    if (!loose.length) h += '<p class="dim">No loose relics.</p>';
    h += '<button class="go" data-act="rfuse"' + dis(!F.canFuseRelics()) + '>Fuse relics</button></div>';
    const mine = S.parties.filter(p => p.owner === 'p');
    h += '<div class="panel"><h2>Parties in the field</h2>';
    if (!mine.length) h += '<p class="dim">None. Tap a lair, resource site or rival hold on the map to send one.</p>';
    for (const p of mine) h += '<div class="row between"><span>' + esc(F.heroOf(p) ? F.heroOf(p).name : 'Party') + ' <span class="dim">' + F.fmt(F.count(p.army)) + ' troops, ' + (p.mode === 'go' ? 'to ' + esc(W.byId[p.target].name) : 'returning') + ', ' + secs(F.eta(p)) + '</span></span><span class="row"><button class="sm" data-act="focusp:' + p.id + '">Show</button>' + (p.mode === 'go' ? '<button class="sm" data-act="recall:' + p.id + '">Recall</button>' : '') + '</span></div>';
    return h + '</div>';
  }
  function vTrade() {
    let h = '';
    for (const g of ['blade', 'potion']) {
      const G = F.GOODS[g], bl = S.b[G.bld], tr = F.trend(g), v = F.goodsValue(g);
      h += '<div class="panel"><div class="row between"><h2>' + G.name + '</h2><span class="row">' + chip(tr >= 1, 'trend ' + (tr >= 1 ? '+' : '') + ((tr - 1) * 100).toFixed(0) + '%') + chip(S.sat[g] > 0.7, 'demand ' + Math.round(S.sat[g] * 100) + '%') + '</span></div>';
      h += bl ? '<p class="dim">Your ' + F.BLD[G.bld].name + ' makes ' + (F.workRate(G.bld) * 60).toFixed(1) + ' Common ' + G.name.toLowerCase() + ' a minute. Fuse 2 into 1 of the next rank: it sells for about three times as much. Selling a lot at once lowers demand for a while.</p>' : '<p class="dim">Build a ' + F.BLD[G.bld].name + ' in the Hold tab to make ' + G.name.toLowerCase() + '.</p>';
      h += tiers(S.goods[g], G.price.map((_, t) => F.fmt(F.price(g, t)) + 'g'));
      h += '<div class="row">' + (F.autoFuse() ? '' : '<button class="grow" data-act="gfuse:' + g + '"' + dis(!F.canFuseGoods(g)) + '>Fuse</button>') + '<button class="grow go" data-act="sell:' + g + '"' + dis(v < 1) + '>Sell all +' + F.fmt(v) + '</button></div></div>';
    }
    h += '<div class="panel"><h2>Materials</h2><p class="dim">Buildings and growth need timber, stone and iron of rising grades. Buy grade I at 10 per gold, then fuse 3 into 1 of the next grade.</p>';
    for (const m of F.MATS) {
      h += '<div class="mat"><h3>' + F.MATNAME[m] + '</h3>' + tiers(S.mats[m], F.ROM.slice(0, 5).map(r => 'gr ' + r), 5) + '<div class="tiers fz" style="--n:5">';
      for (let g = 0; g < 4; g++) h += '<button class="sm" data-act="mfuse:' + m + ',' + g + '"' + dis(S.mats[m][g] < 3) + ' aria-label="Fuse ' + F.MATNAME[m] + ' grade ' + F.ROM[g] + '">' + F.ROM[g] + '→' + F.ROM[g + 1] + '</button>';
      h += '<span></span></div><div class="row"><span class="dim grow">Buy grade I</span><button class="sm" data-act="mbuy:' + m + ',100"' + dis(S.gold < 10) + '>100 for 10g</button><button class="sm" data-act="mbuy:' + m + ',1000"' + dis(S.gold < 100) + '>1K for 100g</button><button class="sm" data-act="mbuy:' + m + ',10000"' + dis(S.gold < 1000) + '>10K</button></div></div>';
    }
    return h + '</div>';
  }
  function vLord() {
    const free = F.spFree();
    let h = '<div class="panel"><div class="row between"><h2>Lord level ' + S.lvl + '</h2><span class="tag ' + (free ? 'ok' : '') + '">' + free + ' skill point' + (free === 1 ? '' : 's') + '</span></div>' +
      '<div class="xpbar"><i style="width:' + Math.min(100, S.xp / F.lvlNeed() * 100).toFixed(1) + '%"></i></div>' +
      '<p class="dim">' + F.fmt(S.xp) + ' / ' + F.fmt(F.lvlNeed()) + ' XP. Points come from lord levels (' + S.lvl + '), feats and shrines (' + S.bonusSp + ') and the Academy (' + S.b.academy + '). Deeper skills open as you spend points in a branch.</p></div>';
    for (const br of F.SKBR) {
      const B = F.SKILLS[br], spent = F.spBranch(br);
      h += '<div class="panel skbr" style="--bc:' + B.col + '"><div class="row between"><h2>' + B.name + '</h2><span class="dim">' + spent + ' points</span></div>';
      B.nodes.forEach((n, i) => {
        const r = F.sk(n.id), open = F.skOpen(n.id), pips = '<span class="pips">' + Array.from({ length: n.max }, (_, k) => '<i class="' + (k < r ? 'on' : '') + '"></i>').join('') + '</span>';
        h += '<div class="sknode' + (open ? '' : ' locked') + (r ? ' have' : '') + (i === 4 ? ' cap' : '') + '"><div class="grow"><b>' + n.name + '</b> ' + pips + '<span class="dim">' + (open ? n.desc : 'Needs ' + F.SKNEED[i] + (F.SKNEED[i] === 1 ? ' point' : ' points') + ' in ' + B.name) + '</span></div>' +
          '<button class="sm' + (F.canLearn(n.id) ? ' go' : '') + '" data-act="learn:' + n.id + '"' + dis(!F.canLearn(n.id)) + ' aria-label="Learn ' + n.name + '">' + (r >= n.max ? 'Max' : '+') + '</button></div>';
      });
      h += '</div>';
    }
    h += '<div class="panel"><div class="row between"><h2>Feats</h2><span class="tag">' + Object.keys(S.feats).length + ' / ' + F.FEATS.length + '</span></div><p class="dim">Each feat gives +1 skill point and +2 renown.</p><div class="feats">';
    for (const ft of F.FEATS) h += '<div class="feat' + (S.feats[ft.id] ? ' done' : '') + '"><b>' + ft.name + '</b><span class="dim">' + ft.txt + '</span></div>';
    h += '</div></div>';
    h += '<div class="panel"><div class="row between"><span class="dim grow">Reset all skills for ' + F.fmt(F.respecCost()) + ' gold.</span><button class="sm" data-act="respec"' + dis(!F.spSpent() || S.gold < F.respecCost()) + '>Reset skills</button></div>' +
      '<div class="row between"><span class="dim grow">Sound effects</span><button class="sm" data-act="sound">' + (sound ? 'On' : 'Off') + '</button></div>' +
      '<div class="row between"><span class="dim grow">Progress saves on this device.</span><button class="sm" data-act="reset">' + (resetArm ? 'Tap again to erase' : 'New game') + '</button></div></div>';
    return h;
  }
  function vRivals() {
    const rows = F.standings();
    let h = '<div class="panel"><h2>Renown table</h2><p class="dim">The trial ends on day ' + F.LAST + '. Score is renown plus 15 per hold rank.</p><div class="tablewrap"><table><thead><tr><th>#</th><th>Lord</th><th>Hold</th><th class="n">Renown</th><th class="n">Power</th></tr></thead><tbody>';
    rows.forEach((r, i) => {
      const hold = W.holds.find(x => x.owner === r.who), seen = F.seen(hold.x + 0.5, hold.y + 0.5);
      h += '<tr' + (r.who === 'p' ? ' class="me"' : '') + ' data-act="focus:' + hold.id + '"><td>' + (i + 1) + '</td><td><i class="dot" style="background:' + r.color + '"></i>' + (r.dead ? '<s>' + esc(r.name) + '</s> <span class="dim">destroyed</span>' : esc(r.name) + (r.pers ? ' <span class="dim">' + r.pers + '</span>' : '')) + '</td><td>' + (r.dead ? 'Ruins' : F.RANKS[r.rank]) + (seen ? '' : ' <span class="dim">unscouted</span>') + '</td><td class="n">' + F.fmt(r.renown) + '</td><td class="n">' + (r.who === 'p' || seen ? F.fmt(r.power) : '?') + '</td></tr>';
    });
    h += '</tbody></table></div></div><div class="panel"><h2>The other lords</h2><p class="dim">None of them can fuse. Each was given a different gift, and plays by it.</p>';
    S.bots.forEach((b, i) => { const P = F.PERS[b.pers]; h += '<div class="rival-card" data-act="focus:' + b.hold + '"><img src="art/p/b' + i + '.jpg" alt="" loading="lazy" onerror="this.remove()"><span class="grow"><b style="color:' + b.color + '">' + esc(F.bn(b)) + '</b> <span class="dim">' + P.label + '</span><small><b>' + P.talent + '.</b> ' + P.tdesc + '</small></span></div>'; });
    h += '</div><div class="panel"><h2>Diplomacy</h2><p class="dim">A pact stops a lord from attacking your hold and sites for ' + F.PACTDAYS + ' days, and stops you attacking theirs. Peaceful lords sign easily. Raiders only sign with a much stronger lord.</p>';
    for (const b of S.bots) {
      if (b.dead) continue;
      const left = F.pactLeft(b.id), will = F.pactWill(b), c = F.pactCost(b);
      h += '<div class="row between hero"><span class="grow"><i class="dot" style="background:' + b.color + '"></i><b>' + esc(F.bn(b)) + '</b> <span class="dim">' + F.PERS[b.pers].label + (b.grudge > 0 ? ', holds a grudge' : '') + '</span></span>' +
        (left > 0 ? '<span class="tag ok">pact ' + secs(left) + '</span>' : '<button class="sm' + (will ? ' go' : '') + '" data-act="pact:' + b.id + '"' + dis(!will || S.gold < c) + '>' + (will ? 'Pact ' + F.fmt(c) + 'g' : 'Refuses') + '</button>') + '</div>';
    }
    h += '</div><div class="panel"><h2>Chronicle</h2><ul class="feed">';
    for (const f of S.feed.slice(-50).reverse()) h += '<li class="' + f.cls + '"><span class="dim">D' + f.d + '</span> ' + esc(f.txt) + '</li>';
    return h + '</ul></div>';
  }

  /* ---------- sound: tiny synth, no files ---------- */
  let sound = true, actx = null;
  try { sound = localStorage.getItem('fusehold-sound') !== '0'; } catch (_) { /* optional */ }
  const SFX = { fuse: [[523, .06], [659, .06], [784, .06], [1047, .14]], win: [[392, .1], [523, .1], [659, .2]], lose: [[330, .14], [262, .14], [196, .26]],
    level: [[659, .08], [880, .08], [1175, .2]], coin: [[988, .05], [1319, .12]], build: [[196, .06], [262, .1]], event: [[440, .1], [554, .1], [440, .16]] };
  function sfx(name) {
    if (!sound || !SFX[name]) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      let t = actx.currentTime + 0.01;
      for (const [f, d] of SFX[name]) {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = name === 'lose' ? 'sawtooth' : 'triangle'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d + 0.02); t += d * 0.85;
      }
    } catch (_) { /* audio is optional */ }
  }

  /* ---------- modals and toasts ---------- */
  const mq = [];
  function modal(html, noOk, bv) { mq.push({ html, noOk, bv }); F.paused = true; if ($('modal').hidden) showNext(); }
  function overlay(html) { $('overlay').innerHTML = html; $('overlay').hidden = false; F.paused = true; }
  function overlayClose() { $('overlay').hidden = true; $('overlay').innerHTML = ''; F.paused = !$('modal').hidden; }
  function showNext() {
    const h = mq.shift();
    if (F.battleView && F.battleView.stop) safe(F.battleView.stop);
    if (!h) { $('modal').hidden = true; F.paused = !$('overlay').hidden; return; }
    $('modalBody').innerHTML = (h.bv && F.battleView ? '<canvas class="bv"></canvas>' : '') + h.html + (h.noOk ? '' : '<button class="go wide" data-act="ok">Continue</button>');
    $('modal').hidden = false; F.paused = true;
    const cv = $('modalBody').querySelector('canvas.bv');
    if (cv) safe(() => F.battleView.play(cv, h.bv));
  }
  let toastT = 0;
  function toast(m) { const e = $('toast'); e.textContent = m; e.className = 'show'; clearTimeout(toastT); toastT = setTimeout(() => { e.className = ''; }, 2200); }
  // Data for the animated battle view: who fought, with what, and how it ended.
  function bvData(kind, d, attWins, playerSide, attName, defName, attCol, defCol) {
    if (!d.snap) return null;
    return { kind, att: d.snap.att, def: d.snap.def, attWins, playerSide, attName, defName, attCol, defCol, aL: d.r ? d.r.aL : 0, dL: d.r ? d.r.dL : 0, A: d.r ? d.r.A : 0, D: d.r ? d.r.D : 0, boss: !!(d.party && d.party.boss), traits: (d.party && d.party.traits) || [], tier: d.e && d.e.tier, lairType: d.e && d.e.type };
  }
  const lootList = l => l && l.length ? '<ul class="loot"><li>' + l.map(esc).join('</li><li>') + '</li></ul>' : '';
  F.ev = function (type, d) {
    if (type === 'toast') toast(d);
    else if (type === 'event') { sfx('event'); modal('<p class="eyebrow">Event, day ' + S.day + '</p><h2>' + esc(d.title) + '</h2><p>' + esc(d.text) + '</p><div class="col0">' + d.choices.map((c, i) => '<button class="wide' + (i ? '' : ' go') + '" data-act="evc:' + i + '">' + esc(c.label) + (c.cost ? ' <span class="dim">' + F.fmt(c.cost) + ' gold</span>' : '') + '</button>').join('') + '</div>', true); }
    else if (type === 'feat') { sfx('level'); toast('Feat: ' + d.name + '. +1 skill point'); }
    else if (type === 'built') sfx('build');
    else if (type === 'fuse') { if (!d.auto) sfx('fuse'), toast('Fusion done: ' + F.fmt(d.made) + ' upgraded'); }
    else if (type === 'incoming') toast(F.bn(d) + ' is marching on Fusehold');
    else if (type === 'report') sfx(d.win ? 'win' : 'lose'), modal('<h2 class="' + (d.win ? 'win' : 'lose') + '">' + esc(d.title) + '</h2><div class="vs"><div><span class="dim">Your party</span><b>' + F.fmt(d.r.A) + '</b></div><div><span class="dim">Enemy</span><b>' + F.fmt(d.r.D) + '</b></div></div><p>' + (d.win ? 'Victory.' : 'Defeat. The survivors march home.') + ' You lost ' + F.fmt(d.lost) + ' of ' + F.fmt(d.sent) + ' troops.</p>' + lootList(d.loot), false, bvData(d.kind, d, d.win, 'att', 'Your party', d.e ? d.e.name : 'Enemy', '#f2c14e', d.kind === 'hold' && d.e ? F.ownerColor(d.e.owner) : '#d9473f'));
    else if (type === 'siege') sfx(d.win ? 'win' : 'lose'), modal('<h2 class="' + (d.win ? 'win' : 'lose') + '">' + (d.win ? 'Siege repelled: grade ' + d.grade : (d.party && d.party.name ? esc(d.party.name) : 'The horde') + ' broke in') + '</h2><div class="vs"><div><span class="dim">Horde</span><b>' + F.fmt(d.E) + '</b></div><div><span class="dim">Your defense</span><b>' + F.fmt(d.D) + '</b></div></div><p>' + (d.win ? 'Your defense was ' + d.dr.toFixed(1) + ' times the horde. Grade S needs 3 times, A needs 2.' : 'Troops on the march do not defend. Keep a strong garrison at home, build walls and towers, and field the people that counters the next horde.') + ' You lost ' + F.fmt(d.lost) + ' troops.</p>' + lootList(d.loot), false, bvData('siege', d, !d.win, 'def', d.party && d.party.name ? d.party.name : 'Horde', 'Fusehold', '#d9473f', '#f2c14e'));
    else if (type === 'defend') modal('<h2 class="' + (d.win ? 'win' : 'lose') + '">' + (d.win ? 'Fusehold held against ' : 'Fusehold was sacked by ') + esc(d.attacker) + '</h2><div class="vs"><div><span class="dim">Attack</span><b>' + F.fmt(d.r.A) + '</b></div><div><span class="dim">Your defense</span><b>' + F.fmt(d.r.D) + '</b></div></div><p>You lost ' + F.fmt(d.lost) + ' troops.' + (d.win ? ' +' + d.ren + ' renown.' : ' They took ' + F.fmt(d.take) + ' gold. Your hold is shielded for one day.') + '</p>', false, bvData('defend', d, !d.win, 'def', d.attacker, 'Fusehold', d.bot ? d.bot.color : '#d9473f', '#f2c14e'));
    else if (type === 'grow') sfx('level'), modal('<h2 class="win">Fusehold is now a ' + F.RANKS[d.rank] + '</h2><p>You are ' + ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'][d.place - 1] + ' on the island to reach this rank. +' + d.ren + ' renown.</p><p>Troops +10% power, fusion up to ' + F.TIERS[F.fuseCap()] + ', higher building limits' + (d.rank === 2 ? ', and you can recruit all four peoples' : '') + '.</p>' + (d.loot ? '<p>First-place chest:</p>' + lootList(d.loot) : ''));
    else if (type === 'end') {
      const pos = d.findIndex(r => r.who === 'p') + 1;
      modal('<h2 class="win">The trial is over</h2><p>You finished <b>' + ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'][pos - 1] + '</b> of six lords.</p><ol class="loot">' + d.map(r => '<li>' + esc(r.name) + ', ' + F.RANKS[r.rank] + ', ' + F.fmt(r.renown) + ' renown</li>').join('') + '</ol><p class="dim">The Arbiter will now judge you. After that you can keep playing: the hordes keep coming.</p>');
    }
  };

  /* ---------- actions ---------- */
  function act(a) {
    const i = a.indexOf(':'), k = i < 0 ? a : a.slice(0, i), v = i < 0 ? '' : a.slice(i + 1);
    let err = null;
    switch (k) {
      case 'tab': tab = v; resetArm = false; showTab(); break;
      case 'pick': F.pick(v); $('start').hidden = true; centerHome(); save(); break;
      case 'fuse': if (!F.canChannel()) err = 'Only you can fuse, and you are not there.'; else if (!F.fuse().made) err = 'Nothing to fuse yet.'; break;
      case 'rec': { const [t, n] = v.split(','); err = F.recruit(t, n === 'max' ? 'max' : +n); break; }
      case 'wrec': err = F.recruitWorkers(v === 'max' ? 'max' : +v); break;
      case 'wfuse': if (!F.canChannel()) err = 'Only you can fuse, and you are not there.'; else if (!F.fuseWorkers()) err = 'Nothing to fuse yet.'; break;
      case 'build': err = F.build(v); if (!err) toast(F.BLD[v].name + ' is now level ' + S.b[v]); break;
      case 'grow': err = F.grow(); break;
      case 'mfuse': { const [m, g] = v.split(','); F.fuseMat(m, +g); break; }
      case 'mbuy': { const [m, n] = v.split(','); err = F.buyMat(m, +n); break; }
      case 'gfuse': if (!F.canChannel()) err = 'Only you can fuse, and you are not there.'; else F.fuseGoods(v); break;
      case 'sell': { const g = F.sell(v); if (g > 0) toast('Sold for ' + F.fmt(g) + ' gold'); break; }
      case 'hire': err = F.hire(); break;
      case 'desel': sel = null; comp = null; break;
      case 'compose': { const h = S.heroes.find(x => !x.busy); if (!h) { err = 'Every hero is out. Wait for a party to return, or hire another hero.'; break; } comp = { target: sel.id, hero: h.id, frac: 0.5 }; break; }
      case 'chero': if (comp) comp.hero = +v; break;
      case 'striptog': stripOpen = !stripOpen; try { localStorage.setItem('fh-strip', stripOpen ? '1' : '0'); } catch (e) {} break;
      case 'automix': F.setAutoMix(v); break;
      case 'cfrac': if (comp) comp.frac = +v; break;
      case 'clead': if (comp) comp.lead = v === '1'; break;
      case 'send': if (comp) { err = F.send(comp.target, comp.hero, comp.frac, !!comp.lead && F.canChannel()); if (!err) { toast(comp.lead ? 'You ride out. Fusion sleeps until you return.' : 'Party sent'); comp = null; } } break;
      case 'cancel': comp = null; break;
      case 'recall': F.recall(+v); toast('Party recalled'); break;
      case 'focus': { const e = W.byId[v]; tab = 'map'; showTab(); sel = { kind: 'ent', id: v }; comp = null; centerOn(e.x + 0.5, e.y + 0.5); break; }
      case 'focusp': { const p = S.parties.find(q => q.id === +v); if (p) { tab = 'map'; showTab(); sel = { kind: 'party', id: p.id }; comp = null; centerOn(p.x, p.y); } break; }
      case 'claim': F.claim(); sfx('coin'); break;
      case 'learn': err = F.learn(v); if (!err) sfx('level'); break;
      case 'respec': err = F.respec(); if (!err) toast('Skills reset'); break;
      case 'pact': err = F.pact(v); if (!err) toast('Pact signed'); break;
      case 'rfuse': { const n = F.fuseRelics(); if (n) { sfx('fuse'); toast(n + ' relic' + (n > 1 ? 's' : '') + ' fused'); } break; }
      case 'relicpick': {
        const hr = S.heroes.find(x => x.id === +v); if (!hr) break;
        const list = S.relics.slice().sort((a, b) => b.tier - a.tier);
        modal('<h2>Relic for ' + esc(hr.name) + '</h2><div class="col0"><button class="wide" data-act="equip:' + hr.id + ',0">None</button>' + list.map(r => { const o = S.heroes.find(x => x.relic === r.id); return '<button class="wide" data-act="equip:' + hr.id + ',' + r.id + '"><b style="color:' + F.TCOL[r.tier] + '">' + F.relicName(r) + '</b> <span class="dim">' + F.RELICS[r.kind].desc(r.tier) + (o ? ', on ' + esc(o.name) : '') + '</span></button>'; }).join('') + '</div>', true);
        break;
      }
      case 'equip': { const [hid, rid] = v.split(','); err = F.equip(+hid, +rid || null); showNext(); break; }
      case 'evc': { const r = F.choose(+v); if (r && r.err) err = r.err; else { showNext(); if (r) toast(r.msg); } break; }
      case 'autofuse': F.setAutoFuse(v === undefined ? !F.autoFuse() : v === '1'); break;
      case 'autobuy': F.setAutoBuy(+v); break;
      case 'sound': sound = !sound; try { localStorage.setItem('fusehold-sound', sound ? '1' : '0'); } catch (_) { /* optional */ } if (sound) sfx('coin'); break;
      case 'ok': showNext(); break;
      case 'sub': { const [t, id] = v.split(','); subSel[t] = id; break; }
      case 'oclose': overlayClose(); break;
      case 'home': centerHome(); break;
      case 'zin': cam.z *= 1.25; break;
      case 'zout': cam.z /= 1.25; break;
      case 'reset': if (resetArm) { resetArm = false; newGame(); } else resetArm = true; break;
      default: if (F.ui.acts[k]) { try { const r = F.ui.acts[k](v); if (typeof r === 'string') err = r; } catch (e2) { console.error(e2); } }
    }
    if (err) toast(err);
    render();
  }
  let down = null;
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest('[data-act]');
    down = b && !b.disabled ? { a: b.dataset.act, x: e.clientX, y: e.clientY, t: Date.now() } : null;
  });
  document.addEventListener('pointerup', e => {
    if (down && Math.abs(e.clientX - down.x) < 12 && Math.abs(e.clientY - down.y) < 12 && Date.now() - down.t < 900) act(down.a);
    down = null;
  });
  document.addEventListener('pointercancel', () => { down = null; });
  document.addEventListener('keydown', e => {
    const b = e.target.closest && e.target.closest('[data-act]');
    if ((e.key === 'Enter' || e.key === ' ') && b && !b.disabled) { e.preventDefault(); act(b.dataset.act); }
  });

  /* ---------- map camera and input ---------- */
  function resizeCanvas(cv) {
    const r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    return { w: r.width, h: r.height, d };
  }
  function centerOn(x, y) { cam.x = x * F.TS; cam.y = y * F.TS; }
  function centerHome() { const h = W.byId.h0; centerOn(h.x + 0.5, h.y + 0.5); cam.z = 1.5; }
  function clampCam() { const M = F.N * F.TS; cam.z = Math.max(0.45, Math.min(3, cam.z)); cam.x = Math.max(0, Math.min(M, cam.x)); cam.y = Math.max(0, Math.min(M, cam.y)); }
  const ptrs = new Map(); let drag = null, pinch = null, moved = false;
  mapCv.addEventListener('pointerdown', e => {
    try { mapCv.setPointerCapture(e.pointerId); } catch (_) { /* pointer capture is optional */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) { drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y }; moved = false; }
    else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), z: cam.z }; moved = true; }
  });
  mapCv.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2 && pinch) { const [a, b] = [...ptrs.values()]; cam.z = pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d; }
    else if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 7) moved = true;
      if (moved) { cam.x = drag.cx - dx / cam.z; cam.y = drag.cy - dy / cam.z; }
    }
  });
  function ptrUp(e) {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size === 0) { if (!moved && e.type === 'pointerup') tapMap(e); drag = null; pinch = null; }
    else if (ptrs.size === 1) { const [a] = [...ptrs.values()]; drag = { x: a.x, y: a.y, cx: cam.x, cy: cam.y }; pinch = null; }
  }
  mapCv.addEventListener('pointerup', ptrUp);
  mapCv.addEventListener('pointercancel', ptrUp);
  mapCv.addEventListener('wheel', e => { e.preventDefault(); cam.z *= e.deltaY < 0 ? 1.12 : 1 / 1.12; }, { passive: false });
  function tapMap(e) {
    const r = mapCv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    const wx = cam.x + (sx - r.width / 2) / cam.z, wy = cam.y + (sy - r.height / 2) / cam.z, TS = F.TS;
    let best = null, bd = 26 / cam.z;
    for (const p of S.parties) {
      if (p.owner !== 'p' && p.owner !== 'm' && p.target !== 'h0' && !F.seen(p.x, p.y)) continue;
      const d = Math.hypot(p.x * TS - wx, p.y * TS - wy); if (d < bd * 0.8) { bd = d; best = { kind: 'party', id: p.id }; }
    }
    if (!best) for (const en of W.ents) {
      if (!F.seen(en.x + 0.5, en.y + 0.5)) continue;
      const d = Math.hypot((en.x + 0.5) * TS - wx, (en.y + 0.5) * TS - wy); if (d < bd) { bd = d; best = { kind: 'ent', id: en.id }; }
    }
    sel = best; comp = null; render();
  }
  function updateFog() {
    if (!F.fogDirty && fogCv) return;
    F.fogDirty = false;
    const N = F.N;
    if (!fogCv) { fogCv = document.createElement('canvas'); fogCv.width = fogCv.height = N; }
    const fc = fogCv.getContext('2d'), img = fc.createImageData(N, N);
    for (let k = 0; k < N * N; k++) { const o = k * 4; img.data[o] = 13; img.data[o + 1] = 17; img.data[o + 2] = 25; img.data[o + 3] = S.fog[k] ? 0 : 238; }
    fc.putImageData(img, 0, 0);
  }
  function drawMap(t) {
    const { w, h, d } = resizeCanvas(mapCv), c = mc, TS = F.TS;
    c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = '#173b52'; c.fillRect(0, 0, w, h);
    clampCam();
    c.save(); c.translate(w / 2, h / 2); c.scale(cam.z, cam.z); c.translate(-cam.x, -cam.y);
    c.imageSmoothingEnabled = true; c.drawImage(terrain, 0, 0);
    c.setLineDash([5, 5]); c.lineWidth = 2;
    for (const p of S.parties) if (p.owner === 'p' || (p.target === 'h0' && p.mode === 'go')) {
      c.strokeStyle = p.owner === 'p' ? 'rgba(242,193,78,.75)' : 'rgba(232,96,95,.75)';
      c.beginPath(); c.moveTo(p.x * TS, p.y * TS); for (let i = p.seg + 1; i < p.path.length; i++) c.lineTo(p.path[i].x * TS, p.path[i].y * TS); c.stroke();
    }
    c.setLineDash([]);
    const list = W.ents.filter(e => F.seen(e.x + 0.5, e.y + 0.5)).sort((a, b) => a.y - b.y);
    for (const e of list) {
      const x = (e.x + 0.5) * TS, y = (e.y + 0.5) * TS + 8;
      if (e.kind === 'hold') {
        const b = e.owner === 'p' ? null : F.bot(e.owner);
        F.drawHold(c, x, y, b ? b.rank : S.b.hall, F.ownerColor(e.owner), S.day <= F.PROTECT || (b ? b.shield > 0 : S.shield > 0));
      } else if (e.kind === 'lair') F.drawLair(c, x, y, e.tier, e.type, S.ent[e.id].cd > 0, t);
      else F.drawNode(c, x, y, e.res, S.ent[e.id].owner ? F.ownerColor(S.ent[e.id].owner) : null);
    }
    updateFog(); c.drawImage(fogCv, 0, 0, F.N * TS, F.N * TS);
    if (cam.z > 0.75) {
      c.font = '600 10px Sora,system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (const e of W.holds) {
        if (!F.seen(e.x + 0.5, e.y + 0.5)) continue;
        const x = (e.x + 0.5) * TS, y = (e.y + 0.5) * TS + 20, tw = c.measureText(e.name).width + 10;
        c.fillStyle = 'rgba(17,22,31,.78)'; c.fillRect(x - tw / 2, y - 7, tw, 14);
        c.fillStyle = F.ownerColor(e.owner); c.fillText(e.name, x, y + 0.5);
      }
    }
    for (const p of S.parties) {
      const hostile = p.owner === 'm' || (p.owner !== 'p' && p.target === 'h0');
      if (p.owner !== 'p' && !hostile && !F.seen(p.x, p.y)) continue;
      F.drawParty(c, p.x * TS, p.y * TS + 6, F.ownerColor(p.owner), F.mainType(p.army), 0, t, p.owner === 'm');
    }
    const sp = selPos();
    if (sp) { c.strokeStyle = '#f2c14e'; c.lineWidth = 2.5 / cam.z; c.beginPath(); c.arc(sp.x, sp.y, 19, 0, TAU); c.stroke(); }
    for (const fn of F.ui.mapLayers) { c.save(); safe(fn, c, t, { cam, TS, w, h }); c.restore(); }
    c.restore();
    const light = 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, Math.max(0, S.t / F.DAY)));
    if (light < 0.75) { c.fillStyle = 'rgba(10,16,40,' + (0.5 * (0.75 - light)) + ')'; c.fillRect(0, 0, w, h); }
    for (const fn of F.ui.screenLayers) { c.save(); safe(fn, c, t, w, h); c.restore(); }
  }
  function drawHold(t) {
    const { w, h, d } = resizeCanvas(holdCv);
    hc.setTransform(d, 0, 0, d, 0, 0);
    holdHits = F.drawHoldScene(hc, w, h, S, t, holdSel);
  }
  holdCv.addEventListener('pointerup', e => {
    const r = holdCv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = Infinity;
    for (const hit of holdHits) { const dd = Math.hypot(hit.x - x, hit.y - y); if (dd < hit.r && dd < bd) { bd = dd; best = hit.k; } }
    if (best) { holdSel = best; $('vHold').scrollTop = 0; render(); }
  });

  /* ---------- render ---------- */
  const TABS = ['map', 'hold', 'army', 'lord', 'trade', 'rivals'];
  function showTab() {
    for (const t of TABS) {
      $('v' + t[0].toUpperCase() + t.slice(1)).hidden = t !== tab;
      $('t-' + t).className = t === tab ? 'on' : '';
    }
  }
  F.ui.sub('hold', 'hold', 'Hold', vHold, { order: -10 });
  F.ui.sub('army', 'troops', 'Troops', vArmy, { order: -10 });
  F.ui.sub('lord', 'skills', 'Skills', vLord, { order: -10 });
  F.ui.sub('trade', 'market', 'Market', vTrade, { order: -10 });
  F.ui.sub('rivals', 'rivals', 'Rivals', vRivals, { order: -10 });
  function subsOf(t) { return F.ui.subs.filter(x => x.tab === t).sort((a, b) => (a.order || 0) - (b.order || 0)); }
  function panelHTML(t) {
    const subs = subsOf(t), cur = subs.find(x => x.id === subSel[t]) || subs[0];
    let h = '';
    if (subs.length > 1) h += '<div class="seg">' + subs.map(x => '<button class="' + (x === cur ? 'on' : '') + (x.badge && safe(x.badge) ? ' dotted' : '') + '" data-act="sub:' + t + ',' + x.id + '">' + esc(x.label) + '</button>').join('') + '</div>';
    h += safe(cur.fn);
    for (const sec of F.ui.sections.filter(x => x.tab === t && (!x.sub || x.sub === cur.id)).sort((a, b) => a.order - b.order)) h += safe(sec.fn);
    return h;
  }
  function sheetExtra() {
    if (!sel || sel.kind !== 'ent' || comp) return '';
    const e = W.byId[sel.id]; let h = '';
    for (const fn of F.ui.sheets) h += safe(fn, e, S.ent[e.id]);
    return h;
  }
  function render() {
    if (!S) return;
    hud(); strip();
    if (!$('start').hidden) set('startExtra', F.ui.startSections.map(fn => safe(fn)).join(''));
    if (tab === 'map') { if (sel) { $('sheet').hidden = false; set('sheet', sheetHTML() + sheetExtra()); if (!sel) $('sheet').hidden = true; } else $('sheet').hidden = true; }
    else set(tab + 'P', panelHTML(tab));
  }
  function save() { try { if (S) localStorage.setItem(KEY, JSON.stringify(S)); } catch (_) { /* storage can be blocked */ } }
  function attach() { S = F.state(); W = F.world(); terrain = F.renderTerrain(W); fogCv = null; F.fogDirty = true; }
  function newGame() {
    F.newGame((Date.now() % 1e9) >>> 0); attach();
    sel = null; comp = null; tab = 'map'; mq.length = 0; $('modal').hidden = true; $('overlay').hidden = true; F.paused = false;
    showTab(); centerHome(); $('start').hidden = false; save();
  }
  function start(data) {
    let d = data && data.S;
    if (!d) { try { d = JSON.parse(localStorage.getItem(KEY)); } catch (_) { d = null; } }
    if (d && F.load(d)) { attach(); $('start').hidden = !!S.starter; showTab(); centerHome(); }
    else newGame();
    let last = performance.now(), acc = 0, sacc = 0;
    function frame(now) {
      const dt = Math.min(0.5, (now - last) / 1000); last = now;
      if (S.starter && !F.paused) F.tick(dt);
      acc += dt; sacc += dt;
      if (acc >= 0.25) { acc = 0; render(); }
      if (sacc >= 5) { sacc = 0; save(); }
      if (tab === 'map') drawMap(now); else if (tab === 'hold') drawHold(now);
      requestAnimationFrame(frame);
    }
    if (S.pending) F.ev('event', S.pending);
    render(); requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else last = performance.now(); });
  }
  Object.assign(F.ui, { toast, modal, next: showNext, overlay, overlayClose, sfx, esc, svg, tiers, chip, secs, dis, render, newGame, save,
    goto(t, sub) { tab = t; if (sub) subSel[t] = sub; showTab(); render(); },
    focus(id) { act('focus:' + id); },
    tab: () => tab, curSub: t => { const subs = subsOf(t || tab); return (subs.find(x => x.id === subSel[t || tab]) || subs[0] || {}).id; },
    selected: () => sel });
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ S: F.state() }));
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
})(FH);
