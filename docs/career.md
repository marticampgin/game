# Career and roster design

## From an arena turn to an unlock

A regular solo match or room snapshots each human contender’s reward licenses when it starts. Each human receives two personal objectives. New matches draw from eight contracts for collecting Iron Shards, using abilities, defending, scavenging, damaging rivals, choosing draft rewards, rerolling or using a consumable as an action. Each completed contract pays coins once. Personal objectives grant currency only. Career damage counts health actually lost by a rival. A hidden reaction can save a contender without advancing the deliberate consumable contract.

Lifetime milestones include the first completed match, 1,000 damage, ten wins and 12,000 damage. The journal exposes progress and the exact payout. A completed class match requires playing at least one personal turn and reaching elimination or the end of the match. A class’s twelfth completion awards its mastery outfit if it is still unowned. Players who prefer another class can save coins for that outfit instead.

| Class | Founder | 85 coins | 260 coins or class mastery |
| --- | --- | --- | --- |
| Guardian | Founder | Harbor Warden | Sunspire Paladin |
| Berserker | Founder | Wolf Tracker | Ash Dragon |
| Chronomancer | Founder | Star Cartographer | Glass Oracle |
| Alchemist | Founder | Apiarist | Nightshade Apothecary |
| Gambler | Founder | Riverboat Duelist | Gilded Jack |
| Necromancer | Founder | Marsh Medium | Ossuary Sovereign |
| Trickster | Founder | Carnival Fox | Mirror Regent |
| Artificer | Founder | Railway Smith | Stormglass Engineer |

Nine of the 63 reward entries require a license. A new player can build a shield discharge, freeze or shatter a rival, or scavenge for supplies with starter rewards. Each route has an optional licensed artifact.

| License | Price | What it adds |
| --- | ---: | --- |
| Return Spring | 45 | Spending at least 8 shield in a strike earns a draft reroll. |
| Meltwater Lens | 55 | Deliberately consuming or cleansing a status gives 5 shield per type. |
| Crossroads Charm | 60 | Rerolling advances equipped ability cooldowns by 1. |

The Quest journal and match result show the cheapest unowned license and how many more coins it needs. Open the reward in the Outfitter and choose **Track this reward** to save a different goal. Buying the tracked license returns the suggestion to the cheapest remaining one. Licenses enter the owner’s eligible draws in subsequent matches. Rarity, class weighting, duplicates, prerequisites and slot limits still apply.

### Contract and price pacing

The earlier eight-seat test saw just 2 of 84 assigned Trail Seekers scavenge twice. New tickets now ask for one Scavenge. Existing tickets retain the original assignments and target. Second Opinion can be completed with the reroll each contender starts with, and Travel Light pays for deliberately spending a consumable.

With the `trade-routes-career` seed prefix and the ordinary bot policy, 56 duels (112 seats) paid a median of 40 objective coins. In 48 eight-player matches (384 seats), the median was 25. At eight seats, 25 of 96 assigned Trail Seekers earned their coins, 74 of 96 assigned Travel Light contracts paid, and 11 of 96 assigned Second Opinion contracts paid. The bots pursued their usual builds without chasing contracts. One first completion pays another 35 coins, so a first match at either median funds the player’s choice of one of these licenses. Reproduce the samples with `node scripts/playtest-roster.js 2 1 trade-routes-career` and `node scripts/playtest-roster.js 8 24 trade-routes-career`. The [original roster test](qa/roster-balance.md) records the previous contract rates.

### Damage pacing

In 120 seeded starter-pool bot matches, the original four classes dealt median rival-health damage of 701 per seat in duels, 696 in four-seat matches and 755 in eight-seat matches. Each size used 40 seeds with classes rotated around the table (560 seat results). At those rates the old 100,000 target implied roughly 132–144 matches. Ring Veteran now pays 140 coins at 12,000 damage, roughly 16–17 such matches, just beyond the first class mastery. Actual human pace depends on build and survival. Existing career damage applies, and an already paid milestone keeps its award.

## Extending the catalog

- Add a reward and its gameplay effects in `src/game/catalog.js`. To sell a license, register its ID and coin price in `src/game/progression.js`. The Outfitter, Atlas and draft filter read that definition.
- Define a personal or lifetime quest with its description, metric, threshold and coins in the same progression module. For a new metric, increment it at the authoritative gameplay event and cover its edge conditions in a rules test. Existing metrics need only a new catalog entry.
- A new class uses one founding skin, its role in the motion registry and a catalog starting ability. Alternative wardrobes share the same action, health, weapon and equipment attachment contracts. Production costumes include portraits, action sheets and per-band anchors. The [fighter guide](fighter-skins.md) describes the artwork and registration format.

## Persistence

The server awards from its own room state or by replaying a ticketed solo match’s recorded commands. It verifies bot choices, persists a per-run receipt, and sends only the requesting seat’s profile and objectives. Purchases, duplicate submissions, browser reloads and concurrent tabs are covered by tests. The anonymous device key is bound to the browser’s origin. A single Node server owns the configured profile directory. Keep that directory across restarts when retaining careers.
