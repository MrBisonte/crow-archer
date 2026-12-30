/**
 * The match simulation: three characters, their weapons, terrain, and the crow
 * that wanders through it.
 *
 * This is what MovementWorld and ArenaWorld were proving the way towards. It
 * owns nothing but state and arithmetic — no canvas, no audio, no clock — so
 * the server runs it authoritatively and the tests run it a thousand ticks at a
 * time without waiting.
 *
 * Everything that varies by character lives behind a weapon strategy, so the
 * step below reads the same whoever is playing. Everything that varies by
 * terrain is a question asked of Terrain. What is left here is the part that is
 * genuinely about a fight: who hit whom, who is still standing, and when.
 */

import {
  EntityKind,
  type CharacterKind,
  type EntitySnapshot,
  type GameMode,
  type PlayerId,
  type PlayerStart,
  type PlayerTeam,
} from '../net/protocol';
import {
  AbilityPhase,
  SECONDARY_AMMO_MAX,
  ShotFlavourCode,
  packBlastState,
  packPlayerState,
  packShotState,
} from '../net/entity-state';
import {
  abilityFor,
  type Ability,
  type AbilityEffect,
  type AbilityTrigger,
  type MarkSpec,
  type TravelSpec,
} from './abilities';
import { ARENA_H, ARENA_W, CHARACTER_STATS, PLAYER_BODY_RISE, PLAYER_RADIUS, direction } from './arena';
import { TILE_SIZE, Terrain, type MapKind, type NoiseFactory } from './arena-map';
import { bodyFits, slide } from './collide';
import { advanceCrow, spawnCrow, CROW_HIT_RADIUS, CROW_INTERVAL_TICKS, MAX_CROWS, type Crow } from './crows';
import { Button, type InputCommand } from './input';
import {
  DROPPED_KINDS,
  FIRE_DAMAGE_MULTIPLIER,
  PICKUP_RADIUS,
  applyPickup,
  type PickupKind,
} from './pickups';
import { mulberry32, type Rng } from './rng';
import { canDamage } from './team';
import { ticks } from './tick';
import { SAPPER_COMBO_RADIUS_MULT } from './weapon-figures';
import {
  DYNAMITE_BLAST_RADIUS,
  DYNAMITE_BOUNCE,
  DYNAMITE_CARRIED,
  DYNAMITE_CHARGE_MULTIPLIER,
  DYNAMITE_CHARGE_TICKS,
  DYNAMITE_DRAG,
  DYNAMITE_REST_SPEED,
  DynamitePouch,
  LightningStorm,
  SATCHEL_ARM_FUSE_TICKS,
  SATCHEL_CARRIED,
  SATCHEL_TRIGGER_RADIUS,
  Satchel,
  Whirlwind,
  primaryWeapon,
  secondaryWeapon,
  type BurstSpec,
  type Secondary,
  type ShotFlavour,
  type ShotSpec,
  type SwingSpec,
  type Weapon,
} from './weapons';
import type { Kill, StepInputs, World } from './world';

/**
 * Ticks of immunity after any hit. `playerHitFlashSecs: 0.3` in the legacy
 * CONFIG, where it gates both losing health and spending the shield.
 *
 * It matters more here than it ever did there. Without it, two archers standing
 * close would delete each other in a single volley, and a swing that lands on
 * consecutive ticks would count as five hits rather than one.
 */
export const IFRAME_TICKS = ticks(0.3);

/** Ticks a dead player waits before returning at their spawn. */
export const RESPAWN_TICKS = ticks(3);

/** Ids at or above this are not players, so nothing collides in a snapshot. */
export const FIRST_SHOT_ID = 1000;
const FIRST_PICKUP_ID = 5000;
const FIRST_CROW_ID = 8000;
export const FIRST_BLAST_ID = 9000;
const FIRST_BURN_ID = 10000;

/**
 * How long a blast stays in the snapshot.
 *
 * A full second, which is far longer than the damage takes: everything caught
 * is resolved on the tick it goes off, and this is only how long the sight of it
 * lingers. Separating the two is what lets an explosion read as an event
 * without the hit landing late.
 */
export const BLAST_TICKS = ticks(1);

/** Whether a body starts a match behind a shield, which takes one hit. */
export const START_SHIELDED = true;

/** Whether a body comes back from a death behind a shield. */
export const RESPAWN_SHIELDED = true;

/** Ticks of immunity a body starts a match with. A respawn gives `IFRAME_TICKS`. */
export const START_INVULNERABLE_TICKS = 0;

/** Bodies a shot may hit when its spec does not say. */
export const DEFAULT_PIERCE = 1;

/** Radians between the aim and a shot when its spec does not say. */
export const DEFAULT_ANGLE_OFFSET = 0;

/** Pixels between the edge of a body and the edge of a shot it has just made. */
export const MUZZLE_GAP = 1;

/** Where the second probe of a swing sits, as a share of the reach. */
export const SWING_SECOND_PROBE_SHARE = 0.6;

/** The share of a swing at which its second half begins, and it may land again. */
export const SWING_SECOND_PHASE_SHARE = 0.5;

/** Whether a dynamite or satchel blast clears the terrain it reaches. */
export const CHARGE_DESTROYS_TERRAIN = true;

/** Bodies and shots are circles; this is how they are compared. */
const withinRadius = (ax: number, ay: number, bx: number, by: number, r: number): boolean => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy <= r * r;
};

/**
 * How far a body standing at (`x`, `y`) rises for a shot: to the head, or to the
 * underside of a wall the head is drawn over, so the wall covers what is behind
 * it. The rise is under one tile, so only the tile at the head can cut it.
 */
const bodyRise = (terrain: Terrain, x: number, y: number): number =>
  terrain.blocksShot(x, y - PLAYER_BODY_RISE) ? y % TILE_SIZE : PLAYER_BODY_RISE;

/** Whether a shot at (`x`, `y`) touches a body standing at (`bx`, `by`), anywhere from its feet to `rise` above them. */
const touchesBody = (x: number, y: number, bx: number, by: number, rise: number, radius: number): boolean =>
  withinRadius(x, y, bx, Math.min(by, Math.max(by - rise, y)), radius + PLAYER_RADIUS);

/**
 * A fighter's second weapon, exhaustively, each carrying the runtime tracking
 * that kind needs. A fighter has at most one, so this is one field rather
 * than two independently-nullable ones that could disagree about which is
 * set.
 *
 * Storm and whirlwind carry no `left`: unlike dynamite and the satchel, they
 * are not consumed from a stock, only gated by their own cooldown, the same
 * way the primary weapons already are.
 */
