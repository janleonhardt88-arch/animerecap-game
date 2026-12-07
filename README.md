# Fusehold

A mobile fusion strategy game that runs in the browser. You are the new lord of an empty clearing on a monster-ridden island, racing five computer-controlled rival lords for 30 days. Your one gift is Fusion: merge weak troops, workers, goods and materials into stronger ones.

Inspired by the "lord with a synthesis talent" story genre. All names and creatures are original. The interface is styled as an ink-and-watercolor field journal; illustrations in `art/` were generated with Gemini, everything else is drawn in code.

## Features

- **World map:** a generated island with forests, marshes, hills and mountains, fog of war, pan and pinch-zoom. 28 monster lairs in six tiers, 16 resource sites, six holds.
- **Fusion:** seven troop tiers from Common to Mythic. Your hold rank limits how high you can fuse.
- **Four peoples with counters:** Heavy beats Swift, Swift beats Archers, Archers beat Flyers, Flyers beat Heavy.
- **Heroes and parties:** every party needs a hero. Heroes have traits (Vanguard, Pathfinder, Plunderer, Tactician) and level up. Parties march along real paths, so terrain matters.
- **Rival lords:** five bots with personalities (Raider, Merchant, Old money, Fortress, Opportunist). They clear lairs, capture resource sites, race you for rank rewards, raid each other and raid you. They also talk in the chronicle.
- **Your hold:** grow from Camp to Kingdom. Thirteen buildings, including the Academy (skill points) and Shrine (renown every dawn), drawn as a living settlement.
- **Economy:** workers fuse into master craftsmen, the Forge and Alchemist make goods you fuse and sell, prices move with trend and demand. Materials come in five grades.
- **Sieges:** a horde attacks every dawn after day 3, graded C to S. Troops away on a march do not defend.
- **Lord skill tree:** four branches (War, Fusion, Economy, Defense) with 20 skills. Points come from lord levels, feats, events and the Academy. Deeper skills open as you invest in a branch; each branch ends in a capstone. Reset for gold.
- **Relics:** blades, boots, banners and charms drop from chests and events. Equip one per hero, fuse two of a kind into the next tier.
- **Daily events:** wandering summoners, refugees, shrines, storms, envoys, festivals, falling stars and old champions, each with a choice.
- **Diplomacy:** buy timed pacts with rival lords. Refuse an envoy and they hold a grudge.
- **Feats:** 12 one-time achievements, each worth a skill point and renown.
- **Saga:** a prologue, six acts and an epilogue in 42 illustrated scenes with choices, bonds with your lieutenants (Kaya, Brann, Henk), act objectives with rewards and a final boss horde, the Tide Prophet.
- **Career:** the Arbiter judges every trial and pays Legacy. Ten titles, 18 permanent boons, seven harder realms, six origins and 14 achievements carry over between trials. Retire early from day 10.
- **Arcana:** cultivate Body and Spirit through eight stages, learn six manuals from fragments, cast seven spells, teach heroes skills, draw summon cards and collect the Tidebreaker set.
- **Warfare:** hordes have eight traits that specific towers counter. A Lookout forecasts the next tide, you choose the tower loadout and a stance, three strongholds hold optional blueprints (wall plans give +8% home defense each; nothing gates hold growth), and you can counter-raid.
- **Exchange and chat:** auction your goods and bid on other lords' lots, run schemes with a shady broker, and answer the island chat to build Buzz.
- **A real race:** hordes scale with your own strength, and rivals close in on the leader every dawn.
- **Battle view:** every fight plays out as a short animated scene. Characters have drawn portraits with moods.
- **Auto-fusion:** troops, workers and goods fuse on their own as soon as there are enough; switch it off in the Army tab.
- **Sound:** small synthesized effects, toggle in the Lord tab.
- **Goals:** an 18-step goal chain guides the first hours.

## Play

Open `index.html` in a browser. No build step and no dependencies. Progress saves in the browser's local storage.

To play on a phone, enable GitHub Pages for this repository (Settings, Pages, deploy from the `main` branch) and open the Pages URL. You can add it to the home screen.

## Code

| File | What it does |
| --- | --- |
| `js/core.js` | Game data, random numbers, armies and battle math |
| `js/world.js` | Island generation, placement, A* pathfinding |
| `js/sim.js` | Game state, player actions, parties, rival AI, quests |
| `js/lord.js` | Skill tree, relics, feats, pacts and daily events |
| `js/story.js` | Saga: scenes, choices, bonds, act objectives |
| `js/career.js` | Legacy, titles, boons, realms, origins, achievements |
| `js/arcana.js` | Inventory, cultivation, manuals, spells, hero skills, summons |
| `js/warfare.js` | Horde traits, forecast, tower loadout, stances, strongholds |
| `js/exchange.js` | Auctions, schemes, world chat, Buzz |
| `js/portraits.js` | Character portraits and scene backdrops; uses the paintings in `art/` when present, code-drawn fallbacks otherwise |
| `art/` | Painted illustrations: `title.jpg`, `p/<cast id>.jpg` portraits, `t/<troop type>.jpg`, `s/<scene id>.jpg` backdrops |
| `css/art.css` | Framing for the painted illustrations |
| `tools/art-resize.ps1` | Shrinks raw paintings in `art/raw` to game size |
| `js/battleview.js` | Animated battle scenes |
| `js/fx.js` | Start screen, particles and map ambience |
| `docs/MODULES.md` | The module API every system above is built on |
| `js/art.js` | Terrain, map sprites and the hold scene, drawn on canvas |
| `js/ui.js` | Panels, map camera and touch input, modals, saving |
| `tools/sim-test.js` | Headless 30-day balance test: `node tools/sim-test.js [seed] [greedy\|idle]` |

## v6: the Lord at the centre

- **Fusion is yours alone.** It only works while you are home and unhurt. No rival can fuse.
- **Lead in person.** In the send sheet pick "You, in person": the party hits 25% + 2%/level harder and you earn triple lord XP, but nothing fuses until you return, Fusehold loses your wall aura (10% + 1%/level), and a routed party leaves you wounded for 120 s.
- **Rival talents.** Vesna (Blood Tithe: victories recruit for her), Tadeo (Sellswords: buys off hordes, deserters when broke), Imre (Inheritance: Rare guard on day one, dear replacements), Lio (Stonewarden: double walls, never raids, extra renown per dawn held), Osk (Carrion Eye: marches on holds breached or sacked that day).
- Auto-recruit and "?" help buttons on panels (Army tab).
- New API: `F.send(id, hero, frac, lead)`, `F.canChannel()`, `F.lordState()`, events `lordHome`, `lordWounded`; `party.lord` in `battleCalc`.
- **Raze and destroy rivals (v6.1).** Win against a rival hold while leading in person and it drops one rank (two on a rout) and cannot rebuild for two days. A win against a Camp destroys that lord: their army and sites are gone, they drop to the bottom of the table, you gain renown. Hold growth no longer needs high-tier lairs (only "clear any lair" for the first step).
