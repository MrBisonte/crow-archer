/**
 * What the bosses know on each rung, driven through the real fights.
 *
 * On CALM every boss fights the way he shipped. On FAST and NIGHTMARE some
 * bombs and charges go where a running hero will be, and the dark archer steps
 * off a shot and looks for a clear one. The arithmetic is in
 * src/sim/lead-shot.test.ts and src/sim/orbit-turns.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHARACTER_STATS } from '../sim/arena';
import { TILE, type TileId } from '../sim/tilemap';
import { openBossFight, stepPast } from './arena-testkit';
import { devHooks as g } from './game.js';

interface Boss { kind: string; x: number; y: number; hp: number; bstate: string; stateTimer: number;
  orbitAngle: number; volleyCD: number; bombCD: number; whirlwindCD: number; screchCD: number;
  chargeTarget: { x: number; y: number } | null; charge: number; chargeCD: number; chargeAngle: number;
  burnTimer: number }
interface Bomb { vx: number; vy: number; life: number; blastRadius: number }

const KING = 1, ARCHER = 2, KNIGHT = 3, COMMANDER = 5;
const RUNGS_THAT_SCHEME = ['fast', 'nightmare'];

const cfg = (): Record<string, number> => g.config() as unknown as Record<string, number>;
const fig = (key: string): number => {
  const v = cfg()[key];
  if (v === undefined) throw new Error('CONFIG has no figure named ' + key);
  return v;
};
const boss = (): Boss => g.boss() as unknown as Boss;
const player = (): { x: number; y: number } => g.player() as unknown as { x: number; y: number };
const keys = (): Record<string, boolean> => g.keys() as Record<string, boolean>;

function open(pace: string, stage: number, radius = 180, hero = 'archer'): void {
  openBossFight(pace, stage, radius, hero);
  boss().volleyCD = 999;
  boss().bombCD = 999;
  boss().whirlwindCD = 999;
  boss().screchCD = 999;
}

/** Every roll the game makes from here on comes up `value`. */
const rollAlways = (value: number) => vi.spyOn(Math, 'random').mockReturnValue(value);

/** Runs the hero straight down long enough for his speed to be read. */
function runDown(): void { keys()['ArrowDown'] = true; stepPast(10); }

/** Radians `heading` is turned from the line to where the hero stands. */
function offLine(heading: number, from: { x: number; y: number }): number {
  const direct = Math.atan2(player().y - from.y, player().x - from.x);
  return Math.abs(Math.atan2(Math.sin(heading - direct), Math.cos(heading - direct)));
}

beforeEach(() => { g.healHero(); });
afterEach(() => { vi.restoreAllMocks(); keys()['ArrowDown'] = false; g.setPace('fast'); });

describe('the dark archer\'s bomb', () => {
  /** Throws one at a hero running down, and hands it back with its aim. */
  function bomb(): { off: number; life: number } {
    boss().bombCD = 0;
    const from = { x: boss().x, y: boss().y };
    stepPast(1);
    const thrown = (g.hostileBolts() as Bomb[]).find((b) => b.blastRadius > 0);
    if (!thrown) throw new Error('he threw nothing');
    return { off: offLine(Math.atan2(thrown.vy, thrown.vx), from), life: thrown.life };
  }

  it('lands ahead of a running hero on some throws, and bursts where it meets him', () => {
    for (const pace of RUNGS_THAT_SCHEME) {
      open(pace, ARCHER);
      rollAlways(0);
      runDown();
      const at = bomb();
      expect(at.off, pace).toBeGreaterThan(0.2);
      expect(at.life, pace).toBeLessThanOrEqual(fig('darkArcherBombFuse'));
      vi.restoreAllMocks();
    }
  });

  it('goes ahead of every hero, the one who outruns it included', () => {
    for (const hero of Object.keys(CHARACTER_STATS)) {
      open('fast', ARCHER, 180, hero);
      rollAlways(0);
      runDown();
      expect(bomb().off, hero).toBeGreaterThan(0.2);
      vi.restoreAllMocks();
    }
    expect(CHARACTER_STATS.ranger.speed, 'or this covers nobody').toBeGreaterThan(fig('darkArcherBombSpeed'));
  });

  it('goes where a hero lands from a blink, not on down the same line', () => {
    open('fast', ARCHER);
    rollAlways(0);
    stepPast(2);
    player().y += 120;
    expect(bomb().off).toBeCloseTo(0, 5);
  });

  it('bursts sooner at a hero who runs to meet it', () => {
    open('fast', ARCHER);
    rollAlways(0);
    boss().orbitAngle = Math.PI / 2; // below him, and he runs down
    runDown();
    const gap = boss().y - player().y;
    expect(gap, 'the archer is in his way').toBeGreaterThan(80);
    expect(bomb().life).toBeLessThan(gap / fig('darkArcherBombSpeed'));
  });

  it('goes where he stands on the others, with its whole fuse', () => {
    open('fast', ARCHER);
    rollAlways(0.99);
    runDown();
    const at = bomb();
    expect(at.off).toBeCloseTo(0, 5);
    expect(at.life).toBeGreaterThan(fig('darkArcherBombFuse') - 0.05);
  });

  it('always goes where he stands on calm', () => {
    open('calm', ARCHER);
    rollAlways(0);
    runDown();
    expect(bomb().off).toBeCloseTo(0, 5);
  });
});

