# Ember Banner — Turn-Based Tactics

[![make.fun bounty](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/duborui117-jpg/ember-banner-tactics/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/duborui117-jpg/ember-banner-tactics/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)

An original turn-based tactics game built for the [make.fun best turn-based tactics game bounty](https://make.fun/c/best-turn-based-tactics-game-20261213-1600).

Lead the teal Ember Vanguard across the stone bridge and rout the Ashen Host:
slay the Ash Warlord on his fort, or defeat his whole company.

- 12×10 battlefield: river with a single bridge chokepoint, forests, hills, forts
- Five classes with combining abilities — Knight (Shield Wall aura), Lancer
  (cavalry charge), Archer (hill high-ground, range 2–3), Pyromancer
  (defense-ignoring splash), Cleric (ranged healing) — plus a boss Warlord
- Individual speed initiative with a turn-order bar, BFS movement with terrain
  costs, move/attack overlays with path preview, damage & counterattack
  preview before you commit, hit/miss feedback, battle log, victory stats
- Enemy AI that scores every reachable tile × target: expected damage, kills,
  focus fire, terrain cover, counterattack risk, healing priorities
- Mouse + keyboard (Arrows/WASD, Enter, Esc, E wait, Tab inspect, H help, M mute),
  synthesized WebAudio sound effects, zero network requests, zero dependencies

## Play

Serve `game/` with any static HTTP server and open it in a desktop browser:

```sh
node serve.ts   # then open http://localhost:8080
```

## Layout

- `game/` — the playable game (index.html, style.css, src/*.js ES modules)
- `screenshots/` — real renders of the game (`?shot=1..4` staging)
- `main.ts` — hands the entry in: copies `game/` + `screenshots/` to `/output`
  and writes `dossier.json` via `vendor/makefun-game.ts`

MIT licensed.
