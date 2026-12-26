/**
 * Gameplay events the sim emits and the render/audio layer consumes. This is
 * the seam that lets the server run the sim with no particles and no audio: it
 * ignores these events, or forwards the network-relevant ones in snapshots,
 * while a client turns them into bursts and sounds locally.
 *
 * Each variant states a gameplay fact, not a visual. It carries what the
 * cosmetic layer needs to place the effect, never particle counts or colors:
 * those belong to the handler, which is render-side.
 */

import type { MapKind } from './arena-map';
import type { SoldierKind } from './soldiers';

/** What landed a hit on the boss. The handler picks the sound and shake. */
export type HitSource =
  | 'arrow'
  | 'javelin'
  | 'pitchfork'
  // The wizard's out-of-Focus fallback. It hits a boss for exactly what the
  // pitchfork does, but it is its own source rather than a re-used one so the
  // feedback matches the weapon: straw whooshes, iron clangs.
  | 'broom'
  | 'spear'
  | 'whirlwind'
  | 'storm'
  | 'dynamite'
  | 'satchel'
  // Anything on the hero's side of a siege: a guard's blade or arrow, a bolt.
  | 'guard';

/** Which attack a player started. */
export type WeaponKind =
  | 'arrow'
  | 'net'
  | 'bolt'
  | 'crossbow'
  | 'pitchfork'
  | 'broom'
  | 'spear'
  | 'javelin'
  | 'charge'
  // The sapper's two. Both predate this union's last edit and were emitted
  // without being listed, which type-checked only because game.js was not
  // checked: WEAPON_FX carries a row for each, so the sound played anyway.
  | 'barrage'
  | 'sapperShot';

export type PickupKind = 'ricochet' | 'fire' | 'shield';

/** The maze's two keys, in the order the level hands them out. */
export type MazeKeyKind = 'silver' | 'golden';