describe('a boss who charges', () => {
  /** Starts one charge at a hero running down, and says how far off him it aims. */
  function chargeOff(stage: number): number {
    const from = { x: boss().x, y: boss().y };
    if (stage === COMMANDER) {
      boss().chargeCD = 0;
      stepPast(1);
      return offLine(boss().chargeAngle, from);
    }
    boss().stateTimer = 999;
    stepPast(1);
    const at = boss().chargeTarget;
    if (!at) throw new Error('he never charged');
    return offLine(Math.atan2(at.y - boss().y, at.x - boss().x), boss());
  }

  for (const [name, stage] of [['the crow king', KING], ['the dark knight', KNIGHT], ['the commander', COMMANDER]] as const) {
    it(name + ' rides ahead of a running hero on some charges and at him on the others', () => {
      for (const pace of RUNGS_THAT_SCHEME) {
        open(pace, stage);
        rollAlways(0);
        runDown();
        expect(chargeOff(stage), pace + ', ahead').toBeGreaterThan(0.1);
        vi.restoreAllMocks();
        open(pace, stage);
        rollAlways(0.99);
        runDown();
        expect(chargeOff(stage), pace + ', at him').toBeCloseTo(0, 5);
        vi.restoreAllMocks();
      }
    });

    it(name + ' always rides at him on calm', () => {
      open('calm', stage);
      rollAlways(0);
      runDown();
      expect(chargeOff(stage)).toBeCloseTo(0, 5);
    });
  }

  it('the dark knight pays for it with a slower charge', () => {
    const speed = (pace: string): number => {
      open(pace, KNIGHT, 400);
      boss().stateTimer = 999;
      stepPast(1);
      const from = { x: boss().x, y: boss().y };
      stepPast(1);
      return Math.hypot(boss().x - from.x, boss().y - from.y) * 60;
    };
    const calm = speed('calm');
    expect(calm).toBeCloseTo(fig('darkKnightChargeSpeed'), 3);
    for (const pace of RUNGS_THAT_SCHEME) {
      const here = speed(pace);
      expect(here, pace).toBeCloseTo(fig('darkKnightChargeSpeed'), 3);
      expect(here, pace).toBeLessThan(calm);
    }
  });

  it('does not wait for the hero outside the arena', () => {
    open('nightmare', KNIGHT);
    rollAlways(0);
    const floor = fig('rows') * fig('tileSize');
    player().y = floor - 110;
    boss().orbitAngle = -Math.PI / 2; // above him, and he runs down
    const before = player().y;
    runDown();
    expect(player().y - before, 'he is still running').toBeGreaterThan(20);
    boss().stateTimer = 999;
    stepPast(1);
    // 60 px past the hero is how far every charge overshoots.
    expect(boss().chargeTarget!.y).toBeCloseTo(floor + 60, 0);
  });
});

describe('the dark archer\'s footwork', () => {
  /** Looses one shot from the hero at the archer, and says how far round he went. */
  function turnUnderFire(extra: Record<string, unknown> = {}): { turned: number; hurt: number } {
    const b = boss(), p = player(), angle = Math.atan2(b.y - p.y, b.x - p.x);
    const before = { hp: b.hp, angle: b.orbitAngle };
    (g.arrows() as unknown[]).push({ x: p.x, y: p.y, vx: Math.cos(angle) * 500, vy: Math.sin(angle) * 500,
      life: 1, angle, type: 'normal', pierce: 0, ...extra });
    stepPast(24);
    return { turned: Math.abs(boss().orbitAngle - before.angle), hurt: before.hp - boss().hp };
  }

  it('steps off the line of a shot on fast and nightmare, and then must wait', () => {
    for (const pace of RUNGS_THAT_SCHEME) {
      open(pace, ARCHER);
      expect(turnUnderFire().hurt, pace + ', the first shot').toBe(0);
      expect(turnUnderFire().hurt, pace + ', the next').toBeGreaterThan(0);
    }
  });

  it('is hit by the first shot on calm', () => {
    open('calm', ARCHER);
    expect(turnUnderFire().hurt).toBeGreaterThan(0);
  });

  it('dodges slower while he burns', () => {
    const turned = (burn: number): number => {
      open('fast', ARCHER);
      boss().burnTimer = burn;
      return turnUnderFire().turned;
    };
    expect(turned(5)).toBeLessThan(turned(0) * 0.9);
  });

  it('does not spend the dodge on an ally\'s shot', () => {
    open('fast', ARCHER);
    turnUnderFire({ allied: true, damage: 0 });
    expect(turnUnderFire().hurt).toBe(0);
  });

  /** Stands rock between him and the hero, open only above the hero's row. */
  function blockTheView(): void {
    const tiles = g.tiles() as { set: (row: number, col: number, tile: TileId) => void };
    const size = fig('tileSize'), col = Math.floor((player().x + 64) / size), row = Math.floor(player().y / size);
    for (let r = row - 1; r <= row + 8; r++) tiles.set(r, col, TILE.ROCK);
  }

  it('turns back toward a clear shot when rock keeps his bow drawn', () => {
    for (const pace of RUNGS_THAT_SCHEME) {
      open(pace, ARCHER);
      blockTheView();
      boss().volleyCD = 0;
      stepPast(20);
      expect(boss().orbitAngle, pace).toBeLessThan(0);
    }
  });

  it('keeps circling the same way on calm', () => {
    open('calm', ARCHER);
    blockTheView();
    boss().volleyCD = 0;
    stepPast(20);
    expect(boss().orbitAngle).toBeGreaterThan(0);
  });
});
