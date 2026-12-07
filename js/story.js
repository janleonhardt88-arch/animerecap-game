'use strict';
/* Fusehold module: story. The Saga: a prologue, six acts and an epilogue told in short visual-novel scenes,
   act objectives with rewards, bonds with Kaya, Brann and Henk, and a Memories replay list.
   Scenes queue in S.x.story.q and play in the overlay when nothing else is open. Without a DOM they resolve instantly. */
(function (F) {
  const PROPHET = 'The Tide Prophet';
  const BOND_IDS = ['lt', 'brann', 'henk'];
  const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
  const ord = n => ORD[n - 1] || n + 'th';

  /* ---------- saved state ---------- */
  const init = () => ({ v: 1, act: 0, seen: {}, order: [], q: [], flags: {}, bonds: { lt: 0, brann: 0, henk: 0 }, obj: {}, claimed: {}, ctx: {}, rk: null, boss: 0, brannId: null, tadeoDay: 0 });
  F.ext('story', init);
  const fixed = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
  function my() {
    const S = F.state(); if (!S) return null;
    S.x = S.x || {};
    let st = S.x.story;
    if (!st || typeof st !== 'object') st = S.x.story = init();
    if (fixed && fixed.has(st)) return st;
    const d = init();
    for (const k in d) if (st[k] === undefined || st[k] === null && d[k] !== null) st[k] = d[k];
    if (!Array.isArray(st.q)) st.q = [];
    if (!Array.isArray(st.order)) st.order = [];
    st.q = st.q.filter(x => x && SC[x.id]);
    for (const b of BOND_IDS) st.bonds[b] = Math.max(0, Math.min(5, +st.bonds[b] || 0));
    if (fixed) fixed.add(st);
    return st;
  }
  const flag = n => { const st = my(); return !!(st && st.flags[n]); };
  const bond = id => { const st = my(); return st ? Math.max(0, Math.min(5, st.bonds[id] || 0)) : 0; };
  const brannIn = () => flag('brann'), henkIn = () => flag('henk');
  const bot = id => { const S = F.state(); return S && S.bots ? S.bots.find(b => b.id === id) : null; };
  const bname = id => (F.CAST[id] && F.CAST[id].name) || (bot(id) ? bot(id).name : 'A rival');
  const huntGold = k => { try { return F.huntRate() * k; } catch (e) { return 0; } };
  const chat = (who, text) => { try { if (F.chat) F.chat(who, text); } catch (e) { /* optional */ } };
  const toast = t => { try { F.ui.toast(t); } catch (e) { /* stub */ } };
  function maxTier() {
    const S = F.state(); let m = F.maxTier(S.troops);
    for (const p of S.parties) if (p.owner === 'p') m = Math.max(m, F.maxTier(p.army));
    return m;
  }
  const nodesHeld = () => { const S = F.state(), W = F.world(); return W.nodes.filter(e => S.ent[e.id] && S.ent[e.id].owner === 'p').length; };

  /* ---------- bonds: small permanent bonuses ---------- */
  const BONDS = {
    lt: { name: 'Kaya', role: 'Lieutenant', per: 3, what: 'troop power' },
    brann: { name: 'Brann', role: 'Second-in-command', per: 4, what: 'hold defense' },
    henk: { name: 'Old Henk', role: 'Steward', per: 6, what: 'forge and alchemist output' }
  };
  F.mod('power', () => 1 + 0.03 * bond('lt'));
  F.mod('defense', () => 1 + 0.04 * bond('brann'));
  F.mod('work', () => 1 + 0.06 * bond('henk'));
  F.mod('price', () => { const st = my(), S = F.state(); return st && S && st.tadeoDay >= S.day ? 1.12 : 1; });
  function raise(id, n) {
    const st = my(); if (!st) return;
    if (id === 'brann' && !brannIn()) return;
    if (id === 'henk' && !henkIn()) return;
    const add = n === undefined ? 1 : n; if (!add) return;
    const old = bond(id), nv = Math.min(5, old + add);
    if (nv === old) return;
    st.bonds[id] = nv;
    const B = BONDS[id], txt = B.name + ' bond ' + nv + ': +' + B.per * nv + '% ' + B.what;
    F.log(txt + '.', 'me'); toast(txt);
    F.emit('story:bond', { id, level: nv });
  }

  /* ---------- small effect helpers ---------- */
  const gold = n => { const S = F.state(); S.gold = Math.max(0, S.gold + Math.round(n)); };
  function setPact(id) { const S = F.state(), b = bot(id); if (!b) return; S.pacts[id] = Math.max(S.pacts[id] || 0, S.clock + F.PACTDAYS * F.DAY); b.grudge = 0; }
  function setFlag(n) { const st = my(); if (st) st.flags[n] = F.state().day; }

  /* ---------- the cast on stage ---------- */
  const COL = { lord: '#f2c14e', lt: '#62c370', brann: '#e8605f', henk: '#c49a5a', arbiter: '#8cc8ff', quillon: '#c77dff', prophet: '#3fc1b0', chat: '#8cc8ff' };
  F.BOTS.forEach((b, i) => { COL['b' + i] = b.color; });
  const nameOf = w => w === 'lord' ? 'You' : w === 'chat' ? 'Zone chat' : (F.CAST[w] && F.CAST[w].name) || w;
  const roleOf = w => w === 'lord' ? 'Lord of Fusehold' : w === 'chat' ? 'public, unfortunately' : (F.CAST[w] && F.CAST[w].role) || '';

  /* ---------- rival lines ---------- */
  const BL = {
    held: { b0: 'Your fence bites, Fusehold. Good. I hate easy prey.', b1: 'A misunderstanding! My soldiers took a wrong turn. Into your walls. Twice.',
      b2: 'Impressive. I shall have to stop testing you and start trying.', b3: 'You hold walls well. I respect walls.', b4: 'Wow, okay, bad timing on my part. No hard feelings? Great.' },
    lost: { b0: 'Thanks for the gold, little Lord. I will be back for the rest.', b1: 'Nothing personal, my friend. Your gold simply looked lonely.',
      b2: 'Do not take it personally. My family has been taking things for nine generations.', b3: 'Walls first, Fusehold. Then ambition.', b4: 'No hard feelings! I mean, I have none. Yours are your business.' },
    beaten: { b0: 'Enjoy it. Raiders never forget a face. Especially a smug one.', b1: 'My velvet! Not the velvet! ...Fine. We will talk business later.',
      b2: 'How common. I suppose that is your whole brand.', b3: 'You breached my walls. I will build higher ones and think of you.', b4: 'Ha! Ha. Good one. Can I have some of it back? No? Worth asking.' },
    first: { b0: 'First again. Catch up, mud-Lord, or get out of the way.', b1: 'First! Commemorative mugs are already on sale at the Exchange.',
      b2: 'First, naturally. One tries not to make it look effortless. One fails.', b3: 'First, and our walls are taller than yours. Both facts matter.', b4: 'First! Wow! I honestly did not think that would work.' },
    pact: { b0: 'A pact. Fine. I will raid someone softer. There is always someone softer.', b1: 'Partners! I am having it engraved on something gold.',
      b2: 'A pact. How civilised. It will make the ending more elegant.', b3: 'A pact is a wall made of words. I approve of walls.', b4: 'A pact! Love it. I will honour it right up until the end.' }
  };
  const rankLine = r => d => d && d.place === 1 ? 'Announcement: Fusehold is the FIRST hold to reach ' + F.RANKS[r] + '.' : 'Fusehold reaches ' + F.RANKS[r] + '. Placement: ' + ord((d && d.place) || 2) + '.';

  /* ---------- scenes ---------- */
  // Line: [who, mood, text, if] or { w, m, t, if, c: [{ l, fx, r: [lines], if }] }. who '' is narration, 'chat' uses mood as the handle.
  const SC = {};
  function scene(id, act, title, bg, lines, opt) { SC[id] = Object.assign({ id, act, title, bg, lines }, opt || {}); }
  const ch = (w, m, t, c, iff) => ({ w, m, t, c, if: iff });

  scene('lightfall', 0, 'Lightfall', 'void', [
    ['', '', 'Every eighteenth birthday ends the same way: a white flash, a falling feeling, and a place called the Trial Isles.'],
    ['lord', 'neutral', 'Mine started with a cough. Eighteen years of cough. Then the Lightfall hit, and for the first time ever, I could breathe.'],
    ['lord', 'happy', 'Healed. Free. Still broke. Some things the light cannot fix.'],
    ['arbiter', 'neutral', 'Arrival logged. Rolling calling.'],
    ['arbiter', 'neutral', 'Calling: LORD. Odds: one in ten thousand. Unique talent: FUSION.'],
    ['lord', 'shock', 'Wait. Lord? Me? The orphan who sold blood for bread money?'],
    ['arbiter', 'neutral', 'You receive one clearing, one Heartstone, ten recruits and three days of warding. Luck is not included.']
  ]);
  scene('trash', 0, 'The Trash Recruits', 'clearing', [
    ['', '', 'The clearing had a glowing rock, a lot of mud, and ten recruits who looked like they had lost a fight with the mud.'],
    ['lt', 'neutral', 'Kaya, your lieutenant. These are your troops, my lord. All Common grade.'],
    ['lord', 'neutral', 'Common as in "salt of the earth"?'],
    ['lt', 'neutral', 'Common as in the lowest grade the Trial hands out. One of them is holding his spear upside down.'],
    ['chat', 'goldspur_heir', 'new Lord just spawned with ten Commons lol. my family sent me forty Uncommons and a cook'],
    ['chat', 'ruin_rat', 'rolling Lord and getting Commons is like winning a horse and it is a goat'],
    ['lord', 'happy', 'Laugh now. Fusion turns two weaklings into one less-weak thing. Then I do it again. And again.'],
    ch('lt', 'neutral', 'Your first order, my lord?', [
      { l: 'Welcome aboard, Kaya. We make this work.', fx: () => raise('lt', 1), r: [['lt', 'happy', '...Yes, my lord. We will.']] },
      { l: 'Check their pockets for coins.', fx: () => gold(30), r: [['lt', 'neutral', 'Thirty coppers, a button and a tooth. I am keeping the tooth\'s owner on probation.']] }
    ])
  ], { chain: true });

  scene('a1_fuse', 1, 'Two Become One', 'clearing', [
    ['', '', 'I pushed two recruits together and thought very hard about the word "more".'],
    ['', '', 'Light. A sound like a cork leaving a bottle. One soldier stood where two had been: taller, steadier, mildly confused.'],
    ['lt', 'shock', 'He is Uncommon now. He is holding the spear the right way up.'],
    ['lord', 'happy', 'Two idiots in, one mild genius out. I am going to be so rich.'],
    ['lt', 'neutral', 'Rich, my lord?'],
    ['lord', 'neutral', 'Strong. I meant strong. Rich is a side effect.']
  ]);
  scene('a1_chat', 1, 'The Zone Chat', 'clearing', [
    ['', '', 'The Trial gives every zone a public chat. Ours filled up fast, mostly with opinions about me.'],
    ['chat', 'goldspur_heir', 'fusehold still alive? cute'],
    ['b1', 'happy', 'Darlings, be kind to the poor Lord. Pity is terrible for prices.'],
    ['chat', 'ruin_rat', 'fusehold lord bought their armour from a scarecrow'],
    ['lord', 'angry', 'The scarecrow gave me a discount, ruin_rat. The scarecrow respects me.'],
    ['lt', 'neutral', 'Should I write down their names, my lord?'],
    ['lord', 'happy', 'Underline them.']
  ]);
  scene('a1_lair', 1, 'First Chest', 'battlefield', [
    ['', '', 'Our first lair. The monsters inside were weak. So were we. We were weak harder.'],
    ['lt', 'happy', 'Cleared, my lord. Nobody lost an arm. Well. Nobody lost a whole arm.'],
    ['lord', 'happy', 'And the CHEST. Look at it. It has a lock. Things with locks have value.'],
    ['lt', 'neutral', 'You are smiling at the chest more than you smiled at the victory.'],
    ch('lord', 'neutral', 'The chest never talks back. What do I do with it?', [
      { l: 'Share it: every soldier gets a coin.', fx: () => { gold(-10); raise('lt', 1); }, r: [['lt', 'happy', 'They will remember that. So will I.']] },
      { l: 'Mine. All mine. For the hold, obviously.', fx: () => gold(40), r: [['lt', 'neutral', 'Obviously, my lord.']] }
    ])
  ]);
  scene('a1_build', 1, 'Roofs', 'hold', [
    ['lord', 'neutral', 'I built Barracks, a word that here means "four walls and a roof that mostly agrees with them".'],
    ['lt', 'happy', 'The troops are grateful, my lord. One of them cried.'],
    ['lord', 'neutral', 'Out of gratitude?'],
    ['lt', 'neutral', 'He got a splinter. But also gratitude.']
  ]);
  scene('a1_hamlet', 1, 'A Hamlet', 'hold', [
    ['arbiter', 'neutral', rankLine(2)],
    ['chat', 'goldspur_heir', 'first?? with COMMONS??', d => d && d.place === 1],
    ['chat', 'iron_ines', 'I always believed in the Fusehold Lord. Please notice me.', d => d && d.place === 1],
    ['chat', 'ruin_rat', d => ord((d && d.place) || 2) + ' place. congrats on participating', d => !d || d.place !== 1],
    ['lord', 'happy', 'A Hamlet. Now we can recruit all four peoples. Diversity hire speedrun.'],
    ['lt', 'neutral', 'The other Lords will start watching us.'],
    ['lord', 'neutral', 'Let them watch. Watching is free. Everything else, I charge for.']
  ]);
  scene('a1_eve', 1, 'The Last Warded Night', 'night', [
    ['', '', 'On the third night the ward over the clearing went thin, like old glass. You could see the sea through it.'],
    ['arbiter', 'neutral', 'Notice: warding expires at dawn. Hordes begin. Rival Lords may attack. Have a pleasant night.'],
    ['lt', 'neutral', 'The scouts saw lights on the water. Lanterns. Moving in rows.'],
    ['lord', 'neutral', 'Fishermen?'],
    ['lt', 'neutral', 'Fishermen do not sing, my lord.'],
    ch('lord', 'neutral', 'Right. Orders, then.', [
      { l: 'Double the watch. I take the first shift.', fx: () => raise('lt', 1), r: [['lt', 'happy', '...Then I will take it with you.']] },
      { l: 'Everyone sleep. Beauty rest is strategy.', r: [['lt', 'neutral', 'Then you should sleep twice as long, my lord.'], ['lord', 'shock', 'Was that a joke? Kaya, was that a joke?']] }
    ])
  ]);

  scene('a2_wards', 2, 'The First Dawn', 'coast', [
    ['arbiter', 'neutral', 'Warding expired. Welcome to the actual Trial.'],
    ['', '', 'The tide pulled back like a breath. Things walked out of it wearing seaweed and someone else\'s armour.'],
    ['lt', 'shock', 'A horde, my lord. Every dawn from now on, they say.'],
    ['prophet', 'neutral', 'Little Lord of the mud. The tide has noticed you. That is not a compliment.'],
    ['lord', 'shock', 'Who said that? Kaya, did the sea just talk?'],
    ['lt', 'neutral', 'I would prefer not to answer that, my lord.'],
    ['lord', 'angry', 'Everyone home. Garrison up. Nobody fights a talking ocean on an empty stomach.']
  ]);
  scene('a2_siege', 2, 'Fence Versus Sea', 'battlefield', [
    ['', '', 'They hit us at sunrise. Our walls were mostly fence, but the troops behind them were mostly stubborn.'],
    ['lt', 'happy', d => 'Repelled, my lord. Grade ' + (d && d.grade || 'C') + '.', d => d && d.win],
    ['lord', 'happy', d => d.grade === 'S' ? 'Grade S. S for Stunning. S for Salary.' : 'Grade A? I have never had an A in my life. I am framing this.', d => d && d.win && (d.grade === 'S' || d.grade === 'A')],
    ['lord', 'neutral', d => 'Grade ' + d.grade + '. A pass. My old teachers would faint.', d => d && d.win && d.grade !== 'S' && d.grade !== 'A'],
    ['lt', 'shock', 'They broke through, my lord. We lost gold, and some good people.', d => !d || !d.win],
    ['lord', 'angry', 'Fine. Tomorrow the fence gets a fence.', d => !d || !d.win],
    ['', '', 'And through all of it, one soldier never stopped shouting. Even when we were winning. Especially then.']
  ]);
  scene('a2_brann', 2, 'Brann', 'hold', [
    ['brann', 'happy', 'MY LORD! I AM BRANN! YOU FUSED ME OUT OF FOUR GUYS AND NOW THERE IS ENOUGH OF ME TO LEAD!'],
    ['lord', 'shock', 'You are one of the recruits?'],
    ['brann', 'happy', 'THREE FARMHANDS AND A BELL-RINGER. I GOT THE BELL-RINGER\'S LUNGS.'],
    ['lt', 'neutral', 'He held the gate alone for a full minute, my lord. He has earned a command.'],
    ch('lord', 'neutral', 'A hero made of leftovers. My kind of hero.', [
      { l: 'Welcome, Brann. You are my second.', fx: () => raise('brann', 1), r: [['brann', 'happy', 'I WILL NOT LET YOU DOWN. I WILL NOT LET ANYONE SLEEP EITHER.']] },
      { l: 'Can you say that at a normal volume?', fx: () => raise('lt', 1), r: [['brann', 'neutral', '...THIS IS MY NORMAL VOLUME.'], ['', '', 'Kaya laughed so hard she had to sit down. First time I ever saw it.']] }
    ])
  ], { chain: true });
  scene('a2_defend', 2, 'Uninvited', 'battlefield', [
    ['', '', d => bname(d.b) + ' marched on Fusehold.'],
    { w: d => d.b, m: d => d.win ? 'angry' : 'happy', t: d => (d.win ? BL.held : BL.lost)[d.b] || 'Next time, Fusehold.' },
    ['lord', 'happy', 'And that is why the fence has a fence.', d => d.win],
    ['brann', 'happy', 'THEY RAN! COME BACK! I WAS NOT FINISHED YELLING!', d => d.win && brannIn()],
    ['lord', 'angry', 'They took my gold. MY gold. I had plans for that gold. I had named some of it.', d => !d.win],
    ['lt', 'neutral', 'We rebuild, my lord. Then we visit them.', d => !d.win]
  ]);
  scene('a2_sack', 2, 'Return Visit', 'battlefield', [
    ['', '', d => 'We sacked ' + (d.hold || 'a rival hold') + '. Their vault door opened with a sound I will hear in my happiest dreams.'],
    { w: d => d.b, m: 'angry', t: d => BL.beaten[d.b] || 'This is not over.' },
    ['brann', 'happy', 'LOOK AT ALL THIS GOLD! CAN WE KEEP IT? WE ARE KEEPING IT.', () => brannIn()],
    ch('lord', 'neutral', 'Decisions, decisions.', [
      { l: 'Keep every coin.', fx: () => raise('brann', 1), r: [['lord', 'happy', 'Every. Single. Coin. I am naming the biggest one Gerald.']] },
      { l: 'Send a tenth back with a polite note.', fx: d => { gold(-(d && d.take || 0) * 0.1); F.gainRenown(3); }, r: [['chat', 'iron_ines', 'fusehold sacked a hold and sent CHANGE back?? classy']] }
    ])
  ]);
  scene('a2_rivalfirst', 2, 'The Leaderboard', 'exchange', [
    ['arbiter', 'neutral', d => 'Announcement: ' + bname(d.b) + ' is the FIRST lord to reach ' + F.RANKS[d.r] + '.'],
    { w: d => d.b, m: 'happy', t: d => BL.first[d.b] || 'First!' },
    ['lord', 'angry', 'The leaderboard announces every first. It does not announce seconds. I checked.'],
    ['lt', 'neutral', 'We take the next one, my lord.']
  ]);
  scene('m_rare', 2, 'Rare Air', 'hold', [
    ['', '', 'Four Uncommons in, one Rare out. Blue light. The kind they put on posters.'],
    ['lt', 'shock', 'My lord, that is a Rare. Heirs pay fortunes for those.'],
    ['lord', 'happy', 'And I made one out of leftovers. Somebody write this down.'],
    ['chat', 'goldspur_heir', 'who sold fusehold a rare'],
    ['chat', 'ruin_rat', 'nobody. they MADE it. i am scared']
  ]);

  scene('a3_henk', 3, 'Old Henk', 'hold', [
    ['', '', 'On day seven an old man walked into the hold, looked at our stockpiles, and sighed like a kettle.'],
    ['henk', 'neutral', 'Who keeps your books?'],
    ['lord', 'neutral', 'What books?'],
    ['henk', 'angry', 'That is what I was afraid of. Henk. Steward, smith, accountant. Forty years in the trade.'],
    ['lt', 'neutral', 'He fixed the gate hinge while he was talking, my lord.'],
    ch('henk', 'neutral', 'I do not work for free, and I do not work for "exposure". I work for coin.', [
      { l: () => 'Pay a month up front (' + F.fmt(henkPay()) + ' gold).', fx: () => { gold(-henkPay()); raise('henk', 1); }, r: [['henk', 'happy', 'Paid in advance. Now I am suspicious and loyal. Good combination.']] },
      { l: 'How about a share of future profits?', r: [['henk', 'neutral', 'I have heard that one before. I will take it, but I am writing it down.']] }
    ])
  ]);
  const henkPay = () => Math.min(F.state().gold, Math.round(Math.max(100, huntGold(20))));
  scene('a3_forge', 3, 'Two Dull Blades', 'hold', [
    ['henk', 'neutral', 'A forge. Good. Now watch. Two dull blades...'],
    ['', '', 'He held them together and looked at me. I fused them. One blade came out, sharper than both.'],
    ['henk', 'happy', 'Forty years I hammered steel, and you do it with a squint. Sell those, then we fuse again.'],
    ['lord', 'happy', 'Fusion economics. Two cheap things become one expensive thing. It is basically a crime.'],
    ['henk', 'neutral', 'It is basically a business. Different paperwork.']
  ], { fx: () => raise('henk', 1) });
  scene('a3_quillon', 3, 'The Exchange', 'exchange', [
    ['quillon', 'happy', 'Welcome to the Exchange, darling! Lot one: goods from Fusehold, the Lord everyone laughs at!'],
    ['quillon', 'neutral', 'Do I hear forty? Fifty? Sold, to the baron pretending he does not need them!'],
    ['lord', 'happy', 'I love her. Is it legal to love an auctioneer?'],
    ['quillon', 'happy', 'Everything is legal at my auctions, darling. I take ten percent of it.'],
    ['henk', 'neutral', 'Seven percent. I read the contract.', () => henkIn()],
    ['quillon', 'shock', '...Seven percent. For Fusehold. Who brought a steward to an auction?', () => henkIn()]
  ]);
  scene('a3_copycat', 3, 'Copycats', 'exchange', [
    ['quillon', 'neutral', 'Bad news, darling. Every Lord on the island copied your goods. Prices are down fifteen percent.'],
    ['lord', 'angry', 'Copied? With what? They cannot fuse!'],
    ['henk', 'neutral', 'They cannot fuse. They can hammer. Badly, in bulk.'],
    ch('lord', 'neutral', 'Then we answer.', [
      { l: 'Out-craft them. Higher tiers only.', fx: () => raise('henk', 1), r: [['henk', 'happy', 'Finally, a Lord who understands quality. I may tear up. I will not.']] },
      { l: () => 'Undercut them. Dump the stock (+' + F.fmt(dumpGold()) + ' gold).', fx: () => gold(dumpGold()), r: [['quillon', 'happy', 'Ruthless! I adore ruthless. It sells.']] }
    ])
  ]);
  const dumpGold = () => Math.round(Math.max(300, huntGold(45)));
  scene('a3_tadeo', 3, 'The Velvet Proposal', 'exchange', [
    ['b1', 'happy', 'Fusehold! My friend, my rival, my future partner. Tadeo Kress. The velvet is real.'],
    ['b1', 'neutral', 'A proposal. At Quillon\'s auction I bid on your goods. Loudly. Absurdly. The crowd panics and bids higher.'],
    ['lord', 'neutral', 'And what do you get?'],
    ['b1', 'happy', 'Joy, my friend. And a modest finder\'s fee. Basically nothing. Barely a yacht.'],
    ['henk', 'angry', 'Never trust a man in that much velvet.', () => henkIn()],
    ch('lord', 'neutral', 'A bidding war against myself. Tempting.', [
      { l: 'Deal. Sale prices +12% for 4 days.', fx: () => { const st = my(), S = F.state(); st.tadeoDay = S.day + 3; setFlag('tadeoAlly'); const b = bot('b1'); if (b) b.gold += 200; }, r: [['b1', 'happy', 'Ha! Partners! I will have the mugs printed.']] },
      { l: 'No deal. My prices stay honest.', fx: () => { raise('henk', 1); raise('lt', henkIn() ? 0 : 1); }, r: [['henk', 'happy', 'Honest prices and dishonest neighbours. Story of my life.', () => henkIn()], ['lt', 'happy', 'Good answer, my lord.', () => !henkIn()]] }
    ])
  ]);
  scene('a3_village', 3, 'A Village', 'hold', [
    ['arbiter', 'neutral', rankLine(3)],
    ['lord', 'happy', 'A Village. We have a well. The well has a bucket. The bucket has a guard.'],
    ['brann', 'happy', 'NOBODY TOUCHES THE BUCKET.', () => brannIn()],
    ['lt', 'neutral', 'People say "the Fusehold" now, my lord. Like it is a place, not a joke.'],
    ['lord', 'neutral', 'It is both. That is our brand.']
  ]);

  scene('a4_imre', 4, 'Old Money', 'throne', [
    ['', '', 'Imre Vask arrived with twelve guards, a carriage, and the smile of a man who has never paid full price.'],
    ['b2', 'neutral', 'Lord of Fusehold. Delightful hold. Very... rustic. I will be brief: I want your talent.'],
    ['lord', 'neutral', 'It is not for sale. It is a talent. It is in me.'],
    ['b2', 'happy', 'Then teach my smiths. Name a sum. My family has bought rivers. A recipe is nothing.'],
    ['b2', 'neutral', 'Refuse, and I will be very sad. My sadness tends to arrive with soldiers.'],
    ch('lord', 'neutral', 'Think fast. Think greedy. Think... no, think.', [
      { l: 'Not for sale. Not to you, not ever.', fx: () => { const b = bot('b2'); if (b) b.grudge = F.DAY * 3; setFlag('imreGrudge'); raise('lt', 1); raise('brann', 1); }, r: [['b2', 'neutral', 'How brave. How very expensive of you.'], ['brann', 'happy', 'HE LEFT! I WAS ABOUT TO LOOM AT HIM!', () => brannIn()]] },
      { l: () => 'Name a price, then double it (+' + F.fmt(imreGold()) + ').', fx: () => { const g = imreGold(), b = bot('b2'); gold(g); if (b) b.gold += g * 2; setPact('b2'); F.state().stats.pacts = (F.state().stats.pacts || 0) + 1; setFlag('imreDeal'); }, r: [['b2', 'happy', 'Wonderful. Money solves everything. Eventually.'], ['lt', 'neutral', 'My lord. What exactly did you sell him?'], ['lord', 'happy', 'A lesson. He just does not know it yet.']] }
    ])
  ]);
  const imreGold = () => Math.round(Math.max(3000, huntGold(120)));
  scene('a4_pressure', 4, 'Pressure', 'hold', [
    ['', '', 'Two days later the iron price doubled. My scouts found Vask banners on the road. Then Osk Bellan sent a fruit basket.', () => !flag('imreDeal')],
    ['b4', 'happy', 'No hard feelings, Fusehold! Imre is paying me to be mean to you for a bit. It is just a job.', () => !flag('imreDeal')],
    ['brann', 'angry', 'LET THEM COME. I HAVE BEEN WARMING UP MY YELL.', () => !flag('imreDeal') && brannIn()],
    ['lt', 'neutral', 'We will hold, my lord. We always do.', () => !flag('imreDeal')],
    ['', '', 'Imre\'s smiths tried my "method". They hammered two blades together and got one bent blade and a lawsuit.', () => flag('imreDeal')],
    ['b2', 'angry', 'You sold me a trick, Fusehold.', () => flag('imreDeal')],
    ['lord', 'happy', 'I sold you exactly what you asked for: a lesson. Lesson one: fusion is not a recipe.', () => flag('imreDeal')],
    ['b2', 'neutral', 'Then I shall have to take the cook. Enjoy our pact. It ends, you know.', () => flag('imreDeal')]
  ], { fx: () => { if (flag('imreDeal')) { const b = bot('b2'); if (b) b.grudge = F.DAY * 4; } else { const b = bot('b4'); if (b) b.grudge = F.DAY * 2; } } });
  scene('a4_tadeo', 4, 'The Schemer', 'exchange', [
    ['b1', 'happy', 'Partner! Our little auction game made us both disgracefully rich. A gift, for the road.', () => flag('tadeoAlly')],
    ['', '', 'He handed me a gilded banner. The most tasteful thing he owned, which is not saying much.', () => flag('tadeoAlly')],
    ['b1', 'neutral', 'Free advice too: Imre is buying everyone. Everyone except me. I am far too expensive.', () => flag('tadeoAlly')],
    ['b1', 'neutral', 'Fusehold. You turned down my auction scheme. I wept into my velvet. Twice.', () => !flag('tadeoAlly')],
    ch('b1', 'happy', 'So: friendship instead. A free pact. Imre is buying everyone, and I prefer you alive.', [
      { l: 'Fine. Pact. Keep the velvet off my walls.', fx: () => { setPact('b1'); F.state().stats.pacts = (F.state().stats.pacts || 0) + 1; setFlag('tadeoAlly'); }, r: [['b1', 'happy', 'Wonderful! I will tell everyone we are best friends. It raises my prices.']] },
      { l: 'No thanks. I stay poor and suspicious.', r: [['b1', 'neutral', 'Suspicious is good. Poor is a choice.']] }
    ], () => !flag('tadeoAlly'))
  ], { fx: () => { if (flag('tadeoAlly') && !flag('banner')) { setFlag('banner'); F.addRelic('banner', 2); } } });
  scene('a4_pact', 4, 'Words for Walls', 'throne', [
    ['arbiter', 'neutral', d => 'Pact registered: Fusehold and ' + bname(d.b) + '. Mutual non-aggression. Violations are not possible.'],
    { w: d => d.b, m: 'neutral', t: d => BL.pact[d.b] || 'A pact, then.' },
    ['lord', 'neutral', 'Five days without a knife in my back. That is practically a honeymoon.']
  ]);
  scene('m_epic', 4, 'She Spoke', 'hold', [
    ['', '', 'Orange light this time. The fused soldier stood up, looked at me, and said: "Thank you, my lord."'],
    ['lt', 'shock', 'She spoke. Commons grunt. Uncommons nod. An Epic... talks, my lord.'],
    ['lord', 'neutral', 'Then I should probably learn her name.'],
    ['lt', 'happy', 'Tamsin. She used to bake bread. Back home.'],
    ['lord', 'shock', 'Back home? Kaya, how do you know that?'],
    ['lt', 'neutral', '...Later, my lord. Ask me later.']
  ]);

  scene('a5_crowns', 5, 'Crowns', 'throne', [
    ['arbiter', 'neutral', d => 'Midpoint review. Fusehold: once the lowest-rated Lord in the zone. Current place: ' + ord((d && d.pos) || 3) + '.'],
    ['chat', 'goldspur_heir', 'how is the mud lord first. i have a COOK', d => d && d.pos === 1],
    ['chat', 'ruin_rat', 'fusehold fell off. told you. goat.', d => !d || d.pos !== 1],
    ['lord', 'happy', 'Lowest-rated to contender in seventeen days. Somebody throw me a parade. A small one. Free.'],
    ['lt', 'neutral', 'The troops ask about you, my lord. They want to know why you are kind to them.'],
    ['lord', 'shock', 'I am not kind. I am efficient. Kindness is efficient.'],
    ['lt', 'happy', '...Of course, my lord.']
  ]);
  scene('a5_town', 5, 'A Town', 'hold', [
    ['arbiter', 'neutral', rankLine(4)],
    ['', '', 'A Town. With streets. With a tavern that serves soup that tastes like soup.'],
    ['brann', 'happy', 'I GOT US A TOWN CRIER! IT IS ME. I AM THE TOWN CRIER.', () => brannIn()],
    ['lord', 'happy', 'Rank four. Somewhere, goldspur_heir is chewing on his cook.']
  ]);
  scene('a5_memory', 5, 'Borrowed Names', 'night', [
    ['', '', 'A Superior archer found me at the gate. She was crying. Not hurt. Remembering.'],
    ['lt', 'neutral', 'Every fusion keeps a little of each person, my lord. At high grades the memories add up. They remember home.'],
    ['lord', 'shock', 'Home. Our world. They are not units. They came through the Lightfall like me.'],
    ['lt', 'neutral', 'The ones who rolled no calling at all. The Trial hands them to Lords as recruits. Spare parts.'],
    ['lord', 'angry', 'So I have been stacking people.'],
    ch('lt', 'neutral', 'You have been making them stronger than anyone ever bothered to. What now?', [
      { l: 'They keep their names. Every one.', fx: () => { raise('lt', 1); raise('brann', 1); }, r: [['lt', 'happy', 'I will start a roll. It will be long. Good.']] },
      { l: 'We keep fusing. Strong is how they get home.', fx: () => { raise('henk', 1); raise('lt', henkIn() ? 0 : 1); }, r: [['henk', 'neutral', 'Hard answer. Right answer. I will keep a ledger of names anyway.', () => henkIn()], ['lt', 'neutral', 'Then we get them home, my lord. All of them.', () => !henkIn()]] }
    ])
  ]);
  scene('a5_kaya', 5, 'Kaya', 'night', [
    ['', '', 'Night on the wall. Kaya did not take off her helmet, which is how I knew she wanted to say something.'],
    ['lt', 'neutral', 'I rolled no calling, my lord. Nothing. The light looked at me and shrugged.'],
    ['lt', 'neutral', 'I was the first Common they handed you. I thought you would fuse me into someone better and forget me.'],
    ['lord', 'neutral', 'You are my lieutenant. I do not fuse my lieutenant. That is rule one.'],
    ['lt', 'happy', 'You do not have rules, my lord.'],
    ch('lord', 'happy', 'I do now.', [
      { l: 'You were never "nothing", Kaya.', fx: () => raise('lt', 2), r: [['lt', 'happy', '...Thank you. Please do not look at me for a moment.']] },
      { l: 'Rule two: you never leave. Or I cry.', fx: () => { raise('lt', 1); F.gainRenown(2); }, r: [['lt', 'happy', 'Then I stay. For the morale of the hold, my lord.']] }
    ])
  ]);
  scene('a5_henk', 5, 'The Old Trial', 'hold', [
    ['henk', 'neutral', 'Forty years ago I walked out of the Lightfall too. Rolled Artisan. Lost my Lord in the second week.'],
    ['lord', 'shock', 'You did this Trial? And stayed?'],
    ['henk', 'neutral', 'The island keeps what it does not send home. I have been fixing other people\'s hinges ever since.'],
    ['henk', 'happy', 'You are the first Lord I have seen who counts soldiers as people and nails as treasure. Good instincts.'],
    ch('lord', 'neutral', 'Henk...', [
      { l: 'When this ends, you come home with us.', fx: () => raise('henk', 1), r: [['henk', 'happy', 'Bold promise. I will invoice you if you break it.']] },
      { l: 'Teach me what your Lord got wrong (+1 skill point).', fx: () => { F.state().bonusSp++; }, r: [['henk', 'neutral', 'He spent everything on walls and nothing on people. Lesson is free. Once.']] }
    ])
  ], { req: () => henkIn() });
  scene('a5_brann', 5, 'Shhh', 'hold', [
    ['brann', 'neutral', 'MY LORD. I REMEMBERED SOMETHING. FROM BEFORE.'],
    ['lord', 'neutral', 'Something good?'],
    ['brann', 'shock', 'I WAS A LIBRARIAN\'S ASSISTANT. TWELVE YEARS. EVERY DAY, SOMEONE SAID "SHHH".'],
    ['lt', 'neutral', 'That explains a great deal, my lord.'],
    ch('lord', 'happy', 'Twelve years of shushing. That is a war crime.', [
      { l: 'Here, nobody shushes you. Ever.', fx: () => raise('brann', 1), r: [['brann', 'happy', 'THANK YOU. I MEAN. thank you.'], ['', '', 'The second one was his quiet voice. It rattled two windows.']] },
      { l: 'Shout my name across the island (+3 renown).', fx: () => F.gainRenown(3), r: [['brann', 'happy', 'FUSEHOOOOOLD!'], ['', '', 'Three hordes and one rival Lord turned around. Renown is renown.']] }
    ])
  ], { req: () => brannIn() });
  scene('a5_city', 5, 'A City', 'throne', [
    ['arbiter', 'neutral', rankLine(5)],
    ['lord', 'happy', 'A City. On day one I had mud. Now I have mud with paving stones on top. Progress.'],
    ['henk', 'neutral', 'City taxes. City ledgers. City headaches. I ordered more ink.', () => henkIn()],
    ['lt', 'happy', 'Congratulations, my lord. The chat has gone very quiet.'],
    ['chat', 'goldspur_heir', '...my family wants to know if fusehold is hiring']
  ]);
  scene('m_legend', 5, 'Legendary', 'shrine', [
    ['', '', 'Red light. The whole hold went silent. Out of the glow stepped a Legendary, and she knelt.'],
    ['lt', 'shock', 'My lord, that is a Legendary. There are maybe three on the whole island.'],
    ['lord', 'happy', 'Four now. And mine came from recruits at two gold a head.'],
    ['lt', 'happy', 'From us, my lord. It came from us.']
  ], { fx: () => raise('lt', 1) });

  scene('a6_omen', 6, 'The Tide', 'storm', [
    ['', '', 'On day twenty-two the sea turned the colour of a bruise and stayed that way.'],
    ['prophet', 'neutral', 'Lords of the Isles. Every year we take what the Trial leaves behind. This year we come for the one who fuses.'],
    ['prophet', 'angry', 'Your soldiers are borrowed lives, little Lord. The tide collects all debts.'],
    ['lt', 'shock', 'He means the troops. He means us.'],
    ['lord', 'angry', 'Hey, wet guy. They are not borrowed. They are mine. And I do not share.'],
    ['brann', 'angry', 'AND I DO NOT SHUSH.', () => brannIn()]
  ]);
  scene('a6_truce', 6, 'Common Enemy', 'coast', [
    ['', '', 'The hordes grew. Rival holds lost walls. Even Imre\'s carriage smelled of seawater.'],
    ['b2', 'neutral', 'Fusehold. I dislike you intensely. I dislike drowning more. A truce, until the Prophet is dealt with?'],
    ['b1', 'happy', 'I am in! Truces are excellent for trade.', () => flag('tadeoAlly')],
    ['b3', 'neutral', 'My walls stand with anyone who holds the line.', () => !flag('tadeoAlly')],
    ch('lord', 'neutral', 'Every rival Lord, on my side. For once.', [
      { l: 'Truce with everyone. Five days.', fx: () => { for (const b of F.state().bots) setPact(b.id); setFlag('truce'); }, r: [['b2', 'happy', 'Sensible. I will pretend it was my idea.']] },
      { l: 'Fusehold holds alone (+4 renown).', fx: () => { raise('brann', 1); F.gainRenown(4); setFlag('alone'); }, r: [['brann', 'happy', 'ALONE! TOGETHER! ALONE TOGETHER!', () => brannIn()], ['lt', 'neutral', 'Then we hold, my lord.', () => !brannIn()]] }
    ])
  ]);
  scene('a6_eve', 6, 'The Last Quiet Hour', 'night', [
    ['', '', 'The night before the Prophet came, nobody in Fusehold slept. So we stopped pretending to.'],
    ['lt', 'neutral', 'Whatever happens tomorrow, my lord, this was the best month of my life. Also my only month here.'],
    ['brann', 'happy', 'TOMORROW I YELL AT AN OCEAN. NOBODY HAS EVER DONE THAT.', () => brannIn()],
    ['henk', 'neutral', 'Walls checked. Blades sharp. Ledger balanced. First time in forty years.', () => henkIn()],
    ch('lord', 'neutral', 'Where do I spend the last quiet hour?', [
      { l: 'On the wall with Kaya.', fx: () => raise('lt', 1), r: [['lt', 'happy', 'The sea looks smaller from here, my lord. With you.']] },
      { l: 'Arm-wrestling Brann.', fx: () => raise('brann', 1), if: () => brannIn(), r: [['brann', 'happy', 'YOU LOST NINE TIMES! I RESPECT IT!']] },
      { l: 'In the forge with Henk.', fx: () => raise('henk', 1), if: () => henkIn(), r: [['henk', 'happy', 'Hold this. No, the other end. There. Now it is ours.']] }
    ])
  ]);
  scene('a6_boss', 6, 'High Tide', 'storm', [
    ['arbiter', 'neutral', 'Warning: boss horde detected. Designation: The Tide Prophet.'],
    ['prophet', 'angry', 'I have drowned kings, little Lord. What are you?'],
    ['lord', 'happy', 'A nobody with a fusion habit and a fence with a fence. Come on in. The water is fine.'],
    ['lt', 'neutral', 'Everyone home, my lord. Every soldier on the walls. Now.']
  ]);
  scene('a6_win', 6, 'Low Tide', 'coast', [
    ['', '', 'The Prophet hit our walls like a wave. And broke like one.'],
    ['prophet', 'shock', 'Impossible. Borrowed lives do not hold.'],
    ['lt', 'angry', 'They are not borrowed. They are ours.'],
    ['arbiter', 'neutral', 'Announcement: Fusehold is the FIRST hold to defeat the Tide Prophet.'],
    ['chat', 'goldspur_heir', 'ok fine. fusehold is cool. i said it. do not screenshot'],
    ['lord', 'happy', 'Screenshotted.']
  ]);
  scene('a6_loss', 6, 'The Tide Recedes', 'storm', [
    ['', '', 'The tide came over the walls. We lost gold, troops, and most of the fence\'s fence.'],
    ['prophet', 'happy', 'Every tide recedes, little Lord. Every tide returns.'],
    ['lt', 'neutral', 'We are still standing, my lord. He did not take a single name off the roll.'],
    ['lord', 'angry', 'Next time I am fusing the walls.']
  ]);
  scene('m_kingdom', 6, 'Kingdom', 'throne', [
    ['arbiter', 'neutral', 'Fusehold has reached Kingdom, the highest rank. Assessment of Lord: revised.'],
    ['lord', 'happy', 'Revised from what?'],
    ['arbiter', 'neutral', 'From "statistical error".'],
    ['lt', 'happy', 'Long live the Lord of Fusehold.'],
    ['lord', 'neutral', 'Long live everyone in it. That is an order.']
  ]);
  scene('epilogue', 7, 'After the Trial', 'clearing', [
    ['arbiter', 'neutral', 'Day thirty complete. The Trial is over. Final standings recorded.'],
    ['arbiter', 'neutral', 'First place: Fusehold. Rarest calling, weakest start, top of the board. The Trial has no comment.', d => d && d.pos === 1],
    ['arbiter', 'neutral', d => 'Fusehold placed ' + ord(d.pos) + '. First place: ' + (d.top || 'a rival') + '.', d => d && d.pos > 1 && d.pos <= 3],
    ['arbiter', 'neutral', d => 'Fusehold placed ' + ord(d.pos) + '. Survival: confirmed. Dignity: pending.', d => !d || d.pos > 3],
    ['lord', 'happy', 'First. From mud. Somebody frame the leaderboard. Somebody frame ME.', d => d && d.pos === 1],
    ['lord', 'happy', 'A podium. Not bad for a kid who started with thirty coppers and a tooth.', d => d && d.pos > 1 && d.pos <= 3],
    ['lord', 'neutral', 'Not first. But every name on our roll is still breathing. I will take that trade.', d => !d || d.pos > 3],
    ['lt', 'happy', 'The Prophet stays drowned, my lord. The isles will remember that longer than any leaderboard.', d => d && d.beat],
    ['lt', 'neutral', 'The tide comes again next year. We will be ready.', d => !d || !d.beat],
    ['brann', 'happy', 'BEST MONTH EVER. NEXT YEAR, TWO MONTHS.', () => brannIn()],
    ['henk', 'neutral', 'Ledger closed. We made a profit. And a family, apparently. Do not tell anyone.', () => henkIn()],
    ['lt', 'happy', 'What now, my lord?'],
    ['lord', 'happy', 'Same as always. We take what nobody wanted, and we make it legendary.']
  ]);

  /* ---------- acts and objectives ---------- */
  const st0 = () => F.state();
  const ACTS = [
    { name: 'Prologue', title: 'Lightfall', day: 0, blurb: 'Eighteen, broke, healed, and suddenly a Lord.' },
    { name: 'Act I', title: 'Trash Tier', day: 1, intro: null, blurb: 'Ten Common recruits, three warded days, one talent.',
      obj: [{ id: 'f20', txt: 'Fuse 20 troops', need: 20, prog: () => st0().stats.fused, n: 1 }, { id: 'lair1', txt: 'Clear a monster lair', need: 1, prog: () => st0().stats.lairs },
        { id: 'barr', txt: 'Build Barracks', need: 1, prog: () => st0().b.barracks }, { id: 'ham', txt: 'Grow to a Hamlet', need: 2, prog: () => st0().b.hall }],
      rw: { gold: 300, ren: 3, troops: [1, 6] } },
    { name: 'Act II', title: 'The First Dawn', day: 4, intro: 'a2_wards', blurb: 'The wards fall. The sea starts talking.',
      obj: [{ id: 'rep1', txt: 'Repel a siege', need: 1, prog: () => st0().stats.repelled || 0 }, { id: 'gA', txt: 'Repel a siege with grade A', need: 1, prog: () => st0().stats.gradeA || 0 },
        { id: 'rare', txt: 'Own a Rare troop', need: 2, prog: maxTier }, { id: 'node1', txt: 'Capture a resource site', need: 1, prog: () => st0().stats.nodes }],
      rw: { gold: 1500, ren: 5, sp: 1 } },
    { name: 'Act III', title: 'Gold Rush', day: 7, intro: 'a3_henk', blurb: 'A steward, an auctioneer and a man in velvet.',
      obj: [{ id: 'forge', txt: 'Build a Forge', need: 1, prog: () => st0().b.forge }, { id: 'sold', txt: 'Sell goods worth 2K gold', need: 2000, prog: () => st0().stats.sold, n: 1 },
        { id: 'vil', txt: 'Grow to a Village', need: 3, prog: () => st0().b.hall }, { id: 'nodes3', txt: 'Hold 3 resource sites at once', need: 3, prog: nodesHeld, n: 1 }],
      rw: { gold: 6000, ren: 6, relic: 2 } },
    { name: 'Act IV', title: 'Old Money', day: 12, intro: 'a4_imre', blurb: 'Imre Vask wants to buy what cannot be sold.',
      obj: [{ id: 'rival', txt: 'Beat a rival lord in battle', need: 1, prog: () => st0().stats.rivalWins }, { id: 'hero3', txt: 'Lead 3 heroes', need: 3, prog: () => st0().heroes.length, n: 1 },
        { id: 'lair4', txt: 'Clear a tier 4 lair', need: 3, prog: () => st0().stats.maxLair }, { id: 'epic', txt: 'Own an Epic troop', need: 4, prog: maxTier }],
      rw: { gold: 20000, ren: 8, sp: 1 } },
    { name: 'Act V', title: 'Crowns', day: 17, intro: 'a5_crowns', blurb: 'Your soldiers start to remember who they were.',
      obj: [{ id: 'town', txt: 'Grow to a Town', need: 4, prog: () => st0().b.hall }, { id: 'legend', txt: 'Own a Legendary troop', need: 5, prog: maxTier },
        { id: 'bond3', txt: 'Raise a bond to level 3', need: 3, prog: () => Math.max(bond('lt'), bond('brann'), bond('henk')), n: 1 }, { id: 'rep8', txt: 'Repel 8 sieges', need: 8, prog: () => st0().stats.repelled || 0, n: 1 }],
      rw: { gold: 60000, ren: 10, relic: 3, troops: [3, 4] } },
    { name: 'Act VI', title: 'The Tide', day: 22, intro: 'a6_omen', blurb: 'The drowned priesthood comes for the one who fuses.',
      obj: [{ id: 'city', txt: 'Grow to a City', need: 5, prog: () => st0().b.hall }, { id: 'gS', txt: 'Repel a siege with grade S', need: 1, prog: () => st0().stats.gradeS || 0 },
        { id: 'prophet', txt: 'Defeat the Tide Prophet', need: 1, prog: () => (my().boss === 2 ? 1 : 0) }, { id: 'top', txt: 'Lead the renown table', need: 1, prog: () => (F.standings()[0].who === 'p' ? 1 : 0) }],
      rw: { gold: 150000, ren: 15, sp: 1 } },
    { name: 'Epilogue', title: 'After the Trial', day: 99, blurb: 'Thirty days. One leaderboard. A roll full of names.' }
  ];
  const actLabel = k => ACTS[k] ? ACTS[k].name + ' · ' + ACTS[k].title : '';
  const objDone = o => !!my().obj[o.id];
  const actDone = k => !!(ACTS[k] && ACTS[k].obj && ACTS[k].obj.every(objDone));
  const claimable = k => k >= 1 && k <= 6 && k <= my().act && actDone(k) && !my().claimed[k];
  const rwGold = k => Math.round(Math.max(ACTS[k].rw.gold, huntGold(60)));
  function rwText(k) {
    const r = ACTS[k].rw, S = F.state(), out = [F.fmt(rwGold(k)) + ' gold', '+' + r.ren + ' renown'];
    if (r.sp) out.push('+' + r.sp + ' skill point');
    if (r.relic != null) out.push('a ' + F.TIERS[r.relic] + ' relic');
    if (r.troops) out.push(r.troops[1] + ' ' + F.TIERS[r.troops[0]] + ' ' + (S && S.starter ? F.SPECIES[S.starter].name : 'troops'));
    return out.join(', ');
  }
  function claim(k) {
    const S = F.state(), st = my();
    if (!claimable(k)) return 'Not ready yet.';
    const r = ACTS[k].rw, g = rwGold(k), txt = rwText(k);
    st.claimed[k] = S.day;
    gold(g); F.gainRenown(r.ren);
    if (r.sp) S.bonusSp += r.sp;
    if (r.relic != null) F.addRelic(null, r.relic);
    if (r.troops && S.starter) F.addTroops(S.starter, r.troops[0], r.troops[1]);
    F.log(ACTS[k].name + ' complete: ' + txt + '.', 'me');
    try { F.ui.sfx('level'); } catch (e) { /* stub */ }
    toast(ACTS[k].name + ' complete! Reward claimed.');
    F.emit('story:claim', { act: k });
    return null;
  }

  /* ---------- the queue ---------- */
  const DAYSC = [
    { id: 'a1_chat', day: 1, t: 55 }, { id: 'a1_eve', day: 3, t: 55 }, { id: 'a3_copycat', day: 8, t: 2 }, { id: 'a3_tadeo', day: 9, t: 25 },
    { id: 'a4_pressure', day: 14, t: 25 }, { id: 'a4_tadeo', day: 16, t: 25 }, { id: 'a5_memory', day: 18, t: 30 }, { id: 'a5_kaya', day: 19, t: 55 },
    { id: 'a5_henk', day: 20, t: 30 }, { id: 'a5_brann', day: 21, t: 30 }, { id: 'a6_truce', day: 25, t: 5 }, { id: 'a6_eve', day: 27, t: 60 }
  ];
  function queue(id, d) {
    const st = my(); if (!st || !SC[id] || st.seen[id] || st.q.some(x => x.id === id)) return;
    st.q.push(d ? { id, d } : { id });
  }
  function enterAct(k, quiet) {
    const st = my(), A = ACTS[k];
    st.act = k;
    if (k === 3) setFlag('henk');
    if (k <= 6) F.log(actLabel(k) + ' begins.', 'sys');
    F.emit('story:act', k);
    if (!quiet && A.intro) queue(A.intro, k === 5 ? { pos: F.standings().findIndex(r => r.who === 'p') + 1 } : null);
  }
  function brannJoin() {
    const st = my(); if (flag('brann')) return;
    const S = F.state(), h = F.addHero('vanguard'); h.name = 'Brann';
    st.brannId = h.id; setFlag('brann'); st.bonds.brann = Math.max(st.bonds.brann, 1);
    F.log('Brann joins Fusehold as a hero. Loudly.', 'me');
    if (S.heroes.length) toast('Brann joins you as a free hero');
  }
  // Periodic check: acts, day scenes, milestones, objectives, the boss.
  function check() {
    const S = F.state(), st = my(); if (!S || !st || !S.starter) return;
    // act progression by day (skipped acts are entered quietly so old saves do not get a flood of intros)
    let target = st.act;
    for (let k = 1; k <= 6; k++) if (S.day >= ACTS[k].day) target = Math.max(target, k);
    while (st.act < target) enterAct(st.act + 1, st.act + 1 < target);
    for (const x of DAYSC) if (S.day >= x.day && S.day <= x.day + 1 && (S.day > x.day || S.t >= x.t)) {
      if (SC[x.id].req && !SC[x.id].req()) continue;
      queue(x.id);
    }
    if (S.day >= 6 && !flag('brann')) { brannJoin(); queue('a2_brann'); }
    // milestones
    const mt = maxTier();
    if (mt >= 2) queue('m_rare');
    if (mt >= 4) queue('m_epic');
    if (mt >= 5) queue('m_legend');
    if (st.act >= 3 && S.b.forge >= 1 && henkIn() && st.seen.a3_henk) queue('a3_forge');
    // rivals reaching a rank first
    if (!st.rk) { st.rk = {}; for (const r in S.firsts) st.rk[r] = 'x'; }
    for (let r = 2; r <= 7; r++) if ((S.firsts[r] || 0) >= 1 && !st.rk[r]) {
      const bs = S.bots.filter(b => b.rank >= r).sort((a, b) => b.renown - a.renown);
      if (!bs.length) { st.rk[r] = 'p'; continue; }
      st.rk[r] = bs[0].id;
      if (r >= 3 && !st.seen.a2_rivalfirst) queue('a2_rivalfirst', { b: bs[0].id, r });
      else if (r >= 3) chat(bs[0].id, BL.first[bs[0].id] || 'First!');
    }
    // first pact
    if (!st.flags.pact1 && (S.stats.pacts || 0) > 0) {
      const b = S.bots.find(x => F.hasPact(x.id));
      if (b) { st.flags.pact1 = S.day; queue('a4_pact', { b: b.id }); }
    }
    // the boss horde
    if (!st.boss && S.day >= 28 && S.day <= 30 && (S.day > 28 || S.t >= 40)) {
      st.boss = 1; setFlag('prophetCame');
      F.spawnHorde({ boss: true, name: PROPHET, mult: 2.5, am: 1 });
      queue('a6_boss');
      chat('prophet', 'The tide rises for Fusehold.');
    }
    // objectives
    for (let k = 1; k <= Math.min(6, st.act); k++) for (const o of ACTS[k].obj) {
      if (st.obj[o.id]) continue;
      let p = 0; try { p = o.prog(); } catch (e) { p = 0; }
      if (p >= o.need) { st.obj[o.id] = S.day; if (live()) toast('Saga: ' + o.txt + ' done'); }
    }
    if (!live()) for (let k = 1; k <= 6; k++) if (claimable(k)) claim(k);
  }

  /* ---------- scene player ---------- */
  let cur = null, gap = 0, acc = 0;
  const hasDom = () => typeof document !== 'undefined' && !!document.getElementById && !!document.getElementById('overlay');
  const live = () => hasDom() && F.ui.overlay !== F.ui.toast;
  const val = (x, d) => typeof x === 'function' ? x(d, F.state(), my()) : x;
  function norm(l) { return Array.isArray(l) ? { w: l[0], m: l[1], t: l[2], if: l[3] } : l; }
  function okLine(l, d) { try { return !l.if || !!l.if(d, F.state(), my()); } catch (e) { return false; } }
  function resolveLines(list, d) { return (list || []).map(norm).filter(l => okLine(l, d)); }
  const choicesOf = (l, d) => l && l.c ? l.c.filter(c => okLine(c, d)) : [];
  function runFx(fn, d) { if (!fn) return; try { fn(d, F.state(), my()); } catch (e) { if (typeof console !== 'undefined') console.error('[story]', e); } }
  function markSeen(id, d) {
    const st = my(), S = F.state();
    if (!st.seen[id]) { st.seen[id] = S.day; st.order.push(id); }
    if (d) st.ctx[id] = d;
    st.q = st.q.filter(x => x.id !== id);
    F.emit('story:scene', { id });
  }
  // Without a DOM: mark seen, apply the default (first) choice, run the scene effect.
  function resolveNow(item) {
    const sc = SC[item.id];
    if (!sc || (sc.req && !sc.req())) { my().q = my().q.filter(x => x !== item); return; }
    markSeen(item.id, item.d);
    for (const l of resolveLines(sc.lines, item.d)) { const cs = choicesOf(l, item.d); if (cs.length) runFx(cs[0].fx, item.d); }
    runFx(sc.fx, item.d);
  }
  function canShow() {
    const S = F.state(), $ = id => document.getElementById(id);
    if (!S || !S.starter) return false;
    const start = $('start'), modal = $('modal'), ov = $('overlay');
    return (!start || start.hidden) && (!modal || modal.hidden) && ov && ov.hidden;
  }
  function pump(dt) {
    const st = my(); if (!st) return;
    if (!live()) { while (st.q.length) resolveNow(st.q[0]); return; }
    if (cur) { const ov = document.getElementById('overlay'); if (ov && ov.hidden) finish(true); return; }
    if (gap > 0) { gap -= dt; return; }
    // Only the big beats interrupt play. Everything else waits in the goal strip and the Saga tab until the player opens it;
    // if more than three pile up, the oldest resolves quietly with its default choice so no reward is lost.
    const minor = st.q.filter(x => !major(x.id));
    if (minor.length > 3) { const sc = SC[minor[0].id]; resolveNow(minor[0]); if (sc) F.log('Saga: "' + sc.title + '" passed quietly. Replay it in the Saga tab.', 'sys'); }
    const nx = st.q.find(x => major(x.id));
    if (nx && canShow()) open(nx, false);
  }

  const MAJOR = { lightfall: 1, a6_boss: 1, epilogue: 1 };
  function major(id) { return !!MAJOR[id] || ACTS.some(a => a && a.intro === id); }

  // Art with graceful fallbacks: painted scene art and portraits if their modules exist, gradients and initials if not.
  const artCache = {}, faceCache = {};
  function bgURL(id) {
    if (!F.sceneArt) return '';
    if (artCache[id] !== undefined) return artCache[id];
    let u = '';
    try {
      const w = Math.min(640, Math.round(window.innerWidth || 500)), h = Math.round(window.innerHeight || 900);
      const a = F.sceneArt(id, w, h);
      u = typeof a === 'string' ? a : a && a.toDataURL ? a.toDataURL('image/jpeg', 0.86) : '';
    } catch (e) { u = ''; }
    return (artCache[id] = u);
  }
  function faceURL(w, mood, px) {
    if (!F.portraitURL || !F.CAST[w]) return '';
    const k = w + '|' + mood + '|' + px + '|' + (F.state() && F.state().starter);
    if (faceCache[k] !== undefined) return faceCache[k];
    let u = '';
    try { u = F.portraitURL(w, mood || 'neutral', px) || ''; if (typeof u !== 'string') u = u && u.toDataURL ? u.toDataURL() : ''; } catch (e) { u = ''; }
    return (faceCache[k] = u);
  }
  const esc = s => F.ui.esc(String(s == null ? '' : s));
  function face(w, mood, px, cls) {
    const u = faceURL(w, mood, px), c = COL[w] || '#93a0b4';
    if (u) return '<img class="' + cls + '" src="' + esc(u) + '" alt="' + esc(nameOf(w)) + '">';
    return '<div class="' + cls + ' story-ini" style="--c:' + c + '"><span>' + esc(nameOf(w).replace(/^(The|Old|Madam) /, '')[0] || '?') + '</span></div>';
  }

  function open(item, replay) {
    const sc = SC[item.id]; if (!sc) return;
    if (!replay && sc.req && !sc.req()) { my().q = my().q.filter(x => x.id !== item.id); return; }
    const d = item.d || (replay ? my().ctx[item.id] : null) || null;
    cur = { id: item.id, d, lines: resolveLines(sc.lines, d), i: 0, replay: !!replay, done: {} };
    if (!cur.lines.length) { finish(false); return; }
    const art = bgURL(sc.bg);
    F.ui.overlay('<div class="story" data-act="saga-next" data-bg="' + esc(sc.bg) + '" role="dialog" aria-label="' + esc(sc.title) + '">' +
      '<div class="story-bg' + (art ? ' art' : '') + '"></div><div class="story-shade"></div>' +
      '<div class="story-top"><span class="story-act">' + esc(actLabel(sc.act)) + '<b>' + esc(sc.title) + '</b></span><button class="story-skip" data-act="saga-skip">' + (replay ? 'Close' : 'Skip') + '</button></div>' +
      '<div class="story-stage"></div>' +
      '<div class="story-box"><div class="story-name"></div><p class="story-text" aria-live="polite"></p><div class="story-ch"></div><div class="story-tap">Tap to continue</div></div></div>');
    try { F.ui.sfx('event'); } catch (e) { /* stub */ }
    if (art) { const bg = document.querySelector('#overlay .story-bg'); if (bg) bg.style.backgroundImage = 'url("' + art.replace(/"/g, '%22') + '")'; }
    draw();
  }
  function draw() {
    if (!cur) return;
    const ov = document.getElementById('overlay'), root = ov && ov.querySelector('.story'); if (!root) return;
    const l = cur.lines[cur.i], d = cur.d;
    const w = val(l.w, d) || '', mood = val(l.m, d) || 'neutral', text = val(l.t, d) || '';
    const isChat = w === 'chat', narr = !w, left = w === 'lord';
    const stage = root.querySelector('.story-stage');
    stage.className = 'story-stage' + (left ? ' left' : ' right');
    const key = narr || isChat ? '' : w + mood;
    if (stage.dataset.k !== key) { stage.dataset.k = key; stage.innerHTML = key ? face(w, mood, 480, 'story-por') : ''; }
    const nm = root.querySelector('.story-name');
    nm.hidden = narr;
    nm.className = 'story-name' + (left ? '' : ' r');
    nm.style.setProperty('--c', COL[w] || '#93a0b4');
    nm.innerHTML = narr ? '' : esc(nameOf(w)) + ' <span>' + esc(roleOf(w)) + '</span>';
    const tx = root.querySelector('.story-text');
    tx.className = 'story-text' + (narr ? ' narr' : '') + (isChat ? ' chat' : '');
    tx.innerHTML = isChat ? '<b>' + esc(mood) + '</b> ' + esc(text) : esc(text);
    void tx.offsetWidth; tx.classList.add('in');
    const cs = choicesOf(l, d), chEl = root.querySelector('.story-ch');
    chEl.innerHTML = cs.map((c, i) => '<button class="wide' + (i ? '' : ' go') + '" data-act="saga-pick:' + i + '">' + esc(val(c.l, d)) + '</button>').join('');
    root.querySelector('.story-tap').hidden = cs.length > 0;
    root.querySelector('.story-skip').hidden = cs.length > 0 && !cur.replay;
    root.classList.toggle('choosing', cs.length > 0);
  }
  function advance() {
    if (!cur) return;
    const l = cur.lines[cur.i];
    if (choicesOf(l, cur.d).length) return;
    cur.i++;
    if (cur.i >= cur.lines.length) finish(false); else draw();
  }
  function pick(k) {
    if (!cur) return;
    const l = cur.lines[cur.i], cs = choicesOf(l, cur.d), c = cs[k]; if (!c) return;
    if (!cur.replay) runFx(c.fx, cur.d);
    cur.done[cur.i] = 1;
    const rep = resolveLines(c.r, cur.d);
    cur.lines.splice(cur.i + 1, 0, ...rep);
    cur.lines[cur.i] = Object.assign({}, l, { c: null });
    cur.i++;
    if (cur.i >= cur.lines.length) finish(false); else draw();
  }
  function skip() {
    if (!cur) return;
    if (cur.replay) { finish(false); return; }
    for (let j = cur.i + 1; j < cur.lines.length; j++) if (choicesOf(cur.lines[j], cur.d).length) { cur.i = j; draw(); return; }
    finish(false);
  }
  // stale: the overlay was closed by something else, so apply default choices for unanswered lines.
  function finish(stale) {
    const c = cur; cur = null;
    if (!c) return;
    if (!c.replay) {
      if (stale) for (let j = c.i; j < c.lines.length; j++) { const cs = choicesOf(c.lines[j], c.d); if (cs.length) runFx(cs[0].fx, c.d); }
      markSeen(c.id, c.d);
      runFx(SC[c.id].fx, c.d);
    }
    if (!stale) F.ui.overlayClose();
    const st = my(), nx = st.q[0];
    gap = 1.2;
    if (!c.replay && nx && SC[nx.id] && SC[nx.id].chain && canShow()) { gap = 0; open(nx, false); }
    try { F.ui.render(); } catch (e) { /* stub */ }
  }

  /* ---------- events ---------- */
  F.on('newgame', () => { cur = null; gap = 0; });
  F.on('load', () => { cur = null; gap = 0; my(); });
  F.on('pick', () => {
    const S = F.state(), st = my(), h = S.heroes[0];
    if (h && h.name !== 'Kaya') {
      const old = h.name; h.name = 'Kaya';
      for (const f of S.feed) if (f.txt.indexOf(old + ' will command') >= 0) f.txt = f.txt.replace(old, 'Kaya');
    }
    st.act = Math.max(st.act, 1);
    queue('lightfall'); queue('trash');
    chat('goldspur_heir', 'lol a LORD just spawned in zone 7. two dawns, tops');
  });
  F.on('fuse', r => { if (r && r.used > 0) queue('a1_fuse'); });
  F.on('lairCleared', () => queue('a1_lair'));
  F.on('built', k => { if (k === 'barracks') queue('a1_build'); });
  F.on('sold', () => queue('a3_quillon'));
  F.on('grow', d => {
    const st = my(); if (!d) return;
    if (d.place === 1 && st.rk) st.rk[d.rank] = st.rk[d.rank] || 'p';
    const id = { 2: 'a1_hamlet', 3: 'a3_village', 4: 'a5_town', 5: 'a5_city', 7: 'm_kingdom' }[d.rank];
    if (id) queue(id, { place: d.place });
    if (d.place === 1 && d.rank >= 2) chat('goldspur_heir', ['', '', 'fusehold first to Hamlet?? with commons??', 'fusehold a Village already. who IS this', 'fusehold first Town. ok i am following them now', 'fusehold first City. my dad says stop talking about fusehold', 'fusehold is a citadel. i have a cook. it is not the same', 'KINGDOM. fusehold. i give up'][d.rank]);
  });
  F.on('siege', d => {
    const st = my(); if (!d) return;
    if (d.party && d.party.boss && d.party.name === PROPHET) {
      st.boss = d.win ? 2 : 3; setFlag(d.win ? 'prophetBeaten' : 'prophetWon');
      if (d.win) { F.gainRenown(15); F.addRelic(null, 4); F.log('The Tide Prophet is beaten. +15 renown and an Epic relic.', 'me'); chat('iron_ines', 'FUSEHOLD BEAT THE TIDE PROPHET. the mud lord. the GOAT lord.'); queue('a6_win'); }
      else { F.gainRenown(4); F.log('Fusehold survived the Tide Prophet. +4 renown for still standing.', 'me'); queue('a6_loss'); }
      return;
    }
    if (!st.seen.a2_siege && !st.q.some(x => x.id === 'a2_siege')) {
      queue('a2_siege', { win: !!d.win, grade: d.grade || null });
      if (!flag('brann')) { brannJoin(); queue('a2_brann'); }
    }
  });
  F.on('defend', d => { if (d && d.bot) queue('a2_defend', { b: d.bot.id, win: !!d.win }); });
  F.on('holdSacked', d => {
    if (!d || !d.bot) return;
    queue('a2_sack', { b: d.bot.id, hold: d.e && d.e.name, take: Math.round(d.take || 0) });
    if (my().seen.a2_sack) chat(d.bot.id, BL.beaten[d.bot.id] || 'This is not over.');
  });
  F.on('hordeSpawn', p => { if (p && p.boss && p.name === PROPHET && p.traits) p.traits.push('Drowned choir'); });
  F.on('end', rows => {
    const st = my(), pos = (rows || []).findIndex(r => r.who === 'p') + 1 || 6;
    const top = rows && rows[0] && rows[0].who !== 'p' ? rows[0].name : null;
    st.act = 7;
    queue('epilogue', { pos, beat: st.boss === 2, top });
  });
  F.on('tick', dt => {
    acc += dt;
    if (acc >= 0.5) { acc = 0; try { check(); } catch (e) { if (typeof console !== 'undefined') console.error('[story]', e); } }
    pump(dt);
  });

  /* ---------- UI: strip, Saga tab, actions ---------- */
  function nextObj() {
    const st = my();
    for (let k = 1; k <= Math.min(6, st.act); k++) if (claimable(k)) return { k, claim: true };
    const k = Math.min(6, st.act); if (k < 1 || st.act > 6) return null;
    const o = ACTS[k].obj.find(x => !objDone(x));
    return o ? { k, o, n: ACTS[k].obj.filter(objDone).length } : null;
  }
  function progTxt(o) {
    let p = 0; try { p = o.prog(); } catch (e) { p = 0; }
    return o.n ? F.fmt(Math.min(p, o.need)) + '/' + F.fmt(o.need) : '';
  }
  F.ui.strip(() => {
    const S = F.state(); if (!S || !S.starter || !my()) return '';
    const wq = my().q.filter(q => SC[q.id] && !major(q.id));
    const wait = wq.length ? '<button class="goal story-goal story-new" data-act="saga-now"><span class="grow"><b class="story-k">New scene</b> ' + esc(SC[wq[0].id].title) + (wq.length > 1 ? ' <span class="dim">+' + (wq.length - 1) + ' more</span>' : '') + '</span><span class="dim">Play ▸</span></button>' : '';
    const x = nextObj(); if (!x) return wait;
    if (x.claim) return wait + '<div class="goal done story-goal"><span class="grow"><b class="story-k">' + ACTS[x.k].name + '</b> complete: ' + esc(ACTS[x.k].title) + '</span><button class="go sm" data-act="saga-claim:' + x.k + '">Claim</button></div>';
    const pt = progTxt(x.o);
    return wait + '<button class="goal story-goal" data-act="saga-open"><span class="grow"><b class="story-k">' + ACTS[x.k].name + '</b> ' + esc(x.o.txt) + ' <span class="dim">' + (pt ? pt + ' · ' : '') + x.n + ' of ' + ACTS[x.k].obj.length + ' done</span></span></button>';
  });
  function vSaga() {
    const S = F.state(), st = my(); if (!S || !st) return '';
    const ca = Math.min(7, st.act);
    let h = '<div class="panel story-head"><p class="eyebrow">The Saga of Fusehold</p><h2>' + esc(actLabel(ca)) + '</h2><p class="dim">' + esc(ACTS[ca].blurb) + '</p>';
    if (st.q.length) h += '<button class="go" data-act="saga-now">Play the next scene</button>';
    h += '</div>';
    for (let k = 1; k <= 6; k++) {
      const A = ACTS[k], open = k <= st.act, done = A.obj.filter(objDone).length;
      if (!open) { h += '<div class="panel story-actp locked"><div class="row between"><h3>' + A.name + ' · ' + esc(A.title) + '</h3><span class="tag">day ' + A.day + '</span></div></div>'; continue; }
      h += '<div class="panel story-actp' + (k === Math.min(6, st.act) ? ' sel' : '') + '"><div class="row between"><h3>' + A.name + ' · ' + esc(A.title) + '</h3><span class="tag' + (st.claimed[k] ? ' ok' : '') + '">' + (st.claimed[k] ? 'complete' : done + ' / ' + A.obj.length) + '</span></div>';
      if (!st.claimed[k]) {
        h += '<ul class="story-obj">';
        for (const o of A.obj) { const ok = objDone(o), pt = ok ? '' : progTxt(o); h += '<li class="' + (ok ? 'ok' : '') + '"><i aria-hidden="true"></i><span class="grow">' + esc(o.txt) + '</span>' + (pt ? '<span class="dim">' + pt + '</span>' : '') + '</li>'; }
        h += '</ul><div class="row between"><span class="dim grow">Reward: ' + esc(rwText(k)) + '</span>' + (claimable(k) ? '<button class="go sm" data-act="saga-claim:' + k + '">Claim</button>' : '') + '</div>';
      }
      h += '</div>';
    }
    h += '<div class="panel"><h2>Bonds</h2><p class="dim">Choices and milestones deepen your bonds. Each level gives a small permanent bonus.</p>';
    for (const id of BOND_IDS) {
      const B = BONDS[id], met = id === 'lt' || flag(id), l = bond(id);
      h += '<div class="story-bond' + (met ? '' : ' locked') + '">' + (met ? face(id, l >= 3 ? 'happy' : 'neutral', 120, 'story-thumb') : '<div class="story-thumb story-ini" style="--c:#4a566a"><span>?</span></div>') +
        '<div class="grow"><b>' + (met ? B.name : 'Not met yet') + '</b> <span class="dim">' + (met ? B.role : '') + '</span><div class="story-pips">' + [1, 2, 3, 4, 5].map(i => '<i class="' + (i <= l ? 'on' : '') + '"></i>').join('') + '</div>' +
        '<span class="dim">' + (met ? (l ? '+' + B.per * l + '% ' : 'Up to +' + B.per * 5 + '% ') + B.what : 'Keep playing.') + '</span></div></div>';
    }
    h += '</div><div class="panel"><div class="row between"><h2>Memories</h2><span class="tag">' + st.order.length + ' scenes</span></div>';
    if (!st.order.length) h += '<p class="dim">Scenes you have seen appear here to replay.</p>';
    else h += '<div class="story-mem">' + st.order.map(id => SC[id] ? '<button data-act="saga-replay:' + id + '"><span class="dim">' + ACTS[SC[id].act].name + '</span>' + esc(SC[id].title) + '</button>' : '').join('') + '</div>';
    return h + '</div>';
  }
  F.ui.sub('lord', 'saga', 'Saga', vSaga, { order: 5, badge: () => { const st = my(); if (!st) return false; for (let k = 1; k <= 6; k++) if (claimable(k)) return true; return false; } });
  F.ui.act('saga-next', () => { advance(); });
  F.ui.act('saga-pick', v => { pick(+v); });
  F.ui.act('saga-skip', () => { skip(); });
  F.ui.act('saga-claim', v => claim(+v));
  F.ui.act('saga-open', () => { F.ui.goto('lord', 'saga'); });
  F.ui.act('saga-now', () => { const st = my(); if (cur || !st.q.length) return; if (!canShow()) return 'Close the open dialog first.'; open(st.q[0], false); });
  F.ui.act('saga-replay', v => { if (cur || !SC[v]) return; if (!canShow()) return 'Close the open dialog first.'; open({ id: v }, true); });

  /* ---------- public API ---------- */
  F.story = {
    flag, bond,
    act: () => { const st = my(); return st ? st.act : 0; },
    seen: id => { const st = my(); return !!(st && st.seen[id]); },
    queue,                                   // F.story.queue(sceneId, ctx) for other modules
    show: () => { const st = my(); if (cur || !st || !st.q.length || !live() || !canShow()) return false; open(st.q[0], false); return true; },   // open the next queued scene now
    play: (id, d) => { if (!SC[id] || cur) return false; if (!live()) return false; open({ id, d }, true); return true; },   // replay any scene (no effects)
    scenes: () => Object.keys(SC),
    acts: () => ACTS.map((a, k) => ({ k, name: a.name, title: a.title, day: a.day, done: k >= 1 && k <= 6 ? actDone(k) : false, claimed: !!(my() && my().claimed[k]) }))
  };
})(FH);