type SecondaryState =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'dynamite';
      readonly pouch: DynamitePouch;
      cooldown: number;
      left: number;
      /** Ticks the throw has been wound up, or null when not winding one. */
      charge: number | null;
    }
  | {
      readonly kind: 'satchel';
      readonly pouch: Satchel;
      cooldown: number;
      left: number;
      /** Whether SPECIAL was held last tick, so only a fresh press acts. */
      wasHeld: boolean;
    }
  | {
      readonly kind: 'storm';
      readonly pouch: LightningStorm;
      cooldown: number;
      wasHeld: boolean;
    }
  | {
      readonly kind: 'whirlwind';
      readonly pouch: Whirlwind;
      cooldown: number;
      wasHeld: boolean;
    };

/**
 * A fighter's third ability, and the bookkeeping its own trigger needs.
 *
 * Two shapes, discriminated by the trigger, rather than one object carrying
 * both a `wasHeld` and a `windUp` of which exactly one is ever meaningful. A
 * press-triggered ability needs to know whether this tick's press is new; a
 * held one needs to know how many ticks it has been down, and `null` is the
 * honest answer to "how long" when the key is up. `SecondaryState` above is
 * the same idea for the same reason.
 */
type AbilityState =
  | { readonly on: 'press'; readonly ability: Ability; cooldown: number; wasHeld: boolean }
  | {
      readonly on: 'release';
      readonly ability: Ability;
      /**
       * The trigger, already narrowed. Carried rather than re-read off
       * `ability` at each use: the ability's own type says a trigger may be
       * either, so every read would need a guard that can never fire, and a
       * guard that can never fire is a lie about what the code is checking.
       */
      readonly hold: Extract<AbilityTrigger, { on: 'release' }>;
      cooldown: number;
      /** Ticks the key has been down, or null when it is not being held. */
      windUp: number | null;
    };

/** Turns a character's third ability into the state its trigger needs tracking. */
function initialAbility(ability: Ability): AbilityState {
  const trigger = ability.trigger;
  return trigger.on === 'press'
    ? { on: 'press', ability, cooldown: 0, wasHeld: false }
    : { on: 'release', ability, hold: trigger, cooldown: 0, windUp: null };
}

/**
 * How finely a travel walks the ground ahead of it, in pixels.
 *
 * The same four `probeAhead` uses in `game.js`, which is a bare literal there
 * and so has no figure to bind to -- see the drift ledger's row. Fine enough
 * that a blink lands flush against cover rather than four pixels short of it.
 */
export const TRAVEL_PROBE_STEP = 4;

/** Turns a character's secondary weapon into the mutable state a fighter tracks it with. */
function initialSecondary(secondary: Secondary): SecondaryState {
  switch (secondary.kind) {
    case 'none':
      return { kind: 'none' };
    case 'dynamite':
      return { kind: 'dynamite', pouch: secondary.weapon, cooldown: 0, left: DYNAMITE_CARRIED, charge: null };
    case 'satchel':
      return { kind: 'satchel', pouch: secondary.weapon, cooldown: 0, left: SATCHEL_CARRIED, wasHeld: false };
    case 'storm':
      return { kind: 'storm', pouch: secondary.weapon, cooldown: 0, wasHeld: false };
    case 'whirlwind':
      return { kind: 'whirlwind', pouch: secondary.weapon, cooldown: 0, wasHeld: false };
  }
}

interface Fighter {
  readonly id: PlayerId;
  readonly team: PlayerTeam;
  readonly character: CharacterKind;
  readonly weapon: Weapon;
  readonly secondary: SecondaryState;
  readonly third: AbilityState;
  readonly spawnX: number;
  readonly spawnY: number;
  x: number;
  y: number;
  hp: number;
  aim: number;
  shielded: boolean;
  fireTicks: number;
  cooldown: number;
  invulnerable: number;
  respawnIn: number | null;
  /** Ticks left in the current swing, and what it is. Null when not swinging. */
  swing: { left: number; spec: SwingSpec; struckPhaseOne: boolean; struckPhaseTwo: boolean } | null;
  /**
   * Ticks left in the current burst, and what it is. Null when not
   * channelling. An instant burst (storm) is a channel of a single tick, so
   * it lands and clears on the very next resolution pass rather than needing
   * a separate immediate code path.
   */
  burst: { left: number; spec: BurstSpec; tickTimer: number } | null;
  /**
   * A body being carried by its own ability rather than by its legs. Null
   * while it is walking. The step was committed when the travel began and the
   * ground was proved clear then, so nothing here re-asks the terrain -- the
   * knight cannot steer a dash, which is the whole of what his hold decided.
   */
  travel: { left: number; stepX: number; stepY: number } | null;
  /**
   * Ticks left of something big and brief: a dash running, or the moment after
   * a blink. Purely so a client can draw it -- nothing in the simulation reads
   * it, which is why it is one counter and not a second copy of the rules.
   */
  surge: number;
  /** A ranger's mark riding this body, and what it multiplies. Null when clean. */
  marked: { left: number; multiplier: number } | null;
}

interface Shot {
  id: number;
  owner: PlayerId;
  team: PlayerTeam;
  spec: ShotSpec;
  /** Fired while its owner was alight, which is both damage and appearance. */
  fiery: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  damage: number;
  /** Bodies it may still pass through. One for everything but a drawn shot. */
  pierceLeft: number;
  /**
   * Who it has already gone through, so a piercing shot cannot spend a second
   * body on the one it is still inside. Counting hits alone is not enough: an
   * arrow at a thousand pixels a second still covers less ground in a tick
   * than the twenty pixels a body and a shot radius come to between them.
   */
  struck: Set<PlayerId>;
  /**
   * Whether an armed satchel's countdown is running. False for everything
   * else. A satchel is thrown inert; a second click from its owner sets this
   * and resets `life` to the fuse it then counts down.
   */
  armed: boolean;
}

interface GroundPickup {
  id: number;
  x: number;
  y: number;
  kind: PickupKind;
}

export interface BattleWorldOptions {
  seed: number;
  starts: readonly PlayerStart[];
  mode: GameMode;
  noise: NoiseFactory;
  /**
   * Which arena to generate. Optional and defaulted, like Terrain.fromSeed's
   * own kind parameter: most tests care about who hit whom, not which map it
   * happened on, the same reason `terrain` below exists.
   */
  mapKind?: MapKind;
  /**
   * Terrain to fight on, instead of the one the seed describes.
   *
   * Injected for the same reason the server injects its world factory: a test
   * about who hit whom should not also be a test of where the generator put a
   * rock. Production never passes it.
   */
  terrain?: Terrain;
}

