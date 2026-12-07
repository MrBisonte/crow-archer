# COORDINATION: the session ledger

Every session working this repo owns a row here. Keeping it current is not
optional and not a courtesy: it is how several branches reach `origin` without
losing each other's work.

**Current round: `integration/round-17`, cut from `master` at `5cc6788`.**
Round 16 merged as PR #56: every hero's third ability in multiplayer. Round 17
is open and holds the first pixelfx effects: a hit spark on a melee hit and a
clash on a shield block. Its PR stays a draft until Alex has seen them move. The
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
`master` at `5cc6788`, `STALE` otherwise. `In r17` is whether Merger has merged
you into the integration branch yet. Merger maintains that column, not you.

| Session | Branch | Task | Status | Head | Base | In r17 | Updated | Notes |
|---|---|---|---|---|---|---|---|---|
| `Merger` | `integration/round-17` | Assemble round 17; open a draft PR. Also does the round's one task: pixelfx hit effects | `started` | `see tip` | current | n/a | 12-07 | Cloud session `session_01JK4ubke9CUQR1gmexvZ3Em`, Merger + sole pusher for this round. Cut from `master` `5cc6788` (PR #56). The clones on the Windows disk are behind this round: fetch before the next commit there. The work is committed on this branch directly: one session, no second branch to fold. `src/vendor/pixelfx` is a copy of patch-gg/pixelfx `5294518` (v0.3.1, MIT): all of `src/core` and one effect, unedited. `src/render/hit-fx.ts` bakes it into strips. A melee hit draws a steel flare, or a fire one from the fire sword; a shield block draws a gold one. Gate at the tip: typecheck 0, 2633 of 2633 tests across 97 files, 35 todo. Held for Alex: the look is his call, and it has been seen only as rendered frames. |

A `?` on a status means Merger inferred it from commit timing, not from the
session saying so. Replace it with the real value.

## Open findings, owned by nobody

- **The multiplayer view does not draw the third abilities.** The client
  already sends `Button.SNIPE`, so round 16 makes all five live. `match-view.ts`
  reads neither `ability` nor `marked` off the player word: a wind-up, a dash,
  a blink arrival and a mark have nothing on screen. A shock round is drawn as
  an arrow (`a-second-copy-of-a-union-hides-a-missing-painter`). New art needs
  eyes on a screen, so round 16 did not draw it.
- **An untouchable wind-up has no time limit.** The knight is immune for as
  long as Shift is held, in both runtimes. Against players that is a body
  nobody can remove. A whirlwind started before the wind-up also keeps
  spinning inside it. Both are calls for Alex: a cap on the hold, a refusal
  while a burst runs, or a wind-up that is not immune against players.
- **Calls round 16 left for Alex.** `MARK_DAMAGE_MULTIPLIER` 2.5 and
  `MARK_COOLDOWN_TICKS` 12 s, one constant each in `src/sim/abilities.ts`. A
  duplicate hero pick: ban it or not, and per team or per room; the code allows
  it. `stormCooldown` 10 against `STORM_COOLDOWN_TICKS` 6. `wizBoltCooldown`
  and the Staff's rate stay two figures. `satchelThrowSpeed` is a second copy
  of `dynamiteSpeed` inside `CONFIG`.
- **The hit flare, round 17.** Three things nobody has judged on a screen.
  The built page grows from 471 kB to 511 kB: the flare needs the pixelfx
  painter and particle simulation. `burst()` still throws its sparks on the
  same hit, so sparks come from two painters. On a canvas scaled to 0.69, the
  thin end of the long ray breaks into dashes
  (`a-hairline-mark-is-deleted-not-thinned`); the core and the sparks stay.

## Landed

- **PR #56** (`5cc6788`): round 16. Every hero's third ability in multiplayer,
  `src/sim/abilities.ts`. The lobby seals a seat while its match runs. The
  figures both runtimes read have one home, `src/sim/weapon-figures.ts`. A
  knight inside his wind-up cannot swing. Merged with the two findings above
  still open, and not played in real time.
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
