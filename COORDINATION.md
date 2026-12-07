# COORDINATION: the session ledger

Every session working this repo owns a row here. Keeping it current is not
optional and not a courtesy: it is how several branches reach `origin` without
losing each other's work.

**Current round: `integration/round-16`, cut from `master` at `4bbc017`.**
Round 15 merged as PR #55: the ledger reset and the hero drift ledger. Round 16
is open and holds `parked/heroes-multiplayer`: every hero's third ability in
multiplayer, and two lobby fixes. Its PR stays a draft until Alex plays it. The
integration branch's name is written here once; everything else refers to
"the current integration branch" so this file is the only thing that has to
change when a round closes.


**Merger is the coordinating session.** Alex has given it authority to ask any
session listed here to update its row, to settle collisions between branches,
and to decide merge order. Where two branches disagree, Merger judges. The aim
is one thing: `origin` stays clean, and `master` above all.

## Hard rules

- **The current integration branch is the only branch that may push to
  `origin`.** Nothing else. Not your feature branch, not `master`, not a
  backup push. All work reaches the remote through the integration branch and
  one PR that Merger opens.
- **`master` is never committed to or pushed to directly.** It moves only by
  a merged PR.
- **Branch from a freshly fetched `master`, every time.** Fetch and
  fast-forward first. Do not trust the local ref. Both clones on this disk
  ended round 4 with a stale local `master` (one behind, one four behind), so
  a branch cut from either would have started from the wrong release:

  ```bash
  git -C <clone> fetch origin --prune --tags && git -C <clone> fetch origin master:master
  ```

  `fetch origin master:master` updates the ref without checking `master` out,
  and refuses anything that is not a fast-forward. That is the guard you
  want. `git pull` on a checked-out `master` can merge instead of refusing.
- **Log your row before your first commit**, not after. A branch nobody knows
  about is a branch that gets clobbered.
- **Update your row on every commit.** At minimum `Head` and `Updated`. This
  is the whole point of the file. A stale row is worse than no row, because
  it is trusted.
- **Set `Status: finished` when you stop.** Merger will not merge a branch
  that is still moving; a branch left at `started` is a branch that waits.
- **Rebase onto `master` if it has moved** before your next commit. Never
  rebase a branch Merger has already merged. Say so instead and let it top up.

## Status values

| Status | Meaning |
|---|---|
| `started` | Actively committing. Merger will not merge you yet. |
| `idle` | Not currently working, but not done either. May resume. |
| `blocked` | Waiting on something. Name it in `Notes`. |
| `finished` | Done and stable. Merger may merge without asking. |

## The ledger

`Head` is your branch tip, short SHA. `Base` is `current` if you are cut from
`master` at `4bbc017`, `STALE` otherwise. `In r16` is whether Merger has merged
you into the integration branch yet. Merger maintains that column, not you.

