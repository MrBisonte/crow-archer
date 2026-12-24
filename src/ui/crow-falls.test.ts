import { beforeEach, describe, expect, it } from 'vitest';

import { EntityKind, PlayerState, type EntitySnapshot, type Snapshot } from '../net/protocol';
import { Interpolator } from '../net/interpolation';
import { CrowFalls } from './crow-falls';
import { CROW_FALL_SECS } from '../render/foes/crows';

const crow = (id: number, x: number): EntitySnapshot => ({ id, kind: EntityKind.CROW, x, y: 80, hp: 1, state: 1 });
const hero = (id: number): EntitySnapshot => ({ id, kind: EntityKind.PLAYER, x: 50, y: 50, hp: 6, state: PlayerState.ALIVE });
const snap = (tick: number, entities: EntitySnapshot[]): Snapshot => ({ tick, entities, acks: [], scores: { a: 0, b: 0 } });

describe('CrowFalls', () => {
  let falls: CrowFalls;

  beforeEach(() => { falls = new CrowFalls(); });

  it('drops a crow that vanished over the field, where it was last seen', () => {
    falls.observe([crow(7, 300), hero(0)], 0);
    falls.observe([hero(0)], 50);
    expect(falls.active(50)).toEqual([{ x: 300, y: 80, secsDown: 0 }]);
    expect(falls.active(550)).toEqual([{ x: 300, y: 80, secsDown: 0.5 }]);
  });

  it('does not drop a crow that flew off the left edge', () => {
    falls.observe([crow(7, -19)], 0);
    falls.observe([], 50);
    expect(falls.active(50)).toEqual([]);
  });

  it('forgets a fall once it has played out', () => {
    falls.observe([crow(7, 300)], 0);
    falls.observe([], 0);
    expect(falls.active(CROW_FALL_SECS * 1000 - 1)).toHaveLength(1);
    expect(falls.active(CROW_FALL_SECS * 1000)).toEqual([]);
  });

  it('starts a fall on the frame the drawn crow disappears, not when the snapshot arrives', () => {
    // The live crow is drawn from the interpolated view, which runs a delay
    // behind the wire. A fall started on arrival plays under a crow still on
    // screen for that whole delay.
    const MS_PER_TICK = 50;
    const view = new Interpolator({ delayMs: 100, msPerTick: MS_PER_TICK });
    view.push(snap(1, [crow(7, 300)]), 50);
    view.push(snap(2, [crow(7, 290)]), 100);
    view.push(snap(3, []), 150);
    view.push(snap(4, []), 200);
    for (let now = 150; now <= 400; now += 7) {
      const drawn = view.at(now);
      falls.observe(drawn, now);
      const flying = drawn.some((e) => e.kind === EntityKind.CROW);
      expect(flying && falls.active(now).length > 0, `both at ${now} ms`).toBe(false);
    }
    expect(falls.active(400)).toHaveLength(1);
    expect(falls.active(400)[0]).toMatchObject({ x: 290, y: 80 });
  });

  it('says nothing about a crow still flying', () => {
    falls.observe([crow(7, 300)], 0);
    falls.observe([crow(7, 296)], 50);
    expect(falls.active(50)).toEqual([]);
  });
});
