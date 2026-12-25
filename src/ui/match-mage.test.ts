/**
 * The mage in a match: his blink and his storm, from a real world through the
 * real view. The two used to disagree about the ground after either.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { INTRO_TICKS } from '../net/match-intro';
import { EntityKind, type PlayerStart } from '../net/protocol';
import type { Transport } from '../net/transport';
import { Terrain } from '../sim/arena-map';
import { BattleWorld } from '../sim/battle-world';
import { hasButton, Button, type InputCommand } from '../sim/input';
import { noiseFor } from '../sim/noise';
import { Team } from '../sim/team';
import { DYNAMITE_BLAST_RADIUS, STORM_BLAST_RADIUS } from '../sim/weapons';
import { HUD_HEIGHT, MatchView } from './match-view';

/** A context that draws nothing and logs the circles and the words it was asked for. */
function recorder() {
  const radii: number[] = [];
  const words: string[] = [];
  const placed = new Map<string, number>();
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (obj, prop) => obj[prop] ?? ((...args: unknown[]): unknown => {
      if (prop === 'arc') radii.push(args[2] as number);
      if (prop === 'fillText') { words.push(args[0] as string); placed.set(args[0] as string, args[1] as number); }
      return { addColorStop: (): void => {}, width: 120, data: new Uint8ClampedArray(4) };
    }),
    set: (obj, prop, value): boolean => { obj[prop] = value; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, radii, words, placed };
}

beforeAll(() => {
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: (): unknown => ({ width: 0, height: 0, getContext: () => recorder().ctx }) },
  });
});
afterAll(() => { Reflect.deleteProperty(globalThis, 'document'); });

const TICK_MS = 1000 / 60;
const SEED = 7;

/** A mage at `x`, `y` in the forest, his world and his screen, stepped together. */
function mageAt(x: number, y: number) {
  const starts: PlayerStart[] = [
    { id: 0, character: 'wizard', team: Team.A, x, y },
    { id: 1, character: 'archer', team: Team.B, x: 1700, y: 1000 },
  ];
  const terrain = Terrain.fromSeed(SEED, noiseFor, 'forest');
  const world = new BattleWorld({ seed: SEED, mode: 'deathmatch', noise: noiseFor, terrain, starts });
  const { ctx, radii, words, placed } = recorder();
  let now = 1000;
  let tick = INTRO_TICKS;
  let sent: InputCommand | undefined;
  const view = new MatchView({
    ctx, canvasW: 1760, canvasH: 1120, starts, you: 0, mode: 'deathmatch', win: { kind: 'frags', target: 10 },
    seed: SEED, mapKind: 'forest', now: () => now,
    transport: { send: (m: { cmd: InputCommand }) => { sent = m.cmd; } } as unknown as Transport,
  });
  const body = () => world.snapshot().find((e) => e.id === 0)!;
  const show = () => view.apply({
    tick, entities: world.snapshot(), acks: [{ id: 0, seq: sent?.seq ?? 0 }], scores: { a: 0, b: 0 },
  });
  show();
  /** Runs `ticks` with `keys` held, aiming `dx`, `dy` from the body. */
  const run = (ticks: number, keys: Record<string, boolean> = {}, dx = 300, dy = 0): void => {
    for (let i = 0; i < ticks; i++) {
      radii.length = 0;
      words.length = 0;
      now += TICK_MS;
      const at = body();
      sent = undefined;
      view.frame(keys, { x: at.x + dx, y: at.y + dy + HUD_HEIGHT, fire: false, special: false });
      if (sent) world.step(1 / 60, new Map([[0, sent as InputCommand]]));
      tick++;
      show();
    }
  };
  /** Tiles the screen and the server disagree about. */
  const differ = (): number => {
    let n = 0;
    const { map } = terrain;
    for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) if (map.get(r, c) !== view.ground.map.get(r, c)) n++;
    return n;
  };
  return { run, body, differ, radii, words, placed, held: () => sent !== undefined && hasButton(sent, Button.SNIPE) };
}

