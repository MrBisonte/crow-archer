# Balance

What every character and every boss is worth, and the one rule that relates
them. See the [manual](manual.md#characters) for how each kit plays and
[Design patterns](design-patterns.md#one-dial-per-character-not-a-column-per-boss)
for why this shape was chosen over the per-character HP columns it replaced.

- [The rule](#the-rule)
- [Character stats](#character-stats)
- [Boss health](#boss-health)
- [What the multiplier does not touch](#what-the-multiplier-does-not-touch)
- [Time to kill](#time-to-kill)
- [Multiplayer](#multiplayer)

## The rule

Three independent facts, and nothing else:

1. **Every weapon has a damage.** How much one landed hit is worth before
   anyone is holding it. `arrowBossDamage`, `wizBoltDamage`,
   `knightSpearBossDamage`, and the rest of the `*BossDamage` keys in
   `CONFIG`.
2. **Every character has a multiplier.** `bossDamageMult` in
   `CHARACTER_STATS` (`src/sim/arena.ts`). One number, the whole of how hard
   that character hits.
3. **Every boss has one health pool.** `bossHP`, `darkArcherHP`,
   `darkKnightHP`, `commanderHP`. One number each, the same for everybody.

```mermaid
flowchart LR
    hit["a hit lands\n(weapon damage)"]
    mult["x CHARACTER_STATS[selectedChar].bossDamageMult"]
    apply["applyBossDamage()\nthe one place boss HP is lowered"]
    pool["boss.hp, from a single CONFIG key per boss"]

    hit --> mult --> apply --> pool
```

The multiplication happens once, in `applyBossDamage()`, which is already
documented as the single place boss health is lowered. Every weapon reaches
it through `damageBoss()`, and the fire burn reaches it directly, so a new
weapon is scaled by having damage at all rather than by remembering to scale
itself.

## Character stats

`CHARACTER_STATS` is `Record<CharacterKind, CharacterStats>`, one row per
hero, and the compiler refuses a row missing a field.

| Character | `maxHp` | `speed` | `bossDamageMult` |
|---|---|---|---|
| Knight | 12 | 150 | 1.5 |
| Archer | 9 | 200 | 1.4 |
| Sapper | 9 | 200 | 1.2 |
| Ranger | 8 | 250 | 0.8 |
| Wizard | 7 | 175 | 2.5 |

The shape of the roster, read down the columns:

- **The knight is the only one who has to be in contact to do anything**, so
  he carries the most health and the least speed. The extra hit point over
  everyone else is the whole reason the row exists.
- **The wizard hits hardest and dies fastest.** 2.5 is the highest multiplier
  and 7 is the lowest health, which is what "glass cannon" has to mean
  numerically for the panel to be telling the truth.
- **The ranger is fastest and weakest per hit**, and fires three bolts at
  once, so his multiplier is the only one below 1: the volley, not the bolt,
  is his unit of damage.
- **Archer and sapper share a body** and differ only in what they throw. That
  is deliberate — they are the two the rest of the roster is read against.

`maxHp` and `speed` are the base the FEATHERS upgrade tree stacks on, not the
final figure: `FEATHERS.maxHP()` and `FEATHERS.speed()` read the selected
character's row and then apply purchased levels on top. A knight who has
bought the health axis is still one point ahead of an archer who has bought
the same levels.

### The character-select panel

The panel's HP and SPEED bars are derived from this table, scaled against the
best row on the roster, so a stat cannot be advertised at a value the
simulation does not run on. RANGE and DAMAGE are authored per panel, because
neither summarises one number: an archer's range is his bow, his pickups and
a power-shot root together. `CHAR_PANELS` throws at load if an authored
DAMAGE bar disagrees with the ordering `bossDamageMult` gives, so the two
cannot drift apart silently even though they are written in two places.

This table is a second copy of those bars, so it is checked the same way:
`src/legacy/balance-doc.test.ts` parses it and compares every cell with what
`charPanels()` builds. The derived columns need that more than the authored
ones do — a pip is scaled against the roster's best row, so raising one
character's speed re-scales rows nobody edited, and the commit that breaks
this table never touches it.

| Character | RANGE | DAMAGE | HP | SPEED |
|---|---|---|---|---|
| Archer | 5 | 3 | 4 | 4 |
| Wizard | 4 | 5 | 3 | 4 |
| Knight | 1 | 3 | 5 | 3 |
| Ranger | 3 | 2 | 4 | 5 |
| Sapper | 2 | 3 | 4 | 4 |

## Boss health

One pool per boss, the same number whoever is fighting it.

| Boss | HP | Replaces |
|---|---|---|
| Crow King | 10 | `bossHP` 5 / `bossHPWizard` 14 / `bossHPKnight` 12 |
| Dark Archer | 12 | `darkArcherHP` 6 / 16 / 14 |
| Dark Knight | 16 | `darkKnightHP` 8 / 20 / 18 |
| Commander | 20 | `commanderHP` 10 / 24 / 22 |
| Minotaur | none | unchanged: he cannot be killed, and hits stun him instead |

Twelve hand-tuned numbers become four. The eight `*HPWizard` and `*HPKnight`
keys are deleted, and `bossHpFor()` loses the
`selectedChar === 'wizard' ? … : selectedChar === 'knight' ? … : …` chain
that read them.

## Boss tactics

FAST and NIGHTMARE give the bosses tactics that make them harder to predict.
Their health and the damage of a hit do not change. CALM has none of them.

| Figure | Value |
|---|---|
| `bossLeadOdds` | 0.5 |
| `bossChargeLeadSecs` | 1.2 |
| `heroRunSpeedMax` | 1000 |
| `darkKnightChargeSpeed` | 400 |
| `darkArcherDodgeInterval` | 4 |
| `darkArcherDodgeSecs` | 0.3 |
| `darkArcherDodgeSpeed` | 260 |
| `darkArcherDodgeNotice` | 0.4 |
| `darkArcherSeekInterval` | 0.8 |
| `darkArcherSeekSpeedMult` | 2 |

These are the values on FAST. `PACE_PRESETS` in `src/legacy/game.js` holds the
ones that change with the rung.

`bossLeadOdds` is the share of charges and bombs that go where a running hero
will be. A hero faster than a shot is led as far as the shot flies. A hero faster
than `heroRunSpeedMax` has blinked, and is not led. The Dark Archer's volleys have odds of their own, `darkArcherLeadOdds`:
0 on CALM, 0.5 on FAST and 0.7 on NIGHTMARE. A boss that always leads is one a
zigzag beats for nothing, so no rung goes to 1.

Mean damage taken in 30 seconds, in the castle, with the archer. Each cell is 60
fights for each of five ways of moving: standing still, long straight runs, a
zigzag, sidestepping what comes, and wandering. The hero does not shoot and no
other enemy is on the field. The 95% margin is 0.3 for the first two bosses, 0.6
for the Dark Knight and 2.0 for the Commander.

| Boss | FAST, before | FAST, after | NIGHTMARE, before | NIGHTMARE, after |
|---|---|---|---|---|
| Crow King | 9.9 | 10.0 | 9.9 | 10.2 |
| Dark Archer | 9.8 | 8.5 | 10.5 | 10.1 |
| Dark Knight | 20.0 | 20.7 | 20.0 | 20.8 |
| Commander | 38.9 | 39.5 | 47.5 | 48.3 |

The averages hide what moved. The Dark Knight on FAST goes from 19.6 to 25.0
against long straight runs, and from 11.6 to 8.1 against a zigzag. The Dark
Archer waits half as long with his bow drawn: 1.4 s of every 30 becomes 0.7 s.

## What the multiplier does not touch

`bossDamageMult` scales boss damage and nothing else. That is not a
simplification, it is the only place in single-player where damage is a
quantity rather than a threshold:

- **Crows, skeletons and rats have exactly 1 hit point.** They die to one hit
  of anything. Scaling a hit that already kills changes nothing, and scaling
  the ranger's below 1 would mean his bolts stop killing crows — the exact
  failure the net's 0.9 damage is designed around.
- **The garrison is the exception, and it arrived after the rule.** A spearman
  has 2 hit points and a shieldman 4, so on the cavern damage is a quantity
  and the reasoning above does not reach it. See
  [What a hit is worth to a body](#what-a-hit-is-worth-to-a-body).
- **The player's own health** is `maxHp`, a different column.
- **Multiplayer** has no bosses. `BattleWorld` reads `speed` and `maxHp` from
  the same table and never looks at this field. See
  [Multiplayer](#multiplayer).

The name says the scope. A field called `damageMult` in a shared table would
invite exactly the wrong reading from the engine that has no bosses in it.

## What a hit is worth to a body

The multiplier is a boss field, so until the garrison arrived there was
nothing else for damage to be a quantity against. There is now, and the wizard
is the row it broke: the highest multiplier on the roster does nothing on the
maps whose bodies are toughest, which made the panel's "hardest hit" false
everywhere except a boss fight.

Measured with the time-to-kill harness in `game.test.ts`, one held soldier at
point-blank range, hero healed each frame so the figure is damage and not
survival:

| Target | Wizard, before | Wizard, now | Archer | Ranger |
|---|---|---|---|---|
| Soldier archer (1 hp) | 0.30 s | 0.30 s | 0.28 s | 0.28 s |
| Spearman (2 hp) | 1.50 s | 0.30 s | 0.30 s | 0.30 s |
| Shieldman (4 hp) | 3.90 s | 1.50 s | 0.33 s | 0.52 s |

`wizBoltBodyDamage` is 2: a spearman falls to one bolt and a shieldman to two.
It is the biggest single hit any hero lands on a body, which is what the
highest damage row has to mean somewhere other than a boss fight.

A shieldman's shield blocks a blow its guard does not stop, from the flank or
from behind, on a roll under `shieldmanBlockChance`. The guard still stops a
blow at its face every time. A blast or a fire has no heading and is never
blocked, so earthshatter and the whirlwind land in full.

| Figure | Value |
|---|---|
| `shieldmanBlockChance` | 0.3 |

The table above is damage: the harness pins the roll to never block. With the
roll live, the mean time to kill a shieldman over 100 seeds is 2.62 s for the
wizard, 0.46 s for the archer and 0.59 s for the ranger. The wizard's slowest
seed took 8.32 s.

In a siege, a guard or a tower deals a boss its own damage times
`siegeAllyBossMult`. The hero's boss multiplier does not apply to it, a boss
shield stops it, and it does not daze, stun or shove. The rest of the wave
takes the whole hit.

| Figure | Value |
|---|---|
| `siegeAllyBossMult` | 0.25 |

Median seconds to fell the boss on FAST with the archer, over 24 seeds, with
every guard alive at the start. The hero in the third and fourth columns walks
at random and shoots twice a second.

| Boss | Idle, before | Idle, after | Shooting, before | Shooting, after |
|---|---|---|---|---|
| Crow King, wave 7 | 7 | 90 or more | 15 | 28 |
| Dark Archer, wave 8 | 5 | 10 | 5 | 9 |
| Dark Knight, wave 9 | 6 | 11 | 11 | 18 |
| Minotaur and commander, wave 10 | 9 | 22 | 11 | 15 |

He is still the slowest of the three, and that is the design rather than a
leftover. The archer and the ranger are click-limited, so their rate is theirs
to spend; the wizard's is a 1.2 s cooldown over a Focus pool, and the rate is
what he pays for the size of the hit. What changed is the order of magnitude,
not the ordering.

The figure is a bolt's, not a character's. Nothing else the wizard throws
reads it, and no other hero has a body-damage field at all — every one of
their weapons is still worth exactly one hit, which is the rule the archer's
quiver is balanced around.

One consequence worth stating, because it is not about soldiers. Waves mode
scales crow health to 10x by about wave 25 (`waveCrowHpMult`), and a crow above
1 hit point is a body like any other, so the same figure halves the wizard's
time to kill there. That is the same defect and the same fix — a hit that was
worth 1 against a 10-health crow was the multiplier failing to reach exactly
the fight it was written for.

## Time to kill

Against the Crow King's 10, which is the fight every character sees first.

| Character | One action | Raw | x mult | Per action | Actions | Cadence |
|---|---|---|---|---|---|---|
| Knight | spear thrust, lands twice | 1 x 2 | 1.5 | 3.0 | 3.3 | 1.0 s, in contact |
| Wizard | one homing bolt | 1 | 2.5 | 2.5 | 4.0 | 1.2 s |
| Sapper | one powder charge | 2 | 1.2 | 2.4 | 4.2 | 1.1 s |
| Ranger | one volley of three bolts | 3 x 0.7 | 0.8 | 1.68 | 6.0 | click-limited |
| Archer | one arrow | 1 | 1.4 | 1.4 | 7.1 | click-limited |

Every row above is a hero with nothing built up: unbraced, on no stacks, and
with no ground behind him. Three of them have a second table now, because what
the hero was doing before the hit decides what the hit is worth.

The two click-limited kits take the most hits and land them fastest, which is
what "fastest shots, weakest hit" has to mean. The knight's three and a bit
swings are the shortest fight on paper and the longest in practice, because
every one of them needs him inside 80 px of a boss that orbits and charges.

### The archer stands still

| Archer, standing still | One action | Per action | Actions | Price of the stance |
|---|---|---|---|---|
| Unbraced | one arrow | 1.4 | 7.1 | none |
| Braced (`braceBossMult` 1.8) | one arrow | 2.5 | 4.0 | 1.25 s still, lost 4x as fast |
| Braced power shot | one drawn arrow | 7.6 | 1.3 | the above, plus 1 s drawing and a 5 s cooldown |

Braced, he is the wizard: 4.0 actions against 4.0, which is the point. The
smallest hit per press on the roster was never meant to stay the smallest hit
available to him — it is the price of a kit that never has to be near, and
brace is where he buys it back by giving up the other half of that freedom.

### The ranger never does

Momentum is brace read backwards: it pays for covering ground where brace pays
for giving it up. A volley is `crossbowBoltCount` 3 bolts at
`crossbowBoltDamageMult` 0.7, so 2.1 raw before the ranger's 0.8, and the bonus
multiplies that product rather than replacing any part of it.

| Ranger, one volley | Raw | x mult | Per volley | Volleys | Where the bonus is |
|---|---|---|---|---|---|
| No momentum | 3 x 0.7 | 0.8 | 1.68 | 6.0 | standing still, or stopped 3 s ago |
| +10% | 3 x 0.7 | 0.8 x 1.1 | 1.85 | 5.4 | stopped 2 s ago |
| +20% | 3 x 0.7 | 0.8 x 1.2 | 2.02 | 5.0 | stopped 1 s ago |
| +30%, the cap | 3 x 0.7 | 0.8 x 1.3 | 2.18 | 4.6 | still moving |

At the cap he is 4.6 volleys, against the sapper's 4.2 and the wizard's 4.0,
and stopping walks him back down to last place over three seconds. Brace costs
1.25 s of standing still and takes the archer from 7.1 actions to 4.0; momentum
costs nothing but never stopping and takes the ranger from 6.0 to 4.6. The
smaller prize is deliberate. He is already the fastest body in the game, so the
thing he is being paid to do is the thing he was going to do anyway.

#### The magazine, which is the pace he was missing

The crossbow had no cadence of its own. Its only limit was `maxArrowsInFlight`,
a figure sized for the archer's single arrow, and it does not survive contact
with a weapon that spends four bolts a press: on `calm` the cap is 3, so FOURTH
BOLT's volley of four was refused on every press for the whole run and the
primary weapon was simply gone. On `fast` it refused often enough that the
talent bought a third LESS output than not taking it.

| The crossbow | Constant | Figure | What it does |
|---|---|---|---|
| Volleys before the beat | `crossbowMagazine` | 4 | a magazine, not a per-shot timer |
| Between volleys in it | `crossbowShotSecs` | 0.22 s | the weapon's own rate |
| The beat, standing still | `crossbowReloadSecs` | 1.1 s | the slowest he ever reloads |
| What a full meter leaves | `crossbowReloadFullMult` | 0.45 | a moving ranger reloads in half |
| Bolts the array will hold | `crossbowCeiling` | 48 | a ceiling, never a pace |

The magazine needs BOTH figures, and the first version of it shipped with only
one. Four volleys with no rate between them left in four frames -- 67 ms, which
no eye separates -- so a full clip read as a single shot followed by a second of
silence that looked like the weapon jamming. The count was right and the feel
was nonsense. At 0.22 s the four are countable: 0.23 s apart, then the reload,
then four more.

The reload is now audible and visible, which it was not when it shipped. It
emits `WEAPON_RELOADING` once per magazine, so the silence has a cause the ear
can attach to; it takes a lane-D chip of its own, which reports what is left in
the magazine while loaded and the beat filling while it winds; and the reticle
carries both -- a block per volley left, spent ones dim and in place, replaced
by a single arc winding the magazine back up. The reticle is where the eye
already is, which is the same argument the charge arc makes, and the arc runs
faster the more Momentum he holds -- the only place on screen the meter's hold
over the reload can be seen at all.

Momentum buys the RELOAD down and not the rate. Shortening both would compound
into roughly double his output at the cap, and the reload is the figure his
answer named. So standing still costs him twice and the two halves of the character pull the same way instead
of trading against each other. The ceiling replaces the cap in the fire path
and does nothing else: it bounds the array, sits above the widest legal burst,
and `applyPace` throws if a preset ever leaves it at or under the arrow cap.

#### What Momentum looks like, as opposed to what it is worth

The meter gates an ultimate, multiplies every bolt and buys the reload down,
and for three rounds it existed only as a chip in the strip. None of those
three are decisions a player can make from a number in the corner while he is
running, so the meter now reads off the field as well.

| The meter shows | Constant | Figure | Where |
|---|---|---|---|
| Dust, from the first step | `rangerDustEvery` | 0.14 s | at his heels, any meter above zero |
| Afterimage, from | `rangerAfterimageFrom` | 0.5 | his own silhouette, not a glow |
| Ghosts at a full meter | `rangerGhostMax` | 3 | spaced by distance, not by frames |
| A flash at each edge | `momentumStingSecs` | 0.16 s | white on the chip, gaining AND losing |

Two of those choices are worth their reasons. The afterimage is his own sprite
rather than a glow, because a glow is what the fire-arrow pickups mean and the
two must not be confused. And the sting fires at BOTH edges: losing the cap is
the moment HARPOON stops being pressable, and a player who never sees that
happen cannot learn the rule.

A bolt carries the meter it was fired at rather than the live one, so the
streak behind it is the bonus that bolt will actually apply.

#### The mark, which is what the meter is finally spent on

Momentum multiplied and shortened and gated, and it was never SPENT. The mark
is the sink: a full meter names one body, and naming it empties the meter, so
the ranger chooses between the mark and HARPOON rather than getting both off
the same cap.

| The mark | Constant | Figure | Note |
|---|---|---|---|
| Lasts | `rangerMarkSecs` | 8 s | or until the body it named is gone |
| Worth, to a boss | `rangerMarkCritMult` | 2.5 | on top of everything else the arrow carries |
| Reaches | `rangerMarkRadius` | 420 px | ignored while a boss is in play: the boss wins |

Boss damage and not damage generally, which is the honest limitation. An
ordinary body has one hit point and dies to any bolt, so a crit on a crow is a
number nobody can see. That is why the target rule prefers the boss outright:
the mark is the ranger's answer to the thing 0.7 a bolt cannot dent, and on an
ordinary wave the key is doing very little.

The net moved to its own key to make room for it. `Q` had been in the manual
for years bound to nothing, which is now a test rather than a promise -- see
`src/legacy/key-doc.test.ts`.

#### The net, which is not about damage at all

It never kills what it catches, on purpose. What it is worth is the time it
takes off the field, and that comes in two parts with different rules.

| The net does | Constant | Figure | To what |
|---|---|---|---|
| Catch, on landing, at a tap | `netHoldMin` | 0.8 s | everything under the mesh |
| Catch, at a full draw | `netHoldMax` | 2 s | everything under the mesh |
| Drag, afterwards | `netSlowMult` | 0.4 | anything standing in the mat |
| Damage, either way | `netDamage` | 0.9 | under one hit point, so it never kills |
| Flight | `netSpeed` | 2000 px/s | see below |
| Widest mesh | `netRadiusMax` | 70 px | at a full draw |

The catch stops a body outright and the drag only slows one, which is why
HOLDFAST doubles damage against the first and not the second: the rite is about
what the net HELD.

The flight speed is a correctness figure rather than a feel one. The net is
aimed at a point, so its flight is a gap the target walks out of: at the 420 it
shipped with, a full-draw throw was in the air 0.76 s while an aggro crow --
`crowAggroSpeed` 200, doubled by the wave escalation -- covered 305 px against
the 70 px mesh, and landed behind everything that was coming at you.

### The knight stays in contact

Bloodlust does not reduce to one multiplier, because the swing that lands is
the swing that adds the stack, so an unbroken chain climbs while it is running.
A swing is `knightSpearBossDamage` 1 landing twice, 2 raw, times the knight's
1.5. Attack speed is a rate, so the interval after a swing is
`knightSpearCooldown` 1.0 s divided by the bonus rather than multiplied by it.

The interval is set when a swing *starts*, off the stacks he was already
holding — the stack a swing earns is banked when it ends, so it pays for the
next swing rather than for itself. That is why the first row is a flat second.

| Swing | Stacks | Per swing | Running total | Interval after it | Lands at |
|---|---|---|---|---|---|
| 1st | 0 | 3.0 | 3.0 | 1.0 / 1.0 = 1.000 s | 0.000 s |
| 2nd | 1 | 3.3 | 6.3 | 1.0 / 1.1 = 0.909 s | 1.000 s |
| 3rd | 2 | 3.6 | 9.9 | 1.0 / 1.2 = 0.833 s | 1.909 s |
| 4th | 3 | 3.9 | 13.8 | 1.0 / 1.3 = 0.769 s | 2.742 s |

Measured against a live Crow King rather than computed, because the swing
resolves over 0.35 s and lands its two hits half a swing apart.

Against his 10 that is the same four swings he already needed — unstacked
swings of 3.0 reach 3.0, 6.0, 9.0, 12.0 and finish on the fourth too — landed
0.26 s sooner, 2.74 s against 3.00 s. **The count does not move on the Crow
King at all.** It moves on a longer pool: against the Dark Knight's 16 it is
five swings against six, and 3.51 s against 5.00 s.

That is the shape the stacks were given. Three swings of ramp is most of a Crow
King fight and a third of a Dark Knight one, so bloodlust is worth least in the
fight that is easiest to hold contact through and most in the ones that run
long. A swing that hits nothing resets it, so swinging at air to keep a stack
has already spent it.

The wizard's 1.2 s is a burst rate now rather than a sustained one. Focus is
spent per cast and comes back on a timer slower than that cooldown, so the
first three of the four bolts in his column are paced by the cooldown and the
fourth waits on the pool. It does not change what a bolt is worth, which is all
this table measures. See [the manual](manual.md#wizard) for the pool and its
rate.

What this changes against what shipped before it:

| Character | Was | Now | Why |
|---|---|---|---|
| Wizard | 14 bolts at 2.0 s, about 28 s of uninterrupted hits | 4 bolts at 1.2 s | The fight was not winnable. This is the whole reason the pass happened |
| Sapper | 3 charges | 4.2 | He had no column in the old matrix at all, so he fought the base pool with the second-highest damage in the game |
| Ranger | 2.4 volleys | 6.0 | Same fall-through: three bolts against a pool sized for one arrow |
| Archer | 5 arrows | 7.1 unbraced, 4.0 braced | The baseline moved; the fight is longer for everyone, and brace is how he shortens his own |
| Knight | 3 swings | 3.3 | Deliberately unchanged. His was the one column that was tuned |

`knightSpearBossDamage` drops from 2 to 1 as part of this. It still lands
twice per swing, so a swing is worth 2 rather than 4 — the only weapon whose
raw figure was four times the baseline arrow, which is precisely what the old
`bossHPKnight: 12` column existed to absorb.

`wizBoltCooldown` drops from 2.0 s to 1.2 s. That is a rate change, not a
damage one: the multiplier fixes what a bolt is worth, and the cooldown fixes
how long the wizard spends unable to answer anything. Note that bolts share
`maxArrowsInFlight` with arrows, which is 5 on the default `fast` preset and
3 on `calm`; at 1.2 s and a 3.5 s bolt lifetime, a `calm` wizard whose bolts
all miss can briefly cap out.

### The sapper lights the pile

The fourth build-up, and the one that was missing from this page. It does not
build over time the way brace, momentum and bloodlust do -- it builds over the
field. A blast lights every explosive of his within `sapperChainRadius` 74 px,
each of those lights the next up to `sapperChainMaxLinks` 5 deep, and every
link hits a boss harder than the one that lit it:

    bossDamage = base x (1 + link x sapperChainBossBonus)      // 0.5

Boss damage only. Everything else on the field dies to one hit of anything, so
against a crowd a chain is already worth exactly its coverage.

Two of his three sources can chain and only one of them reliably does. A thrown
charge has a 1.8 s fuse against a 1.1 s cooldown, so at most 1.6 are ever in the
air at once. The five-bomb barrage is the one moment a pile exists, which is why
the fan rather than the charge is the row below.

| Barrage, one fan, every bomb lighting | Link | Raw | x 1.2 | Running |
|---|---|---|---|---|
| the bomb that touched something | 0 | 1.0 | 1.2 | 1.2 |
| lit by it | 1 | 1.5 | 1.8 | 3.0 |
| | 2 | 2.0 | 2.4 | 5.4 |
| | 3 | 2.5 | 3.0 | 8.4 |
| | 4 | 3.0 | 3.6 | 12.0 |

Twelve against the Crow King's 10, on a 6 s cooldown. A fan that chains cleanly
is the only single action on the roster that ends that fight outright, and that
is the ceiling rather than the figure: every link needs the next bomb inside
74 px of the one that lit it *and* the boss inside that bomb's own 40 px blast,
which a fan spread across 45 degrees rarely gives. What the table is for is
that the ceiling was never written down -- the sapper's row in **Time to kill**
says 4.2 actions, and that row is one charge.

**`sapperChainMaxLinks` is not what caps the fan.** Five links is DEPTH, and a
five-bomb fan can only ever reach link 4 whatever the depth allows. So MORE
LINKS buys nothing at all on a barrage, and nothing in the tree as it stands
widens the fan for it to buy: the talent pays only on his thrown charges, which
are the source that almost never piles up. It is worth knowing before anyone
prices it, and it is the argument for a talent that adds bombs.

The depth a cascade actually reached is on screen now, in the lane-D `chain`
chip, for the same reason brace and momentum are: a multiplier the player
cannot see is a multiplier the player cannot play around.

## The ultimates

One per hero, on a timer long enough that using it is an event rather than a
rotation. Three figures are shared and everything else is per hero.

**The timer is not a wall clock.** It runs at `1 + charge` where `charge` is
how full that hero's own meter is, so `ultimateCooldown` 60 s is what an idle
hero waits and half of it is what a hero playing the kit properly waits. The
boost is one dial, `ultimateChargeBoost` 1, and the per-hero part is only
which meter is read: brace, momentum, bloodlust against its talent-scaled
ceiling, chain depth, and -- inverted -- the wizard's spent Focus. His is the
odd one because Focus refills on its own, so a full pool means he has not been
casting, and it is the casting that should be paid for.

**A miss costs the whole timer.** The cooldown is spent on firing, not on
hitting. What it is not spent on is a refusal: a hero whose own gate says no
-- the ranger below his momentum cap, the archer with an empty quiver -- keeps
the charge and can press again.

**No new key.** The special is bound twice, to F and to the right mouse
button, and that redundancy is what pays for the ultimate: the key fires it
while it is up, the button always fires the plain special. Nothing is taken
away from a player who wants the dynamite.

### Being told why it will not fire

Three of the ten audit findings were one defect wearing different clothes: the
game refused a press and gave no reason. A playtest called it "the ulti is not
firing", and the ultimate was working exactly as designed the whole time.

| The wait | Constant | Figure | What changed |
|---|---|---|---|
| First charge | `ultimateCooldown` | 60 s | no longer paid at the START of a run |
| Pick waits for a lull | `chooserLullRadius` | 320 px | unchanged |
| ...but not forever | `chooserLullTimeout` | 12 s | new: the wait is bounded |

A run now begins with the timer already spent, because a cooldown is what a use
COSTS and not an entry fee; a measured run went 69 s before the pick screen
found a quiet enough field, and for all of it the key did nothing and nothing
said why. What still stands between the player and the ability at the start is
the pick, and the pick announces itself: the chip reads `PICK IT`, or
`ON A LULL` when one is queued behind a busy field.

Every refusal that is not simply "it is already running" now names a fix that
exists -- no arrows, a full meter, somewhere to land, room for the line -- and
the reason is shown on the hero, not only sounded. The strings have one home in
`BLOCKED`, and a test drives all ten ultimates with nothing in hand and fails
any refusal that arrives without one.

### What each one is worth

| Ultimate | The figure that decides it | Key | Value |
|---|---|---|---|
| HEADSHOT | always critical, composed with brace rather than replacing it | `archerHeadshotCrit` | 2 |
| HEADSHOT | and fast enough to cross the field before anything moves | `archerHeadshotSpeedMult` | 3 |
| EARTHSHATTER | how far the crack runs, in px | `knightEarthshatterRange` | 640 |
| EARTHSHATTER | what a boss takes, once per crack rather than once per tick | `knightEarthshatterBossDamage` | 5 |
| CARPET BOMB | charges laid, each on a longer fuse than the last | `sapperCarpetCount` | 7 |
| VORTEX | how long it drags before it collapses, in seconds | `wizVortexDuration` | 1.5 |
| VORTEX | and how hard it drags, in px per second | `wizVortexPull` | 260 |
| HARPOON | what it is worth to a boss, against a plain arrow | `rangerHarpoonBossMult` | 4 |
| HARPOON | how far it can reel him, in px | `rangerHarpoonReach` | 520 |

Every figure in that table is read off `CONFIG` by
[`ultimate-doc.test.ts`](../src/legacy/ultimate-doc.test.ts), which is the
same shape as the character-table guard above it: read the document as text,
compare it against the code it describes. A number tuned in the game and left
alone here fails the suite rather than rotting quietly.

### The second one, and why it is not the better one

Every hero has two ultimates and carries one, never both. The pair is a fork
rather than a ladder: each was chosen to answer a different question from its
sibling, so the choice is about shape and not about which is stronger.

| Ultimate | The figure that decides it | Key | Value |
|---|---|---|---|
| ARROW RAIN | how wide the mark is, in px | `archerRainRadius` | 110 |
| ARROW RAIN | and how many arrows fill it | `archerRainImpacts` | 18 |
| THE BEAM | seconds he is rooted holding it | `wizBeamDuration` | 2 |
| THE BEAM | what a body in the line takes per tick | `wizBeamDamage` | 6 |
| THE LEAP | how far he can jump, in px | `knightLeapRange` | 400 |
| THE LEAP | what the landing is worth to a boss | `knightLeapBossDamage` | 4 |
| FULL AUTO | seconds of volleys, while he keeps moving | `rangerFullAutoSecs` | 3 |
| THE BIG ONE | how many times the usual crater | `sapperBigOneRadiusMult` | 3 |
| THE BIG ONE | seconds of fuse you can watch | `sapperBigOneFuse` | 1.7 |

**The archer is the only one whose ultimates cost ammunition.** HEADSHOT and
ARROW RAIN each spend a queued arrow. That was a choice about him rather than a
rule about ultimates, and the other four are free of their pouches -- except one
deliberate exception below.

**FULL AUTO spends the quiver, though HARPOON does not.** It is a burst of his
primary rather than a thing of its own: free bolts would make it strictly better
than the weapon it is a burst of, in every way, for three seconds. Running dry
ends it early, which is a real cost and reads as one on screen.

**The rain falls on a spiral, not at random.** Scattered, 14 impacts of 30 px
over a 130 px circle left a body in the middle of the mark with about an even
chance of being missed -- measured, at three failures in five runs. A
once-a-minute ultimate that misses what stands in it is a slot machine rather
than a skill shot. The impacts now sit on a golden-angle spiral, which fills the
circle evenly and makes the ability identical every time it is fired.

**THE LEAP crosses walls and grants no protection.** The first of those is the
whole difference from the wizard's blink, which walks the aim and stops at the
last point the body fits. The second matches EARTHSHATTER: the knight's
ultimates do not buy him safety, and a wall-crossing escape with invulnerability
would be a different ability from the one that was designed.

**THE BEAM roots him for its whole two seconds.** On a 7-health body in the open
that is the archer's bargain, and it is the only price the ability charges
besides the Focus pool it empties.

### The archer's is the only one that spends anything

HEADSHOT takes a queued fire or ricochet arrow and inherits its behaviour, so
a fire headshot lays a lane. That is a deliberate asymmetry rather than a rule
the others break: an archer out of the pickup still has plain arrows, whereas
a sapper whose pouch had paid for a carpet would be swinging a pitchfork the
moment after his best play, and a ranger's harpoon comes out of the same
quiver his primary empties three bolts at a time. Both of those are the
ultimate's own ammunition.

### What the vortex does not do

It damages a boss and never drags one. Reeling a boss out of position once a
minute is a different ability from the one that was designed, and the net
already settled where that line sits: a hold is for the field. `pushBodiesFrom`
walks crows, skeletons and soldiers and has never known about bosses, so this
costs nothing to hold -- it is the existing shape rather than a special case
written for it.

## Multiplayer

Multiplayer is balanced separately and stays that way. `BattleWorld` reads
`speed` and `maxHp` from `CHARACTER_STATS`, so the roster's bodies are shared,
but its damage numbers are designed in `src/sim/weapons.ts` against a flat 10
health, per-weapon, each with its reasoning written next to the constant:
`ARROW_DAMAGE` 2, `BOLT_DAMAGE` 3, `SPEAR_DAMAGE` 2 twice,
`CROSSBOW_BOLT_DAMAGE` 0.7 three times, `SAPPER_CHARGE_DAMAGE` 2.

Those figures are already coherent, and applying a multiplier tuned against
boss pools on top of them would not improve anything: a 0.7 crossbow bolt
scaled by the ranger's 0.8 rounds toward nothing, and a 3-damage bolt scaled
by the wizard's 2.5 is a two-shot kill out of 10 health. The single dial
answers a question multiplayer does not ask.

The bodies do change there. A 12-health knight and a 7-health wizard in a
deathmatch are a real balance shift, arriving from the same table, and it is
the first time the two engines have disagreed about anything other than
damage.

## See also

- [Design patterns](design-patterns.md#one-dial-per-character-not-a-column-per-boss): the decision, and the alternative that lost
- [Manual](manual.md#characters): every kit in full
- [Architecture](architecture.md#object-composition): every table keyed on `CharacterKind`
