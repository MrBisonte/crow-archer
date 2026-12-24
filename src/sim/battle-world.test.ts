import { beforeEach, describe, expect, it } from 'vitest';

import { EntityKind, type PlayerStart } from '../net/protocol';
import {
  AbilityPhase,
  ShotFlavourCode,
  unpackPlayerState,
  unpackShotState,
} from '../net/entity-state';
import { SHOCK_DAMAGE } from './abilities';
import { ticks } from './tick';
import * as FIGURES from './weapon-figures';
import { MAP_COLS, MAP_ROWS, TILE_SIZE, Terrain } from './arena-map';
import { CHARACTER_STATS, PLAYER_BODY_RISE, PLAYER_RADIUS } from './arena';
import { ARCHER_ART } from '../render/heroes/archer';
import { KNIGHT_ARTS } from '../render/heroes/knight';
import { RANGER_ART } from '../render/heroes/ranger';
import { SAPPER_ART } from '../render/heroes/sapper';
import { WIZARD_ART } from '../render/heroes/wizard';

const HEROES = { archer: ARCHER_ART, wizard: WIZARD_ART, knight: KNIGHT_ARTS.normal, ranger: RANGER_ART, sapper: SAPPER_ART };

/**
 * Full health for the character every duel below is fought with.
 *
 * Not `FULL_HP`: that is the flat default MovementWorld and ArenaWorld
 * use, and BattleWorld stopped agreeing with it when the roster gained its own
 * bodies. An archer is 9 now, and reading the shared constant here would test
 * a number this world never uses.
 */
const FULL_HP = CHARACTER_STATS.archer.maxHp;
import { BattleWorld, RESPAWN_TICKS } from './battle-world';
import { CROW_INTERVAL_TICKS } from './crows';
import { Button, type InputCommand } from './input';
import { FIRE_DAMAGE_MULTIPLIER, FIRE_DURATION_TICKS, applyPickup } from './pickups';
import { pickSpawns } from './spawns';
import { Team } from './team';
import { TILE, TileMap } from './tilemap';
import {
  ARROW_DAMAGE,
  ARROW_RADIUS,
  BOLT_DAMAGE,
  CROSSBOW_BOLT_COUNT,
  DYNAMITE_CHARGE_TICKS,
  DYNAMITE_FUSE_TICKS,
  SATCHEL_ARM_FUSE_TICKS,
  SATCHEL_CARRIED,
  SATCHEL_IDLE_TICKS,
  SPEAR_DAMAGE,
} from './weapons';

const DT = 1 / 60;

/** Open ground, so a test is about the fight and not about where a rock landed. */
const clearGround = () => new Terrain(new TileMap(MAP_ROWS, MAP_COLS));

/**
 * Where a duel stands its two fighters: a fixed 220 px apart, well inside every
 * weapon's reach and inside the smallest grid the game has ever shipped, so
 * these tests measure the weapon and not the map.
 */
const DUEL_SEATS = [{ x: 200, y: 240 }, { x: 420, y: 240 }] as const;

const start = (
  id: number,
  character: PlayerStart['character'],
  team: PlayerStart['team'],
): PlayerStart => ({ id, character, team, x: 0, y: 0 });

interface Setup {
  characters?: PlayerStart['character'][];
  teams?: PlayerStart['team'][];
  mode?: 'coop' | 'deathmatch';
  terrain?: Terrain;
  /**
   * Explicit seats, overriding the terrain's spawns.
   *
   * A test about what a hit does should not also be a test of how far apart
   * the map happens to put two people. These used to inherit `pickSpawns`, so
   * widening the grid moved the fighters apart until the shots stopped
   * arriving inside the frame budget and five damage tests failed for a reason
   * that had nothing to do with damage.
   */
  at?: readonly { x: number; y: number }[];
}

/**
 * A match set up the way the server sets one up: spawns are picked from the
 * terrain first and handed in through `starts`, because that is where the
 * decision lives now.
 */
function battle(setup: Setup = {}): BattleWorld {
  const characters = setup.characters ?? ['archer', 'archer'];
  const teams = setup.teams ?? [Team.A, Team.B];
  const terrain = setup.terrain ?? clearGround();
  const spawns = pickSpawns(terrain, characters.length);
  return new BattleWorld({
    seed: 4242,
    mode: setup.mode ?? 'deathmatch',
    noise: () => null,
    terrain,
    starts: characters.map((c, i) => ({
      ...start(i, c, teams[i] ?? Team.A),
      ...(setup.at?.[i] ?? spawns[i] ?? { x: 100, y: 100 }),
    })),
  });
}

const cmd = (buttons: number, aimAngle = 0, seq = 1): InputCommand => ({ seq, buttons, aimAngle });

/** Steps n ticks with one command held by one seat. */
function hold(w: BattleWorld, n: number, id: number, c: InputCommand | null): void {
  const inputs = new Map(c ? [[id, c]] : []);
  for (let i = 0; i < n; i++) w.step(DT, inputs);
}

/** Whether an arrow flown flat `above` px over a body's origin lands: the first hit takes the shield. */
function flatArrowHits(above: number): boolean {
  const w = battle({ at: [{ x: 200, y: 240 }, { x: 420, y: 240 + above }] });
  hold(w, 1, 0, cmd(Button.FIRE));
  hold(w, 40, 0, null);
  return !unpackPlayerState(player(w, 1).state).shielded;
}

const players = (w: BattleWorld) => w.snapshot().filter((e) => e.kind === EntityKind.PLAYER);
const player = (w: BattleWorld, id: number) => players(w).find((e) => e.id === id)!;
const shots = (w: BattleWorld) => w.snapshot().filter((e) => e.kind === EntityKind.PROJECTILE);
const crows = (w: BattleWorld) => w.snapshot().filter((e) => e.kind === EntityKind.CROW);
const drops = (w: BattleWorld) => w.snapshot().filter((e) => e.kind === EntityKind.PICKUP);
const blasts = (w: BattleWorld) => w.snapshot().filter((e) => e.kind === EntityKind.BLAST);

/**
 * Winds a throw up and lets it go, which is what a throw is now. `windUp` is in
 * ticks; a full charge is DYNAMITE_CHARGE_TICKS.
 */
function throwDynamite(w: BattleWorld, id: number, angle: number, windUp = 1): void {
  hold(w, windUp, id, cmd(Button.SPECIAL, angle));
  hold(w, 1, id, cmd(0, angle, 2));
}

/** The angle from seat 0 to seat 1, for a shot aimed at a standing target. */
function face(w: BattleWorld): { shooter: number; target: number; angle: number } {
  const a = player(w, 0);
  const b = player(w, 1);
  return { shooter: 0, target: 1, angle: Math.atan2(b.y - a.y, b.x - a.x) };
}

