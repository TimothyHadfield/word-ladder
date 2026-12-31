# Word Ladder: chat log

## 2026-12-16 — built from scratch (builder)
- Brief: `manager-data/briefs/word-ladder-brief-2026-12-16.md` (+ the 12-15 wave brief). Reference: Same Word (look, online kit wiring with Find players), Yacht (structure, PWA, tests).
- Word lists: first tried 12dicts 2+2+3frq for "common" words, dropped it because it depends on AGID (extra licence terms); 2of5core (public domain) instead. ENABLE alone made "best possible" lean on odd words (DORR, AALS), so pairs now need a shortest ladder through 2of12 words. Blocked HEIL after it showed up in a shortest path.
- Build 1 live (683fb47): rules, lists, one phone, online. Build 2: result buttons styled, lobby chips, tests (unit, mutation, local UI both widths, two phones on real Firestore, PWA 18/18).
- Left for Tim: name, best shown before start, undo rule, sizes, online 2 only, achievements, icon (progress.md).

## 2026-12-16 — polish pass (builder)
- Brief: `manager-data/briefs/minigames-polish-brief-2026-12-16.md` (Tim: "think about what makes the game interesting and fun and try to improve them"). Played it at 393 px first; review in `docs/review-2026-12-16.md`.
- Build 3: Hint key (next word on a shortest ladder; caps stars at 2), finish cascade (rows green one by one, stars land one at a time), Daily streak. New unit tests (hint, streak) seen failing before the code; local UI test extended.

## 2026-12-16 — in person + remote pass, build 4 (builder, brief `manager-data/briefs/minigames-inperson-remote-brief-2026-12-16.md`)
- Tim: "make each one supported so that you can play in person well and easily, but also a remot option". Checked both modes: online co-op already needs no talking. Home wording now shared by all 8 mini games ("Together: one phone" label, "Online: your own phones" button). Live 027e951.

## 2026-12-30 — new-user fixes, build 5 (builder, manager's brief)
- Asked: the red message that stayed after good words were typed, Back left the site. Both fixed; `js/back.mjs` and `tests/back-ui.mjs` are the same files in all 8 mini games.

## 2026-12-31 — kit pilot, build 13 (builder `kit-pilot`)
- **Asked (manager, from the code review Tim ordered):** profile 2.5.2, online.js ff38d24e, fx 1.0.4 in three pilot games, proven in real browsers before going live.
- **Built:** the kits; no message after leaving a join; a table just left can't come back on the screen (`NET.leaving`).
- **Verified:** `kit-browser-check.mjs` checks 1 to 8, WebKit and Chromium on the emulators: a finished game counts once (reload, second device), leaving and coming back, reload offline, a host who is away, old and new version in one room, an old record unchanged after the update, screenshots 393 and 1440. The live version failed the offline reload, the away host and the backup check. A forced last picture after leaving brings the table back without the new guard and not with it. `npm test` 14/14.
- **Found, not new:** when the host's page goes away within 20 s of the friend's word, both screens wait for each other for about 45 s (check 10; the old version does the same). It is the shared `online.js`; reported to the manager.
