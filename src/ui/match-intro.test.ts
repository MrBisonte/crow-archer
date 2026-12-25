/** The start of a match as one player gets it: what is sent, and what is on screen. */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { INTRO_TICKS } from '../net/match-intro';
import type { ClientMessage, PlayerStart, Snapshot } from '../net/protocol';
import type { Transport } from '../net/transport';
import { Button } from '../sim/input';
import { Team } from '../sim/team';
import { MatchView } from './match-view';

/** A context that draws nothing and keeps every string. */
function recorder(): { ctx: CanvasRenderingContext2D; said: string[] } {
  const said: string[] = [];
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (obj, prop) => obj[prop] ?? ((...args: unknown[]): unknown => {
      if (prop === 'fillText') said.push(args[0] as string);
      return { addColorStop: (): void => {}, width: 0, data: new Uint8ClampedArray(4) };
    }),
    set: (obj, prop, value): boolean => { obj[prop] = value; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, said };
}

beforeAll(() => {
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: (): unknown => ({ width: 0, height: 0, getContext: () => recorder().ctx }) },
  });
});
afterAll(() => { Reflect.deleteProperty(globalThis, 'document'); });

const starts: PlayerStart[] = [
  { id: 0, character: 'archer', team: Team.A, x: 200, y: 400 },
  { id: 1, character: 'archer', team: Team.B, x: 1500, y: 700 },
];

function open() {
  const { ctx, said } = recorder();
  const sent: ClientMessage[] = [];
  let now = 1000;
  const view = new MatchView({
    ctx, canvasW: 1760, canvasH: 1088, starts, you: 0, mode: 'deathmatch', seed: 7, mapKind: 'forest',
    transport: { send: (m: ClientMessage) => sent.push(m) } as unknown as Transport,
    win: { kind: 'time', minutes: 5 }, now: () => now,
  });
  /** One frame with fire and right held down, as it is at this tick. */
  const frame = (tick: number): { buttons: number; said: string[] } => {
    const snap: Snapshot = { tick, entities: [], acks: [], scores: { a: 0, b: 0 } };
    view.apply(snap);
    now += 17;
    said.length = 0;
    view.frame({ ' ': true, ArrowRight: true });
    const last = sent.at(-1);
    if (last?.type !== 'INPUT') throw new Error('the frame sent no input');
    return { buttons: last.cmd.buttons, said: [...said] };
  };
  return { frame, view };
}

describe('the start of a match', () => {
  it('sends no held button until FIGHT is over, and every one from then on', () => {
    const { frame } = open();
    for (const tick of [0, 1, 100, INTRO_TICKS - 1]) expect(frame(tick).buttons).toBe(0);
    expect(frame(INTRO_TICKS).buttons).toBe(Button.FIRE | Button.RIGHT);
  });

  it('keeps its own body still while a key is held', () => {
    const { frame, view } = open();
    for (let tick = 0; tick < INTRO_TICKS; tick += 2) frame(tick);
    expect(view.predicted.settled).toEqual({ x: 200, y: 400 });
  });

  it('says it is waiting only when the wait is long enough to read, and not in the count', () => {
    const { frame } = open();
    const waits = (tick: number): boolean => frame(tick).said.includes('WAITING FOR EVERYONE TO LOAD');
    expect(waits(0)).toBe(false);
    for (let i = 0; i < 40; i++) frame(0);
    expect(waits(0)).toBe(true);
    expect(waits(1)).toBe(false);
  });

  it('holds the match clock at the full time until play begins', () => {
    const { frame } = open();
    const clock = (tick: number): string => frame(tick).said.at(-1)!;
    expect(clock(100)).toContain('5:00');
    expect(clock(INTRO_TICKS + 60)).toContain('4:59');
  });
});
