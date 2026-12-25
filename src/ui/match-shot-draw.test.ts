/**
 * Where a match draws a shot: out of the shooter's weapon, then on the line the
 * server flies it along. A real world feeds the real view, and the drawing is
 * read off the commands it sends.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { INTRO_TICKS } from '../net/match-intro';
import { EntityKind, type PlayerStart } from '../net/protocol';
import type { Transport } from '../net/transport';
import { SETTLE_SECS } from '../render/shot-lift';
import { weaponHeight } from '../render/characters';
import { MAP_COLS, MAP_ROWS, Terrain } from '../sim/arena-map';
import { BattleWorld } from '../sim/battle-world';
import { Button } from '../sim/input';
import { Team } from '../sim/team';
import { TileMap } from '../sim/tilemap';
import { HUD_HEIGHT, MatchView } from './match-view';

type Point = { readonly x: number; readonly y: number };

/** A context that draws nothing and logs where it was translated to. */
function recorder(): { ctx: CanvasRenderingContext2D; moves: Point[] } {
  const moves: Point[] = [];
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (obj, prop) => obj[prop] ?? ((...args: number[]): unknown => {
      if (prop === 'translate') moves.push({ x: args[0]!, y: args[1]! });
      return { addColorStop: (): void => {}, width: 0, data: new Uint8ClampedArray(4) };
    }),
    set: (obj, prop, value): boolean => { obj[prop] = value; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, moves };
}

beforeAll(() => {
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: (): unknown => ({ width: 0, height: 0, getContext: () => recorder().ctx }) },
  });
});
afterAll(() => { Reflect.deleteProperty(globalThis, 'document'); });

const TICK = 1000 / 60;

/**
 * Fires one shot and returns how far above its true place it is drawn, frame
 * by frame. The true place is where the world had it at the same x, since the
 * view draws the past and a wizard's bolt bends toward a target.
 */
function heights(character: PlayerStart['character']): number[] {
  const starts: PlayerStart[] = [
    { id: 0, character, team: Team.A, x: 200, y: 400 },
    { id: 1, character: 'archer', team: Team.B, x: 1500, y: 700 },
  ];
  const world = new BattleWorld({
    seed: 7, mode: 'deathmatch', noise: () => null, terrain: new Terrain(new TileMap(MAP_ROWS, MAP_COLS)), starts,
  });
  const { ctx, moves } = recorder();
  let now = 1000;
  const view = new MatchView({
    ctx, canvasW: 1760, canvasH: 1104, transport: { send: () => {} } as unknown as Transport,
    starts, you: 1, mode: 'deathmatch', win: { kind: 'frags', target: 10 }, seed: 7, mapKind: 'forest', now: () => now,
  });
  const flown: Point[] = [];
  const out: number[] = [];
  for (let i = 1; i <= 40; i++) {
    world.step(1 / 60, new Map([[0, { seq: i, buttons: i === 5 ? Button.FIRE : 0, aimAngle: 0 }]]));
    const entities = world.snapshot();
    view.apply({ tick: INTRO_TICKS + i, entities, acks: [], scores: [0, 0] } as unknown as Parameters<MatchView['apply']>[0]);
    now += TICK;
    moves.length = 0;
    view.frame({});
    const shot = entities.find((e) => e.kind === EntityKind.PROJECTILE);
    if (shot) flown.push({ x: shot.x, y: shot.y });
    for (const at of flown) {
      const drawn = moves.find((m) => Math.abs(m.x - at.x) < 0.5);
      if (drawn) out.push(at.y + HUD_HEIGHT - drawn.y);
    }
  }
  return out;
}

describe('a shot in a match', () => {
  for (const character of ['archer', 'wizard'] as const) {
    it(`leaves the ${character}'s weapon and settles onto its line`, () => {
      const above = heights(character);
      const settled = Math.ceil(SETTLE_SECS * 60) + 1;
      expect(above.length).toBeGreaterThan(settled);
      expect(above[0]).toBeGreaterThan(weaponHeight(character) * 0.7);
      expect(above[0]).toBeLessThanOrEqual(weaponHeight(character));
      expect(above[settled]).toBeCloseTo(0, 0);
    });
  }
});
