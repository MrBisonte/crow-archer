import { beforeEach, describe, expect, it } from 'vitest';

import { EntityKind, PlayerState, type EntitySnapshot, type Snapshot } from '../net/protocol';
import { CrowFalls } from './crow-falls';
import { CROW_FALL_SECS } from '../render/foes/crows';

const crow = (id: number, x: number): EntitySnapshot => ({ id, kind: EntityKind.CROW, x, y: 80, hp: 1, state: 1 });
const hero = (id: number): EntitySnapshot => ({ id, kind: EntityKind.PLAYER, x: 50, y: 50, hp: 6, state: PlayerState.ALIVE });
const snap = (tick: number, entities: EntitySnapshot[]): Snapshot => ({ tick, entities, acks: [], scores: { a: 0, b: 0 } });

describe('CrowFalls', () => {
  let falls: CrowFalls;

  beforeEach(() => { falls = new CrowFalls(); });

  it('drops a crow that vanished over the field, where it was last seen', () => {
    falls.observe(snap(1, [crow(7, 300), hero(0)]), 0);
    falls.observe(snap(2, [hero(0)]), 50);
    expect(falls.active(50)).toEqual([{ x: 300, y: 80, secsDown: 0 }]);
    expect(falls.active(550)).toEqual([{ x: 300, y: 80, secsDown: 0.5 }]);
  });

  it('does not drop a crow that flew off the left edge', () => {
    falls.observe(snap(1, [crow(7, -19)]), 0);
    falls.observe(snap(2, []), 50);
    expect(falls.active(50)).toEqual([]);
  });

  it('forgets a fall once it has played out', () => {
    falls.observe(snap(1, [crow(7, 300)]), 0);
    falls.observe(snap(2, []), 0);
    expect(falls.active(CROW_FALL_SECS * 1000 - 1)).toHaveLength(1);
    expect(falls.active(CROW_FALL_SECS * 1000)).toEqual([]);
  });

  it('says nothing about a crow still flying', () => {
    falls.observe(snap(1, [crow(7, 300)]), 0);
    falls.observe(snap(2, [crow(7, 296)]), 50);
    expect(falls.active(50)).toEqual([]);
  });
});
