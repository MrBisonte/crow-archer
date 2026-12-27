# Game manual

Full mechanics reference. See the [README](../README.md) for the quick start.

- [Characters](#characters)
- [Game loop](#game-loop)
- [Systems](#systems)
- [Map](#map)
- [The bastion](#the-bastion)
- [Bosses](#bosses)
- [Multiplayer](#multiplayer)

## Characters

Five heroes, and five different bodies: they no longer share one health bar and
one walking speed. Each entry opens with what that body is worth, and with how
hard the character hits a boss next to the rest of the roster. Those two figures
are the base the FEATHERS upgrades stack on rather than the final number, so a
knight who has bought the health axis stays a point ahead of an archer who has
bought the same levels. [Balance](balance.md) carries the full table and the
reasoning behind every figure in it.

**Every hero has an ultimate**, and none of them has a key of its own. The
special is bound twice -- to **F** and to the **right mouse button** -- so the
key fires the ultimate whenever it is up and the button always fires the plain
special. Nothing is taken away: a player who wants the dynamite rather than the
ultimate right-clicks for it.

It charges on a 60 second timer that runs faster the fuller that hero's own
meter is -- the archer's brace, the ranger's momentum, the knight's bloodlust,
the wizard's spent focus, the sapper's chain depth. A full meter runs it at
double, so a minute is what an idle hero waits and half of it is what a hero
playing his kit properly waits. Every one of them is a skill shot, and a miss
costs the whole timer: the cooldown is spent on firing, not on hitting.

While it is ready the hero carries a visible aura -- a different one each -- and
the status lane shows a magenta chip, the only one there that is not the
cooldown green. [Balance](balance.md#the-ultimates) carries every figure and
the reasoning behind it.

**Each hero has TWO ultimates and carries one, never both.** The pair is a fork
rather than a ladder: the second answers a different question from the first,
not the same question louder. Which one you carry is chosen once; everything
above about the timer, the key and the cost of a miss is the same either way.
[Balance](balance.md#the-second-one-and-why-it-is-not-the-better-one) carries
the figures and the reasoning.

- **Archer — ARROW RAIN.** Mark a spot up to 420 px away and a beat later
  eighteen arrows come down over a 110 px circle, evenly, so what stands in the
  mark is hit. HEADSHOT asks where something IS; this asks where it will be.
  Spends a queued arrow, as HEADSHOT does
- **Wizard — THE BEAM.** A lance down the aim line for two seconds, swept with
  the mouse as you hold it, worth 6 to every body it crosses. **He is rooted for
  all of it** — on a 7-health body in the open that is the archer's bargain, and
  it empties the Focus pool on top. Single-target where VORTEX is control
- **Knight — THE LEAP.** He jumps up to 400 px to where you point, **over walls,
  over anything**, and lands for 4 to a boss inside 100 px. Only the landing
  point has to be somewhere he fits; everything between is simply passed over.
  **No protection at any point** — EARTHSHATTER gives none either, and he can be
  hit out of the air
- **Ranger — FULL AUTO.** Three seconds of crossbow volleys that fire **only
  while he keeps moving**. Stop and it stops, and the clock keeps running.
  Unlike the harpoon it comes out of the quiver: this is a burst of his primary,
  so running dry ends it early
- **Sapper — THE BIG ONE.** One charge with a 1.7 second fuse you can watch and
  a crater three times the usual. The fuse is the skill — things can walk out of
  it — which is the opposite of CARPET BOMB's line going up the moment it lands

### Archer
Classic ranged fighter. Mouse-aimed arrows with a dotted aim line.
- **Body:** 9 health, 200 px/s. The middle of the roster on both counts, and the row the other four are read against
- **Against a boss:** the smallest hit per press on the roster. Roughly seven arrows take the Crow King down, the longest count of anyone, paid for by never once needing to be near him
- **Primary:** Arrows, quiver of 16, refilled by pickups
- **Special:** Dynamite, hold to charge, release to throw, blast clears tiles and damages the boss
- **Brace:** Stand still and he sets his feet, filling over 1.25 s and shown as a chip in the status lane. A full brace multiplies what every arrow is worth **against a boss** by 1.8; against a crow it changes nothing, because a crow dies to any arrow either way. It drains four times faster than it fills, so it is a stance rather than a resource — it cannot be built in cover and carried into the open. It is the answer to his being the smallest hit per press on the roster, and standing still is the whole price
- **Power shot (hold Shift):** Draws the bow, rooted while he holds it, for up to 1 s. Releasing looses one arrow that pierces up to 3 bodies, flies at up to twice the usual 500 px/s, and hits a boss for up to 3x a plain arrow. A tap gets the bottom of every one of those ranges, so the question the key asks is how long to stand still. 5 s cooldown. It spends one unit of whatever ammo is queued, so a fully drawn fire arrow still burns, and it ignores the in-flight cap. Draw and brace multiply: a full draw from a full brace is the most committed thing he can do and hits a boss for 5.4x a plain arrow, paid for with 1.25 s of standing still, 1 s of drawing and a 5 s cooldown
- **HEADSHOT (ultimate, F):** One arrow down the aim line at 3x an ordinary arrow's speed. It crosses the map, passes through effectively anything, and always lands critical -- **2x, applied on top of the brace multiplier rather than instead of it**, so a headshot fired from a full brace is worth 3.6x a plain arrow to a boss and the stance still pays. It spends one unit of whatever ammo is queued and takes that arrow's behaviour with it, so a fire headshot lays a lane and a ricochet one keeps bouncing. Out of shafts it does not fire and the ultimate is not spent. Ready, four sight ticks close on him once a second
- **Pickups:** Ricochet arrows (bounce off walls with a speed boost), fire arrows (leave burning patches)

### Wizard
Teleguided magic with area control.
- **Body:** 7 health, 175 px/s. The least health on the roster and slower than everyone but the knight, so there is nothing to absorb a mistake and nothing to outrun one either
- **Against a boss:** the hardest hit in the game by a wide margin. Four bolts take the Crow King down, fewer than anyone else needs. Hitting hardest and dying fastest is the whole of the character
- **Primary:** Magic bolts, 1.2 s cooldown, home toward the nearest enemy of any kind, disappear on contact. Worth 2 to a body with health to lose — a spearman falls to one and a shieldman to two — which is the biggest single hit any hero lands on anything short of a boss. See [balance](balance.md#what-a-hit-is-worth-to-a-body)
- **Focus:** A pool of 3 points, and the only spendable resource on the roster — everything else is a cooldown or a pool you pick up off the ground. A bolt costs 1 and a blink 2; the chained second hop is free, because it already asks you to be quick and to aim it. Lightning Storm costs nothing and keeps its own 10 s cooldown. One point comes back every 2 s whether he is casting or not, which is deliberately slower than the bolt cooldown: below that rate it is Focus that paces him rather than the cooldown. Empty, he cannot cast at all and swings a **broom** — the pitchfork's swing on a cooldown half again as long, 2.25 s against 1.5 s. It is the archer's, ranger's and sapper's empty-quiver fallback in his hands, and it is meant to be a rare save rather than a way to fight
- **Blink (tap Shift):** Steps 160 px down the aim line, instantly, and ignores damage for 0.3 s on arrival. 6 s cooldown. It never crosses a wall: it walks the aim in short steps and stops at the last point the body fits, so it closes on cover rather than passing through it. A blink with nowhere to go is refused outright and costs no cooldown
- **Blink chain:** Tap Shift again within 1.1 s of the first hop and the second one is free, ignoring the cooldown the first started. Two hops is the cap. The window is the only thing that carries it: let it lapse and you are back to waiting out the 6 s. A hop with nowhere to go is refused without spending the chain, so a wall in front of you costs nothing but the press. Both figures are the base ones: his talent tree has a line that buys window, then a third hop, then a rite that pays for using all of it — see [talents](talents.md#the-wizards-tree)
- **Arrival pulse:** Every hop lets off a 56 px pulse where it lands, killing what is in it and taking 1 off a boss. A ring is drawn at exactly the radius the damage used, so what you see is a report of what was hit rather than a decoration — including when THUNDERSTEP has made the later hops of a chain wider than the first
- **Special:** Lightning Storm, 450 px AoE around the player, destroys ROCK, TREE and HUT tiles, damages all enemies
- **VORTEX (ultimate, F):** A singularity dropped where he is pointing, up to 420 px away and clamped to that, reaching 150 px. For 1.5 s it drags everything in reach toward one point at 260 px/s, then collapses for 8 to a body and 6 to a boss, breaking the ground under it. **A boss is damaged by the collapse but never dragged** -- reeling a boss out of position is a different ability from the one this is, and the net already settled that a hold is for the field. **It empties the Focus pool**, so the six seconds after his best moment are spent on the broom. Aimed at a place rather than down a line, which is the one thing Lightning Storm -- a circle centred on him -- can never be. Ready, motes fall inward toward him
- **Pickups:** Fire bolt (3 damage against a plain bolt's 1), laser stream (same 3 damage, passes through walls, stops on the first enemy)

The wizard has no sniper mode. Bolts steer themselves onto a target after they
are cast, so a tighter angle at the moment of casting buys almost nothing while
the root it comes with costs everything — the same reasoning that gave the
knight his charge on the same key.

### Knight
Frontline melee with a long spear.
- **Body:** 12 health, 150 px/s. The most health and the least speed on the roster, and the two go together: he is the only hero who has to be in contact to do anything at all, so he is the only one who cannot answer a bad position by leaving it
- **Against a boss:** the hardest single action in the game. The thrust lands twice and he hits well above the baseline, so one swing is worth three and the Crow King goes down in three and a bit of them. That is the shortest fight on paper and the longest in practice, because every swing needs him inside 80 px of something that orbits and charges
- **Primary:** Spear thrust, 80 px reach along the aim line, 1.0 s cooldown, 1 damage to a boss and it lands twice per swing
- **Charge (hold Shift):** Winds up in place for up to 3 s, taking no damage while he holds it. Releasing sends him forward at 1.6x his walking speed for 1.5 s -- about 360 px of ground, four spear lengths -- sweeping a 45 degree arc 90 px in front. Anything caught in the arc dies outright; the boss takes 2.6 on an instant release, up to 4 at a full hold, once per charge. That is the charge's own damage figure and it does not scale off the spear's. The invulnerability ends the moment he starts moving. 4 s cooldown
- **Charge chain (tap Shift again):** Within 1.1 s of releasing, and with room left ahead, a second tap commits him harder: the dash goes from 1.6x his walking speed to 2x for the rest of its run, and he lands one whirlwind swing, 60 px, where he is standing. Once per dash. He cannot steer with it — the angle was fixed at release and stays fixed — so the chain buys speed along a line already chosen, not a new one
- **Special:** Block, passive with no keybind. Banks one absorbed hit, then recharges 10 s after that hit is spent
- **Bloodlust:** Passive, no keybind. Every swing that connects adds a stack, up to 3, and each stack is worth +10% damage *and* +10% attack speed, so three of them is +30% on both. A swing that hits nothing puts him back to 0. It rewards the one thing his body is built for and the one thing that gets him killed — staying in contact — and it is the only bonus on the roster that is spent by missing rather than by moving. Up to three blood drops over his head say where he is. [Balance](balance.md#the-knight-stays-in-contact) carries what the stacks are worth against a boss
- **Tool:** Whirlwind, 3-second spinning AoE (72 px radius), damages enemies and destroys ROCK, TREE and HUT tiles, 6 s cooldown
- **EARTHSHATTER (ultimate, F):** He drives the spear into the ground and a crack races out along the aim line, opening as it goes -- 26 px wide at his feet and 61 px at the end of its 640 px run, twenty tiles, eight spear lengths. Everything it crosses dies, the ground it crosses breaks, and a boss takes 5 **once**, not once per tick. It is the only thing on his sheet that reaches past a spear, and it is the answer to the one problem his kit has. The angle is fixed at the press and cannot be steered. **He is not protected while it runs** -- his charge's invulnerability does not carry over, and a crack that took a minute to charge can still be interrupted by a crow. Ready, five cracks of light breathe on the ground under him
- **Pickups:** Iron Javelin (thrown piercing spear, 2 pierce charges, 3 per pickup), Fire Sword (2x damage and range for 8 s, leaves burning patches)

### Ranger
Skirmisher with a rapid-fire crossbow.
- **Body:** 8 health, 250 px/s. The fastest body in the game and the second-thinnest, so distance is the only defence he has and he is very good at keeping it
- **Against a boss:** the only hero who lands for less than a plain weapon's worth, bolt for bolt. The volley is his unit of damage rather than the bolt, and six volleys take the Crow King down
- **Primary:** Crossbow, same quiver as the archer's. One press fires 3 independent bolts in a narrow spread, each 30% smaller and 30% weaker than an arrow
- **Momentum:** The exact inverse of the archer's brace. 375 px of ground covered — a second and a half at his speed — builds a damage bonus to its cap of **+30%**; the moment he stops it decays at 10 percentage points a second, so three seconds standing still loses all of it. It is measured off the ground he actually covers, so a speed upgrade fills it faster, a poison slow fills it slower, and shoving into a wall fills it not at all. It multiplies with pickups and other buffs rather than replacing them. The archer is paid for setting his feet and the ranger for never setting his, which is the whole difference between the two kits that share a quiver. [Balance](balance.md#the-ranger-never-does) carries the volley arithmetic
- **Net (hold Q):** Draws and throws a weighted net. Drawing longer throws it further (120 to 320 px), opens it wider (34 to 70 px radius) and holds longer (0.8 to 2 s), all off the one draw, so a full one is a committed choice. He is not rooted while he draws it. 10 s cooldown
- **The magazine:** four volleys, then a 1.1 s reload that a full Momentum meter cuts to about half. The reticle shows a block per volley left and winds an arc while it reloads; the strip carries the same count.
- **Mark (tap Shift):** Names one body, for 8 s. Arrows that land on it hit a boss for 2.5x. It costs a FULL Momentum meter and empties it, so it competes with HARPOON for the same cap, and it settles on the boss whenever one is in play -- everything else on the field dies to one bolt whether it is marked or not. Refused outright below the cap
  - It deals 0.9 damage, and that number is the point: a fresh crow, skeleton or rat has exactly 1 hit point, so the net never kills what it catches. It leaves them on a sliver and holds them still. Anything already netted dies to the next scratch
  - Everything under it is caught, not just the first thing. A caught enemy stops moving and deciding entirely; it still bleeds and still burns
  - The mesh stays on the ground for as long as the hold lasts, and **anything that walks into it afterwards is dragged to 40% speed** for as long as it stands there. That is a slow, not a catch: a latecomer keeps deciding and keeps attacking, it just crosses the mesh at a crawl. Throwing the net across the path of what is coming is the play, rather than only onto what is already there. It was a picture on the floor before -- everything arriving late crossed it at full speed
  - The drag answers a place, so stepping off the mesh ends it at once, and it is the mat rather than the catch: **HOLDFAST doubles damage on a body the net CAUGHT, never on one merely wading through it**
  - Bosses are held through the same daze the game already uses for a stun, the Minotaur included. It is two seconds at the very most and it has to be landed
  - It opens against a wall rather than through one, so a net thrown into cover catches whatever is on your side of it
  - It flies at 2000 px/s, which puts even a full-draw throw in the air about a sixth of a second. That speed is the ability working at all rather than a feel choice: a net is aimed at a POINT, so its whole flight is a gap the target can walk out of, and at the 420 px/s it shipped with, an aggro crow covered 305 px against a 70 px net. It landed behind everything that was running at you
- **Special:** Satchel, first click throws it inert, second click arms a 3 s fuse shown as a countdown on the bag; the ranger's own bolt sets it off instantly, armed or not
- **HARPOON (ultimate, F):** One heavy bolt at 1100 px/s, more than twice a bolt's usual speed. Where it lands it reels **him** to it, up to 520 px, walking the line the way a blink does so a wall stops him against it rather than inside it. Worth what any player arrow is worth to a body, and four times a plain arrow to a boss. **Only fireable at the +30% momentum cap**, and firing does not spend the meter: it is the payoff for having run the whole fight rather than a resource dumped into an attack. Pressing below the cap refuses and costs nothing, so a stride later you can press again. The bolt is the ultimate's own and costs the quiver nothing. Ready, two lines whip around him
- **Pickups:** Ricochet bolts (bounce off walls with a speed boost), fire bolts (leave burning patches). Both are the archer's own pickup effects, unchanged

### Sapper
Demolition. The only hero whose opening move is thrown at a place rather than at a person.
- **Body:** 9 health, 200 px/s. The archer's body exactly, health and speed both. The two of them differ only in what they throw, which is what makes them the pair the rest of the roster is measured against
- **Against a boss:** a charge is worth twice what an arrow is before anything scales it, so about four of them take the Crow King down. Only the knight and the wizard finish him faster, and the sapper pays for that place with a reach that ends where the blast does
- **Primary:** Powder charge, 1.1 s cooldown, thrown out of a pouch of ten. It bounces off cover the way the archer's dynamite does, but leaves the hand faster, 400 px/s against 336, and runs a longer fuse, 1.8 s against 1.5, so the same throw reaches further before it goes off. The blast damages everything in radius and clears ROCK, TREE and HUT tiles. **Hold the button and he puts down up to three in one go**, a tenth of a second apart, and the cooldown that follows is 1.1 s for each one that actually left — so three in a pile cost exactly what three over three presses cost. The burst buys placement, not rate, and placement is the whole of what chain detonation needs
- **Ammo:** ten bombs, in a pouch that refills one at a time. Every pickup is worth a single bomb back, up to that same ten, so there is a supply to watch as well as a cooldown. Fire and ice bombs are spent before plain ones. Run all three dry and he swings the pitchfork, the same fallback the archer and ranger get on an empty quiver
- **Special:** Barrage, five mini-bombs thrown at once across a 45 degree fan in front of him, 6 s cooldown. Each is its own blast at 40 px, against the charge's 90, and each goes off on the first thing it touches rather than counting down a fuse. A miss still goes off when its own 0.9 s runs out, so a barrage into open ground reads as five blasts rather than five bombs leaving the screen
- **Chain detonation:** A blast sets off any of his other bombs near it, and each of those sets off the next, so a barrage's fan or a handful of charges thrown at one spot goes up as a single cascade rather than as five separate counts. A blast reaches 74 px for this, and each link lands on a boss for 50% more than the one that lit it, up to five links deep — so a cascade that runs its full length hits for 3.5x a lone bomb at the end of it. It costs nothing beyond the bombs it was already going to spend. Landing the **combo shot** on one of a pile is what the pair is for: the wider blast that shot buys is copied onto every bomb the cascade lights, so the whole cluster goes up at 1.33x rather than one wide crater ringed by ordinary ones. Against a crowd it is worth its coverage and no more, since everything out there dies to one hit of anything; the escalation is entirely a boss-fight lever, which is the one fight he is worst at
- **Combo shot (tap Shift):** One fast dart, 600 px/s for 1.5 s, straight, no bounce, and gone on the first thing it touches. Landed on an enemy it deals 3 where a plain arrow deals 1, and the same 3 against a boss. 10 s cooldown
  - It checks his own bombs still in the air before it checks enemies, so catching one sets that bomb off early instead of flying past it. The early blast is wider, 1.33x the usual radius, and its damage is scaled from 10x at the centre down to 2x at the rim
  - Threading the dart through whatever stands between him and his own charge is what the 10 s buys. It is the shot the ability exists for, not a way of wasting it
- **Pickups:** Fire bombs, which leave the ground burning for 1.5 s where the blast went off, and ice bombs, which deal 1 to everything caught and hold it still for 1.5 s. Three of either per pickup, out of the same two slots that hand the archer his fire and ricochet arrows
- **CARPET BOMB (ultimate, F):** Seven charges laid down the aim line at 78 px spacing, each on a longer fuse than the one behind it, so the line goes up in sequence running away from his feet rather than all at once. **Every one of them detonates at the chain's full depth** -- the 3.5x a five-link cascade would have reached, immediately, without having to build it -- and they light his own thrown bombs at that depth too, so a pile plus the line is the highest ceiling in the game. They are the ultimate's own charges and cost the pouch nothing, because a once-a-minute move that emptied it would leave him swinging a pitchfork the moment he used it. Aimed at a border, the line stops at the edge and is simply shorter. Ready, sparks chase a fuse around him
- **Reticle:** the only one that shows an area — a dashed ring at the blast radius, so you can see what the charge will reach and how near that is to your own feet

## Game loop

### Difficulty

Three rungs -- CALM, FAST, NIGHTMARE -- picked on the character screen with the
up and down arrows, and remembered between runs. A new player opens on CALM. A
player who already has feathers and never picked a rung stays on FAST.

**The crowd is not what changes.** Every rung fields the same number of crows,
arriving on the same cadence, up to the same cap. What changes is what happens
when one notices you: how fast it closes, how long it stays on you, and how much
faster than that the escalation clock is allowed to make it. Plus two that are
about surviving the hit rather than avoiding it -- HANDICAP's strength and the
window after a hit in which nothing else can land -- the Crow King's opening
shield, how the bosses fight, and the ammo, which is the one thing that moves
in your favour on the easier rungs.

The white crow is the figure that mattered. At 300 it is faster than every hero
on the roster (the ranger is quickest at 250, the knight slowest at 150), and the
escalation cap doubles it, so nobody outruns one at any point in any run. CALM
runs it at 190 against a cap of 1: the archer, sapper and ranger can break away,
the wizard and knight still cannot, and it never gets faster than it started.

NIGHTMARE is not a new difficulty. It is the game as it shipped through round 9,
figure for figure -- the version the ladder exists because nobody was winning --
and `src/legacy/pace-ladder.test.ts` fails if a tune moves it, or if an easier
rung ever thins the field out instead. The bosses are the one exception: on FAST
and NIGHTMARE they try to meet a running hero instead of chasing him, and on
NIGHTMARE the Dark Archer circles closer than he shipped. CALM keeps every boss's
old habits. See [Bosses](#bosses). `PACE_PRESETS` in `src/legacy/game.js` is
the one home for every figure a rung carries.

### Single-player

```mermaid
flowchart LR
    S[Waves of crows spawn] --> K{10 kills?}
    K -- no --> S
    K -- yes --> E[Crow King entrance]
    E --> P{Shield up?}
    P -- yes --> H[Hold out, dodge]
    H --> P
    P -- no --> A[Attack window]
    A --> D{Crow King down?}
    D -- no --> P
    D -- yes --> C[Castle stage: 9 skeleton waves]
    C --> DA[Dark Archer entrance and fight]
    DA --> DK[Dark Knight entrance and fight]
    DK --> M[Maze: the Minotaur's lair]
    M --> W[Walk out the door]
    W --> B[Bastion: hold ten waves with a retinue]
    B --> V[Win]
```

Crow King shield phases:
- Opening: blue rotating shield, fully immune. 3 s on CALM and FAST, 10 s on NIGHTMARE
- 5 s open window: attack freely
- Randomly re-shields for 5 s (purple ring), up to 3 times per 30-second window

Dying in his fight offers it again. **B** on the game-over screen goes straight
back to his entrance, on a fresh forest at full health, with the pickups, the
shield and the ultimate charge the hero had when he first arrived. The score
goes back to what it was then. **R** still starts the whole run over.

The Crow King's death loads the castle map and starts a nine-wave gauntlet,
three waves each of three skeleton kinds, sized 3 then 4 then 5 within each
kind so every new threat starts light and ends heavy:

| Waves | Kind | Behavior |
|---|---|---|
| 1-3 | Normal | Walks straight at you, one contact hit |
| 4-6 | Fire | Same approach, explodes for 1 damage in a 50px radius on death |
| 7-9 | Ice | Same approach, plus one ice bolt every 3 s aimed at you: 1 damage, then 1.5 s frozen with no movement, aiming or attacks, then 1.5 s at half speed |

There is no kill target. Clearing a wave's last skeleton starts the next
one; clearing wave 9 starts the Dark Archer's entrance. Both dark bosses
skip the Crow King's shield entirely, every hit lands. The dark archer
keeps its distance, firing three-bolt volleys when it can see you and lobbing an occasional
bomb that explodes in a radius, sometimes where you are and sometimes where you
are heading; the dark knight closes the gap fast,
charging often and sometimes halting into a whirlwind between charges.
Both summon one skeleton every so often too, ice from the archer and fire
from the knight. Beating both does not end the run: the castle floor opens
into the labyrinth under it, behind a black screen reading YOU HAVE ENTERED THE
MINOTAUR'S LAIR.

### The maze

The third and last level. You do not clear it, you leave it.

It is dark. You see seven tiles, about one junction ahead. Corridors you have
walked stay dimly on screen; everything else is black, and enemies only draw
where you can see them right now, so memory shows you walls and never what is
moving between them.

The **chest** is the exception: it shows through the dark from anywhere, so you
always know which way you are going. Steer by it. It stops showing once you have
opened it, and from there the door is yours to find.

Three torches are hidden in the level, and one of them stands beside the chest,
so the way you are already walking has a light at the end of it. Press **E** on
one and it lights permanently, tripling sight to twenty-one tiles. The first
torch is the whole upgrade, so the others are for reading the map, not for
stacking.

The **Minotaur** cannot be killed *in the maze*. Hitting him stuns him, which
buys you distance and never progress. The bastion is the exception: there he is
one enemy inside a wave rather than the level's pressure, so he has a health
pool like anyone else and hits take it down — the stun still lands as well.
He hunts you the whole level, charges when he sees
you down a corridor, and smashes the wall he ends against. Maze walls are
otherwise indestructible: dynamite, Lightning Storm and Whirlwind still damage
what is in radius, they just do not open the level up.

The way out is a chain:

| Step | How |
|---|---|
| Silver key | Dropped by a rat, one roll in five, and only after you have met the Minotaur |
| Chest | Walk onto it holding the silver key |
| Golden key | Inside the chest |
| Door | Walk onto it holding the golden key. This wins the run |

"Met the Minotaur" means his first charge or his first stun, whichever lands
first. Before that, rats drop nothing. One silver key exists per run.

**Rats** die to anything and come in packs. The bite is 1 damage, and then 3
more over three seconds while you move at 65% speed. One bite is survivable.
Being swarmed while slowed is how the level kills you.

Difficulty is set per character, easiest first: ranger, archer, knight, sapper, wizard.
The knight is strongest here, because melee answers a pack fastest, so the maze
sends him the most rats and the least patient Minotaur.

### Multiplayer

No boss, and no win screen of its own: a match ends back at the lobby, showing
whatever it was decided on.

```mermaid
flowchart LR
    J[Host or join a room] --> L[Lobby: pick a character, ready up]
    L --> S{Everyone ready?}
    S -- no --> L
    S -- yes --> M[Match: deathmatch or co-op]
    M --> D{Frag target or time limit reached?}
    D -- no --> M
    D -- yes --> R[Back to lobby, last result shown]
    R --> L
```

## Systems

| Module | Description |
|--------|-------------|
| **FORESHADOW** | Sky tint darkens and banners appear at kill milestones leading up to the boss |
| **STREAK** | Announcer chain: Double Kill, Multi Kill, Mega Kill, Ultra Kill, Monster Kill |
| **FEATHERS** | Meta-currency earned from kills, persisted in `localStorage`. One purse for all heroes, spent on levels that belong to one hero (`src/sim/upgrades.ts`). [Which rows each hero is sold](talents.md#the-upgrades-beside-them) |
| **TALENTS** | Per-character trees bought with mastery, which bosses pay and kills never do. What you own is live; a capstone rite at the top rank is sealed once a run, at the start of a level. LAST STAND, a path beside every tree, survives one killing hit per stage. See [Talents](talents.md) |
| **BESTS** | The best score on each mode, persisted in `localStorage` (`src/sim/best-scores.ts`) and shown on both end screens. The game-over screen also shows the feathers the run earned and how much health the boss had left |
| **HANDICAP** | Rubber-bands crow speed and drop rate against the player's health. `CONFIG.handicap` (0 to 100) is set by the difficulty rung, and is 0 -- inert -- on NIGHTMARE |
| **BOUNTIES** | Two goals on offer at a time, in a new order each run (`src/sim/bounties.ts`): kill streaks for every hero, and for the archer and the ranger a kill from 15 tiles away or with a ricochet. Each pays a shield or ammunition the hero can use |

## Map

- 55 x 33 procedural tile grid (EMPTY, ROCK, WATER, TREE, ASH, HUT, SAPLING,
  and in the forest PATH, MEADOW, FLOWERS, TALL_GRASS and the 2x2 OAK)
- Player spawns in a guaranteed clear zone, crows enter from the right corridor
- Trees burn to ash on boss arrival, opening the arena
- Dynamite, Lightning Storm and Whirlwind destroy ROCK, TREE and HUT tiles.
  On maps that allow it, ash grows back through SAPLING into TREE; the maze
  allows none of it, and nothing there can be broken at all. A tree waits with
  growing while it would shut the hero in
- An oak burns or breaks whole, all four tiles. Meadow, flowers and tall
  grass are walked over; a blast or a burning patch chars them, and they grow
  back as what burned. A dirt path does not burn
- **Five maps**, sharing the tile grid and its rules (ROCK still blocks shots
  and movement, WATER still stops you but not arrows), differing in art,
  generator and who lives there. Every map has meadow, flowers and tall grass;
  all but the bastion have paths; the forest, castle and cavern have oaks:

| Map | Ground | Lives there | Terrain |
|---|---|---|---|
| **Forest** | Thresholded noise, scattered cover | Crows | Breakable, grows back |
| **Castle** | The same noise, denser, reading as pillars | Crows, then the skeleton gauntlet | Breakable, grows back |
| **Maze** | Recursive backtracker, braided into loops | A scripted rat pack and the Minotaur | **Unbreakable**, and fogged |
| **Cavern** | Cellular automata grown into chambers | A soldier garrison and its commander | Breakable, grows back |
| **Bastion** | Two shooting towers behind a stone barrier, open ground between | Ten waves of everything, and your own retinue | **Unbreakable** by the player |

- Where you get to choose is deliberately narrow. The multiplayer host picks
  any of the five (**G** forest, **V** castle, **Z** maze, **B** cavern,
  **N** bastion).
  Single-player's Waves mode picks among the maps that field an escalating
  population (**F** forest, **C** castle, **V** cavern); the maze is absent
  because its population is scripted, so a Waves run there would have two win
  conditions and mean neither. Brawl's maps are fixed story beats, not a menu

## Bosses

| | Health | Movement | Attack | Shield |
|---|---|---|---|---|
| **Crow King** | 10 | Orbits the player, charges periodically | Screeches to aggro white crows, summons bats | Three phases, see [Game loop](#game-loop) |
| **Dark Archer** | 12 | Orbits at range, never closes in. The orbit is tighter on a harder rung | Three-bolt volley, held until it can see you, an occasional lobbed bomb, and a summoned ice skeleton | None, every hit lands |
| **Dark Knight** | 16 | Short lead-in, then charges often, sometimes halting into a whirlwind | Higher contact damage than the Crow King's charge, plus a summoned fire skeleton | None, every hit lands |
| **Minotaur** | none in the maze, 20 in the bastion | Hunts you through the maze, charges on sight, smashes the wall he hits | Contact, and more of it mid-charge | None; in the maze hits only stun him, in the bastion they stun *and* wound |

On FAST and NIGHTMARE the bosses are harder to predict. They do not have more
health or hit harder.

| | What FAST and NIGHTMARE add |
|---|---|
| **Crow King**, **Commander** | Half the charges go where you will be if you keep running; the rest go where you stand |
| **Dark Knight** | The same, and his charge is slower than on CALM |
| **Dark Archer** | Half his volleys and bombs lead you, and more of the volleys on NIGHTMARE. A bomb that leads you bursts where it meets you. Every few seconds he can step off the line of one of your shots, and when rock blocks his view he circles toward a clear one |

A boss picks for each strike, so neither running straight nor zigzagging is
always safe.

Each of those is one pool, the same number whoever walks in. A boss no longer
carries a separate health bar for the wizard, another for the knight and a
third for everyone else: what differs between characters is how hard they hit,
not how much boss there is to get through. See [Balance](balance.md#boss-health).

The two dark bosses are corrupted echoes of the Archer and the Knight: the
archer's silhouette keeps a bow drawn on you, the knight's keeps a spear that
extends on each charge. Fire weapons still ignite either of them the way
they ignite the Crow King.

## Multiplayer

Up to four players in a room, in a deathmatch from 1v1 to 2v2. The server runs the only simulation; each client predicts its own movement so your body answers the keyboard without waiting for a round trip, and draws everyone else 100 ms in the past so they move smoothly.

Every match uses a fresh generated map built on both machines from the four-byte seed rather than sent over the wire. Terrain stops you and stops arrows; water stops you but not arrows; dynamite burns a hut down to ash you can then walk over. The host picks which of the two themes, forest or castle, before starting; see [Map](#map).

Everyone starts behind a **shield**, which absorbs one hit of any size and comes back when you respawn. Any hit also grants a third of a second of immunity, so a volley cannot delete you and a spear cannot count as five hits.

Every character carries their own second weapon. **Dynamite** is the archer's: four sticks, a 1.5 second fuse, and it never catches you or your team. The **satchel** is the ranger's: thrown inert with one click, armed by a second click that starts a three-second countdown, and the ranger's own bolt sets it off on contact whether it is armed yet or not. The **sapper** is the exception and carries nothing at all on the second button here: his barrage is single-player only, and handing him dynamite instead would be his own primary on another button. The wizard's **Lightning Storm** and the knight's **Whirlwind** land instantly and over a 3-second channel respectively, hit everyone in range at once, and clear rock, trees and huts the way an explosion does. Both are cut down from their single-player radius, since a duel is not a boss fight and neither should be able to catch the whole arena in one press.

Every fifteen seconds or so a **crow** drifts across. It dies to one hit and drops a powerup where it falls: a replacement shield, or fire that doubles your damage for eight seconds.

### Joining a game

1. Open the server's URL and press **M**.
2. One player presses **H** to host. The lobby shows a four-letter code and a **COPY INVITE LINK** row: a friend who opens the link goes straight in. Without the link, everyone else presses **J** and types the code, which joins on the fourth letter.
3. In the lobby, **Up** and **Down** choose a row, **Left** and **Right** change it, **Enter** confirms, and **Esc** leaves the room. The mouse does the same: click a row to step it on, or its left arrow to step it back. Everyone picks a hero, and the row shows the keys that hero is played with. The host also sets the mode (deathmatch or co-op), the map, and what the match plays to (10 to 30 frags, or 5 to 10 minutes); the others see those rows marked **HOST PICKS**. The line under the rows says what the room is waiting for. A chime plays when someone comes in, also while you are in another tab. The match starts once every player is ready: when everyone's arena has loaded, the screen counts **3 - 2 - 1 - FIGHT!**, and nobody can move or shoot until it is over. If the server goes away, the screen says **CONNECTION LOST**: **Enter** reconnects and tries the same room, **Esc** goes back to the title.

Arrow keys move, the mouse aims, **left click or space** attacks, and **right click or F** uses whichever second weapon your character carries. **Shift** is the third ability. The wizard's blink shows its wait at the top of the screen, and says **NOWHERE TO LAND** when cover is too close to blink at. You come back where you started three seconds later. Pick a character with **A** (archer), **W** (wizard), **K** (knight), **X** (ranger) or **S** (sapper). They play differently.

Any team split works: 1v1, 2v1 and 2v2 all start, and seats spawn on opposite sides of whatever map came up.

**Pick deathmatch.** Friendly fire is off in every mode, so co-op is currently a walk in the woods with a crow in it.

Running it locally takes both halves:

```
npm run server
npm run dev
```

The dev server proxies the socket through to the game server, so `http://localhost:8081` reaches both.

The client talks to whichever origin served the page, so nothing is configured at build time. A page opened straight from disk has no origin and falls back to `ws://127.0.0.1:8082/ws`. `?server=wss://host/ws` overrides either, and an invite link carries it along. `?room=QRTZ` is the invite: the page joins that room as it opens, or once the player presses **M** when the link also names a server. A page opened from disk, or served over plain `http` from another machine, cannot copy a link, and the lobby says to share the code.

### Deploying

One image builds the client and the server and serves both from one port:

```
docker build -t crow-archer .
docker run -p 8082:8082 crow-archer
```

It reads `PORT` and answers `/healthz`, which is all any host taking a Dockerfile asks for. Without Docker, `npm run build && npm run build:server && npm start` does the same thing.

Run a single instance. Rooms live in the process's memory, so a second instance would hold rooms the first one cannot see and a player would join a code their friend is not in.

#### On Fly

`fly.toml` in the repo root already describes the machine: one instance, Amsterdam, 256 MB, health check on `/healthz`.

```
fly launch --no-deploy   # first time only, to create the app
fly deploy --build-arg GIT_COMMIT=$(git rev-parse --short=7 HEAD)
```

`GIT_COMMIT` is the commit a [recording](playbooks/monitored-playtest.md#hello) names as its build. Without it the deploy works and recordings say `+unknown`.

`fly deploy` builds the Dockerfile and prints the URL. That URL is the game. `fly.toml` sets `PORT` in `[env]` to match `internal_port`, since Fly does not inject it on its own.

Leave the machine count at **1** with `fly scale count 1`. Rooms live in the process's memory, so a second machine would hold rooms the first cannot see, and a player would join a code their friend is not in. Auto-stop is off so the machine does not nap between matches.

Everyone opens the same URL, one player hosts, and the others join with the link or the four-letter code.

Fly over Railway on cost, decided against a €20/month ceiling: this game is bandwidth-bound rather than CPU-bound, at roughly 15 KB/s per client or about 54 MB per player-hour, and egress is $0.02/GB on Fly against $0.05/GB on Railway. Railway Hobby's $5 monthly credit is a floor rather than a discount, so it bills $5 even while idle and its advantage disappears exactly when players arrive. Any host that takes a Dockerfile and assigns `PORT` still works; nothing in the repo is Fly-specific but this file.

#### Playing without deploying

Both on one network: run `npm run server` and `npm run build`, serve the repo, and the others open `http://<your-lan-ip>:8082`. The page and the socket come from the same place, so nothing needs configuring.

Otherwise a tunnel to `localhost:8082` gives a public HTTPS URL without deploying. That publishes the port on the machine running it for as long as it is open, so close it when the game ends.

## The bastion

The fifth map, and two ways in: **S** on the title screen for a standalone
siege, or through the maze door, which is now the campaign's last stage rather
than its ending.

Two towers stand behind two courses of stone at your end of the arena. Ten
waves come down the corridor at the other end. You are not alone.

The towers are not scenery. Each one shoots at whatever comes into its reach,
further than any of your guards can and harder than any of their arrows — and
each one stops shooting the moment it is battered down.

### The retinue

You start with **three**: two guards rolled at random, and the priest, who is
always there. You gain **one more guard after every wave you survive**, and
which kind arrives is rolled:

| Guard | HP | Damage | How often | Fights by |
|---|---|---|---|---|
| Archer | 1 | 1x | 40% | Shooting, from a long way off |
| Foot soldier | 3 | 1x | 40% | Shield and sword, up close |
| Knight | 2 | 2x | 20% | Charging what it can reach |
| Priest | 2 | none | never rolled | Healing, and never fighting |

**A guard that survives a wave is promoted**, up to three times, and wears its
rank as gold pips: `*`, then `**`, then `***`. The first two ranks are +1 hp
each and the third is +1 damage. A senior foot soldier ends up at 5 hp and 2
damage — a knight's damage on more than twice a knight's body, and the reason
keeping one alive is worth doing.

**A boss is yours to finish.** A guard or a tower lands for a quarter of its
damage on one, and the Crow King's shield stops it. Only your own hits daze him
or stun the Minotaur.

**One priest joins at the opening and is never replaced.** It heals the hurt
ally nearest it, and once per wave — when two of the allies around it are hurt —
it sweeps a +3 heal over all of them, itself included. That charge comes back
only when you clear a wave, never on a timer. It carries no weapon at all and
deals no damage at any rank. If it dies, you finish the siege without one — it
is the only guard the recruit roll will never hand you.

Knights do not promote: they are rare and already doubled on both counts. The
priest does, on its own ladder — the same two +1 hp steps, and a third that
adds +1 to its healing where a fighter would get damage. A senior priest is 4
hp and heals 2.

Guards do not heal between waves. Promotion is the only way one gets stronger,
which is what makes the difference between a retinue you protected and one you
spent.

### The waves

Ten, and they empty the whole bestiary at you. One kind at a time for the first
three, pairs from the fourth, and a boss folded in from the seventh. Wave ten
brings two bosses at once, which has never happened anywhere else in the game.

They share one health bar and one life. The bar carries both pools added
together, either of them can be worn down to empty it, and when one falls the
other falls with it.

### What you can lose

**Only yourself.** The towers can be battered down and every guard can fall,
and the run carries on either way — you will just be holding the ground with
less. Clear wave ten and you have won; in the campaign, that is the ending.

A fallen tower stops being cover the moment it comes down, for your arrows as
much as for theirs.

## Keys

The one home for what is bound to what. Every row is checked against
`CONFIG.keys` by `src/legacy/key-doc.test.ts`, in both directions, so a
remapped default cannot leave this table saying the old thing -- which is
exactly what happened to `Q`, documented here for years and bound to nothing.

A single-player run shows them too, until the first crow is killed on that
browser: the four walking keys around the hero, then the two mouse buttons, then
the key of the third ability (the net for the ranger). A key goes dark once it
is used. A step goes when all its keys are used, or 5 s after the last new one.

| Does | Key name | Default |
|---|---|---|
| Move | `up` | ArrowUp |
| Move | `down` | ArrowDown |
| Move | `left` | ArrowLeft |
| Move | `right` | ArrowRight |
| Attack | `shoot` | (space) |
| Snipe, charge, blink, mark | `snipe` | Shift |
| The ranger's net | `net` | q |
| Light a torch | `use` | e |
| Get unstuck | `unstick` | u |
| Pause | `pause` | Escape |

Walking straight at a wall leads the hero into any opening he stands partly in
front of. A walking key held through a pause or a pick walks him on afterwards.

The special and the ultimate share **F** and a right click, and that pair is
hardcoded rather than remappable.

The controls screen has one row that is not a key: **WEATHER**, on or off, for
single player and matches. The browser remembers it.
