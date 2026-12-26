/**
 * The mage in a match, and every blast that is not a stick of dynamite, from a
 * real world through the real view. The two used to disagree about the ground
 * after each of them.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { INTRO_TICKS } from '../net/match-intro';
import { EntityKind, type CharacterKind, type PlayerStart, type Snapshot } from '../net/protocol';
import type { Transport } from '../net/transport';
import { Terrain } from '../sim/arena-map';
import { BattleWorld } from '../sim/battle-world';
import { hasButton, Button, type InputCommand } from '../sim/input';
import { noiseFor } from '../sim/noise';
import { Team } from '../sim/team';
import { DYNAMITE_BLAST_RADIUS, STORM_BLAST_RADIUS, WHIRLWIND_BLAST_RADIUS } from '../sim/weapons';
import { HUD_HEIGHT, MatchView } from './match-view';

/** A context that draws nothing and logs the circles and the words it was asked for. */
function recorder() {
  const radii: number[] = [];
  const words: string[] = [];
  const placed = new Map<string, number>();
  // A ring is many square marks in one shape: its radius is half its width.
  let left = Infinity, right = -Infinity;
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (obj, prop) => obj[prop] ?? ((...args: unknown[]): unknown => {
      if (prop === 'arc') radii.push(args[2] as number);
      if (prop === 'beginPath') { left = Infinity; right = -Infinity; }
      if (prop === 'rect') { left = Math.min(left, args[0] as number); right = Math.max(right, (args[0] as number) + (args[2] as number)); }
      if (prop === 'fill' && right > left) radii.push((right - left) / 2);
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

/** A mage at `x`, `y` in the forest. See `heroAt`. */
const mageAt = (x: number, y: number, lag = 0) => heroAt('wizard', x, y, lag);

/**
 * A hero at `x`, `y` in the forest, his world and his screen, stepped together.
 * What one sends the other arrives `lag` ticks later.
 */
function heroAt(character: CharacterKind, x: number, y: number, lag = 0) {
  const starts: PlayerStart[] = [
    { id: 0, character, team: Team.A, x, y },
    { id: 1, character: 'archer', team: Team.B, x: 1700, y: 1000 },
  ];
  const terrain = Terrain.fromSeed(SEED, noiseFor, 'forest');
  const world = new BattleWorld({ seed: SEED, mode: 'deathmatch', noise: noiseFor, terrain, starts });
  const { ctx, radii, words, placed } = recorder();
  let now = 1000;
  let tick = INTRO_TICKS;
  let sent: InputCommand | undefined;
  const heard: string[] = [];
  const view = new MatchView({
    ctx, canvasW: 1760, canvasH: 1120, starts, you: 0, mode: 'deathmatch', win: { kind: 'frags', target: 10 },
    seed: SEED, mapKind: 'forest', now: () => now, play: (cue) => heard.push(cue),
    transport: { send: (m: { cmd: InputCommand }) => { sent = m.cmd; } } as unknown as Transport,
  });
  const body = () => world.snapshot().find((e) => e.id === 0)!;
  /** Commands on their way to the server, and snapshots on their way back. */
  const up: { due: number; cmd: InputCommand }[] = [];
  const down: { due: number; snap: Snapshot }[] = [];
  /** The newest command the server has, which is the only one it runs. */
  let latest: InputCommand | undefined;
  let heldUpTo = 0;
  const show = (): void => {
    const acks = [{ id: 0, seq: latest?.seq ?? 0 }];
    down.push({ due: tick + lag, snap: { tick, entities: world.snapshot(), acks, scores: { a: 0, b: 0 } } });
    while (down[0] && down[0].due <= tick) view.apply(down.shift()!.snap);
  };
  show();
  /** Holds every command sent in the next `ticks` back, to arrive in one burst. */
  const stall = (ticks: number): void => { heldUpTo = tick + ticks; };
  /** Runs `ticks` with `keys` held, aiming `dx`, `dy` from the body. */
  const run = (ticks: number, keys: Record<string, boolean> = {}, dx = 300, dy = 0): void => {
    for (let i = 0; i < ticks; i++) {
      radii.length = 0;
      words.length = 0;
      now += TICK_MS;
      const at = body();
      sent = undefined;
      view.frame(keys, { x: at.x + dx, y: at.y + dy + HUD_HEIGHT, fire: false, special: false });
      if (sent) up.push({ due: Math.max(tick + lag, heldUpTo), cmd: sent });
      while (up[0] && up[0].due <= tick) latest = up.shift()!.cmd;
      if (latest) world.step(1 / 60, new Map([[0, latest]]));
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
  return { run, stall, body, differ, radii, words, placed, heard, held: () => sent !== undefined && hasButton(sent, Button.SNIPE) };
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

/** The first `count` spots in the forest a hero can stand on, a few tiles apart. */
function openSpots(count: number): { x: number; y: number }[] {
  const t = Terrain.fromSeed(SEED, noiseFor, 'forest');
  const spots: { x: number; y: number }[] = [];
  for (let y = 400; y < 1000; y += 150) {
    for (let x = 200; x < 1500; x += 150) if (t.walkable(x, y)) spots.push({ x, y });
  }
  return spots.slice(0, count);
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
    expect(mage.heard).toEqual(['storm']);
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

  it('starts the count again for a blink pressed just before the screen says ready', () => {
    const at = spotByCover(DYNAMITE_BLAST_RADIUS);
    const mage = mageAt(at.x, at.y, 3);
    const line = () => mage.words.find((w) => w.startsWith('HP')) ?? '';
    mage.run(8);
    mage.run(12, { Shift: true });
    for (let i = 0; i < 400 && !line().includes('BLINK 1'); i++) mage.run(1);
    mage.run(57);
    expect(line()).toContain('BLINK 1');
    const from = mage.body().x;
    mage.run(12, { Shift: true }, -300);
    expect(from - mage.body().x).toBeGreaterThan(100);
    expect(line()).toContain('BLINK 6');
  });

  it('does not blame the ground for a tap the server never ran', () => {
    const at = spotByCover(DYNAMITE_BLAST_RADIUS);
    const mage = mageAt(at.x, at.y);
    mage.run(2);
    const from = mage.body().x;
    mage.stall(8);
    mage.run(3, { Shift: true });
    const said: string[] = [];
    for (let i = 0; i < 20; i++) { mage.run(1); said.push(...mage.words); }
    expect(mage.body().x).toBe(from);
    expect(said).not.toContain('NOWHERE TO LAND');
  });

  it('puts no blast on the wire for a pulse that breaks no ground', () => {
    const starts: PlayerStart[] = [{ id: 0, character: 'wizard', team: Team.A, x: 304, y: 304 }];
    const world = new BattleWorld({ seed: SEED, mode: 'deathmatch', noise: noiseFor, mapKind: 'bastion', starts });
    world.step(1 / 60, new Map([[0, { seq: 1, buttons: Button.SNIPE, aimAngle: 0 }]]));
    expect(world.snapshot().find((e) => e.id === 0)!.x).toBeGreaterThan(400);
    expect(world.snapshot().filter((e) => e.kind === EntityKind.BLAST)).toEqual([]);
  });
});

describe('the size of a blast in a match', () => {
  /** The widest circle drawn in `ticks` more, with `keys` held. */
  const widest = (hero: ReturnType<typeof heroAt>, ticks: number, keys: Record<string, boolean>): number => {
    let most = 0;
    for (let i = 0; i < ticks; i++) { hero.run(1, keys, 0, -300); most = Math.max(most, ...hero.radii); }
    return most;
  };

  it('clears for a whirlwind the ground the whirlwind cleared, and no more', () => {
    const at = spotByCover(DYNAMITE_BLAST_RADIUS);
    const knight = heroAt('knight', at.x, at.y);
    knight.run(2);
    knight.run(4, { f: true });
    // Walking while it turns, past enough cover to tell one reach from another.
    expect(widest(knight, 176, { d: true })).toBeLessThanOrEqual(WHIRLWIND_BLAST_RADIUS);
    expect(knight.body().x - at.x).toBeGreaterThan(100);
    knight.run(10);
    expect(knight.differ()).toBe(0);
  });

  it('clears for the shock combo the wider ground the combo cleared', () => {
    let wide = 0;
    for (const { x, y } of openSpots(12)) {
      const sapper = heroAt('sapper', x, y);
      sapper.run(2);
      sapper.run(1, { ' ': true }, 0, -300);
      sapper.run(20, {}, 0, -300);
      sapper.run(1, { Shift: true }, 0, -300);
      wide = Math.max(wide, widest(sapper, 80, {}));
      expect(sapper.differ(), `from ${x}, ${y}`).toBe(0);
    }
    // The combo went off, or this measured an ordinary charge each time.
    expect(wide).toBeGreaterThan(DYNAMITE_BLAST_RADIUS);
  });
});
