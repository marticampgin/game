# Desktop fighter art checkpoint · 28 November 2026

The last game and test-fixture revision is `237593b` on `main`. All artwork, animation masters, socket coordinates, Russian localization and desktop QA captures are committed. The personal reference photographs stayed outside the repository.

## Where to resume

1. Check the [GitHub run for the tested revision](https://github.com/marticampgin/game/actions/runs/46148902263). At handoff, the Node tests, native artwork checks and full Chromium suite had passed. Hosted WebKit was running, with the simulation step to follow.
2. Open the [local game](http://localhost:4196/). If the server has stopped, run `$env:PORT='4196'` and then `npm start` in PowerShell from the repository root.
3. Open **Outfitter**, pick Gambler or Artificer, choose any outfit and use **Try in Sandbox → Play match**. Locked outfits can be tested there. In Russian the route is **Гардероб → Испытать в песочнице → Начать бой**.

## What to review in game

- The Gambler has a younger, clean-shaven, glasses-free battle model in Founder, Riverboat Duelist and Gilded Jack. His rapier thrust and card release have different poses. All three outfits include changed injury states, idle gestures and endings.
- The Artificer’s healthy figures now stand 132–134 native pixels tall, up from 120–123. Longer legs account for most of the change. The three approved portraits are intact. Critical Stormglass has scuffed glass and a dimmer hammer. The bottle stays attached to the painted hand on the way up and back to the belt.
- All eight characters have three playable looks. The earlier full-body Guardian and Alchemist silhouettes were retained. The Necromancer and Chronomancer have bare eyes across their wardrobes. Ossuary Sovereign retains the existing `ossuary-queen` unlock ID.

The [six-outfit before-and-after](qa/pc-combat/gambler-artificer.webp) uses a common foot line. The [four-attack recording](qa/pc-combat/fighter-motion.webm) shows the updated characters in two- and eight-seat matches. The [wardrobe board](qa/pc-combat/class-outfits.webp) shows every outfit at all three injury stages.

## Verification

The native checker passed on 14,400 animation frames. Rebuilding the final six Gambler and Artificer outfits from their committed sources reproduced all 66 shipped files byte for byte. A Russian eight-player match reached the result screen with every eliminated fighter still wearing the selected outfit. A Windows WebKit timeout was traced to a browser-blocked test-server port. The fix is in `237593b`, and both affected suites passed in Chromium and WebKit.