/** An open spot in the forest with cover within `near` of it and room to blink right. */
function spotByCover(near: number): { x: number; y: number } {
  const t = Terrain.fromSeed(SEED, noiseFor, 'forest');
  for (let y = 240; y < 900; y += 32) {
    for (let x = 240; x < 1300; x += 32) {
      const clear = Array.from({ length: 18 }, (_, i) => i * 10).every((d) =>
        [-14, 0, 14].every((o) => t.walkable(x + d, y + o) && t.walkable(x - 14, y + o)));
      const cover = [60, 72].some((d) => d < near && (!t.walkable(x + 160, y + d) || !t.walkable(x + 160, y - d)));
      if (clear && cover) return { x, y };
    }
  }
  throw new Error('no such spot in this forest');
}

describe('the mage in a match', () => {
  it('blinks, and leaves the trees where he lands standing on his own screen', () => {
    const at = spotByCover(DYNAMITE_BLAST_RADIUS);
    const mage = mageAt(at.x, at.y);
    mage.run(2);
    mage.run(6, { Shift: true });
    expect(mage.held()).toBe(true);
    expect(mage.body().x - at.x).toBeGreaterThan(150);
    mage.run(60);
    expect(mage.differ()).toBe(0);
  });

  it('casts a storm that is drawn at the reach it hits, and clears the ground it clears', () => {
    const at = spotByCover(DYNAMITE_BLAST_RADIUS);
    const mage = mageAt(at.x, at.y);
    mage.run(2);
    mage.run(10, { f: true });
    mage.run(6);
    expect(mage.radii).toContain(STORM_BLAST_RADIUS);
    mage.run(60);
    expect(mage.radii).not.toContain(STORM_BLAST_RADIUS);
    expect(mage.differ()).toBe(0);
  });

  it('counts the blink down where the storm is counted', () => {
    const at = spotByCover(DYNAMITE_BLAST_RADIUS);
    const mage = mageAt(at.x, at.y);
    const line = () => mage.words.find((w) => w.startsWith('HP')) ?? '';
    mage.run(2);
    expect(line()).toContain('BLINK READY');
    mage.run(6, { Shift: true });
    expect(line()).toContain('BLINK 6');
    mage.run(300);
    expect(line()).toContain('BLINK 1');
    mage.run(66);
    expect(line()).toContain('BLINK READY');
  });

  it('says so when there is no room to land, and stays ready', () => {
    const mage = mageAt(304, 304);
    // Walk into the wall of the map, then blink at it.
    mage.run(420, { a: true }, -300);
    const from = mage.body().x;
    mage.run(4, { Shift: true }, -300);
    expect(mage.body().x).toBe(from);
    expect(mage.words).toContain('NOWHERE TO LAND');
    // Whole on the canvas: the words are 120 px wide here and he stands closer than half that.
    expect(from).toBeLessThan(60);
    expect(mage.placed.get('NOWHERE TO LAND')).toBeGreaterThanOrEqual(60);
    expect(mage.words.find((w) => w.startsWith('HP'))).toContain('BLINK READY');
    mage.run(90, {}, -300);
    expect(mage.words).not.toContain('NOWHERE TO LAND');
  });

  it('puts no blast on the wire for a pulse that breaks no ground', () => {
    const starts: PlayerStart[] = [{ id: 0, character: 'wizard', team: Team.A, x: 304, y: 304 }];
    const world = new BattleWorld({ seed: SEED, mode: 'deathmatch', noise: noiseFor, mapKind: 'bastion', starts });
    world.step(1 / 60, new Map([[0, { seq: 1, buttons: Button.SNIPE, aimAngle: 0 }]]));
    expect(world.snapshot().find((e) => e.id === 0)!.x).toBeGreaterThan(400);
    expect(world.snapshot().filter((e) => e.kind === EntityKind.BLAST)).toEqual([]);
  });
});
