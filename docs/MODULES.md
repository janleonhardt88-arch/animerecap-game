# Fusehold module API

Fusehold is a vanilla-JS browser game with no build step. All scripts are classic scripts that share one global, `FH` (called `F` inside each file's IIFE). Script order is in `index.html`:

`core, world, sim, lord, story, career, arcana, warfare, exchange, art, portraits, battleview, ui, fx`

A feature module is one JS file plus one CSS file (`css/<name>.css`, already linked). A module must:

- Wrap itself in `(function (F) { ... })(FH);` with `'use strict'`.
- **Load in Node without a DOM.** Never touch `document`, `window`, `localStorage`, `Image` or `AudioContext` at load time. Guard with `typeof document !== 'undefined'`, or do it inside functions that only run in the browser. `tools/sim-test.js` loads every logic module headlessly.
- Touch only its own files. Do not edit `core.js`, `world.js`, `sim.js`, `lord.js`, `ui.js`, `art.js`, `index.html`, `css/game.css` or another module's files. If you truly need a change there, say so in your final report with the exact change; do not make it.
- Keep its saved state in `S.x.<name>` through `F.ext` (below). It must be plain JSON. Old saves have no state for you, so `F.ext` init must give sane defaults and your code must tolerate missing fields.
- Never throw from a hook in normal play. Other modules are being written at the same time, so check that an optional API exists before calling it (`if (F.portraitURL) ...`).
- Write all player-facing text in English, plain and short. Tone: fast, cheeky power fantasy with a self-mocking narrator. Names, world and wording are original; do not copy lines or names from any existing story.
- Be phone-first: 360px wide, touch only, tap targets at least 40px high, no hover-only UI.

## State

`F.state()` returns `S`, `F.world()` returns `W`. Read `js/sim.js` and `js/lord.js` for the full shape. Useful fields:

- `S.day` (1..30+), `S.t` (seconds into the day, a day is `F.DAY` = 90 s), `S.clock` (total seconds), `S.gold`, `S.renown`, `S.lvl`, `S.xp`, `S.starter` (`heavy|archer|swift|flyer`, null before the pick)
- `S.troops[type][tier]` counts at home, `S.parties[]` (owner `'p'`, `'m'` for hordes, `'b0'..'b4'` for rivals), `S.heroes[]` (`{id,name,trait,lvl,xp,busy,relic}`)
- `S.b` building levels (`hall` is the hold rank 1..7), `S.mats[wood|stone|iron][grade 0..4]`, `S.goods[blade|potion][tier 0..6]`, `S.workers[0..4]`
- `S.bots[]` (`{id,name,title,pers,color,type,hold,gold,army,rank,renown,grudge,shield}`), `S.relics[]`, `S.sk`, `S.feats`, `S.pacts`, `S.stats`, `S.feed` (chronicle; add with `F.log(text, cls)` where cls is `me|rival|warn|chat|sys`)
- `W.ents` (holds `h0..h5`, lairs, nodes; each `{id,kind,x,y,name,tier,type,res,owner}`), `W.byId`, `W.lairs`, `W.nodes`, `W.holds`, `S.ent[id]` per-entity state (lair: `cd, clears, first, army`; node: `owner, army`)
- Data tables in `core.js`: `F.TIERS, F.TCOL, F.TYPES, F.BEATS, F.SPECIES, F.TPOW, F.DIRECT, F.LAIRPOW, F.RANKS, F.CAST, F.BOTS, F.PERS`. Helpers: `F.fmt(n)`, `F.army()`, `F.pow(army)`, `F.count(army)`, `F.monsterArmy(type, power, F.rand)`, `F.loss(army, frac, F.rand)`.
- Use `F.rand()` for game-relevant randomness.

### Saved module state

```js
F.ext('story', () => ({ act: 0, seen: {} }));   // S.x.story exists after every newGame and load
const my = () => F.state().x.story;
```

## Events

`F.on(name, fn)` subscribes. Handlers are wrapped in try/catch. Events marked *mutable* pass an object you may change.

| Event | Data | Notes |
| --- | --- | --- |
| `newgame` | `S` | New trial created (before the player picks a people). |
| `load` | `S` | Save loaded. |
| `pick` | `type` | Player picked their people; the game starts running. |
| `tick` | `dt` | Every simulation step (not while paused). Keep it cheap. |
| `dawn` | `day` | New day started. Hordes spawn just before this from day 4. |
| `battleCalc` | `{side, kind, e, party, hero, am, dm, preview}` | *mutable* `am`/`dm` multipliers. `side`: `attack` (your party attacks; kind `lair|node|hold`), `defend` (rival attacks Fusehold), `siege` (horde). `preview: true` for the odds shown before sending, so do not consume charges there. |
| `lairCleared` | `{e, first, loot, hero, party}` | *mutable* `loot` (array of text lines shown in the report). Grant the reward yourself, then push a line. |
| `nodeCaptured` / `nodeLost` | `{e, prev}` / `{e, by}` | |
| `holdSacked` | `{e, bot, take}` | You sacked a rival hold. |
| `report` | `{kind, e, win, title, r, lost, sent, loot, snap}` | Your party's battle report. |
| `defend` | `{bot, win, r, lost, take, ren}` | A rival attacked Fusehold. `win` = you held. |
| `hordeSpawn` | party | *mutable*: `army`, `name`, `am` (attack multiplier), `traits` (array of strings), `boss`. |
| `siegeWon` | `{party, grade, loot}` | *mutable* `loot`. |
| `siege` | `{party, win, grade, dr, loot, lost}` | Siege resolved. |
| `chest` | `{tier, out}` | *mutable* `out` (loot lines). Fired for every chest the player opens. |
| `grow` | `{rank, place, ren, loot}` | Your hold grew. |
| `built` | key | Building built or upgraded. |
| `fuse` | `{made, used}` | Troops or workers fused. |
| `levelup` | lvl | Lord level. `heroLevel` passes the hero. |
| `sold` | `{g, gold}` | Goods sold on the market. |
| `questClaim` | quest | Goal claimed. |
| `feat` | feat | Feat earned. |
| `end` | standings | Day 30 is over. `F.standings()` rows: `{who:'p'|'b0'.., name, rank, renown, power}` sorted best first. |
| `toast` | text | |

Fire your own events with `F.emit('yourmodule:thing', data)` so other modules can react. Use `F.fire(type, d)` only for the types the UI already shows.

## Modifiers and gates

```js
F.mod('power', () => 1.1);     // multiplier, called often: keep it cheap
F.bonus('cap', () => 20);      // additive
F.gate('grow', () => S.b.hall === 3 ? { ok: have, label: 'Stone wall blueprint' } : null);
```

Multiplier keys: `power` (all your troops), `defense` (hold defense), `speed` (party march), `hunt` (passive gold), `xp` (lord), `heroXp`, `chestGold`, `price` (market sale prices), `work` (forge/alchemist), `nodeYield`, `siegeReward`, `buildCost`, `renown` (all renown you gain through `F.gainRenown`), `horde` (siege strength), `botIncome`, `botPower`.

Additive keys: `cap` (troop space), `wcap` (worker space), `heroSlots`, `vision`, `fuseCap` (tiers), `fuseBonus` (chance of an extra unit per fusion, 0.1 = 10%), `skillPoints`.

## Actions you can call

`F.gainRenown(n)`, `F.lordXp(x)`, `F.addTroops(type, tier, n)`, `F.addHero(trait?)`, `F.addRelic(kind?, tier)`, `F.chest(tier, goldMult?)` (opens a chest, returns loot lines), `F.spawnHorde({mult, type, name, boss, am})`, `F.log(text, cls)`, `F.send`, `F.predict`, `F.power()`, `F.garrisonDef()`, `F.bPow(bot)`, `F.bot(id)`, `F.bn(bot)`, `F.hasPact(id)`, `F.standings()`, `F.spFree()`. Change `S.gold`, `S.mats`, `S.goods` directly.

## UI

All UI is HTML strings re-rendered about four times a second (only when the string changes). Buttons use `data-act="name:value"`; never attach your own DOM listeners to re-rendered content. Canvas you own is fine.

```js
F.ui.sub('lord', 'saga', 'Saga', () => html, { order: 5, badge: () => bool });  // a sub-tab inside a main tab
F.ui.section('hold', null, () => html, 10);        // extra panel at the end of a tab (second arg: sub id or null for all)
F.ui.act('saga-next', v => { ...; return 'error text or nothing'; });           // handler for data-act="saga-next:..."
F.ui.badge('lord', () => bool);                    // gold dot on a main tab
F.ui.strip(() => html);                            // a line under the HUD, e.g. '<div class="goal">...</div>'
F.ui.sheet((e, st) => html);                       // extra html in the map sheet for a selected place
F.ui.mapLayer((c, t, {cam, TS}) => {});            // draw on the map in world pixels (tile x * TS). t = ms
F.ui.screenLayer((c, t, w, h) => {});              // draw over the map in screen pixels
F.ui.startSection(() => html);                     // extra html on the new-trial screen, above the people picker
```

Main tabs: `map, hold, army, lord, trade, rivals` (the last is labelled "World"). Existing subs: `hold/hold, army/troops, lord/skills, trade/market, rivals/rivals`.

Runtime helpers (real in the browser, harmless stubs in Node):

- `F.ui.toast(text)`, `F.ui.sfx('fuse'|'win'|'lose'|'level'|'coin'|'build'|'event')`
- `F.ui.modal(html, noOk)` queues a centred dialog and pauses the game. With `noOk` true you provide the buttons; call `F.ui.next()` from your action to close it.
- `F.ui.overlay(html)` shows a full-screen layer (`#overlay`) and pauses the game; `F.ui.overlayClose()` or `data-act="oclose"` closes it. You may update `document.getElementById('overlay').innerHTML` yourself while it is open. Use this for story scenes and big screens.
- `F.ui.goto(tab, sub)`, `F.ui.focus(entId)` (jump the map to a place), `F.ui.render()`, `F.ui.newGame()` (starts a fresh trial and shows the start screen), `F.ui.save()`
- `F.ui.esc(text)`, `F.ui.svg(type, size)` (people icon), `F.ui.tiers(arr, labels, n)`, `F.ui.chip(ok, text)`, `F.ui.secs(s)`, `F.ui.dis(bool)` (returns `' disabled'`)

CSS classes you can reuse (see `css/game.css`): `.panel`, `.panel.sel`, `.row`, `.row.between`, `.grow`, `.col0`, `.dim`, `.sub`, `.eyebrow`, `.tag(.ok|.warn|.bad)`, `button(.go|.sm|.wide|.chip|.fuse)`, `.tiers/.tier`, `.vs`, `.loot`, `.feed`, `.hero`, `.mat`. Colour tokens: `--night --slate --slate2 --line --ink --dim --fuse --ok --warn --bad --sky`, fonts `--display --body`. Prefix your own classes with your module name.

## Shared optional APIs between modules

Check for existence before use.

- `F.portraitURL(id, mood, px)` (portraits.js): data URL of a character bust. `id` is a key of `F.CAST`; for `lt` pass `'lt'` and the painter picks the look from `S.starter`. Moods: `neutral, happy, angry, shock`.
- `F.battleView.play(canvas, data)` / `.stop()` (battleview.js): animated battle in report dialogs. ui.js calls it.
- `F.inv` (arcana.js): shared item bag. `F.inv.add(id, n)`, `F.inv.count(id)`, `F.inv.take(id, n)`, `F.inv.def(id, {name, desc, tier, kind})`, `F.inv.name(id)`. Other modules use it to hand out or sell items.
- `F.chat(who, text)` (exchange.js): post a line to the world chat. `who` is a `F.CAST` id, a bot id, or a free name.
- `F.story.flag(name)` (story.js): true if a story flag is set. `F.story.act()` current act number.
- `F.career` (career.js): `F.career.realm()` current difficulty realm (0 = first), `F.career.has(perkId)`.

### Module exports in the current build

- `F.career`: `realm()`, `origin()`, `has(boon)`, `title()`, `profile()`, `judge()`. Profile lives in localStorage key `fusehold-career-v1`.
- `F.inv`: `def, add, count, take, name, all, ids, value, info`. `F.arcana` holds cultivation, spells and manuals.
- `F.warfare`: forecast, tower loadout, stances, strongholds and blueprints.
- `F.story`: `flag, act, bond, seen, queue, show, play`.
- `F.chat`, `F.exchange`: world chat, Buzz and auctions.
- Extra modifier keys read by sim.js: `horde`, `botIncome`, `nodeYield`, `rivalChase` (how hard rivals chase the leader's renown each dawn).

## Testing

- `node --check js/<file>.js`
- `node tools/sim-test.js [seed] [greedy|idle]` plays 30 days headlessly with every logic module loaded. It must still run without errors.
- `bash tools/shot.sh <name> <tab> "<js to run after start>" [ms]` writes `tools/out/<name>.png` (500x900 headless Chrome) and prints any uncaught script error. The JS runs after the player picked the Boarguard; `tap('css selector')` simulates a tap. Example: `bash tools/shot.sh saga lord "FH.state().gold=5000; setTimeout(()=>tap('[data-act=\"sub:lord,saga\"]'),400)" 5000`. Look at the PNG with your image viewer.