export class BattleWorld implements World {
  readonly terrain: Terrain;
  readonly #mode: GameMode;
  readonly #fighters: Fighter[];
  readonly #rng: Rng;
  #shots: Shot[] = [];
  #pickups: GroundPickup[] = [];
  #crows: Crow[] = [];
  /** Blasts still worth drawing, with the ticks each has left. */
  #blasts: { id: number; x: number; y: number; radius: number; left: number }[] = [];
  /** Fire hits still worth drawing, the same carried-for-a-few-ticks shape as blasts. */
  #burns: { id: number; x: number; y: number; left: number }[] = [];
  #nextShotId = FIRST_SHOT_ID;
  #nextPickupId = FIRST_PICKUP_ID;
  #nextCrowId = FIRST_CROW_ID;
  #nextBlastId = FIRST_BLAST_ID;
  #nextBurnId = FIRST_BURN_ID;
  #tick = 0;
  #crowTimer = CROW_INTERVAL_TICKS;

  constructor(options: BattleWorldOptions) {
    this.#mode = options.mode;
    this.terrain = options.terrain ?? Terrain.fromSeed(options.seed, options.noise, options.mapKind);
    // A second stream, offset from the map's, so terrain and crows do not
    // march in step on every match played from the same seed.
    this.#rng = mulberry32(options.seed ^ 0x9e3779b9);

    // Spawns arrive in `starts` rather than being chosen here. The lobby picks
    // them from the same seed and sends them in MATCH_START, so the client's
    // prediction begins where the server actually put the body. Deciding again
    // here would be a second opinion, and the two would disagree.
    this.#fighters = options.starts.map((start) => {
      const at = { x: start.x, y: start.y };
      return {
        id: start.id,
        team: start.team,
        character: start.character,
        weapon: primaryWeapon(start.character),
        secondary: initialSecondary(secondaryWeapon(start.character, options.mode)),
        third: initialAbility(abilityFor(start.character)),
        spawnX: at.x,
        spawnY: at.y,
        x: at.x,
        y: at.y,
        hp: CHARACTER_STATS[start.character].maxHp,
        aim: 0,
        // Everyone starts behind a shield, so the first exchange of a match is
        // a trade rather than an execution.
        shielded: START_SHIELDED,
        fireTicks: 0,
        cooldown: 0,
        invulnerable: START_INVULNERABLE_TICKS,
        respawnIn: null,
        swing: null,
        burst: null,
        travel: null,
        surge: 0,
        marked: null,
      };
    });
  }

  step(dt: number, inputs: StepInputs): readonly Kill[] {
    this.#tick++;
    const kills: Kill[] = [];
    for (const f of this.#fighters) {
      this.#countDown(f);
      const cmd = inputs.get(f.id);
      if (cmd) f.aim = cmd.aimAngle;
      if (f.respawnIn !== null) continue;
      if (cmd) {
        this.#move(f, cmd, dt);
        this.#act(f, cmd);
      } else {
        // Silence is not a held button. A player who stops sending, or who
        // drops mid-wind-up, lets go of the throw rather than holding it for
        // the rest of the match. The third key is the same bargain: a dropped
        // knight looses his charge instead of standing rooted forever.
        this.#useSecondary(f, false);
        this.#useAbility(f, false);
      }
      this.#advanceTravel(f);
      this.#resolveSwing(f, kills);
      this.#resolveBurst(f, kills);
    }
    this.#advanceShots(dt, kills);
    this.#advanceCrows(dt);
    this.#collectPickups();
    this.#blasts = this.#blasts.filter((b) => --b.left > 0);
    this.#burns = this.#burns.filter((b) => --b.left > 0);
    return kills;
  }

  remove(id: number): void {
    const i = this.#fighters.findIndex((f) => f.id === id);
    if (i >= 0) this.#fighters.splice(i, 1);
  }

  /** Prediction only ever asks about players, so only players are restored. */
  restore(entities: readonly EntitySnapshot[]): void {
    for (const e of entities) {
      if (e.kind !== EntityKind.PLAYER) continue;
      const f = this.#fighters.find((b) => b.id === e.id);
      if (!f) continue;
      f.x = e.x;
      f.y = e.y;
      f.hp = e.hp;
    }
  }

  snapshot(): EntitySnapshot[] {
    return [
      ...this.#fighters.map((f) => ({
        id: f.id,
        kind: EntityKind.PLAYER,
        x: Math.round(f.x),
        y: Math.round(f.y),
        hp: Math.max(0, f.hp),
        state: packPlayerState({
          dead: f.respawnIn !== null,
          shielded: f.shielded,
          aim: f.aim,
          swing: f.swing ? 1 - f.swing.left / f.swing.spec.durationTicks : 0,
          secondaryAmmo: this.#secondaryAmmoOf(f),
          ability: this.#abilityPhaseOf(f),
          marked: f.marked !== null,
        }),
      })),
      ...this.#shots.map((s) => ({
        id: s.id,
        kind: EntityKind.PROJECTILE,
        x: Math.round(s.x),
        y: Math.round(s.y),
        hp: 0,
        state: packShotState({
          team: s.team as 0 | 1,
          flavour: FLAVOUR_CODES[s.spec.flavour],
          aim: Math.atan2(s.vy, s.vx),
          fuse: this.#fuseOf(s),
          fiery: s.fiery,
        }),
      })),
      ...this.#pickups.map((p) => ({
        id: p.id,
        kind: EntityKind.PICKUP,
        x: Math.round(p.x),
        y: Math.round(p.y),
        hp: 0,
        state: p.kind === 'shield' ? 0 : 1,
      })),
      ...this.#blasts.map((b) => ({
        id: b.id,
        kind: EntityKind.BLAST,
        x: Math.round(b.x),
        y: Math.round(b.y),
        hp: 0,
        state: packBlastState({ progress: 1 - b.left / BLAST_TICKS, radius: b.radius }),
      })),
      ...this.#burns.map((b) => ({
        id: b.id,
        kind: EntityKind.BURN,
        x: Math.round(b.x),
        y: Math.round(b.y),
        hp: 0,
        state: Math.min(15, Math.floor((1 - b.left / BLAST_TICKS) * 16)),
      })),
      ...this.#crows.map((c) => ({
        id: c.id,
        kind: EntityKind.CROW,
        x: Math.round(c.x),
        y: Math.round(c.y),
        hp: 1,
        state: 0,
      })),
    ];
  }

  /**
   * A shot's fuse fraction, 0 to 1, for whichever countdown it is having.
   *
   * Dynamite counts down from the moment it is thrown. A satchel shows
   * nothing until armed, then counts down the same way from that moment.
   * Everything else has no fuse to show.
   */
  #fuseOf(s: Shot): number {
    if (s.spec.flavour === 'dynamite') return 1 - s.life / s.spec.lifeTicks;
    if (s.spec.flavour === 'satchel' && s.armed) return 1 - s.life / SATCHEL_ARM_FUSE_TICKS;
    return 0;
  }

  /**
   * What the HUD's secondary readout means for this fighter's own kind.
   *
   * Dynamite and the satchel are a stock: this is how many are left. Storm
   * and whirlwind are not consumed from anything, only gated by their own
   * cooldown, so this instead packs how close that cooldown is to clear,
   * quantized into the same field a round count already fits in — 0 is
   * ready, SECONDARY_AMMO_MAX is just used. One wire field, read according
   * to which secondary it is, the same way a projectile's `state` already is.
   */
  #secondaryAmmoOf(f: Fighter): number {
    switch (f.secondary.kind) {
      case 'none':
        return 0;
      case 'dynamite':
      case 'satchel':
        return f.secondary.left;
      case 'storm':
      case 'whirlwind':
        return Math.ceil((f.secondary.cooldown / f.secondary.pouch.cooldownTicks) * SECONDARY_AMMO_MAX);
    }
  }

  /**
   * What a client has to draw about this body's third ability.
   *
   * Winding wins over surging, which cannot both be true anyway: a wind-up
   * cannot start while a travel runs, and a travel is what a wind-up becomes.
   * Ordered rather than assumed, so the day one of those stops holding this
   * reports the more urgent of the two rather than an arbitrary one.
   */
  #abilityPhaseOf(f: Fighter): AbilityPhase {
    if (f.third.on === 'release' && f.third.windUp !== null) return AbilityPhase.WINDING;
    if (f.surge > 0) return AbilityPhase.SURGING;
    return AbilityPhase.NONE;
  }

  // -------------------------------------------------------------------------
  // Players
  // -------------------------------------------------------------------------

  /** Every per-tick timer a fighter carries, and the return that ends the last. */
  #countDown(f: Fighter): void {
    if (f.cooldown > 0) f.cooldown--;
    if (f.secondary.kind !== 'none' && f.secondary.cooldown > 0) f.secondary.cooldown--;
    if (f.third.cooldown > 0) f.third.cooldown--;
    if (f.invulnerable > 0) f.invulnerable--;
    if (f.fireTicks > 0) f.fireTicks--;
    if (f.surge > 0) f.surge--;
    if (f.marked && --f.marked.left <= 0) f.marked = null;
    if (f.swing && --f.swing.left <= 0) f.swing = null;
    if (f.respawnIn === null) return;
    if (--f.respawnIn > 0) return;
    f.respawnIn = null;
    f.hp = CHARACTER_STATS[f.character].maxHp;
    f.x = f.spawnX;
    f.y = f.spawnY;
    // The shield comes back with the body. Without it the first death would
    // hand the killer a permanent advantage for the rest of the match.
    f.shielded = RESPAWN_SHIELDED;
    f.invulnerable = IFRAME_TICKS;
  }

  #move(f: Fighter, cmd: InputCommand, dt: number): void {
    // Rooted while the third key is held, and carried rather than walking
    // while a travel runs. Both are the price of the ability, and both are
    // what makes standing in the open for a second a decision.
    if (f.travel !== null) return;
    if (f.third.on === 'release' && f.third.windUp !== null) return;
    const { dx, dy } = direction(cmd);
    if (dx === 0 && dy === 0) return;
    const speed = CHARACTER_STATS[f.character].speed;
    const moved = slide(this.terrain, f.x, f.y, dx * speed * dt, dy * speed * dt, PLAYER_RADIUS);
    f.x = Math.min(Math.max(moved.x, PLAYER_RADIUS), ARENA_W - PLAYER_RADIUS);
    f.y = Math.min(Math.max(moved.y, PLAYER_RADIUS), ARENA_H - PLAYER_RADIUS);
  }

  /** Turns held buttons into whatever the held weapon makes of them. */
  #act(f: Fighter, cmd: InputCommand): void {
    // The third key first, because the knight's wind-up owns the swing, as it
    // does in `game.js`: he cannot attack until he lets go.
    this.#useAbility(f, (cmd.buttons & Button.SNIPE) !== 0);
    const windingUnarmed =
      f.third.on === 'release' &&
      f.third.windUp !== null &&
      f.third.hold.windUp === 'rooted-and-unarmed';
    if (windingUnarmed) return;
    if (cmd.buttons & Button.FIRE && f.cooldown <= 0) {
      f.cooldown = f.weapon.cooldownTicks;
      this.#apply(f, f.weapon.use());
    }
    this.#useSecondary(f, (cmd.buttons & Button.SPECIAL) !== 0);
  }

  // -------------------------------------------------------------------------
  // The third ability
  // -------------------------------------------------------------------------

  /**
   * Sends SNIPE to whichever ability this fighter's character holds.
   *
   * Exhaustive on the trigger rather than on the character: what the world has
   * to do differently is press-versus-hold, and `abilities.ts` is where the
   * five verbs live. A sixth hero is a row there and no edit here.
   */
  #useAbility(f: Fighter, held: boolean): void {
    if (f.third.on === 'press') {
      const fresh = held && !f.third.wasHeld;
      f.third.wasHeld = held;
      if (!fresh || f.third.cooldown > 0) return;
      this.#fireAbility(f, f.third.ability.use(0));
      return;
    }
    if (held) {
      if (f.third.windUp === null) {
        // A wind-up that cannot be paid for never starts, so the key does not
        // root someone for a second and then refuse at the end of it.
        if (f.third.cooldown > 0 || f.travel !== null) return;
        f.third.windUp = 0;
      } else {
        f.third.windUp = Math.min(f.third.hold.windUpTicks, f.third.windUp + 1);
      }
      return;
    }
    if (f.third.windUp === null) return;
    const heldTicks = f.third.windUp;
    f.third.windUp = null;
    this.#fireAbility(f, f.third.ability.use(heldTicks));
  }

  /**
   * Turns what an ability described into world state, and spends the cooldown
   * only if something actually happened.
   *
   * A blink with no room and a mark with nothing in reach both come back
   * having done nothing, and charging four or six seconds for that reads as
   * the button being broken rather than as the wall being solid. The
   * single-player game draws the same line in `tryWizardBlink`.
   */
  #fireAbility(f: Fighter, effects: readonly AbilityEffect[]): void {
    let acted = false;
    for (const effect of effects) {
      switch (effect.kind) {
        case 'shot':
          this.#launch(f, effect.shot);
          acted = true;
          break;
        case 'travel':
          acted = this.#beginTravel(f, effect.travel) || acted;
          break;
        case 'mark':
          acted = this.#placeMark(f, effect.mark) || acted;
          break;
      }
    }
    if (acted) f.third.cooldown = f.third.ability.cooldownTicks;
  }

  /**
   * Walks the aim line and puts the body at the last point it still fits in.
   *
   * Stepped rather than jumped-and-checked, so a travel never crosses a wall
   * and never ends inside one: it closes on cover instead of passing through
   * it, which is what keeps terrain worth standing behind. Straight out of
   * `probeAhead` in `game.js`, including its four-pixel step.
   */
  #probeAhead(f: Fighter, reach: number): { x: number; y: number; moved: number } {
    const cos = Math.cos(f.aim);
    const sin = Math.sin(f.aim);
    let best = { x: f.x, y: f.y, moved: 0 };
    for (let travelled = TRAVEL_PROBE_STEP; travelled <= reach; travelled += TRAVEL_PROBE_STEP) {
      const x = Math.min(Math.max(f.x + cos * travelled, PLAYER_RADIUS), ARENA_W - PLAYER_RADIUS);
      const y = Math.min(Math.max(f.y + sin * travelled, PLAYER_RADIUS), ARENA_H - PLAYER_RADIUS);
      if (!bodyFits(this.terrain, x, y, PLAYER_RADIUS)) break;
      best = { x, y, moved: Math.hypot(x - f.x, y - f.y) };
    }
    return best;
  }

  /**
   * Commits a body to crossing ground it did not walk. False when there is no
   * room, which is a refusal and costs nothing.
   *
   * A duration of zero arrives at once and the pulse lands where it arrived; a
   * duration above zero hands the step to `#advanceTravel` and the pulse rides
   * along, because `#resolveBurst` reads the body's position every tick.
   */
  #beginTravel(f: Fighter, spec: TravelSpec): boolean {
    const to = this.#probeAhead(f, spec.reach);
    if (to.moved < spec.minReach) return false;
    f.invulnerable = Math.max(f.invulnerable, spec.invulnerableTicks);
    f.surge = Math.max(spec.invulnerableTicks, spec.durationTicks);
    if (spec.durationTicks <= 0) {
      f.x = to.x;
      f.y = to.y;
    } else {
      f.travel = {
        left: spec.durationTicks,
        stepX: (to.x - f.x) / spec.durationTicks,
        stepY: (to.y - f.y) / spec.durationTicks,
      };
    }
    if (spec.pulse) {
      f.burst = { left: Math.max(1, spec.pulse.durationTicks), spec: spec.pulse, tickTimer: 0 };
    }
    return true;
  }

  /** One tick of a travel already committed to. Nothing re-asks the terrain. */
  #advanceTravel(f: Fighter): void {
    const travel = f.travel;
    if (!travel) return;
    f.x += travel.stepX;
    f.y += travel.stepY;
    if (--travel.left <= 0) f.travel = null;
  }

  /**
   * Marks the nearest enemy in reach. False when there is nobody to mark,
   * which costs the ranger nothing.
   *
   * Fighters only, never a crow: the mark multiplies what a body takes, and a
   * crow dies to one hit of anything, so marking one would be a full cooldown
   * spent on a number nobody can see. `markTarget` in `game.js` makes the same
   * point about crows and answers it with the boss, which does not exist here.
   */
  #placeMark(f: Fighter, spec: MarkSpec): boolean {
    let best: Fighter | null = null;
    let bestDist = spec.radius * spec.radius;
    for (const target of this.#fighters) {
      if (target.respawnIn !== null || !canDamage(f.team, target.team)) continue;
      const d = (target.x - f.x) ** 2 + (target.y - f.y) ** 2;
      if (d > bestDist) continue;
      bestDist = d;
      best = target;
    }
    if (!best) return false;
    best.marked = { left: spec.durationTicks, multiplier: spec.damageMultiplier };
    return true;
  }

  /** Sends SPECIAL to whichever secondary this fighter carries, if any. */
  #useSecondary(f: Fighter, held: boolean): void {
    if (f.secondary.kind === 'dynamite') this.#chargeThrow(f, f.secondary, held);
    else if (f.secondary.kind === 'satchel') this.#useSatchel(f, f.secondary, held);
    else if (f.secondary.kind === 'storm' || f.secondary.kind === 'whirlwind') {
      this.#useBurstSecondary(f, f.secondary, held);
    }
  }

  /**
   * Casts storm or whirlwind on a fresh press, the same "held does not mean
   * held-to-repeat" rule the satchel uses: without it, holding SPECIAL would
   * auto-recast the instant a long cooldown cleared.
   */
  #useBurstSecondary(
    f: Fighter,
    secondary: Extract<SecondaryState, { kind: 'storm' | 'whirlwind' }>,
    held: boolean,
  ): void {
    const fresh = held && !secondary.wasHeld;
    secondary.wasHeld = held;
    if (!fresh || secondary.cooldown > 0) return;
    secondary.cooldown = secondary.pouch.cooldownTicks;
    this.#apply(f, secondary.pouch.use());
  }

  /**
   * Winds a throw up while the button is held and lets it go on release.
   *
   * Held rather than tapped, because distance is the decision: a stick lobbed at
   * full wind-up travels three times as far as one flicked out, and that choice
   * is the whole weapon. A tap is still a throw, just a short one.
   */
  #chargeThrow(f: Fighter, secondary: Extract<SecondaryState, { kind: 'dynamite' }>, held: boolean): void {
    if (held) {
      if (secondary.charge === null && secondary.cooldown <= 0 && secondary.left > 0) secondary.charge = 0;
      else if (secondary.charge !== null) {
        secondary.charge = Math.min(DYNAMITE_CHARGE_TICKS, secondary.charge + 1);
      }
      return;
    }
    if (secondary.charge === null) return;
    const wound = secondary.charge / DYNAMITE_CHARGE_TICKS;
    secondary.charge = null;
    if (secondary.left <= 0) return;
    secondary.cooldown = secondary.pouch.cooldownTicks;
    secondary.left--;
    this.#apply(f, secondary.pouch.use(), 1 + wound * (DYNAMITE_CHARGE_MULTIPLIER - 1));
  }

  /**
   * Throws a satchel on a fresh click, or arms the oldest unarmed one already
   * on the field if this fighter has one out.
   *
   * No charge: one click is the whole gesture, so this only needs to know
   * whether this tick's press is new. Arming takes priority over throwing a
   * second one, so a satchel is always thrown, then armed or shot, before its
   * owner can have another out unarmed.
   */
  #useSatchel(f: Fighter, secondary: Extract<SecondaryState, { kind: 'satchel' }>, held: boolean): void {
    const fresh = held && !secondary.wasHeld;
    secondary.wasHeld = held;
    if (!fresh) return;

    const unarmed = this.#shots.find((s) => s.spec.flavour === 'satchel' && s.owner === f.id && !s.armed);
    if (unarmed) {
      unarmed.armed = true;
      unarmed.life = SATCHEL_ARM_FUSE_TICKS;
      return;
    }
    if (secondary.cooldown > 0 || secondary.left <= 0) return;
    secondary.cooldown = secondary.pouch.cooldownTicks;
    secondary.left--;
    this.#apply(f, secondary.pouch.use());
  }

  /** A weapon said what it made; this is where it becomes part of the world. */
  #apply(f: Fighter, effects: ReturnType<Weapon['use']>, speedScale = 1): void {
    for (const effect of effects) {
      if (effect.kind === 'swing') {
        f.swing = {
          left: effect.swing.durationTicks,
          spec: effect.swing,
          struckPhaseOne: false,
          struckPhaseTwo: false,
        };
        continue;
      }
      if (effect.kind === 'burst') {
        // durationTicks 0 means instant: one tick of channel, so it lands on
        // the very next #resolveBurst pass rather than needing a second,
        // immediate code path here.
        f.burst = {
          left: Math.max(1, effect.burst.durationTicks),
          spec: effect.burst,
          tickTimer: 0,
        };
        continue;
      }
      this.#launch(f, effect.shot, speedScale);
    }
  }

  /**
   * One shot, made and aimed. The single path from a `ShotSpec` to something
   * in the air, so a weapon and an ability cannot disagree about where a
   * muzzle is or what a shot is worth.
   */
  #launch(f: Fighter, spec: ShotSpec, speedScale = 1): void {
    // Relative to the aim, so a burst weapon can fan several shots from one
    // use without the weapon itself knowing the absolute angle.
    const angle = f.aim + (spec.angleOffset ?? DEFAULT_ANGLE_OFFSET);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // Clear of the thrower, so nothing is hit before it has left the hand.
    // Unless that puts it inside a wall: someone with their back to rock
    // would otherwise fire shot after shot that died on the tick it was made,
    // with nothing on screen to say why.
    const reach = PLAYER_RADIUS + spec.radius + MUZZLE_GAP;
    const muzzleX = f.x + cos * reach;
    const muzzleY = f.y + sin * reach;
    const clear = !this.terrain.blocksShot(muzzleX, muzzleY);
    this.#shots.push({
      id: this.#nextShotId++,
      owner: f.id,
      team: f.team,
      spec,
      x: clear ? muzzleX : f.x,
      y: clear ? muzzleY : f.y,
      vx: cos * spec.speed * speedScale,
      vy: sin * spec.speed * speedScale,
      life: spec.lifeTicks,
      fiery: f.fireTicks > 0,
      damage: this.#damageOf(f, spec.damage),
      pierceLeft: spec.pierce ?? DEFAULT_PIERCE,
      struck: new Set(),
      armed: false,
    });
  }

  /**
   * What a hit is worth, with fire counted in.
   *
   * Rounded, because health is whole numbers: half again of three is four and a
   * half, and a player cannot be left on half a hit point.
   */
  #damageOf(f: Fighter, base: number): number {
    return f.fireTicks > 0 ? Math.round(base * FIRE_DAMAGE_MULTIPLIER) : base;
  }

  // -------------------------------------------------------------------------
  // Melee
  // -------------------------------------------------------------------------

  /**
   * The spear, sampled where its tip and its midpoint are this tick.
   *
   * Two probe circles along the aim ray rather than a swept arc, which is what
   * the legacy game does and what makes the reach feel like a thrust rather
   * than a sweep. Each half of the swing may land once, so a full swing is two
   * strikes and holding the button is not a blender.
   */
  #resolveSwing(f: Fighter, kills: Kill[]): void {
    const swing = f.swing;
    if (!swing) return;
    const progress = 1 - swing.left / swing.spec.durationTicks;
    const phaseTwo = progress >= SWING_SECOND_PHASE_SHARE;
    if (phaseTwo ? swing.struckPhaseTwo : swing.struckPhaseOne) return;

    const reach = swing.spec.reach + Math.sin(Math.min(progress, 1) * Math.PI) * swing.spec.thrust;
    const cos = Math.cos(f.aim);
    const sin = Math.sin(f.aim);
    const probes = [
      { x: f.x + cos * reach, y: f.y + sin * reach },
      { x: f.x + cos * reach * SWING_SECOND_PROBE_SHARE, y: f.y + sin * reach * SWING_SECOND_PROBE_SHARE },
    ];

    for (const probe of probes) {
      if (this.#strikeAt(f, probe, swing.spec, kills)) {
        if (phaseTwo) swing.struckPhaseTwo = true;
        else swing.struckPhaseOne = true;
        return;
      }
    }
  }

  /** One probe circle against everything it could be touching. */
  #strikeAt(f: Fighter, probe: { x: number; y: number }, spec: SwingSpec, kills: Kill[]): boolean {
    for (const target of this.#fighters) {
      if (target.respawnIn !== null || !canDamage(f.team, target.team)) continue;
      if (!withinRadius(probe.x, probe.y, target.x, target.y, spec.radius + PLAYER_RADIUS)) continue;
      if (this.#wound(target, this.#damageOf(f, spec.damage))) {
        kills.push({ victim: target.id, killer: f.id, killerTeam: f.team });
      }
      return true;
    }
    return this.#killCrowNear(probe.x, probe.y, spec.radius);
  }

  /**
   * A channelled or instant burst, ticking down and landing on its own
   * schedule. An instant burst (`left` starts at 1) lands once, on this very
   * call — the same tick it was cast, since #apply runs earlier in the same
   * step() pass — and is gone. A channelled one lands every
   * `tickIntervalTicks` until `left` runs out.
   */
  #resolveBurst(f: Fighter, kills: Kill[]): void {
    const burst = f.burst;
    if (!burst) return;
    if (burst.tickTimer <= 0) {
      // A client clears its own ground wherever one of these appears, so only
      // a burst that breaks ground may send one. The blink's pulse breaks none,
      // and marking it left a client without trees the server still had.
      if (burst.spec.destroysTerrain) {
        this.#blasts.push({ id: this.#nextBlastId++, x: f.x, y: f.y, radius: burst.spec.radius, left: BLAST_TICKS });
      }
      this.#blastAt(f.x, f.y, burst.spec.radius, this.#damageOf(f, burst.spec.damage), f.team, f.id, kills, burst.spec.destroysTerrain);
      burst.tickTimer = Math.max(1, burst.spec.tickIntervalTicks);
    } else {
      burst.tickTimer--;
    }
    if (--burst.left <= 0) f.burst = null;
  }

  // -------------------------------------------------------------------------
  // Projectiles
  // -------------------------------------------------------------------------

  #advanceShots(dt: number, kills: Kill[]): void {
    // Checked before anything else moves this tick, so an explosive struck by
    // its owner's own shot goes off here and never also runs its fuse or
    // flight for the tick it was hit.
    this.#detonateOwnExplosives(kills);

    const surviving: Shot[] = [];
    for (const shot of this.#shots) {
      this.#steer(shot, dt);
      if (!this.#carry(shot, dt)) continue;      // sank, and left nothing behind
      shot.life--;

      if (shot.life <= 0) {
        // A fuse running out is the point of dynamite, and of an armed
        // satchel, not the end of it. An unarmed satchel that outlasts its
        // idle timer has simply gone unused, and just disappears.
        if (shot.spec.flavour === 'dynamite' || (shot.spec.flavour === 'satchel' && shot.armed)) {
          this.#explode(shot, kills);
        }
        continue;
      }
      // Both dynamite and a satchel bounce to a rest the same way; only what
      // happens once they get there differs. Dynamite goes off where it
      // stopped, a fuse running down is the point of it. A satchel does not,
      // it is meant to be found sitting there, armed or not, but
      // DYNAMITE_DRAG alone only ever approaches zero, so without this it
      // would keep visibly creeping for seconds after the throw.
      if (
        shot.spec.onTerrain === 'bounce' &&
        Math.hypot(shot.vx, shot.vy) < DYNAMITE_REST_SPEED
      ) {
        if (shot.spec.explodesAtRest) {
          this.#explode(shot, kills);
          continue;
        }
        shot.vx = 0;
        shot.vy = 0;
      }
      if (shot.spec.onTerrain === 'stop' && this.terrain.blocksShot(shot.x, shot.y)) {
        // A fiery hit chars whatever tree or hut stopped it — the fire
        // powerup's other half, alongside the damage #damageOf already
        // applies. Only pushed when something actually burned, so a fiery
        // shot stopped by rock does not spam an empty marker.
        if (shot.fiery && this.terrain.burnTile(shot.x, shot.y)) {
          this.#burns.push({ id: this.#nextBurnId++, x: shot.x, y: shot.y, left: BLAST_TICKS });
        }
        continue;
      }
      if (this.#hitSomething(shot, kills)) continue;
      surviving.push(shot);
    }
    this.#shots = surviving;
  }

  /**
   * A shot landing on its own owner's explosive sets it off then and there.
   *
   * Two pairs and one walk. The ranger's bolt on her own satchel is how she
   * detonates on demand rather than waiting out the arm countdown; the
   * sapper's shock round on his own charge is the whole reason that ability
   * exists, and it goes off wider for having been threaded. Written twice,
   * the second would be the first with two words changed.
   */
  #detonateOwnExplosives(kills: Kill[]): void {
    const spent = new Set<number>();
    for (const shot of this.#shots) {
      const pairing = OWN_DETONATOR[shot.spec.flavour];
      if (!pairing) continue;
      const charge = this.#shots.find(
        (s) =>
          s.spec.flavour === pairing.sets &&
          !spent.has(s.id) &&
          s.owner === shot.owner &&
          withinRadius(shot.x, shot.y, s.x, s.y, SATCHEL_TRIGGER_RADIUS),
      );
      if (!charge) continue;
      spent.add(charge.id);
      spent.add(shot.id);
      this.#explode(charge, kills, pairing.radiusScale);
    }
    if (spent.size > 0) this.#shots = this.#shots.filter((s) => !spent.has(s.id));
  }

  /**
   * Moves a shot one step, obeying whatever terrain does to it.
   *
   * Returns false when it is gone: only water does that, and only to something
   * thrown. `'bounce'` keeps its position and reverses the axis it was blocked
   * on, per axis, so a stick fired into a corner comes back out of it rather
   * than sticking, the same for dynamite and a satchel alike. Whether it goes
   * off once that bounce decays to a stop is `explodesAtRest`'s question, not
   * this method's.
   */
  #carry(shot: Shot, dt: number): boolean {
    if (shot.spec.onTerrain === 'stop') {
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      return true;
    }
    // Drag first, so a thrown thing loses speed whether or not it hits
    // anything and comes to rest rather than crossing the map for a second
    // and a half.
    shot.vx *= DYNAMITE_DRAG;
    shot.vy *= DYNAMITE_DRAG;

    const nx = shot.x + shot.vx * dt;
    if (shot.spec.drownsInWater && this.terrain.drowns(nx, shot.y)) return false;
    if (this.terrain.blocksShot(nx, shot.y)) shot.vx = -shot.vx * DYNAMITE_BOUNCE;
    else shot.x = nx;

    const ny = shot.y + shot.vy * dt;
    if (shot.spec.drownsInWater && this.terrain.drowns(shot.x, ny)) return false;
    if (this.terrain.blocksShot(shot.x, ny)) shot.vy = -shot.vy * DYNAMITE_BOUNCE;
    else shot.y = ny;
    return true;
  }

  /** Homing, for the weapons that have it. Turns towards the nearest enemy. */
  #steer(shot: Shot, dt: number): void {
    if (shot.spec.homingRate <= 0) return;
    const target = this.#nearestEnemy(shot);
    if (!target) return;
    const want = Math.atan2(target.y - shot.y, target.x - shot.x);
    const have = Math.atan2(shot.vy, shot.vx);
    let delta = ((want - have + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const most = shot.spec.homingRate * dt;
    delta = Math.min(most, Math.max(-most, delta));
    const angle = have + delta;
    shot.vx = Math.cos(angle) * shot.spec.speed;
    shot.vy = Math.sin(angle) * shot.spec.speed;
  }

  #nearestEnemy(shot: Shot): Fighter | null {
    let best: Fighter | null = null;
    let bestDist = Infinity;
    for (const f of this.#fighters) {
      if (f.respawnIn !== null || !canDamage(shot.team, f.team)) continue;
      const d = (f.x - shot.x) ** 2 + (f.y - shot.y) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = f;
      }
    }
    return best;
  }

  /**
   * True when the shot is spent, whether on a body, a bird, or a blast.
   *
   * A satchel never resolves this way: sitting near a fighter or a crow is
   * not a hit for it, only its own owner's bolt or its own fuse is.
   */
  #hitSomething(shot: Shot, kills: Kill[]): boolean {
    if (shot.spec.flavour === 'satchel') return false;
    for (const target of this.#fighters) {
      if (target.respawnIn !== null || !canDamage(shot.team, target.team)) continue;
      if (shot.struck.has(target.id)) continue;
      const rise = bodyRise(this.terrain, target.x, target.y);
      if (!touchesBody(shot.x, shot.y, target.x, target.y, rise, shot.spec.radius)) continue;
      if (shot.spec.flavour === 'dynamite') {
        this.#explode(shot, kills);
        return true;
      }
      if (this.#wound(target, shot.damage)) {
        kills.push({ victim: target.id, killer: shot.owner, killerTeam: shot.team });
      }
      shot.struck.add(target.id);
      // A drawn shot carries on through. Everything else has one body in it,
      // so this is the ordinary path as well as the pierced one.
      return --shot.pierceLeft <= 0;
    }
    return this.#killCrowNear(shot.x, shot.y, CROW_HIT_RADIUS);
  }

  /**
   * A stick of dynamite going off.
   *
   * Friendly fire stays off, which also means it never catches the thrower.
   * That is generous, and the alternative is a weapon nobody dares use in a
   * corridor.
   */
  #explode(shot: Shot, kills: Kill[], radiusScale = 1): void {
    // Recorded before anything is resolved, so a blast that hits nothing is
    // still seen. A weapon you cannot see go off is a weapon nobody trusts.
    // In whole pixels, because that is what the wire carries: a client that
    // clears a fraction less ground than this draws a tree that is gone.
    const radius = Math.round(DYNAMITE_BLAST_RADIUS * radiusScale);
    this.#blasts.push({ id: this.#nextBlastId++, x: shot.x, y: shot.y, radius, left: BLAST_TICKS });
    this.#blastAt(
      shot.x,
      shot.y,
      radius,
      shot.damage,
      shot.team,
      shot.owner,
      kills,
      CHARGE_DESTROYS_TERRAIN,
    );
  }

  /**
   * Damages everyone an area effect reaches, and clears terrain in it if
   * asked. Shared by dynamite/satchel's #explode and the wizard/knight
   * specials' #resolveBurst, so "what an AoE hit does" has one answer rather
   * than two copies that could quietly drift apart.
   */
  #blastAt(
    x: number,
    y: number,
    radius: number,
    damage: number,
    ownerTeam: PlayerTeam,
    ownerId: PlayerId,
    kills: Kill[],
    destroysTerrain: boolean,
  ): void {
    for (const target of this.#fighters) {
      if (target.respawnIn !== null || !canDamage(ownerTeam, target.team)) continue;
      if (!withinRadius(x, y, target.x, target.y, radius)) continue;
      if (this.#wound(target, damage)) {
        kills.push({ victim: target.id, killer: ownerId, killerTeam: ownerTeam });
      }
    }
    this.#crows = this.#crows.filter((c) => {
      if (!withinRadius(x, y, c.x, c.y, radius)) return true;
      this.#dropFrom(c);
      return false;
    });
    // From the whole pixel, because that is the place a client is told.
    if (destroysTerrain) this.terrain.destroyArea(Math.round(x), Math.round(y), radius);
  }

  // -------------------------------------------------------------------------
  // Damage
  // -------------------------------------------------------------------------

  /**
   * Applies damage, and reports whether it was fatal.
   *
   * The order matters and is the legacy order: immunity first, then the shield,
   * then health. A shield spent during immunity would be free to strip, and
   * health lost during immunity would make the shield pointless.
   */
  #wound(target: Fighter, amount: number): boolean {
    if (target.invulnerable > 0) return false;
    target.invulnerable = IFRAME_TICKS;
    if (target.shielded) {
      target.shielded = false;
      return false;
    }
    // The mark lands here and nowhere else. Every source of damage in the
    // world reaches health through this one subtraction, so a marked body
    // takes more from a bolt, a blast, a spear and a dash alike -- and from
    // anyone, not only from the ranger who marked them. Applied after the
    // shield for the same reason the shield comes after immunity: a
    // multiplier that could strip a shield faster would be multiplying
    // something that is not health.
    target.hp -= target.marked ? amount * target.marked.multiplier : amount;
    if (target.hp > 0) return false;
    target.hp = 0;
    target.respawnIn = RESPAWN_TICKS;
    target.swing = null;
    // Nothing about the third ability survives the body that was using it. A
    // dash still running would carry a corpse; a wind-up still held would come
    // back three seconds later at a spawn point, loosed at whatever is
    // standing there; a mark still riding the body would follow it home. All
    // cleared HERE rather than at the respawn, because a body is down for
    // three seconds before it returns and all three are wrong for every one
    // of them.
    target.travel = null;
    target.surge = 0;
    target.marked = null;
    if (target.third.on === 'release') target.third.windUp = null;
    return true;
  }

  // -------------------------------------------------------------------------
  // Crows and what they leave
  // -------------------------------------------------------------------------

  #advanceCrows(dt: number): void {
    if (--this.#crowTimer <= 0) {
      this.#crowTimer = CROW_INTERVAL_TICKS;
      if (this.#crows.length < MAX_CROWS) {
        this.#crows.push(spawnCrow(this.#nextCrowId++, this.#rng));
      }
    }
    const seconds = this.#tick / (1 / dt);
    this.#crows = this.#crows.filter((c) => advanceCrow(c, dt, seconds));
  }

  /** Kills the first crow within reach of a point. True if one died. */
  #killCrowNear(x: number, y: number, radius: number): boolean {
    const i = this.#crows.findIndex((c) => withinRadius(x, y, c.x, c.y, radius));
    if (i < 0) return false;
    this.#dropFrom(this.#crows[i]!);
    this.#crows.splice(i, 1);
    return true;
  }

  /**
   * A dead crow always leaves something.
   *
   * The single-player game drops on a quarter of kills with a pity timer, which
   * is right when crows arrive every few seconds. Here one turns up every
   * fifteen, so a bird that dropped nothing would be a waste of the only
   * interesting thing to happen that minute.
   */
  #dropFrom(crow: Crow): void {
    const kind = DROPPED_KINDS[Math.floor(this.#rng() * DROPPED_KINDS.length)] ?? 'shield';
    this.#pickups.push({ id: this.#nextPickupId++, x: crow.x, y: crow.y, kind });
  }

  #collectPickups(): void {
    this.#pickups = this.#pickups.filter((p) => {
      const taker = this.#fighters.find(
        (f) => f.respawnIn === null && withinRadius(p.x, p.y, f.x, f.y, PICKUP_RADIUS),
      );
      if (!taker) return true;
      applyPickup(p.kind, taker);
      return false;
    });
  }

  /** The mode this world is playing, which decides who may carry dynamite. */
  get mode(): GameMode {
    return this.#mode;
  }
}

/**
 * Which shot sets off which of its owner's own explosives, and how much wider
 * than usual that blast is.
 *
 * Data rather than two nearly identical loops: the pairing is the only thing
 * that differs between the ranger detonating her satchel and the sapper
 * threading his charge. `Partial`, because most shots set nothing off.
 */
export const OWN_DETONATOR: Partial<Record<ShotFlavour, { readonly sets: ShotFlavour; readonly radiusScale: number }>> = {
  arrow: { sets: 'satchel', radiusScale: 1 },
  shock: { sets: 'dynamite', radiusScale: SAPPER_COMBO_RADIUS_MULT },
};

/** Wire codes for each projectile look. One entry per flavour, no branch. */
const FLAVOUR_CODES: Record<ShotFlavour, ShotFlavourCode> = {
  arrow: ShotFlavourCode.ARROW,
  bolt: ShotFlavourCode.BOLT,
  dynamite: ShotFlavourCode.DYNAMITE,
  satchel: ShotFlavourCode.SATCHEL,
  shock: ShotFlavourCode.SHOCK,
};
