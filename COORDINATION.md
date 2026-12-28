# COORDINATION: the session ledger

Every session working this repo owns a row here. Keeping it current is not
optional and not a courtesy: it is how several branches reach `origin` without
losing each other's work.

**Current round: `integration/round-29`, cut from `integration/round-28` at `53f1de9`.**
Round 28 merged as PR #73: pixel art for shots, pickups and marks. The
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
`master` at `57aff04`, `STALE` otherwise. `In r28` is whether Merger has merged
you into the integration branch yet. Merger maintains that column, not you.

| Session | Branch | Task | Status | Head | Base | In r28 | Updated | Notes |
|---|---|---|---|---|---|---|---|---|
| `Merger` | `integration/round-29` | Shop rows per hero, resets, three talent swaps, Last Stand | `started` | `see tip` | current | n/a | 2026-12-26 | Desktop session on the Windows clone `labs/robinhood`, Merger + sole pusher for this round. Feature branches merge here, never to `origin`. `src/ui/shop-view.ts` is the contract between the shop's rules and its screen. opened round 29 shop rows per hero, resets, talent swaps and LAST STAND are in; their screens are next the talent screen, the rings of LAST STAND and the docs are in; next is the merge of the stall branch the talent notes are readable on the card; next is the merge of the stall branch the shop view carries what the merchant reacts to; next is the merge of the stall branch the stall is merged and wired, with clicks; next is the same room behind the talents the talents share the stall's room; next the round is played before a push one painter for the room and the hero sign on both screens; next the round is played before a push the four bugs of the review are fixed; next the round is played before a push the unused row layout of the old shop list is gone; next the round is played before a push Merged fix/hero-stuck: corners beside an opening no longer stop a hero, and every hold ends with a pause or a lost focus. Merged fix/never-stuck: the remaining stuck causes, and a hunt that plays every hero on every map. a boss retry keeps to the size of the pools, an ice bolt freezes 1.5 s and slows 1.5 s, the two shops share their helpers round 28 merged as PR #73, round 29 goes out as its pull request |
| `Merchant stall` | `claude/merchant-stall-3225ce` | The upgrade screen as a merchant's stall | `finished` | `957914d` | current | no | 2026-12-26 | Owns `src/render/shop-*.ts` only. Draws a `ShopView`; the Merger wires it into the game. |
| `Stuck heroes` | `fix/hero-stuck`, `fix/never-stuck` | No hero stops where there is room to walk, and a random hunt over every hero and map holds that | `finished` | `see tip` | current | yes | 2026-12-26 | Single player only; a match still stops a hero at a corner (`slide` in `src/sim/collide.ts`). |
| `Player experience` | `feat/first-run-hints` | Key hints over the hero for a new player | `finished` | `5428594` | `57aff04` | yes | 2026-12-26 | Worktree `labs/robinhood-key-hints`, cut from `integration/round-28`. Single player only: no message or server change. Merged on his word 2026-12-26; he plays it on the round. |
| `Readme` | `docs/readme-refresh` | README held to the code, the menu's co-op line, unused GIFs removed, a new gameplay GIF and its script | `finished` | `see tip` | `58cf2eb` | n/a | 2026-12-27 | Cloud session. Docs, media, one script and one menu string; no sim change. No round is open, so it goes out as its own pull request, #75, on Alex's word. Two more GIF sets and their scripts wait on `parked/readme-gifs-b-c`. |
| `Readme layout` | `docs/readme-centre` | The badges, the title art and the gameplay GIF sit in the middle of the README, and the GIF shows at 720 px | `finished` | `see tip` | `90507d1` | n/a | 2026-12-27 | Cloud session. One file, `README.md`. No round is open, so it goes out as its own pull request, on Alex's word. |
| `Readme top` | `docs/readme-top` | The README title sits in the middle, the GIF sits under the tagline, the contents list goes, and the Docs table has one Contributing row | `finished` | `see tip` | `4291d3b` | n/a | 2026-12-27 | Cloud session. One file, `README.md`. Follows #76, which merged before these changes were pushed. No round is open, so it goes out as its own pull request, on Alex's word. |
| `Boss knockback` | `fix/boss-knockback` | One hit shoves a boss `bossKnockback` px in every state, and the commander's drawing comes back to his body | `finished` | `see tip` | `33da6ce` | n/a | 2026-12-27 | Cloud session. `src/legacy/game.js` and one new test file. Changes how the boss fights play: a boss no longer flies across the arena when a hit lands. No round is open, so it goes out as its own pull request, on Alex's word. |
| `Battle figures` | `claude/export-battle-figures` | The match figures private to `battle-world.ts` are exported by name | `finished` | `see tip` | `df822d2` | n/a | 2026-12-27 | Cloud session. `src/sim/battle-world.ts` only. No value and no behaviour changes. No round is open, so it goes out as its own pull request, on Alex's word. |
| `State layout` | `claude/export-state-layout` | The constants that fix the bits of a snapshot entity's `state` are exported by name | `finished` | `see tip` | `ce6817c` | n/a | 2026-12-28 | Cloud session. `src/net/entity-state.ts` only. No value and no behaviour changes. No round is open, so it goes out as its own pull request, on Alex's word. |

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
| A4 | Weather | Done in round 28: flecks worked out from the clock, one row per map, cosmetic only | Frame time unchanged |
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