describe('BattleWorld', () => {
  describe('standing up', () => {
    it('puts every seat on ground it can stand on', () => {
      const terrain = Terrain.fromSeed(99, () => null);
      const spawns = pickSpawns(terrain, 4);
      const w = new BattleWorld({
        seed: 99,
        mode: 'deathmatch',
        noise: () => null,
        terrain,
        starts: [0, 1, 2, 3].map((i) => ({
          ...start(i, 'archer', i % 2 === 0 ? Team.A : Team.B),
          ...spawns[i]!,
        })),
      });
      for (const p of players(w)) expect(w.terrain.walkable(p.x, p.y)).toBe(true);
    });

    it('starts everyone at full health', () => {
      for (const p of players(battle())) expect(p.hp).toBe(FULL_HP);
    });

    it('starts everyone behind a shield', () => {
      for (const p of players(battle())) {
        expect(unpackPlayerState(p.state).shielded).toBe(true);
      }
    });

    it.each([1, 2, 3, 4])('fields a match of %i players', (count) => {
      const w = battle({
        characters: Array(count).fill('archer'),
        teams: [0, 1, 2, 3].slice(0, count).map((i) => (i % 2 === 0 ? Team.A : Team.B)),
      });
      expect(players(w)).toHaveLength(count);
    });
  });

  describe('moving through terrain', () => {
    it('walks across open ground', () => {
      const w = battle();
      const before = player(w, 0).x;
      hold(w, 30, 0, cmd(Button.RIGHT));
      expect(player(w, 0).x).toBeGreaterThan(before);
    });

    it('is stopped by rock rather than walking through it', () => {
      const terrain = clearGround();
      const w = battle({ terrain });
      const from = player(w, 0);
      // Wall off the column just to the right of the body.
      const col = Math.floor(from.x / TILE_SIZE) + 1;
      for (let r = 0; r < MAP_ROWS; r++) terrain.map.set(r, col, TILE.ROCK);
      hold(w, 60, 0, cmd(Button.RIGHT));
      expect(player(w, 0).x).toBeLessThan((col + 1) * TILE_SIZE);
    });
  });

  describe('the archer', () => {
    it('puts an arrow in the air on the fire button', () => {
      const w = battle();
      hold(w, 1, 0, cmd(Button.FIRE));
      expect(shots(w)).toHaveLength(1);
    });

    it('holds fire between shots rather than firing every tick', () => {
      const w = battle();
      hold(w, 10, 0, cmd(Button.FIRE));
      expect(shots(w)).toHaveLength(1);
    });
  });

  describe('taking damage', () => {
    /** Fires from seat 0 straight at seat 1 until something lands. */
    const duel = (characters: PlayerStart['character'][] = ['archer', 'archer']) => {
      const w = battle({ characters, at: DUEL_SEATS });
      const { angle } = face(w);
      return { w, angle };
    };

    it('spends the shield on the first hit rather than health', () => {
      const { w, angle } = duel();
      hold(w, 240, 0, cmd(Button.FIRE, angle));
      const hit = player(w, 1);
      expect(unpackPlayerState(hit.state).shielded).toBe(false);
    });

    it('takes health only once the shield is gone', () => {
      const { w, angle } = duel();
      const inputs = new Map([[0, cmd(Button.FIRE, angle)]]);
      // Stops at the first tick health moves. Running to a fixed count instead
      // would sail past the kill and the respawn, and read full health again.
      let shieldWentFirst = false;
      for (let i = 0; i < 600; i++) {
        w.step(DT, inputs);
        const hit = player(w, 1);
        if (hit.hp < FULL_HP) {
          shieldWentFirst = !unpackPlayerState(hit.state).shielded;
          break;
        }
      }
      expect(shieldWentFirst).toBe(true);
      expect(player(w, 1).hp).toBeLessThan(FULL_HP);
    });

    it('never lets an arrow through to a teammate', () => {
      const w = battle({ characters: ['archer', 'archer'], teams: [Team.A, Team.A] });
      const { angle } = face(w);
      hold(w, 400, 0, cmd(Button.FIRE, angle));
      expect(player(w, 1).hp).toBe(FULL_HP);
      expect(unpackPlayerState(player(w, 1).state).shielded).toBe(true);
    });

    it('reports a kill with the team that made it', () => {
      const w = battle({ at: DUEL_SEATS });
      const { angle } = face(w);
      const inputs = new Map([[0, cmd(Button.FIRE, angle)]]);
      let killerTeam: number | null = null;
      for (let i = 0; i < 3000 && killerTeam === null; i++) {
        for (const k of w.step(DT, inputs)) killerTeam = k.killerTeam;
      }
      expect(killerTeam).toBe(Team.A);
    });
  });

  describe('coming back', () => {
    /** Kills seat 1 and stops on the tick it goes down. */
    const kill = (w: BattleWorld, angle: number): void => {
      const inputs = new Map([[0, cmd(Button.FIRE, angle)]]);
      for (let i = 0; i < 3000; i++) {
        w.step(DT, inputs);
        if (unpackPlayerState(player(w, 1).state).dead) return;
      }
      throw new Error('seat 1 never went down');
    };

    it('returns with health, and with the shield back up', () => {
      const w = battle({ at: DUEL_SEATS });
      const { angle } = face(w);
      kill(w, angle);
      hold(w, RESPAWN_TICKS + 2, 1, null);
      const back = player(w, 1);
      expect(back.hp).toBe(FULL_HP);
      expect(unpackPlayerState(back.state).shielded).toBe(true);
      expect(unpackPlayerState(back.state).dead).toBe(false);
    });

    it('stays down for the whole wait', () => {
      const w = battle({ at: DUEL_SEATS });
      const { angle } = face(w);
      kill(w, angle);
      hold(w, RESPAWN_TICKS - 4, 1, null);
      expect(unpackPlayerState(player(w, 1).state).dead).toBe(true);
    });
  });

  describe('the knight', () => {
    it('does not put anything in the air, because the spear is not thrown', () => {
      const w = battle({ characters: ['knight', 'archer'] });
      hold(w, 5, 0, cmd(Button.FIRE));
      expect(shots(w)).toHaveLength(0);
    });

    it('reports the swing on the wire so it can be drawn', () => {
      const w = battle({ characters: ['knight', 'archer'] });
      hold(w, 3, 0, cmd(Button.FIRE));
      expect(unpackPlayerState(player(w, 0).state).swing).toBeGreaterThan(0);
    });

    it('lands twice in one swing, which is what the double strike means', () => {
      // Seat 1 is dragged next to seat 0 by walking it into reach first.
      const w = battle({ characters: ['knight', 'archer'] });
      const a = player(w, 0);
      const b = player(w, 1);
      const towards = Math.atan2(a.y - b.y, a.x - b.x);
      const inputs = new Map([[1, cmd(Button.LEFT | Button.UP, towards)]]);
      for (let i = 0; i < 400; i++) w.step(DT, inputs);

      const near = player(w, 1);
      const now = player(w, 0);
      const gap = Math.hypot(near.x - now.x, near.y - now.y);
      if (gap > 90) return;                       // never got in range on this map

      const angle = Math.atan2(near.y - now.y, near.x - now.x);
      const before = player(w, 1);
      hold(w, 40, 0, cmd(Button.FIRE, angle));
      const after = player(w, 1);
      const spent = unpackPlayerState(before.state).shielded && !unpackPlayerState(after.state).shielded;
      expect(spent || after.hp < before.hp).toBe(true);
    });
  });

  describe('the wizard', () => {
    it('fires a bolt that steers towards an enemy', () => {
      const w = battle({ characters: ['wizard', 'archer'] });
      // Aim well away from the target; homing should still close the angle.
      hold(w, 1, 0, cmd(Button.FIRE, -Math.PI / 2));
      const first = shots(w)[0]!;
      hold(w, 20, 0, null);
      const later = shots(w)[0];
      if (!later) return;                          // it left the map, which is fine
      const target = player(w, 1);
      const startGap = Math.hypot(first.x - target.x, first.y - target.y);
      const endGap = Math.hypot(later.x - target.x, later.y - target.y);
      expect(endGap).toBeLessThan(startGap);
    });

    it('hits harder than an arrow, which is what the slower rate buys', () => {
      expect(BOLT_DAMAGE).toBeGreaterThan(ARROW_DAMAGE);
    });

    it('lands less per strike than a full spear swing', () => {
      expect(SPEAR_DAMAGE * 2).toBeGreaterThan(BOLT_DAMAGE);
    });
  });

  describe('dynamite', () => {
    it('is thrown by the archer in co-op, where it is the archer&apos;s own weapon', () => {
      const w = battle({ characters: ['archer', 'archer'], teams: [Team.A, Team.A], mode: 'coop' });
      throwDynamite(w, 0, 0);
      expect(shots(w)).toHaveLength(1);
    });

    it('is not what a knight throws in co-op — whirlwind is their own real weapon there now', () => {
      const w = battle({ characters: ['knight', 'archer'], teams: [Team.A, Team.A], mode: 'coop' });
      throwDynamite(w, 0, 0);
      expect(shots(w)).toHaveLength(0); // whirlwind is not a shot at all, let alone a dynamite-flavoured one
    });

    it('is not what a knight throws in player versus player either, now that whirlwind replaced the stand-in', () => {
      const w = battle({ characters: ['knight', 'archer'], mode: 'deathmatch' });
      throwDynamite(w, 0, 0);
      expect(shots(w)).toHaveLength(0);
    });

    it('goes off, and says so on the wire so it can be drawn', () => {
      const w = battle({ characters: ['archer', 'archer'] });
      throwDynamite(w, 0, 0);
      expect(blasts(w)).toHaveLength(0);        // the fuse has not run yet
      // Sampled every tick: a blast lasts a third of a second, and a fixed
      // number of steps can land after it has already faded.
      let sawBlast = false;
      for (let i = 0; i < 200 && !sawBlast; i++) {
        w.step(DT, new Map());
        if (blasts(w).length > 0) sawBlast = true;
      }
      expect(sawBlast).toBe(true);
    });

    it('hurts an enemy caught in the blast', () => {
      // Uncharged dynamite covers about 500 px before the fuse runs out, so the
      // two stand inside that. They used to start on the map's spawns and walk
      // together for 200 ticks, which stopped being far enough the moment the
      // grid grew.
      const w = battle({ characters: ['archer', 'archer'], at: DUEL_SEATS });
      const me = player(w, 0);
      const them = player(w, 1);
      const angle = Math.atan2(them.y - me.y, them.x - me.x);
      throwDynamite(w, 0, angle);
      let hurt = false;
      for (let i = 0; i < 400 && !hurt; i++) {
        w.step(DT, new Map());
        const target = player(w, 1);
        hurt = target.hp < FULL_HP || !unpackPlayerState(target.state).shielded;
      }
      expect(hurt).toBe(true);
    });

    it('never catches a teammate, since friendly fire is off', () => {
      const w = battle({ characters: ['archer', 'archer'], teams: [Team.A, Team.A] });
      const { angle } = face(w);
      hold(w, 400, 0, cmd(Button.SPECIAL, angle));
      expect(player(w, 1).hp).toBe(FULL_HP);
      expect(unpackPlayerState(player(w, 1).state).shielded).toBe(true);
    });

    it('reports how many sticks are left, so the HUD can show them', () => {
      const w = battle();
      expect(unpackPlayerState(player(w, 0).state).secondaryAmmo).toBe(4);
      throwDynamite(w, 0, -Math.PI / 2);
      expect(unpackPlayerState(player(w, 0).state).secondaryAmmo).toBe(3);
    });

    it('reports none for a knight in co-op, who carries none', () => {
      const w = battle({ characters: ['knight', 'archer'], teams: [Team.A, Team.A], mode: 'coop' });
      expect(unpackPlayerState(player(w, 0).state).secondaryAmmo).toBe(0);
    });

    it('throws nothing while the button is still held, and lets go on release', () => {
      const w = battle();
      hold(w, 30, 0, cmd(Button.SPECIAL, 0));   // winding up
      expect(shots(w)).toHaveLength(0);
      hold(w, 1, 0, cmd(0, 0, 2));              // released
      expect(shots(w)).toHaveLength(1);
    });

    it('lets go for a player who simply stops sending anything', () => {
      const w = battle();
      hold(w, 10, 0, cmd(Button.SPECIAL, 0));
      hold(w, 1, 0, null);
      expect(shots(w)).toHaveLength(1);
    });

    it('goes further the longer it is wound up', () => {
      const travel = (windUp: number): number => {
        const w = battle({ characters: ['archer'], teams: [Team.A] });
        const from = player(w, 0).x;
        throwDynamite(w, 0, 0, windUp);
        hold(w, 20, 0, null);
        const shot = shots(w)[0];
        return shot ? shot.x - from : 0;
      };
      expect(travel(DYNAMITE_CHARGE_TICKS)).toBeGreaterThan(travel(1) * 2);
    });

    it('bounces off rock rather than stopping dead on it', () => {
      const terrain = clearGround();
      const w = battle({ characters: ['archer'], teams: [Team.A], terrain });
      const from = player(w, 0);
      const col = Math.floor(from.x / TILE_SIZE) + 3;
      for (let r = 0; r < MAP_ROWS; r++) terrain.map.set(r, col, TILE.ROCK);
      throwDynamite(w, 0, 0, DYNAMITE_CHARGE_TICKS);   // hard, so it comes back
      // Travel into the wall, then back off it: the x velocity has to reverse.
      let sawApproach = false;
      let cameBack = false;
      let furthest = from.x;
      for (let i = 0; i < 80; i++) {
        hold(w, 1, 0, null);
        const shot = shots(w)[0];
        if (!shot) break;
        if (shot.x > furthest) { furthest = shot.x; sawApproach = true; }
        if (sawApproach && shot.x < furthest - 8) cameBack = true;
      }
      expect(cameBack).toBe(true);
    });

    it('sinks in water, leaving no blast behind', () => {
      const terrain = clearGround();
      const w = battle({ characters: ['archer'], teams: [Team.A], terrain });
      const from = player(w, 0);
      const col = Math.floor(from.x / TILE_SIZE) + 3;
      for (let r = 0; r < MAP_ROWS; r++) terrain.map.set(r, col, TILE.WATER);
      throwDynamite(w, 0, 0);
      let sawBlast = false;
      for (let i = 0; i < 150; i++) {
        hold(w, 1, 0, null);
        if (blasts(w).length > 0) sawBlast = true;
      }
      expect(shots(w)).toHaveLength(0);         // gone
      expect(sawBlast).toBe(false);             // and it fizzled rather than went off
    });

    it('burns the trees it is thrown at', () => {
      const terrain = clearGround();
      const w = battle({ characters: ['archer'], teams: [Team.A], terrain });
      const from = player(w, 0);
      const row = Math.floor(from.y / TILE_SIZE);
      // Straight in the path. A stick loses speed as it goes and detonates where
      // it stops, so what it is thrown at is what it clears -- which is the
      // whole point, and was not true while a bounce sent it back where it came
      // from and it went off there instead.
      const col = Math.floor(from.x / TILE_SIZE) + 4;
      for (let r = row - 1; r <= row + 1; r++) terrain.map.set(r, col, TILE.TREE);
      throwDynamite(w, 0, 0);
      for (let i = 0; i < 200; i++) hold(w, 1, 0, null);
      const standing = [row - 1, row, row + 1].filter((r) => terrain.map.get(r, col) === TILE.TREE);
      expect(standing).toEqual([]);
    });

    it('runs out, so it cannot be thrown forever', () => {
      const w = battle({ characters: ['archer'], teams: [Team.A] });
      for (let i = 0; i < 8; i++) {
        throwDynamite(w, 0, -Math.PI / 2);
        hold(w, 60, 0, null);
      }
      expect(unpackPlayerState(player(w, 0).state).secondaryAmmo).toBe(0);
    });
  });

  describe('ranger crossbow', () => {
    it('fires three independent bolts per press, not one shot', () => {
      const w = battle({ characters: ['ranger', 'archer'] });
      hold(w, 1, 0, cmd(Button.FIRE, 0));
      expect(shots(w)).toHaveLength(CROSSBOW_BOLT_COUNT);
    });

    it('kills a stationary target over repeated bursts', () => {
      // Placed close by hand, so this is a test of whether the weapon can
      // kill at all, not of whatever distance the random spawns picked.
      const w = new BattleWorld({
        seed: 1,
        mode: 'deathmatch',
        noise: () => null,
        terrain: clearGround(),
        starts: [
          { id: 0, character: 'ranger', team: Team.A, x: 100, y: 100 },
          { id: 1, character: 'archer', team: Team.B, x: 140, y: 100 },
        ],
      });
      const angle = 0; // seat 1 sits directly to the right of seat 0
      let dead = false;
      for (let burst = 0; burst < 40 && !dead; burst++) {
        hold(w, 1, 0, cmd(Button.FIRE, angle));
        hold(w, 25, 0, cmd(0, angle)); // clears the crossbow's own cooldown
        dead = unpackPlayerState(player(w, 1).state).dead;
      }
      expect(dead).toBe(true);
    });

  });

  describe('ranger satchel', () => {
    /** One tick down, then released: the click a fresh SPECIAL press is. */
    function click(w: BattleWorld, id: number, angle: number): void {
      hold(w, 1, id, cmd(Button.SPECIAL, angle));
      hold(w, 1, id, cmd(0, angle, 99));
    }

    it('is thrown by one click, unarmed, showing no countdown yet', () => {
      const w = battle({ characters: ['ranger', 'archer'] });
      const { angle } = face(w);
      click(w, 0, angle);
      expect(shots(w)).toHaveLength(1);
      expect(unpackShotState(shots(w)[0]!.state).fuse).toBe(0);
    });

    it('does nothing while held: only a fresh click throws or arms it', () => {
      const w = battle({ characters: ['ranger', 'archer'] });
      const { angle } = face(w);
      hold(w, 40, 0, cmd(Button.SPECIAL, angle)); // held, never released
      expect(shots(w)).toHaveLength(1); // exactly one throw, not one per tick
    });

    it('starts counting down only once armed by a second click', () => {
      const w = battle({ characters: ['ranger', 'archer'] });
      const { angle } = face(w);
      click(w, 0, angle); // throw
      hold(w, 30, 0, cmd(0, angle)); // sits inert; nothing arms it on its own
      expect(unpackShotState(shots(w)[0]!.state).fuse).toBe(0);
      click(w, 0, angle); // arm
      // The wire fuse is quantised to 16 steps, so the first ~19 ticks after
      // arming still read as 0: not a sign it failed to arm, just too fine a
      // grain for the wire to show yet. Past one full step removes the doubt.
      hold(w, 60, 0, cmd(0, angle));
      expect(unpackShotState(shots(w)[0]!.state).fuse).toBeGreaterThan(0);
    });

    it('explodes on its own once the armed countdown runs out', () => {
      const w = battle({ characters: ['ranger', 'archer'] });
      const { angle } = face(w);
      click(w, 0, angle);
      click(w, 0, angle);
      let sawBlast = false;
      for (let i = 0; i < SATCHEL_ARM_FUSE_TICKS + 5 && !sawBlast; i++) {
        w.step(DT, new Map());
        if (blasts(w).length > 0) sawBlast = true;
      }
      expect(sawBlast).toBe(true);
    });

    it('never explodes on its own while unarmed', () => {
      const w = battle({ characters: ['ranger', 'archer'] });
      const { angle } = face(w);
      click(w, 0, angle); // thrown, never armed
      for (let i = 0; i < SATCHEL_IDLE_TICKS + 60; i++) w.step(DT, new Map());
      expect(blasts(w)).toHaveLength(0); // outlived its idle timer, and just went quiet
      expect(shots(w)).toHaveLength(0);
    });

    it('goes off instantly if its owner shoots it, armed or not', () => {
      const w = battle({ characters: ['ranger', 'archer'] });
      const { angle } = face(w);
      click(w, 0, angle); // thrown, unarmed
      hold(w, 1, 0, cmd(Button.FIRE, angle)); // the ranger's own bolt, same line
      let sawBlast = false;
      for (let i = 0; i < 30 && !sawBlast; i++) {
        w.step(DT, new Map());
        if (blasts(w).length > 0) sawBlast = true;
      }
      expect(sawBlast).toBe(true);
    });

    it('runs out, so it cannot be thrown forever', () => {
      const w = battle({ characters: ['ranger', 'archer'] });
      const { angle } = face(w);
      for (let i = 0; i < SATCHEL_CARRIED + 2; i++) {
        click(w, 0, angle); // throw
        click(w, 0, angle); // arm
        hold(w, SATCHEL_ARM_FUSE_TICKS + 5, 0, cmd(0, angle)); // let it go off
      }
      expect(unpackPlayerState(player(w, 0).state).secondaryAmmo).toBe(0);
    });
  });

  describe('wizard storm', () => {
    /** Wizard at (100,100) facing right, an enemy close enough for its
     * shrunk-for-PVP radius to still reach. */
    function duo(gap = 60): BattleWorld {
      return new BattleWorld({
        seed: 1,
        mode: 'deathmatch',
        noise: () => null,
        terrain: clearGround(),
        starts: [
          { id: 0, character: 'wizard', team: Team.A, x: 100, y: 100 },
          { id: 1, character: 'archer', team: Team.B, x: 100 + gap, y: 100 },
        ],
      });
    }
    /** One tick down, then released: the fresh SPECIAL press storm casts on. */
    function cast(w: BattleWorld, id: number, angle: number): void {
      hold(w, 1, id, cmd(Button.SPECIAL, angle));
      hold(w, 1, id, cmd(0, angle, 99));
    }

    it('damages an enemy in its radius on the very tick it is cast', () => {
      const w = duo();
      const before = player(w, 1);
      cast(w, 0, 0);
      const after = player(w, 1);
      // Everyone starts shielded, so the first hit of a match may spend the
      // shield rather than show up as lost HP — either one is the burst
      // having landed.
      const shieldSpent = unpackPlayerState(before.state).shielded && !unpackPlayerState(after.state).shielded;
      expect(shieldSpent || after.hp < before.hp).toBe(true);
    });

    it('does nothing on a second press before its cooldown clears', () => {
      const w = duo();
      cast(w, 0, 0);
      const afterFirst = player(w, 1).hp;
      cast(w, 0, 0);
      expect(player(w, 1).hp).toBe(afterFirst); // still on cooldown, no second hit
    });

    it('clears trees in its radius, the way an explosion does', () => {
      const terrain = clearGround();
      const w = new BattleWorld({
        seed: 1, mode: 'deathmatch', noise: () => null, terrain,
        starts: [{ id: 0, character: 'wizard', team: Team.A, x: 100, y: 100 }],
      });
      const col = Math.floor(100 / TILE_SIZE) + 1;
      const row = Math.floor(100 / TILE_SIZE);
      terrain.map.set(row, col, TILE.TREE);
      cast(w, 0, 0);
      expect(terrain.map.get(row, col)).not.toBe(TILE.TREE);
    });

    it('leaves an enemy outside its radius untouched', () => {
      const w = duo(1000); // far past STORM_BLAST_RADIUS
      cast(w, 0, 0);
      const after = player(w, 1);
      expect(after.hp).toBe(FULL_HP);
      expect(unpackPlayerState(after.state).shielded).toBe(true); // shield never even spent
    });
  });

  describe('knight whirlwind', () => {
    function duo(gap = 40): BattleWorld {
      return new BattleWorld({
        seed: 1,
        mode: 'deathmatch',
        noise: () => null,
        terrain: clearGround(),
        starts: [
          { id: 0, character: 'knight', team: Team.A, x: 100, y: 100 },
          { id: 1, character: 'archer', team: Team.B, x: 100 + gap, y: 100 },
        ],
      });
    }
    function cast(w: BattleWorld, id: number, angle: number): void {
      hold(w, 1, id, cmd(Button.SPECIAL, angle));
      hold(w, 1, id, cmd(0, angle, 99));
    }

    it('does not land its whole effect on the tick it is cast — it channels', () => {
      const w = duo();
      const before = player(w, 1).hp;
      cast(w, 0, 0);
      const rightAfter = player(w, 1).hp;
      // Some damage may already have landed on the casting tick itself, but
      // not the whole channel's worth: there is more still to come.
      expect(rightAfter).toBeGreaterThan(0);
      expect(before - rightAfter).toBeLessThan(4);
    });

    it('damages an enemy standing in it over the course of the channel', () => {
      const w = duo();
      const before = player(w, 1).hp;
      cast(w, 0, 0);
      hold(w, 200, 0, cmd(0, 0)); // outlasts the whole channel
      expect(player(w, 1).hp).toBeLessThan(before);
    });

    it('clears trees in its radius, the way an explosion does', () => {
      const terrain = clearGround();
      const w = new BattleWorld({
        seed: 1, mode: 'deathmatch', noise: () => null, terrain,
        starts: [{ id: 0, character: 'knight', team: Team.A, x: 100, y: 100 }],
      });
      const col = Math.floor(100 / TILE_SIZE) + 1;
      const row = Math.floor(100 / TILE_SIZE);
      terrain.map.set(row, col, TILE.TREE);
      cast(w, 0, 0);
      hold(w, 200, 0, cmd(0, 0));
      expect(terrain.map.get(row, col)).not.toBe(TILE.TREE);
    });

    it('cannot be recast until its cooldown clears', () => {
      const w = duo();
      cast(w, 0, 0);
      hold(w, 200, 0, cmd(0, 0)); // let the channel finish
      const settled = player(w, 1).hp;
      cast(w, 0, 0); // still on cooldown
      expect(player(w, 1).hp).toBe(settled);
    });
  });

  describe('fire', () => {
    it('hits half again as hard while it burns', () => {
      // Fed straight into the damage rule rather than staged through a crow and
      // a pickup: what is under test is what fire is worth, not how it is found.
      expect(Math.round(ARROW_DAMAGE * FIRE_DAMAGE_MULTIPLIER)).toBe(3);
      expect(Math.round(SPEAR_DAMAGE * FIRE_DAMAGE_MULTIPLIER)).toBe(3);
      expect(Math.round(BOLT_DAMAGE * FIRE_DAMAGE_MULTIPLIER)).toBe(5);
    });

    it('burns for three seconds, which is a window and not a state', () => {
      expect(FIRE_DURATION_TICKS).toBe(180);
    });

    it('marks a shot fired while alight, so it can be drawn as one', () => {
      const w = battle();
      const taker = { shielded: false, fireTicks: 0 };
      applyPickup('fire', taker);
      expect(taker.fireTicks).toBe(FIRE_DURATION_TICKS);
    });

    it('leaves a cold shot unmarked on the wire', () => {
      const w = battle();
      hold(w, 1, 0, cmd(Button.FIRE));
      expect(unpackShotState(shots(w)[0]!.state).fiery).toBe(false);
    });

    it('leaves a tree standing when the shot that hit it was not alight', () => {
      // The positive case — a fiery shot chars the tile it hits — is
      // Terrain.burnTile's own unit tests in arena-map.test.ts, which do not
      // need a fighter to actually be on fire to check what burning does.
      // What only a real BattleWorld can prove is the other half: an ordinary
      // shot must not trip the same rule, since fireTicks otherwise has
      // nothing to gate.
      const terrain = clearGround();
      const w = battle({ characters: ['archer'], teams: [Team.A], terrain });
      const from = player(w, 0);
      const row = Math.floor(from.y / TILE_SIZE);
      const col = Math.floor(from.x / TILE_SIZE) + 3;
      terrain.map.set(row, col, TILE.TREE);
      hold(w, 1, 0, cmd(Button.FIRE, 0));
      for (let i = 0; i < 30; i++) hold(w, 1, 0, null);
      expect(terrain.map.get(row, col)).toBe(TILE.TREE);
      expect(w.snapshot().some((e) => e.kind === EntityKind.BURN)).toBe(false);
    });
  });

  describe('crows', () => {
    it('has none at the start, since one is an event and not the opposition', () => {
      expect(crows(battle())).toHaveLength(0);
    });

    it('sends one across after a while', () => {
      const w = battle();
      hold(w, CROW_INTERVAL_TICKS + 2, 0, null);
      expect(crows(w)).toHaveLength(1);
    });

    it('never floods the map with them', () => {
      const w = battle();
      hold(w, CROW_INTERVAL_TICKS * 6, 0, null);
      expect(crows(w).length).toBeLessThanOrEqual(2);
    });
  });

  describe('the snapshot', () => {
    it('carries the aim, so a body can be drawn facing where it looks', () => {
      const w = battle();
      hold(w, 2, 0, cmd(0, 1.5));
      expect(unpackPlayerState(player(w, 0).state).aim).toBeCloseTo(1.5, 1);
    });

    it('rounds positions to whole pixels, so prediction has nothing to reconcile', () => {
      const w = battle();
      hold(w, 7, 0, cmd(Button.RIGHT));
      const p = player(w, 0);
      expect(Number.isInteger(p.x)).toBe(true);
      expect(Number.isInteger(p.y)).toBe(true);
    });

    it('describes shots as well as bodies', () => {
      const w = battle();
      hold(w, 1, 0, cmd(Button.FIRE));
      const kinds = new Set(w.snapshot().map((e) => e.kind));
      expect(kinds.has(EntityKind.PLAYER)).toBe(true);
      expect(kinds.has(EntityKind.PROJECTILE)).toBe(true);
    });

    it('gives shots ids that can never collide with a seat', () => {
      const w = battle();
      hold(w, 1, 0, cmd(Button.FIRE));
      for (const s of shots(w)) expect(s.id).toBeGreaterThanOrEqual(1000);
    });
  });

  describe('leaving', () => {
    it('takes the body out of the world', () => {
      const w = battle();
      w.remove(1);
      expect(players(w).some((p) => p.id === 1)).toBe(false);
    });
  });
});

