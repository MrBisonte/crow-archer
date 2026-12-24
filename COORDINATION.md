# COORDINATION: the session ledger

Every session working this repo owns a row here. Keeping it current is not
optional and not a courtesy: it is how several branches reach `origin` without
losing each other's work.

**Current round: `integration/round-22`, cut from `master` at `f578da5`.**
Round 21 merged as PR #61: the forest art round, protocol version 7. Round 22
is open. It builds the character art round below (C0 to C2). The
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
`master` at `f578da5`, `STALE` otherwise. `In r22` is whether Merger has merged
you into the integration branch yet. Merger maintains that column, not you.

| Session | Branch | Task | Status | Head | Base | In r22 | Updated | Notes |
|---|---|---|---|---|---|---|---|---|
| `Merger` | `integration/round-22` | Assemble round 22, the character art round; merge each agent branch; open a draft PR | `started` | `see tip` | current | n/a | 2026-12-24 | Desktop session on the Windows clone `labs/robinhood`, Merger + sole pusher for this round. Cut from `master` `f578da5` (PR #61). Agent branches merge here, never to `origin`. Pushed on 12-24 for a draft PR into `master`. All nine C1 art branches merged (pilot, ranger, sapper, wizard, knight, skeletons and rats, garrison and commander, guards, crows, castle bosses). A four-area review and its four fix branches merged on 12-24: 11 important defects fixed with tests, dead code and stale comments removed. Held for Alex: looks A or B per character, the shared paint kit, two older commander bugs, one-cell texture detail. Looks picked by Alex: archer A, wizard A, knight B, ranger A, sapper B, skeleton B, rat A, crow A, soldiers A, commander A, guards B, darkarcher B, darkknight B, minotaur B. Also decided: shared paint kit this round, skeleton widened 4 px, commander facing and hit pose fixed, every one-cell mark made 2 cells, four art leftovers fixed. Six agents delete the losing looks and make those fixes. All six pick branches merged: crows 800ed14, bosses d3bdd2a, heroes 725e26b, skeletons and rats 816d4d4, guards 33192d2, soldiers and commander b69771b. The ?looks= switch (looks.ts and its test) is deleted. Skeleton frame is 34x43, not 34x38: the femur also cut through the top. Shared paint kit merged (048edea): paint-kit.ts, cell-plot.ts, posed-canvas.ts and fade.ts hold the helpers that nine branches had copied; 13124 grid fingerprints unchanged. Built page 631,652 B. Sheets remade with the kept looks only. Match shots hit a body from feet to head (PLAYER_BODY_RISE 28). The server sends the page gzipped, 632 KB to 210 KB. Shots, arms, ice, nets and the mark follow the taller bodies; matches show every hero's attack. Frozen soldiers and a stunned crow king hold still; falls run through a boss entrance; the boss flash reads the shared figure. The knight's spear lies on the ground in every death frame. Merged the boss branch: a 70 px minotaur, no one-cell marks on the three bosses. A test holds where a match draws its shots. Merged the guard branch: pale cloth, no one-cell marks on guards, soldiers and commander, one rod painter. Gates: typecheck 0; 134 files, 3788 passed, 35 todo; build 0, 635,816 B, 212,692 B gzipped. The empty archer puts the bow away and holds the pitchfork. A shot no longer lands through a wall one tile thick on the hero below it. A fire arrow's flames start at the drawn arrow. The bosses import Cell from paint-kit. Gates at the push: typecheck 0; 134 files, 3797 passed, 35 todo; build 0. |
| `first-two-minutes` | `feat/first-two-minutes` | Retry at the crow king, his shorter opening shield, end-screen goals, CALM for a new player | `blocked` | `see tip` | STALE | no | 2026-12-25 | Cut from `master` `20fcfce` (PR #62), worktree `labs/robinhood-first-two-minutes`. Not pushed. Touches `game.js` (pace presets, `transitionTo`, `initGame`, `drawGameOver`), `src/sim/best-scores.ts` and both manuals. NIGHTMARE keeps the 10 s shield. A review found two retry defects, both fixed with tests: a run left stuck in the castle, and a score of 0 beside 10 kills. A pick now reads its return screen when it opens. Gates: typecheck 0; 136 files, 3818 passed, 35 todo. Blocked on the play test by Alex, who hands it over after it. |

A `?` on a status means Merger inferred it from commit timing, not from the
session saying so. Replace it with the real value.

## Pixel art plan (decided 2026-12-20)

| Step | Use case | What | Gate |
|---|---|---|---|
| A0 | none | Sync, effects playbook in, ADR-0001, this section | master equals origin |
| A1 | Hit flare | Two hand painted variants, Alex picks one | Alex's pick, gates |
| A2 | Third abilities and flare in multiplayer | Reuse the existing painters in match-view.ts | Seen in a match |
| B0 | pixelcore spike | One still of a stage, outside the repo | Alex decides on lighting |
| A3 | Pickups | One burst() preset at collection | Gates, Alex's eyes |
| A4 | Weather | Existing particles, per map flag, cosmetic only | Frame time unchanged |
| U5 | One hero as a baked image | Inlined in the one file, size assert | Only if B0 says yes |

B0 closed on 2026-12-23. A pixelcore blockout and then cast shadows on the
real frame were both judged: the blockout lost the art, and the shadows are
almost invisible on the dark grass. No lighting; U5 is off. Alex chose the
forest art round instead (2026-12-24):

| Step | What | Decided |
|---|---|---|
| F1 | Whole-pixel scale | A window smaller than the canvas snaps down to whole device px per art px, sharp and smaller |
| F2 | Variety | Four tree looks per tile, four rock shapes; a 2x2 oak that burns whole and regrows as four saplings |
| F3 | Pond edges | Banks and corners drawn from the neighbouring tiles |
| F4 | Light inside each sprite | Three or four tones, lit from the upper left |
| F5 | Ground | New tiles: dirt path, light grass patch, flowers, tall grass. Walked over; blasts and fire patches char the grass ones, which regrow as what burned. Medium amounts. Protocol version 7 |

Forest only; the other four themes follow. One review of all of it at the end.

## Character art round (decided 2026-12-24)

Everything that moves is redrawn, 1.4x taller, hitboxes unchanged.

| Step | Who | What | Gate |
|---|---|---|---|
| C0 | One agent | Archer pilot. Settles the pose contract (walk 6, idle 4, attack, hit, death) at 32x44 and wires it into single player, a match and the select preview | Alex picks look A or B |
| C1 | Nine agents in parallel | Wizard, knight, ranger, sapper; crows and the crow boss; skeleton and soldiers; guards; dark archer and dark knight; minotaur and commander. Each on the C0 contract, two looks | Alex picks A or B per sprite from one sheet per agent |
| C2 | Merger | Merges every agent branch here, deletes the losing looks, runs the gates | Typecheck, tests, both runtimes on screen |

- Foes grow by the same 1.4x, so the cast keeps its relative sizes.
- Each agent owns its own files. Shared plumbing lands in C0 only.

- pixelfx is a reference for recipes. No pixelfx code is copied in.
  Decision record: docs/adr/0001-use-pixelfx-as-reference-only.md
- pixelcore (github.com/xikhar/pixelcore) is an offline tool only.
- Dropped: lit backgrounds, live lighting, HUD and menu rework.
- Every step: typecheck and tests pass, single player and multiplayer,
  and Alex has seen it on screen.

## Open findings, owned by nobody

- **The third abilities in a match.** Until round 19 the client never sent
  Shift: `match-view.ts` hard-coded `snipe: false`
  (`a-ledger-claim-about-the-wire-was-never-checked`). Round 19 sends it and
  draws all five. Alex saw the knight and the mark in a match on 2026-12-22 and
  picked the looks: brackets for the mark, zigzag for the shock round.
- **Two figures for one thing.** `wizBoltCooldown` and the Staff's rate.
  `satchelThrowSpeed` is a second copy of `dynamiteSpeed` inside `CONFIG`.
  No call asked.

## Landed

- **PR #61** (`f578da5`): round 21, the forest art round. Whole-pixel
  scale, four tree looks, the 2x2 oak, four rocks, pond banks, dirt paths,
  meadow, flowers, tall grass. Protocol version 7; `fly deploy` follows the
  merge.
- **PR #60** (`7dc76d0`): round 20. The mark is x2, the storm 10 s in both
  runtimes, a winding knight is not immune in a match, one of each hero per
  team (`CHARACTER_TAKEN`, protocol version 6). Fly was redeployed by hand.
- **PR #59** (`cd0a0c2`): round 19. The multiplayer view draws the archer
  draw, the knight wind-up and dash, the wizard blink, the ranger's mark
  (corner brackets) and the shock round (zigzag), and a steel flare on each
  hit. A match sends Shift; it was hard-coded off. Alex saw the knight and the
  mark in a match; the shock round, blink, draw and flare were not seen.
- **PR #58** (`8fc2d9c`): round 18. ADR-0001 keeps pixelfx code out, and
  `docs/playbooks/effects.md` holds its recipes. A hand-painted flare where a
  melee blow lands or a shield stops it, `src/render/hit-fx.ts`. The pixelfx
  copy from PR #57 is removed. Merged before Alex saw the final flare in a match.
- **PR #57** (`58cb447`): round 17. A pixelfx copy in `src/vendor` and a flare
  baked from it. Merged against ADR-0001 and undone by PR #58. Its squash
  message carries Claude trailers that stay in history.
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
