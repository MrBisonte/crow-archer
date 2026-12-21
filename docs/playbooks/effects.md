# Effects

What a hit has to do to read as a hit, and which kind of particle its debris
is. Canvas effects painted per frame: blasts, sparks, smoke, weapon arcs.

The paint cache these go through is [design patterns: cache canvas primitives
once](../design-patterns.md). Anything laid out in canvas coordinates and
clicked is [screens.md](screens.md). This file is the craft: timing, weight,
and what the debris is made of.

## The anatomy of a blow

Five phases. The effect is the middle one and the least of them.

```
  phase   wind-up           release      freeze      follow-through    decay
          opposite the      silhouette   everything  overshoots, then  smoke
          blow              breaks       stops       settles           clears
                |               |           |             |              |
  t (s)   -0.50 ...... -0.20 .. 0.00 ...... 0.14 ........ 0.70 ...... duration
                |               |           |             |              |
  body    GUARD -------> COCK -> CUT ------> past GUARD -> GUARD
                          crouch 4   crouch 4
                          lean -4    lean +5
                          hand back  hand forward
                |               |           |             |              |
  particles                     +- sparks --+- smoke ---------------->   |
                                   decay 5     decay 1.4                 |
                |               |           |             |              |
  camera                        +- shake 2 px for 0.18 s
  sim                           +- freeze 0.03 to 0.20 s, by weight
```

The release frame is one frame. Everything that sells it is the 0.5 s before
and the 0.7 s after.

- **Adding an effect to an attack?** Give it a wind-up in the opposite
  direction to the blow, and a follow-through that overshoots the rest pose
  before settling. An effect with neither reads as a sticker on a mannequin,
  whatever the particles do.
- **Picking the freeze length?** 0.03 s for a jab, 0.20 s for a hammer. The
  freeze is how weight is communicated. Nothing else in the frame says mass.
- **Drawing a weapon arc?** The blade lags the hand. At mid-swing the arm has
  gone forward while the blade still points up, so the wrist breaks and the
  weapon whips. A blade rigid to the arm reads as a plank.
- **Putting a wind-up above the character?** Beside or above the head, never
  across it. A raised hand goes behind the head so the face stays visible.
- **Stepping a limb?** Limbs step at 12 fps while the feet stay smooth.
  Interpolating a limb smoothly is what makes pixel art look like Flash.
- **Reaching further than the art allows?** An arm reaches about 15 px from
  its shoulder and bones do not stretch. Step the body instead, and keep a
  bend in the elbow.
- **Ending a one-shot?** It draws nothing on its last frame. Set the duration
  long enough for the last smoke to clear, then check the final frame is empty.

## Particle kinds

`burst()` in `src/legacy/game.js` takes the physics as numbers, so a kind is a
preset over it, not new code. `damping` is drag: `vx *= (1 - damping * dt)`.
`gravity` is px/s², negative for anything that rises. `decay` is 1 / life in
seconds.

| Kind | Reads as | `gravity` | `damping` | `decay` |
|---|---|---|---|---|
| Spark | Struck metal, a parry | 428 | 2.2 | 1.7 to 5 |
| Grit | Stone and masonry giving up | 950 | 0.8 | 2 |
| Brand | A burning chunk thrown clear | 760 | 0.9 | 1.4 |
| Mote | Drifting motes of light | 0 | 0.6 | 2.5 |
| Flake | Snow, ash, paper | -35 | 2.2 | 1.4 |
| Ember | Rising, wandering, cooling | -30 | 1.6 | 1 |
| Smoke | What outlives the blast | -16 | 1.6 | 0.7 |
| Fire | The body of a flame | -95 | 5 | 4 |
| Vapour | Steam, mist, dust clouds | -5 | 4 | 1.2 |

Two ramps, dark to bright, for anything burning or smoking:

| Ramp | Steps |
|---|---|
| Fire | `#ffffff` `#fff3a6` `#ffe26b` `#ffc23d` `#ff8a2a` `#f2561d` `#c9281f` `#8a1f17` `#4a1712` |
| Smoke | `#7b6f72` `#5d5660` `#433d48` `#2b2630` `#1a171e` |

- **Writing a new `burst()` call?** Start from the row above, then change one
  number. Nine hand-tuned physics tuples at nine call sites is nine chances
  for the same debris to fall differently.
- **Reaching for a scatter of sparks to stand in for a blast?** Sparks are
  what a blast throws, not the blast. The body of the blast is its own painter;
  see `src/render/explosion.ts`.

## What `burst()` cannot express

Five behaviours the preset table cannot reach. Each needs a change to
`updateParticles`, so each is a decision, not an oversight.

| Missing | Needed by | Why not |
|---|---|---|
| Colour indexed by remaining life | Fire, smoke, two-tone sparks | A particle takes one colour at spawn and keeps it |
| Acceleration | A gathering-energy streak | `damping` only ever reduces speed |
| Growth with age | Vapour, smoke | `shrink` shrinks, at a fixed 0.4 per second |
| A floor to bounce on | Sparks, grit | Particles have no floor |
| Sideways sway | Fire, ember, flake, smoke | No per-particle phase |

Life-indexed colour is the one that buys the most: it is what makes a flame
cool and smoke darken, and both ramps above are useless without it.

## Source

The phase timings, the kind table and the two ramps are read from
[pixelfx](https://github.com/patch-gg/pixelfx) (MIT), whose own effect bar is
Sprite Fusion's open-source pixel art VFX by Hugo Duprez (MIT). Nothing is
imported. pixelfx rasterises in software into its own pixel buffers with an
additive light pass, which is neither this game's paint path nor its look.