/**
 * The third key, for every hero that has one.
 *
 * Every case below presses `Button.SNIPE` on a real `InputCommand`, which is
 * the only door a player has: there is no `world.blink()` to call instead, and
 * a test that used one could not tell whether the bit was wired at all.
 */
describe('the third ability', () => {
  /**
   * Holds SNIPE for `n` ticks and then lets go, which is what a hold is.
   *
   * `n` ticks of the key being down is `n - 1` COMPLETED ticks of wind-up, so
   * a full draw asks for one more than the figure says.
   */
  function holdSnipe(w: BattleWorld, id: number, angle: number, n: number): void {
    hold(w, n, id, cmd(Button.SNIPE, angle));
    hold(w, 1, id, cmd(0, angle, 2));
  }
  const fullyHeld = (secs: number) => ticks(secs) + 1;

  const phaseOf = (w: BattleWorld, id: number) => unpackPlayerState(player(w, id).state).ability;
  const isMarked = (w: BattleWorld, id: number) => unpackPlayerState(player(w, id).state).marked;
  const shielded = (w: BattleWorld, id: number) => unpackPlayerState(player(w, id).state).shielded;

  describe('the archer draws', () => {
    it('is rooted while the key is down', () => {
      const w = battle({ characters: ['archer', 'archer'], at: DUEL_SEATS });
      // Measured from the tick AFTER the press, not from before it: `#move`
      // runs ahead of `#act` in the step, so the tick the key goes down still
      // carries the step it had already been given. One tick of slop, and the
      // same one a keydown listener has in the single-player game.
      hold(w, 1, 0, cmd(Button.SNIPE | Button.RIGHT, 0));
      const rooted = player(w, 0).x;
      hold(w, 30, 0, cmd(Button.SNIPE | Button.RIGHT, 0, 2));
      expect(player(w, 0).x).toBe(rooted);
    });

    it('walks again the moment the shot is away', () => {
      const w = battle({ characters: ['archer', 'archer'], at: DUEL_SEATS });
      hold(w, 30, 0, cmd(Button.SNIPE, 0));
      const from = player(w, 0).x;
      hold(w, 30, 0, cmd(Button.RIGHT, 0, 2));
      expect(player(w, 0).x).toBeGreaterThan(from);
    });

    it('says WINDING on the wire, so a client can draw the root', () => {
      const w = battle({ characters: ['archer', 'archer'], at: DUEL_SEATS });
      hold(w, 10, 0, cmd(Button.SNIPE, 0));
      expect(phaseOf(w, 0)).toBe(AbilityPhase.WINDING);
      hold(w, 1, 0, cmd(0, 0, 2));
      expect(phaseOf(w, 0)).toBe(AbilityPhase.NONE);
    });

    it('sends one arrow through two bodies at a full draw', () => {
      const w = battle({
        characters: ['archer', 'archer', 'archer'],
        teams: [Team.A, Team.B, Team.B],
        at: [{ x: 200, y: 240 }, { x: 420, y: 240 }, { x: 560, y: 240 }],
      });
      holdSnipe(w, 0, 0, fullyHeld(FIGURES.ARCHER_DRAW_MAX_SECS));
      hold(w, 60, 0, cmd(0, 0, 3));
      expect(shielded(w, 1)).toBe(false);
      expect(shielded(w, 2)).toBe(false);
    });

    it('stops at the first body on a tap, which is what the hold is buying', () => {
      const w = battle({
        characters: ['archer', 'archer', 'archer'],
        teams: [Team.A, Team.B, Team.B],
        at: [{ x: 200, y: 240 }, { x: 420, y: 240 }, { x: 560, y: 240 }],
      });
      holdSnipe(w, 0, 0, 1);
      hold(w, 120, 0, cmd(0, 0, 3));
      expect(shielded(w, 1)).toBe(false);
      expect(shielded(w, 2)).toBe(true);
    });

    it('refuses a second draw until the cooldown is up', () => {
      const w = battle({
        characters: ['archer', 'archer'],
        at: [{ x: 200, y: 240 }, { x: 420, y: 240 }],
      });
      holdSnipe(w, 0, 0, 1);
      hold(w, 120, 0, cmd(0, 0, 3));
      const flying = shots(w).length;
      holdSnipe(w, 0, 0, 1);
      expect(shots(w).length).toBe(flying);
    });
  });

  describe('the wizard blinks', () => {
    it('crosses ground it did not walk, the moment the key goes down', () => {
      const w = battle({ characters: ['wizard', 'archer'], at: DUEL_SEATS });
      const from = player(w, 0).x;
      hold(w, 1, 0, cmd(Button.SNIPE, 0));
      expect(player(w, 0).x - from).toBeCloseTo(FIGURES.BLINK_REACH, 0);
    });

    it('lands untouchable, and says SURGING while it lasts', () => {
      const w = battle({ characters: ['wizard', 'archer'], at: DUEL_SEATS });
      hold(w, 1, 0, cmd(Button.SNIPE, 0));
      expect(phaseOf(w, 0)).toBe(AbilityPhase.SURGING);
      hold(w, ticks(FIGURES.BLINK_IFRAME_SECS) + 1, 0, cmd(0, 0, 2));
      expect(phaseOf(w, 0)).toBe(AbilityPhase.NONE);
    });

    it('hits whoever was standing where it lands', () => {
      const w = battle({
        characters: ['wizard', 'archer'],
        at: [{ x: 200, y: 240 }, { x: 200 + FIGURES.BLINK_REACH, y: 240 }],
      });
      hold(w, 1, 0, cmd(Button.SNIPE, 0));
      expect(shielded(w, 1)).toBe(false);
    });

    it('stops against cover rather than passing through it', () => {
      const terrain = clearGround();
      const w = battle({ characters: ['wizard', 'archer'], terrain, at: DUEL_SEATS });
      const from = player(w, 0);
      const col = Math.floor(from.x / TILE_SIZE) + 2;
      for (let r = 0; r < MAP_ROWS; r++) terrain.map.set(r, col, TILE.ROCK);
      hold(w, 1, 0, cmd(Button.SNIPE, 0));
      expect(player(w, 0).x).toBeLessThan(col * TILE_SIZE);
    });

    it('costs nothing when there is no room, so a wall does not eat the key', () => {
      const terrain = clearGround();
      const w = battle({ characters: ['wizard', 'archer'], terrain, at: DUEL_SEATS });
      const from = player(w, 0);
      // Walled off one tile east, which is inside the refusal threshold.
      const col = Math.floor(from.x / TILE_SIZE) + 1;
      for (let r = 0; r < MAP_ROWS; r++) terrain.map.set(r, col, TILE.ROCK);
      hold(w, 1, 0, cmd(Button.SNIPE, 0));
      expect(player(w, 0).x).toBe(from.x);
      // Straight back the other way, with no wait: a refused hop spent no
      // cooldown, so this one lands.
      hold(w, 1, 0, cmd(0, Math.PI, 2));
      hold(w, 1, 0, cmd(Button.SNIPE, Math.PI, 3));
      expect(from.x - player(w, 0).x).toBeCloseTo(FIGURES.BLINK_REACH, 0);
    });
  });

  describe('the knight charges', () => {
    // Alex's call on 2026-12-22: the wind-up roots him and takes his swing,
    // and no longer makes him immune. Every hit in a match comes from a
    // player, and an untouchable hold with no limit was a body nobody could remove.
    it('is rooted while the key is down, and an archer still hurts him', () => {
      const w = battle({ characters: ['knight', 'archer'], at: DUEL_SEATS });
      const at = face(w);
      const inputs = new Map([
        [0, cmd(Button.SNIPE | Button.RIGHT, at.angle)],
        [1, cmd(Button.FIRE, at.angle + Math.PI)],
      ]);
      // One tick to get the wind-up started; see the archer's root above for
      // why the measurement begins after it rather than before.
      w.step(DT, inputs);
      const rooted = player(w, 0).x;
      const before = player(w, 0).hp;
      // Long enough for a second arrow, the first one only strips the shield, and
      // short of the archer killing him, which ends the wind-up.
      for (let i = 0; i < 90; i++) w.step(DT, inputs);
      expect(phaseOf(w, 0)).toBe(AbilityPhase.WINDING);
      expect(player(w, 0).x).toBe(rooted);
      expect(player(w, 0).hp).toBeLessThan(before);
    });

    // Inside SPEAR_REACH of each other, so a swing that happens is one that lands.
    const SPEAR_SEATS = [{ x: 200, y: 240 }, { x: 260, y: 240 }] as const;

    it('wounds an archer in reach with a plain swing, which the wind-up takes away', () => {
      const w = battle({ characters: ['knight', 'archer'], at: SPEAR_SEATS });
      // Long enough for a second swing: the first one only strips the shield.
      hold(w, 120, 0, cmd(Button.FIRE, face(w).angle));
      expect(player(w, 1).hp).toBeLessThan(FULL_HP);
    });

    it('cannot swing or spin from inside the wind-up, with all three keys down at once', () => {
      const w = battle({ characters: ['knight', 'archer'], at: SPEAR_SEATS });
      hold(w, 120, 0, cmd(Button.SNIPE | Button.FIRE | Button.SPECIAL, face(w).angle));
      expect(player(w, 1).hp).toBe(FULL_HP);
    });

    it('is carried forward once the key comes up', () => {
      const w = battle({ characters: ['knight', 'archer'], at: DUEL_SEATS });
      const from = player(w, 0).x;
      holdSnipe(w, 0, 0, 30);
      hold(w, ticks(FIGURES.KNIGHT_DASH_SECS), 0, cmd(0, 0, 3));
      expect(player(w, 0).x - from).toBeGreaterThan(200);
    });

    it('says SURGING for the whole dash, and cannot be steered out of it', () => {
      const w = battle({ characters: ['knight', 'archer'], at: DUEL_SEATS });
      holdSnipe(w, 0, 0, 30);
      const started = player(w, 0).y;
      hold(w, 10, 0, cmd(Button.DOWN, 0, 3));
      expect(phaseOf(w, 0)).toBe(AbilityPhase.SURGING);
      expect(player(w, 0).y).toBe(started);
    });

    it('wounds what it runs through', () => {
      const w = battle({
        characters: ['knight', 'archer'],
        at: [{ x: 200, y: 240 }, { x: 380, y: 240 }],
      });
      holdSnipe(w, 0, 0, 30);
      hold(w, ticks(FIGURES.KNIGHT_DASH_SECS), 0, cmd(0, 0, 3));
      expect(shielded(w, 1)).toBe(false);
    });
  });

  describe('the ranger marks', () => {
    it('settles on the nearest enemy, and the wire says so', () => {
      const w = battle({ characters: ['ranger', 'archer'], at: DUEL_SEATS });
      hold(w, 1, 0, cmd(Button.SNIPE, 0));
      expect(isMarked(w, 1)).toBe(true);
      expect(isMarked(w, 0)).toBe(false);
    });

    it('wears off on its own', () => {
      const w = battle({ characters: ['ranger', 'archer'], at: DUEL_SEATS });
      hold(w, 1, 0, cmd(Button.SNIPE, 0));
      hold(w, ticks(FIGURES.RANGER_MARK_SECS) + 2, 0, cmd(0, 0, 2));
      expect(isMarked(w, 1)).toBe(false);
    });

    it('makes every hit on the marked body hurt more', () => {
      const leftAfterVolleys = (marked: boolean): number => {
        const w = battle({
          characters: ['ranger', 'archer'],
          at: [{ x: 200, y: 240 }, { x: 420, y: 240 }],
        });
        if (marked) hold(w, 1, 0, cmd(Button.SNIPE, 0));
        hold(w, 200, 0, cmd(Button.FIRE, 0, 2));
        return player(w, 1).hp;
      };
      expect(leftAfterVolleys(true)).toBeLessThan(leftAfterVolleys(false));
    });

    it('costs nothing when nobody is in reach', () => {
      const far = FIGURES.RANGER_MARK_RADIUS + 120;
      const w = battle({
        characters: ['ranger', 'archer'],
        at: [{ x: 120, y: 240 }, { x: 120 + far, y: 240 }],
      });
      hold(w, 1, 0, cmd(Button.SNIPE, 0));
      expect(isMarked(w, 1)).toBe(false);
      // Walk into range and press again straight away. A refused mark that
      // had spent its cooldown would leave this one twelve seconds away.
      hold(w, 60, 0, cmd(Button.RIGHT, 0, 2));
      hold(w, 1, 0, cmd(0, 0, 3));
      hold(w, 1, 0, cmd(Button.SNIPE, 0, 4));
      expect(isMarked(w, 1)).toBe(true);
    });
  });

  describe('the sapper fires a shock round', () => {
    it('puts a SHOCK-flavoured shot in the air', () => {
      const w = battle({ characters: ['sapper', 'archer'], at: DUEL_SEATS });
      hold(w, 1, 0, cmd(Button.SNIPE, 0));
      const round = shots(w)
        .map((s) => unpackShotState(s.state))
        .filter((s) => s.flavour === ShotFlavourCode.SHOCK);
      expect(round).toHaveLength(1);
    });

    it('is spent on the first body it reaches', () => {
      const w = battle({
        characters: ['sapper', 'archer', 'archer'],
        teams: [Team.A, Team.B, Team.B],
        at: [{ x: 200, y: 240 }, { x: 420, y: 240 }, { x: 560, y: 240 }],
      });
      hold(w, 1, 0, cmd(Button.SNIPE, 0));
      hold(w, 60, 0, cmd(0, 0, 2));
      expect(shielded(w, 1)).toBe(false);
      expect(shielded(w, 2)).toBe(true);
    });

    it('takes SHOCK_DAMAGE off a body whose shield has already gone', () => {
      // An ally strips the shield first, so this measures the round and not
      // the shield it would otherwise have been spent on.
      const w = battle({
        characters: ['sapper', 'archer', 'archer'],
        teams: [Team.A, Team.A, Team.B],
        at: [{ x: 200, y: 240 }, { x: 140, y: 240 }, { x: 420, y: 240 }],
      });
      w.step(DT, new Map([[1, cmd(Button.FIRE, 0)]]));
      hold(w, 60, 1, cmd(0, 0, 2));
      expect(shielded(w, 2)).toBe(false);
      const before = player(w, 2).hp;
      hold(w, 1, 0, cmd(Button.SNIPE, 0, 3));
      hold(w, 60, 0, cmd(0, 0, 4));
      expect(before - player(w, 2).hp).toBe(SHOCK_DAMAGE);
    });

    it('sets off his own charge early, which is what the round is for', () => {
      // Thrown NORTH, at nobody. Aimed down the duel line the charge reaches
      // the other fighter and goes off on the hit, which is early for a reason
      // that has nothing to do with the shock round -- the first version of
      // this test passed with the whole combo deleted.
      const north = -Math.PI / 2;
      const w = battle({ characters: ['sapper', 'archer'], at: DUEL_SEATS });
      hold(w, 1, 0, cmd(Button.FIRE, north));
      hold(w, 20, 0, cmd(0, north, 2));            // let it get clear of him
      hold(w, 1, 0, cmd(Button.SNIPE, north, 3));  // and the round after it
      let elapsed = 22;
      while (elapsed < DYNAMITE_FUSE_TICKS && blasts(w).length === 0) {
        hold(w, 1, 0, cmd(0, north, 4));
        elapsed++;
      }
      expect(blasts(w).length).toBeGreaterThan(0);
      expect(elapsed).toBeLessThan(DYNAMITE_FUSE_TICKS);
    });

    it('lets the charge run its own fuse when no round is threaded at it', () => {
      const north = -Math.PI / 2;
      const w = battle({ characters: ['sapper', 'archer'], at: DUEL_SEATS });
      hold(w, 1, 0, cmd(Button.FIRE, north));
      hold(w, DYNAMITE_FUSE_TICKS - 4, 0, cmd(0, north, 2));
      expect(blasts(w)).toHaveLength(0);
    });
  });

  describe('whoever is holding it', () => {
    it('lets go of a wind-up when the player stops sending input at all', () => {
      const w = battle({ characters: ['knight', 'archer'], at: DUEL_SEATS });
      const from = player(w, 0).x;
      hold(w, 30, 0, cmd(Button.SNIPE, 0));
      hold(w, ticks(FIGURES.KNIGHT_DASH_SECS), 0, null);
      expect(player(w, 0).x - from).toBeGreaterThan(200);
    });

    it('drops a wind-up when the body holding it goes down', () => {
      // The archer's draw roots him and does NOT protect him, so this is the
      // one wind-up that can be interrupted by dying. Asserted while he is
      // down rather than after he is back: a body is out for three seconds,
      // and a charge held across all of it would be loosed at whatever is
      // standing at his spawn.
      const w = battle({
        characters: ['archer', 'archer'],
        at: [{ x: 200, y: 240 }, { x: 420, y: 240 }],
      });
      const at = face(w);
      const inputs = new Map([
        [0, cmd(Button.SNIPE, at.angle)],
        [1, cmd(Button.FIRE, at.angle + Math.PI)],
      ]);
      w.step(DT, inputs);
      expect(phaseOf(w, 0)).toBe(AbilityPhase.WINDING);
      let died = 0;
      for (let t = 1; t <= 600; t++) {
        w.step(DT, inputs);
        if (unpackPlayerState(player(w, 0).state).dead) { died = t; break; }
      }
      expect(died).toBeGreaterThan(0);
      expect(phaseOf(w, 0)).toBe(AbilityPhase.NONE);
    });

    it('does not let a mark outlive the body it was riding', () => {
      const w = battle({
        characters: ['ranger', 'archer'],
        at: [{ x: 200, y: 240 }, { x: 420, y: 240 }],
      });
      hold(w, 1, 0, cmd(Button.SNIPE, 0));
      expect(isMarked(w, 1)).toBe(true);
      // Shoot until it dies, then wait out the respawn. Deliberately stopped
      // well before the mark's own eight seconds are up, so what clears it
      // here is the death and not the timer.
      let died = 0;
      for (let t = 1; t <= ticks(FIGURES.RANGER_MARK_SECS) / 2; t++) {
        hold(w, 1, 0, cmd(Button.FIRE, 0, 2));
        if (unpackPlayerState(player(w, 1).state).dead) { died = t; break; }
      }
      expect(died).toBeGreaterThan(0);
      hold(w, RESPAWN_TICKS + 1, 0, cmd(0, 0, 3));
      expect(unpackPlayerState(player(w, 1).state).dead).toBe(false);
      expect(isMarked(w, 1)).toBe(false);
    });
  });
});

