# ADR-0001: Use pixelfx as a reference only, with no pixelfx code in the repository

| | |
|---|---|
| Status | accepted |
| Date | 2026-12-20 |
| Deciders | Alex |
| Supersedes | none |
| Superseded by | |

## Context

pixelfx (github.com/patch-gg/pixelfx, MIT) is a library of 244 pixel art effects. Each effect simulates particles and paints into its own pixel buffer, with a separate light layer. Crow Archer paints through its own Canvas path, keeps every sprite hard edged, and builds to one HTML file.

On 2026-11-17 Alex chose to harvest recipes from pixelfx and import nothing. That choice was recorded in a session transcript, and one day later in `docs/playbooks/effects.md` on a branch that was never pushed. It was not on `origin`.

On 2026-12-07 a session copied pixelfx `5294518` (v0.3.1) into `src/vendor/pixelfx` for a hit flare, in draft PR #57. Measured on that round:

| Measure | Value |
|---|---|
| Lines added | 3,268 in 27 files |
| Built page | 471 kB before, 511 kB after |
| Spark painters on one hit | 2 |
| Long ray on a canvas scaled to 0.69 | breaks into dashes |

The game needs a flare at the point of contact that shows the direction of a blow. `burst()` throws sparks in random directions and cannot draw that.

## Options considered

| Option | Summary | Rejected because |
|--------|---------|------------------|
| Reference only | Read pixelfx for looks and timing. Paint each effect by hand in `src/render`. | chosen |
| Copy into `src/vendor` | Keep the unedited copy from PR #57 and bake its frames into strips. | It adds 40 kB to the page, a second particle system, and a paint path the game does not use. |
| npm dependency | Install pixelfx from GitHub with npm. | The server image builds with `npm ci` on `node:22-alpine`, which has no git to fetch a GitHub dependency. |

## Decision

No pixelfx code enters the repository. pixelfx is a reference for the look and timing of an effect.

- Each effect is painted by hand in the game's own paint path, in the pattern `explosion.ts` uses: a painter draws the body, `stamps` caches the frames, and `burst()` keeps the sparks.
- PR #57 is closed without a merge.
- The hookup that PR #57 adds to `game.js` is the game's own code and can be reused.

The game keeps one paint path and one look, and the page keeps its size.

## Consequences

- The built page stays near 471 kB, and a hit has one spark painter.
- No vendored copy has to follow upstream releases.
- Each effect costs hand work. The 244 effects are not reusable as code.
- An upstream improvement to an effect does not drop in.
- The code under `src/vendor` in PR #57 is discarded.
