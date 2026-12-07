# Fusehold

A mobile fusion strategy game that runs in the browser. You are the new lord of an empty clearing on a monster-ridden island, racing five computer-controlled rival lords for 30 days. Your one gift is Fusion: merge weak troops, workers, goods and materials into stronger ones.

Inspired by the "lord with a synthesis talent" story genre. All names, creatures and art are original and drawn in code.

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
| `js/art.js` | Terrain, map sprites and the hold scene, drawn on canvas |
| `js/ui.js` | Panels, map camera and touch input, modals, saving |
| `tools/sim-test.js` | Headless 30-day balance test: `node tools/sim-test.js [seed] [greedy\|idle]` |