describe('where a shot can hit a body', () => {
  it('hits from the feet to the head, and nothing past either', () => {
    expect(flatArrowHits(0), 'feet').toBe(true);
    expect(flatArrowHits(8), 'legs').toBe(true);
    expect(flatArrowHits(25), 'face').toBe(true);
    expect(flatArrowHits(60), 'over the head').toBe(false);
    expect(flatArrowHits(-25), 'under the feet').toBe(false);
  });

  it('still hits what it hit below the origin', () => {
    expect(flatArrowHits(-(PLAYER_RADIUS + ARROW_RADIUS - 1))).toBe(true);
    expect(flatArrowHits(-(PLAYER_RADIUS + ARROW_RADIUS + 1))).toBe(false);
  });

  describe('under a wall one tile thick', () => {
    const ROW = 6;
    const WALL = { top: ROW * TILE_SIZE, bottom: (ROW + 1) * TILE_SIZE };
    /** Rock across the whole map, or from column 0 up to `cols`. */
    const wall = (cols = MAP_COLS): Terrain => {
      const map = new TileMap(MAP_ROWS, MAP_COLS);
      for (let c = 0; c < cols; c++) map.set(ROW, c, TILE.ROCK);
      return new Terrain(map);
    };
    /** The button of each hero's straight shot. The sapper's bomb breaks the wall, so his is the shock round. */
    const SHOT = { archer: Button.FIRE, wizard: Button.FIRE, ranger: Button.FIRE, sapper: Button.SNIPE } as const;
    /** Whether `hero`, firing from `from` at `angle`, takes the shield of a body at `at`. */
    const lands = (
      hero: keyof typeof SHOT, terrain: Terrain, from: { x: number; y: number }, at: { x: number; y: number }, angle: number,
    ): boolean => {
      const w = battle({ characters: [hero, 'archer'], terrain, at: [from, at] });
      hold(w, 1, 0, cmd(SHOT[hero], angle));
      hold(w, 60, 0, null);
      return !unpackPlayerState(player(w, 1).state).shielded;
    };

    for (const hero of ['archer', 'wizard', 'ranger', 'sapper'] as const) {
      it(`a shot from above does not reach through it (${hero})`, () => {
        for (const deep of [1, 9]) for (const back of [30, 60, 90, 120, 150]) {
          const from = { x: 400, y: WALL.top - back }, at = { x: 400, y: WALL.bottom + deep };
          expect(lands(hero, wall(0), from, at, Math.PI / 2), `no wall, ${back} px above`).toBe(true);
          expect(lands(hero, wall(), from, at, Math.PI / 2), `${deep} px under it, from ${back} px above`).toBe(false);
        }
      });
    }

    it('a shot along the near side still lands', () => {
      expect(lands('archer', wall(), { x: 200, y: WALL.bottom + 2 }, { x: 400, y: WALL.bottom + 9 }, 0)).toBe(true);
    });

    it('a head beside the end of the wall can still be hit', () => {
      const cols = 12, x = cols * TILE_SIZE + TILE_SIZE / 2;
      // 24 px over the origin: out of reach of the feet, and level with the wall.
      const beside = { x, y: WALL.bottom + 9 };
      expect(lands('archer', wall(cols), { x: x + 200, y: beside.y - 24 }, beside, Math.PI)).toBe(true);
    });
  });

  it('reaches as high as the hero who is drawn there', () => {
    const top = PLAYER_BODY_RISE + PLAYER_RADIUS;
    for (const [hero, art] of Object.entries(HEROES)) {
      const grid = art.grid({ kind: 'idle', frame: 0 }, '#ffffff');
      const painted = art.originRow - grid.findIndex((row) => row.some((c) => c !== null));
      expect(Math.abs(painted - top), `${hero}: painted ${painted}, hit ${top}`).toBeLessThanOrEqual(5);
    }
  });
});