export type GameEvent =
  // Combat results
  | { type: 'CROW_KILLED'; x: number; y: number; white: boolean; earned: number }
  | { type: 'SKELETON_KILLED'; x: number; y: number; kind: 'normal' | 'fire' | 'ice' }
  // Its own event rather than a widened SKELETON_KILLED: the two share a
  // shape but not a meaning, and that event's `kind` is read to pick undead
  // colours a soldier has no version of.
  | { type: 'SOLDIER_KILLED'; x: number; y: number; kind: SoldierKind }
  // Not ICE_BOLT_FIRED reused. That one happens to play a generic sound
  // today, but it states that an ice bolt was fired, and a soldier's arrow is
  // not one; an event that lies is worse than an event that duplicates.
  | { type: 'SOLDIER_SHOT'; x: number; y: number }
  | { type: 'FIRE_SKELETON_BLAST'; x: number; y: number }
  | { type: 'ICE_BOLT_FIRED'; x: number; y: number }
  | { type: 'PLAYER_FROZEN'; x: number; y: number }
  | { type: 'MELEE_HIT'; x: number; y: number; kind: 'pitchfork' | 'broom' | 'spear'; fire: boolean }
  | { type: 'BOSS_HIT'; source: HitSource }
  | { type: 'ARROW_MISS' }
  | { type: 'JAVELIN_BOUNCE'; x: number; y: number }
  // `big` is the sapper's shift-detonated combo, which reaches a wider radius
  // than a normal blast and whose burst is scaled to match.
  //
  // `radius` is the radius the blast actually damaged at, and it is carried
  // rather than derived because there is no rule that recovers it. A listener
  // reconstructing size from `big` alone paints the hostile bomber's 55 px
  // blast at the dynamite's 90, which is 64% too wide — and that emit is not
  // the sapper's, so no flag on it could ever have said so.
  // `ult` marks a blast an ULTIMATE produced. `big` cannot stand in for it:
  // the sapper's shock-combo widens an ordinary charge and is big without
  // being an ultimate, and the extra beats belong only to the once-a-minute one.
  | { type: 'EXPLOSION'; x: number; y: number; onWater: boolean; big: boolean; radius: number; ult?: boolean }
  | { type: 'SPLASH'; x: number; y: number }
  // Player actions
  | { type: 'WEAPON_FIRED'; kind: WeaponKind }
  // `reason` is optional and is shown to the player verbatim when present.
  // Every ultimate refusal that is not simply 'it is already running' carries
  // one -- see BLOCKED in game.js, which is the one home for the strings.
  | { type: 'ACTION_BLOCKED'; reason?: string }
  | { type: 'WHIRLWIND_START'; x: number; y: number }
  | { type: 'WHIRLWIND_TICK'; x: number; y: number }
  | { type: 'WHIRLWIND_END'; x: number; y: number }
  | { type: 'KNIGHT_CHARGE'; x: number; y: number; power: number }
  // The dash met something it could not push through and ended early.
  | { type: 'KNIGHT_CHARGE_STOPPED'; x: number; y: number }
  // The escape hatch fired: the player had nowhere to move and was lifted out.
  | { type: 'PLAYER_UNSTUCK'; x: number; y: number; toX: number; toY: number }
  // `radius` is the radius the arrival pulse actually damaged at, carried so
  // the ring drawn for it cannot claim a different one. It used to be read
  // straight off CONFIG at the draw site, which is the same number by
  // coincidence rather than by construction.
  /** MINEFIELD armed a barrage bomb where it landed. */
  | { type: 'SAPPER_MINE_ARMED'; x: number; y: number }
  | { type: 'WIZARD_BLINK'; x: number; y: number; toX: number; toY: number; radius: number }
  | { type: 'KNIGHT_WHIRL_SWING'; x: number; y: number; radius: number }
  | { type: 'ARCHER_POWER_SHOT'; x: number; y: number; power: number }
  /**
   * The archer has stood still long enough to be fully braced.
   *
   * Emitted once on the crossing, not every frame it holds: it is the moment
   * the trade pays off, and a cue that repeated would be a hum rather than a
   * confirmation.
   */
  // Carries the stack count *after* the change, and fires on the way down as
  // well as up: a knight who whiffs and empties needs to hear that as much as
  // he needs to hear a stack land, and zero is the more expensive of the two.
  | { type: 'KNIGHT_BLOODLUST'; stacks: number; x: number; y: number }
  // Fires once, on the frame Momentum reaches full. The archer's ARCHER_BRACED
  // is the same event for the opposite condition, and both exist for the same
  // reason: the useful moment is the threshold, not the meter.
  | { type: 'RANGER_MOMENTUM'; x: number; y: number }
  // The other edge. Losing the cap is the moment HARPOON stops being
  // pressable, so it is worth as much of a tell as gaining it.
  | { type: 'RANGER_MOMENTUM_LOST'; x: number; y: number }
  // He spent a full meter to name one body. Bosses only, in practice.
  | { type: 'RANGER_MARK'; x: number; y: number }
  // A weapon has gone quiet on purpose. Fires once per magazine, so the
  // silence that follows has a cause the ear can attach to.
  | { type: 'WEAPON_RELOADING'; kind: string; secs: number; x: number; y: number }
  | { type: 'ARCHER_BRACED'; x: number; y: number }
  /**
   * A power arrow has gone through a body. `left` is how many more it can pass
   * through, so the effect can get quieter as the shot spends itself.
   *
   * Per body rather than once per shot: piercing three enemies and killing one
   * looked identical before, which is most of why the power shot read as a bar
   * filling rather than as a shot landing.
   */
  | { type: 'ARCHER_POWER_HIT'; x: number; y: number; left: number }
  /**
   * The ultimate has finished charging. Fires once, on the frame the timer
   * reaches zero, for the same reason ARCHER_BRACED and RANGER_MOMENTUM do:
   * the useful moment is the threshold, not the countdown. `hero` is who it
   * became ready for, since every hero's is a different thing.
   */
  | { type: 'ULTIMATE_READY'; hero: string; x: number; y: number }
  /** The knight's crack, at the moment it opens. `angle` is where it runs,
   *  fixed at the press: the shot cannot be steered once it is away. */
  | { type: 'KNIGHT_EARTHSHATTER'; x: number; y: number; angle: number }
  /** The sapper's line going down. `count` is how many charges were actually
   *  laid, which is fewer than the full line when it was aimed at a border. */
  | { type: 'SAPPER_CARPET'; x: number; y: number; angle: number; count: number }
  /** The wizard's singularity, at the moment it is placed. */
  | { type: 'WIZARD_VORTEX'; x: number; y: number }
  /** And at the moment it goes off. `radius` is the reach the damage really
   *  used, the same contract EXPLOSION carries, so the ring cannot claim
   *  more than was hit. */
  | { type: 'WIZARD_VORTEX_COLLAPSE'; x: number; y: number; radius: number }
  /** The ranger, arriving where his harpoon landed. `moved` is how far he
   *  was actually reeled, which is short of the line's length when a wall
   *  stopped him. */
  | { type: 'RANGER_HARPOON_PULL'; x: number; y: number; moved: number }
  /** The archer's circle marked, before anything falls into it. */
  | { type: 'ARCHER_RAIN'; x: number; y: number; radius: number }
  /** One arrow of that volley landing. Fourteen of these, one at a time. */
  | { type: 'ARCHER_RAIN_HIT'; x: number; y: number }
  /** The wizard plants his feet, and stops being able to move. */
  | { type: 'WIZARD_BEAM'; x: number; y: number }
  /** And gets them back. */
  | { type: 'WIZARD_BEAM_END'; x: number; y: number }
  /** The knight leaving the ground. `toX`/`toY` is where he will come down,
   *  which is decided at the press and not steered. */
  | { type: 'KNIGHT_LEAP'; x: number; y: number; toX: number; toY: number }
  /** And landing. `radius` is the reach the impact really used. */
  | { type: 'KNIGHT_LEAP_LAND'; x: number; y: number; radius: number }
  /** The ranger's burst starting. Each volley inside it emits WEAPON_FIRED of
   *  its own, so this is the commitment rather than the shooting. */
  | { type: 'RANGER_FULL_AUTO'; x: number; y: number }
  | { type: 'RANGER_FULL_AUTO_END'; x: number; y: number }
  /** The sapper's one big charge, at the moment it is placed. Its blast is an
   *  ordinary EXPLOSION, three times the usual radius. */
  | { type: 'SAPPER_BIG_ONE'; x: number; y: number }
  /** An ultimate was spent. One event for all five: what each one does is
   *  its own business, but the commitment reads the same every time. */
  | { type: 'ULTIMATE_FIRED'; hero: string; x: number; y: number }
  | { type: 'RANGER_NET_OPEN'; x: number; y: number; radius: number; caught: number }
  | { type: 'STORM_CAST'; x: number; y: number }
  | { type: 'SATCHEL_ARMED'; x: number; y: number }
  // Player state
  | { type: 'PLAYER_HIT' }
  | { type: 'SHIELD_BLOCKED'; x: number; y: number }
  /** LAST STAND caught a killing hit: the hero is at 1 health. */
  | { type: 'LAST_STAND'; x: number; y: number }
  | { type: 'PICKUP_TAKEN'; x: number; y: number; kind: PickupKind }
  | { type: 'GAME_OVER' }
  // Crows and boss
  | { type: 'CROWS_AGGRO' }
  | { type: 'BOSS_CONTACT' }
  | { type: 'BOSS_BATS'; x: number; y: number }
  | { type: 'BOSS_VOLLEY'; x: number; y: number }
  | { type: 'BOSS_CHARGE' }
  | { type: 'BOSS_SCREECH' }
  | { type: 'BOSS_DEATH_START' }
  | { type: 'BOSS_DEATH_BURST'; x: number; y: number; phase: 'a' | 'b' | 'c' }
  | { type: 'BOSS_ENTRANCE_FLASH' }
  | { type: 'BOSS_ENTRANCE_FIRE'; x: number; y: number }
  | { type: 'BOSS_SHIELD_BLOCKED'; x: number; y: number; source: HitSource }
  | { type: 'BOSS_BURNING'; x: number; y: number }
  // The maze's warden. He has no HP, so none of these are damage events: they
  // are the three beats of a charge, sighting you, committing, and hitting a
  // wall hard enough to open it.
  | { type: 'MINOTAUR_ROAR'; x: number; y: number }
  | { type: 'MINOTAUR_CHARGE'; x: number; y: number }
  | { type: 'MINOTAUR_SMASH'; x: number; y: number }
  // Rat venom. POISONED is the bite landing, TICK is one second of it working.
  // Two events rather than one with a flag: they sound and look different, and
  // the render layer should not have to branch to find that out.
  | { type: 'PLAYER_POISONED'; x: number; y: number }
  | { type: 'PLAYER_POISON_TICK'; x: number; y: number }
  // The maze's objective chain. A rat gives up the silver key, the chest gives
  // up the golden one, the door is the way out. KEY_TAKEN is separate from
  // PICKUP_TAKEN because a key restores no ammo and grants no power: the two
  // are the same gesture and different facts.
  | { type: 'KEY_DROPPED'; x: number; y: number; kind: MazeKeyKind }
  | { type: 'KEY_TAKEN'; x: number; y: number; kind: MazeKeyKind }
  | { type: 'CHEST_OPENED'; x: number; y: number }
  | { type: 'DOOR_OPENED'; x: number; y: number }
  // Striking a torch in the dark. The only thing in the maze that gives sight
  // back, so it is the one beat that is relief rather than threat.
  | { type: 'TORCH_LIT'; x: number; y: number }
  // The bastion. A siege is the only mode with anyone on the player's side, so
  // these are the first events about a friendly body rather than a hostile one.
  // GUARD_SWING and GUARD_SHOT are separate for the same reason MELEE_HIT and
  // ICE_BOLT_FIRED are: one is a blade at arm's length, the other is an arrow
  // leaving, and the render layer should not have to read a flag to find out.
  | { type: 'GUARD_SWING'; x: number; y: number }
  | { type: 'GUARD_SHOT'; x: number; y: number }
  | { type: 'GUARD_DOWN'; x: number; y: number }
  | { type: 'TOWER_SHOT'; x: number; y: number }
  | { type: 'TOWER_FELL'; x: number; y: number }
  // Carries the wave that was just survived, not the one about to start: the
  // banner reads "wave 3 held", and the run has already advanced past it.
  | { type: 'SIEGE_WAVE_CLEARED'; wave: number }
  // World
  // Emitted before the tile grid is replaced, so a render layer can swap theme
  // and let the reset repaint once rather than twice.
  | { type: 'MAP_GENERATED'; kind: MapKind };

export type GameEventType = GameEvent['type'];
export type EventHandler = (e: GameEvent) => void;

/** Synchronous fan-out. emit dispatches to every handler in registration order. */
export class EventBus {
  private handlers: EventHandler[] = [];

  /** Subscribe. Returns an unsubscribe function. */
  on(fn: EventHandler): () => void {
    this.handlers.push(fn);
    return () => {
      const i = this.handlers.indexOf(fn);
      if (i >= 0) this.handlers.splice(i, 1);
    };
  }

  emit(e: GameEvent): void {
    for (const fn of this.handlers) fn(e);
  }

  clear(): void {
    this.handlers.length = 0;
  }
}
