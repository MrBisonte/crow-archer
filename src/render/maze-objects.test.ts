/**
 * The maze's objects: that every state has its own drawing, that nothing in one
 * is too thin to reach the screen, and that the game's own render draws them.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { boot, devHooks as g } from '../legacy/game.js';
import {
  chestCanvas, chestGrid, discGrid, doorCanvas, doorGrid, FLAME_FRAMES, flameCanvas, flameFrame, flameGrid, keyGrid, lockState,
  plateCanvas, plateGrid, shadowGrid, torchCanvas, torchGrid,
} from './maze-objects';
import { MISSING } from './paint-kit';
import type { PixelGrid } from './pixel-grid';

const SILVER = '#D0D8E8', GOLD = '#FFB400';

const GRIDS: readonly (readonly [string, () => PixelGrid])[] = [
  ['the shut chest', () => chestGrid('shut')], ['the open chest', () => chestGrid('open')],
  ['the shut door', () => doorGrid('shut')], ['the open door', () => doorGrid('open')], ['the lock plate', () => plateGrid()],
  ['the silver key', () => keyGrid('silver', SILVER)], ['the golden key', () => keyGrid('golden', GOLD)],
  ['the cold torch', () => torchGrid('cold')], ['the lit torch', () => torchGrid('lit')],
  ...Array.from({ length: FLAME_FRAMES }, (_, i) => [`flame ${i}`, () => flameGrid(i)] as const),
];

/** Cells that lie in no filled 2x2 block: marks one cell wide, which the canvas deletes on the way down. */
function thinCells(grid: PixelGrid): string[] {
  const on = (x: number, y: number): boolean => (grid[y]?.[x] ?? null) !== null;
  const block = (x: number, y: number): boolean => on(x, y) && on(x + 1, y) && on(x, y + 1) && on(x + 1, y + 1);
  return grid.flatMap((row, y) => row.flatMap((c, x) =>
    c === null || block(x, y) || block(x - 1, y) || block(x, y - 1) || block(x - 1, y - 1) ? [] : [`${x},${y}`]));
}

describe('the maze objects as grids', () => {
  it.each(GRIDS)('draws %s with no unknown letter, no thin mark, and rows of one length', (_name, grid) => {
    const cells = grid();
    expect(cells.flat()).not.toContain(MISSING);
    expect(new Set(cells.map((row) => row.length)).size).toBe(1);
    expect(thinCells(cells)).toEqual([]);
  });

  it.each(GRIDS)('builds %s once', (_name, grid) => {
    expect(grid()).toBe(grid());
  });

  it('gives every state and every flame frame its own drawing', () => {
    expect(new Set(GRIDS.map(([, grid]) => JSON.stringify(grid()))).size).toBe(GRIDS.length);
    expect(FLAME_FRAMES).toBeGreaterThanOrEqual(4);
  });

  it('keeps a key apart by its colour as well as its shape', () => {
    expect(keyGrid('silver', SILVER)).not.toBe(keyGrid('silver', GOLD));
    expect(keyGrid('golden', GOLD).flat()).toContain(GOLD);
  });

  it('reads a lock from the run, and steps the flame through every frame in order', () => {
    expect([lockState(false), lockState(true)]).toEqual(['shut', 'open']);
    expect(Array.from({ length: FLAME_FRAMES + 1 }, (_, i) => flameFrame(i + 0.4))).toEqual([...Array(FLAME_FRAMES).keys(), 0]);
    expect(flameFrame(-0.5)).toBe(FLAME_FRAMES - 1);
  });

  it('fills a disc and a shadow to the edge of their frames and no further', () => {
    for (const grid of [discGrid(10, GOLD), shadowGrid(11, 3)]) {
      expect(grid[0]!.some((c) => c !== null)).toBe(true);
      expect(grid[0]![0]).toBeNull();
    }
  });
});

/** A canvas context that remembers the images drawn into it, and where. */
interface Drawn { readonly image: unknown; readonly alpha: unknown; readonly blur: unknown }

