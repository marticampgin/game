# Reward paths in bot play

The same bots that fill regular rooms played both seats of each duel and both seating orders at four- and eight-seat tables. Each comparison used the same seeds and class lineups. Edition 4 introduced the nine rewards. Edition 5 lets bots recognize the partner shown on a draft card, keep that partner when replacing equipment, and value a shield strike that earns a reroll.

## Interactions observed

Each edition played 72 licensed games across the two seed sets. These counts include only resolved payments. A shield strike must actually spend shield, and Thawhammer must remove at least one Chill. A Crossroads Charm can advance more than one cooling skill on the same reroll.

| Outcome in fully licensed games | Edition 4 | Edition 5 |
| --- | ---: | ---: |
| Bulwark Discharge spent shield | 47 | 89 |
| Return Spring awarded a reroll | 7 | 33 |
| Thawhammer consumed Chill | 192 | 323 |
| Meltwater Lens awarded shield | 146 | 243 |
| Crossroads Charm advanced a cooldown | 494 | 468 |

In the 72 starter games per edition, actual Chill shatters went from 194 to 329 and shield discharges went from 63 to 82. The three licensed artifacts never appeared in these drafts.

## Match length

Each cell gives the median round when a starter match ended. The first sample had 16 games per table size. The independent second sample had eight.

| Seats | First sample, edition 4 | First sample, edition 5 | Second sample, edition 4 | Second sample, edition 5 |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 41 | 43.5 | 42 | 40.5 |
| 4 | 44 | 49 | 44 | 42 |
| 8 | 50 | 51 | 50 | 48.5 |

The two samples disagree on the direction of the pacing change. An earlier trial gave a draft bonus to linked supplies as well as equipment. In 48 starter games that nearly doubled Wayfarer Flask picks from 216 to 410 and added 4.5 to 6 median rounds at every table size. Edition 5 gives the draft bonus only to permanent equipment and artifacts.

## Reproduce the comparison

Run these commands from the project root. Each output line covers one table size and license pool. The report includes offer and pick counts alongside casts and payments so a rare offer can be distinguished from a build that never fires.

```sh
node scripts/playtest-builds.js 8 ring-path-qa 4 4
node scripts/playtest-builds.js 8 ring-path-qa 5 5
node scripts/playtest-builds.js 4 path-holdout 4 4
node scripts/playtest-builds.js 4 path-holdout 5 5
```

For the original starter-pool pacing control, run `node scripts/playtest-builds.js 8 ring-path-qa 3 4`. Its edition-3 median endings were rounds 40.5, 43.5 and 44 at two, four and eight seats respectively. Full-game replay tests separately verify that a match without any of the new pieces makes identical bot decisions under the two newer policies.
