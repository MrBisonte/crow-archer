/**
 * How the dark archer aims, driven through the real fight.
 *
 * He used to shoot at where the hero stood, on a timer, through walls or not.
 * The arithmetic of a led shot is in src/sim/lead-shot.test.ts; what is held
 * here is that the boss uses it, and that the pace ladder sets how much.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TILE, type TileId } from '../sim/tilemap';
import { clearArena, stepPast } from './arena-testkit';
import { devHooks as g } from './game.js';

interface Archer { x: number; y: number; bstate: string; volleyCD: number; bombCD: number; skeletonCD: number;
  orbitAngle: number; orbitRadius: number }
interface Bolt { x: number; y: number; vx: number; vy: number; blastRadius: number }
interface Figures { tileSize: number; canvasW: number; rows: number; darkArcherOrbitRadius: number }

const cfg = (): Figures => g.config() as unknown as Figures;
const boss = (): Archer => g.boss() as unknown as Archer;
const player = (): { x: number; y: number } => g.player() as unknown as { x: number; y: number };
const volley = (): Bolt[] => (g.hostileBolts() as Bolt[]).filter((b) => b.blastRadius === 0);

/** Opens the fight on bare ground: hero in the middle, the archer due east. */
function open(pace: string): void {
  g.setPace(pace);
  g.pick('archer');
  g.go('playing');
  g.generateMap('castle');
  clearArena();
  g.spawnBossNow(2);
  const p = player(), b = boss();
  p.x = cfg().canvasW / 2;
  p.y = (cfg().rows * cfg().tileSize) / 2;
  g.go('boss_fight');
  b.bstate = 'orbit';
  b.orbitAngle = 0;
  b.orbitRadius = cfg().darkArcherOrbitRadius;
  b.x = p.x + b.orbitRadius;
  b.y = p.y;
  // Only the volley is under test, so the bomb and the summons wait.
  b.bombCD = 999;
  b.skeletonCD = 999;
  b.volleyCD = 999;
}

/**
 * Lets the volley go, and reads its middle bolt against a straight aim.
 *
 * The step moves the hero, then looses, then moves the boss, so the straight
 * aim runs from where the boss stood before it to where the hero stands after.
 */
function loose(): { heading: number; direct: number } {
  boss().volleyCD = 0;
  const from = { x: boss().x, y: boss().y };
  stepPast(1);
  const bolts = volley();
  expect(bolts.length, 'a volley of three').toBe(3);
  const middle = bolts[1]!;
  return {
    heading: Math.atan2(middle.vy, middle.vx),
    direct: Math.atan2(player().y - from.y, player().x - from.x),
  };
}

/** Runs the hero straight down for a moment, then lets the volley go. */
function volleyAtARunner(): { heading: number; direct: number } {
  (g.keys() as Record<string, boolean>)['ArrowDown'] = true;
  stepPast(10);
  return loose();
}

/** Radians `heading` sits ahead of a hero running down, seen from the east. */
const ahead = ({ heading, direct }: { heading: number; direct: number }): number =>
  -Math.atan2(Math.sin(heading - direct), Math.cos(heading - direct));

describe('how the dark archer aims', () => {
  beforeEach(() => { g.healHero(); });
  afterEach(() => {
    (g.keys() as Record<string, boolean>)['ArrowDown'] = false;
    g.setPace('fast');
  });

  it('shoots at where the hero stands on calm', () => {
    open('calm');
    expect(ahead(volleyAtARunner())).toBeCloseTo(0, 5);
  });

  it('shoots ahead of a running hero on fast, and further ahead on nightmare', () => {
    open('fast');
    const fast = ahead(volleyAtARunner());
    open('nightmare');
    const nightmare = ahead(volleyAtARunner());
    expect(fast).toBeGreaterThan(0.05);
    expect(nightmare).toBeGreaterThan(fast);
  });

  it('shoots straight at a hero who stands still, on every rung', () => {
    for (const pace of g.paceOrder() as string[]) {
      open(pace);
      stepPast(2);
      expect(ahead(loose()), pace).toBeCloseTo(0, 5);
    }
  });

  it('circles at the distance the rung sets', () => {
    for (const pace of g.paceOrder() as string[]) {
      open(pace);
      boss().orbitRadius = 300;
      stepPast(240);
      const away = Math.hypot(boss().x - player().x, boss().y - player().y);
      expect(away, pace).toBeCloseTo(cfg().darkArcherOrbitRadius, 0);
      g.healHero();
    }
  });

  it('holds the volley behind a wall, and looses it the moment the wall is gone', () => {
    open('fast');
    const tiles = g.tiles() as { set: (row: number, col: number, tile: TileId) => void };
    const size = cfg().tileSize;
    const col = Math.floor((player().x + 64) / size), mid = Math.floor(player().y / size);
    const wall = (tile: TileId): void => {
      for (let row = mid - 6; row <= mid + 6; row++) tiles.set(row, col, tile);
    };
    wall(TILE.ROCK);
    boss().volleyCD = 0;
    stepPast(20);
    expect(volley().length, 'nothing flies into the rock').toBe(0);
    expect(g.bossPoseKey(), 'and the bow stays drawn').toBe('attack2');
    wall(TILE.EMPTY);
    stepPast(1);
    expect(volley().length).toBe(3);
  });
});