function fakeCanvas(): { canvas: unknown; drawn: Drawn[] } {
  const drawn: Drawn[] = [];
  const state: Record<string | symbol, unknown> = { globalAlpha: 1, shadowBlur: 0 };
  const ctx = new Proxy(state, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      return (...args: unknown[]): unknown => {
        if (prop === 'drawImage') drawn.push({ image: args[0], alpha: obj.globalAlpha, blur: obj.shadowBlur });
        return { addColorStop: (): void => {}, width: 0 };
      };
    },
  });
  const canvas = { width: 0, height: 0, style: {}, getContext: () => ctx, addEventListener: (): void => {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1, height: 1 }) };
  return { canvas, drawn };
}

describe('the maze objects in a frame of the game', () => {
  const screen = fakeCanvas();
  const names = ['document', 'window', 'location', 'localStorage', 'requestAnimationFrame'] as const;
  const before = new Map(names.map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)]));

  beforeAll(() => {
    const listen = { addEventListener: (): void => {}, removeEventListener: (): void => {} };
    const fakes: Record<(typeof names)[number], unknown> = {
      document: { ...listen, hidden: false, body: { style: {} }, getElementById: () => screen.canvas, createElement: () => fakeCanvas().canvas },
      window: { ...listen, innerWidth: 1760, innerHeight: 1156, devicePixelRatio: 1 },
      location: { search: '' },
      localStorage: { getItem: () => null, setItem: (): void => {} },
      requestAnimationFrame: () => 0,
    };
    for (const n of names) Object.defineProperty(globalThis, n, { configurable: true, writable: true, value: fakes[n] });
    boot();
    g.takeClock();
    g.pick('archer');
    g.go('playing');
    g.generateMap('maze');
    g.respawnPlayer();
  });

  afterAll(() => {
    for (const [n, own] of before) if (own) Object.defineProperty(globalThis, n, own); else Reflect.deleteProperty(globalThis, n);
  });

  /** One real frame with the hero standing at a point, and the images it put on the screen. */
  function frameAt(at: { x: number; y: number }): Drawn[] {
    const hero = g.player() as { x: number; y: number };
    hero.x = at.x; hero.y = at.y;
    // The step is taken by itself. step() runs one through the loop's
    // accumulator, where rounding sometimes leaves a frame with no step in it,
    // and such a frame draws the sight of the tile the hero stood on before.
    g.stepSim(1);
    screen.drawn.length = 0;
    g.step(1);
    return [...screen.drawn];
  }

  const has = (drawn: Drawn[], canvas: unknown): boolean => drawn.some((d) => d.image === canvas);

  it('draws the shut chest from anywhere and the shut door in sight, each with its gold glow', () => {
    const { chest, door } = g.maze()!;
    const glowOf = (drawn: Drawn[], canvas: unknown): unknown => drawn.find((d) => d.image === canvas)?.blur;
    const byDoor = frameAt(door);
    expect(glowOf(byDoor, chestCanvas('shut').canvas)).toBeGreaterThan(0);
    expect(glowOf(byDoor, plateCanvas().canvas)).toBeGreaterThan(0);
    // The door itself is stone and timber: only the plate a key opens glows.
    expect(glowOf(byDoor, doorCanvas('shut').canvas)).toBe(0);
    expect(glowOf(frameAt(chest), chestCanvas('shut').canvas)).toBeGreaterThan(0);
  });

  it('draws a torch cold until it is struck, then burning through all its frames', () => {
    const at = g.maze()!.torches[0]!;
    expect(has(frameAt(at), torchCanvas('cold').canvas)).toBe(true);
    (g.keys() as Record<string, boolean>)[(g.config() as { keys: { use: string } }).keys.use] = true;
    frameAt(at);
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const drawn = frameAt(at);
      expect(has(drawn, torchCanvas('lit').canvas)).toBe(true);
      for (let f = 0; f < FLAME_FRAMES; f++) if (has(drawn, flameCanvas(f).canvas)) seen.add(f);
    }
    expect(seen.size).toBe(FLAME_FRAMES);
  });

  it('draws the chest open once its key is spent on it', () => {
    g.giveMazeKeys();
    const { chest } = g.maze()!;
    frameAt(chest);
    const drawn = frameAt(chest);
    expect(g.maze()!.chestOpened).toBe(true);
    expect(has(drawn, chestCanvas('open').canvas)).toBe(true);
    expect(drawn.find((d) => d.image === chestCanvas('open').canvas)?.blur).toBe(0);
  });
});