## Map art round (decided 2026-12-24)

Castle, maze, cavern and bastion get what the forest got in round 21.

| Step | Who | What | Gate |
|---|---|---|---|
| M0 | Merger | Shared base: every generator places the ground kinds, protocol version 8; one shared tile kit; one theme file per map | Gates; the walls and pools a seed gives do not move |
| M1 | Four agents in parallel | One map each: castle, maze, cavern, bastion. Two looks | Alex picks A or B per map from one sheet per agent |
| M2 | Merger | Merges every agent branch here, deletes the losing looks, runs the gates | Typecheck, tests, both runtimes on screen |

| Question | Decided by Alex |
|---|---|
| Where ground detail lives | In the map data, placed by each generator, as in the forest |
| Walls | A lit top and a front face. Collisions unchanged |
| Looks | Two per map |
| Maze chest, keys, door, torches | Redrawn as pixel art with the maze. Rules unchanged |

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

- **PR #72** (`57aff04`): round 27, the page repair round. The published page was
  a black screen from PR #67 until this merge. It also has a chime for a player who
  comes into the room, and storms told apart by size. Protocol version 10. Fly
  runs it since 2026-12-26.
- **PR #67, #68 and #69** (`711481d`, `e127dd1`, `644c707`): the repo watch's
  updates. Lockfile security bumps, workflow actions on their current majors, and
  vitest 5.1.2. Merged into round 27 on 2026-12-26.
- **PR #66** (`a00c5a0`): round 26, the match sounds round. Sounds in a match,
  the hero's keys in the lobby, recordings a player agrees to publish, blast
  sizes, siege bosses for the hero, two bounties, and bosses that are harder to
  predict. Protocol version 10. Fly runs it since 2026-12-25.
- **PR #65** (`7ad75a1`): round 25, the match count round. A 3, 2, 1, FIGHT
  count, a screen for a lost connection, the mage's abilities in a match, and a
  dark archer who aims ahead. Protocol version 9; `fly deploy` follows the
  merge. Not seen in a match between two people.
- **PR #64** (`5945a17`): round 24, the player experience round. An invite
  link, a new multiplayer lobby, and a retry at the crow king. `fly deploy`
  follows the merge. Not seen in a match between two people.
- **PR #63** (`aa8e7e5`): round 23, the map art round. Castle, maze, cavern
  and bastion have their own pixel art and ground detail. Protocol version 8;
  `fly deploy` follows the merge. Not seen in a match between two people.
- **PR #62** (`20fcfce`): round 22, the character art round. Every hero, foe
  and boss redrawn 1.4x taller with idle, walk, attack, hit and death poses;
  match shots hit from feet to head; the server sends the page gzipped.
  Protocol version 7, unchanged. Alex deployed Fly on 2026-12-24. Checked live
  with two test players; no match between two people yet.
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