| Session | Branch | Task | Status | Head | Base | In r16 | Updated | Notes |
|---|---|---|---|---|---|---|---|---|
| `Merger` | `integration/round-16` | Assemble round 16; open a draft PR | `started` | `see tip` | current | n/a | 12-07 | Cloud session `session_01JK4ubke9CUQR1gmexvZ3Em`, Merger + sole pusher for this round. Cut from `master` `4bbc017` (PR #55). The clones on the Windows disk are behind this round: fetch before the next commit there. `parked/heroes-multiplayer` `d1b9eae` folded by one merge. Conflicts: this file (round 16 copy kept), `LESSONS.jsonl` (both sides kept, the branch's five lines appended) and `src/sim/hero-parity.test.ts` (the branch's later copy kept). Gate after the fold: typecheck 0, 2608 of 2608 tests across 96 files, 35 todo. After the fold, one fix on this branch: a knight inside his untouchable wind-up no longer swings or starts a whirlwind (`an-untouchable-wind-up-must-own-the-swing`). Gate at the tip: typecheck 0, 2610 of 2610 tests across 96 files, 35 todo. Held for Alex's play-check: not played in real time. |
| `Lobby` | `parked/heroes-multiplayer` | A seat is sealed while its match runs; a hero that two seats share is named | `finished` | `907d3ea` | `master` `270b6d1` (round 10) | **yes** | 12-07 | Was `feat/heroes-multiplayer`, parked since 09-15. `SET_CHARACTER` and `SET_READY` are refused mid-match with `ROOM_IN_MATCH`. Rows read `SHARED` through `describeSlots`. **Call for Alex:** ban a duplicate pick or not, and per team or per room. The code allows it. |
| `Figures` | `parked/heroes-multiplayer` | One home for the figures both runtimes fight with: `src/sim/weapon-figures.ts` | `finished` | `3df0cd3` | `master` `270b6d1` (round 10) | **yes** | 12-07 | `CONFIG` imports the figures back, so one tune moves both runtimes. **Calls for Alex, not reconciled:** `stormCooldown` 10 against `STORM_COOLDOWN_TICKS` 6; `wizBoltCooldown` and the Staff's rate stay two figures; `satchelThrowSpeed` is a second copy of `dynamiteSpeed` inside `CONFIG`. |
| `Parity` | `parked/heroes-multiplayer` | The hero drift ledger, later copy: third abilities and the `shared` relationship | `finished` | `fe29454` | `master` `270b6d1` (round 10) | **yes** | 12-07 | Replaces the copy that round 15 landed from `parked/hero-drift-ledger`. |
| `Abilities` | `parked/heroes-multiplayer` | Every hero's third ability in multiplayer: `src/sim/abilities.ts`, and `battle-world.ts` reads `Button.SNIPE` | `finished` | `8abdea3` | `master` `270b6d1` (round 10) | **yes** | 12-07 | Shift in multiplayer is the ranger's MARK; no net exists there. The shot flavour field is 3 bits. `AbilityPhase` and a `marked` bit sit on the player word. `src/ui/match-view.ts` does not draw the two new fields yet. **Two calls for Alex, one constant each in `abilities.ts`:** `MARK_DAMAGE_MULTIPLIER` 2.5 and `MARK_COOLDOWN_TICKS` 12 s. |

A `?` on a status means Merger inferred it from commit timing, not from the
session saying so. Replace it with the real value.

## Open findings, owned by nobody

- **The multiplayer view does not draw the third abilities.** The client
  already sends `Button.SNIPE`, so round 16 makes all five live. `match-view.ts`
  reads neither `ability` nor `marked` off the player word: a wind-up, a dash,
  a blink arrival and a mark have nothing on screen. A shock round is drawn as
  an arrow (`a-second-copy-of-a-union-hides-a-missing-painter`). New art needs
  eyes on a screen, so it is not in this round.
- **An untouchable wind-up has no time limit.** The knight is immune for as
  long as Shift is held, in both runtimes. Against players that is a body
  nobody can remove. A whirlwind started before the wind-up also keeps
  spinning inside it. Both are calls for Alex: a cap on the hold, a refusal
  while a burst runs, or a wind-up that is not immune against players.

## Landed

- **PR #55** (`4bbc017`): round 15. The round 15 ledger and the hero drift
  ledger, `src/sim/hero-parity.test.ts`. No gameplay figure moves. Tag `v0.3.5`
  sits on this commit.
- **`v0.3.5`** (`b4c1cab`, PR #54): round 14. The knight's spear, charge, javelin
  and fallback melee hit soldiers, and a shieldman blocks a headed blow on a 30% roll.
  The satchel counts down from its 3 s fuse, Whirlwind and the charge dash are
  drawn once, and three read fixes: the crow rim, the beam line, the streak
  banner. The spear and shield changes and the three read fixes merged without
  a play-check by hand.
- **`v0.3.4`** (`df58016`, PR #53): round 13. A refusal names its reason unless a
  HUD chip counts it. The crossbow says `RELOADING` once per reload, the knight's
  charge gets a HUD chip, and an early spear press stays silent. The README names
  crow-archer as the source of flightdeck's telemetry.
- **`v0.3.3`** (`13994a7`, PR #52): round 12. The fifth bastion tower, a refused
  blink names its reason, a new stage starts the blink ready, and the
  Integration PR section in the writing standard.
- **`v0.3.2`** (`8bcc083`, PR #46): the difficulty ladder. Three rungs on the
  character screen; `nightmare` holds the pre-ladder figures, and the ladder
  moves the chase, not the crowd.
- **`v0.3.1`** (round 11): the public flight sink (opt-in behind `?rec=1`,
  posting to `crow-archer.fly.dev` with a storage guard at 80%) and the
  maze-beacon flake fix (#47).
- **`v0.3.0`** (`270b6d1`, PR #45): round 10. The brawl-freeze fix, the
  ultimate-pick fix, the maze, the bastion (four towers), and the recorder gate.
- **PR #44** (`553f141`): round 9. Two ultimates per hero and the run-start pick.
- **PR #42** (`d8f46ad`): round 6. The flight recorder, the brawl-freeze fix
  (routeless bat in `invalidateThrough`), and the WASD shift-latch fix. Caught
  by monitored play, not by CI.
- **PR #40** (`10a5302`): round 5. The talent trees, the route-invalidation
  fix, and three source-reading guards. 1932 tests across 73 files at the merge.
- **`v0.2.0`**: round 4, merged as `09f42f6` (PR #39). Seven branches: the
  roster rebuild, the char-select screen, the 55x33 playfield, two siege flake
  fixes, the balance-doc drift test. 1757 tests across 66 files.
- **`v0.1.0`**: rounds 1-3.

## Traps that have already cost time here

Moved to [`LESSONS.jsonl`](LESSONS.jsonl): these were episodic lessons, not
live session state, so they now live in the append-only ledger with the rest.
Grep it by topic: `worktree`, `clones`, `merge`, `git-ancestry`,
`branch-cleanup`, `coordination`. `AGENTS.md` explains the format;
`src/lessons.test.ts` enforces it.
