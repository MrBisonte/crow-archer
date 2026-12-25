import { beforeEach, describe, expect, it } from 'vitest';

import { packPlayerState, unpackPlayerState } from '../net/entity-state';
import { EntityKind, PlayerState, type EntitySnapshot, type Snapshot } from '../net/protocol';
import { DEATH_MS, EffectKind, HIT_MS, HitEffects } from './hit-effects';

const player = (id: number, hp: number, state: PlayerState = PlayerState.ALIVE): EntitySnapshot => ({
  id, kind: EntityKind.PLAYER, x: 100 + id, y: 200, hp, state,
});

const snap = (tick: number, entities: EntitySnapshot[]): Snapshot => ({
  tick, entities, acks: [], scores: { a: 0, b: 0 },
});

describe('HitEffects', () => {
  let effects: HitEffects;

  beforeEach(() => { effects = new HitEffects(); });

  it('says nothing about a body it is seeing for the first time', () => {
    effects.observe(snap(1, [player(0, 6)]), 0);
    expect(effects.active(0)).toHaveLength(0);
  });

  it('notices health going down', () => {
    effects.observe(snap(1, [player(0, 10)]), 0);
    effects.observe(snap(2, [player(0, 8)]), 10);
    expect(effects.active(10)).toMatchObject([
      { effect: { kind: EffectKind.HIT, id: 0, damage: 2 } },
    ]);
  });

  it('records where it happened, so it is drawn on the body and not in a corner', () => {
    effects.observe(snap(1, [player(3, 10)]), 0);
    effects.observe(snap(2, [player(3, 8)]), 0);
    expect(effects.active(0)[0]!.effect).toMatchObject({ x: 103, y: 200 });
  });

  it('ignores health going back up, which is a respawn and not a hit', () => {
    effects.observe(snap(1, [player(0, 4)]), 0);
    effects.observe(snap(2, [player(0, 10)]), 10);
    expect(effects.active(10)).toHaveLength(0);
  });

  it('ignores arrows, which have no health to lose', () => {
    const arrow = (id: number): EntitySnapshot => ({
      id, kind: EntityKind.PROJECTILE, x: 0, y: 0, hp: 0, state: 0,
    });
    effects.observe(snap(1, [arrow(1000)]), 0);
    effects.observe(snap(2, [arrow(1000)]), 10);
    expect(effects.active(10)).toHaveLength(0);
  });

  describe('dying', () => {
    it('fires once when a body goes down', () => {
      effects.observe(snap(1, [player(0, 2)]), 0);
      effects.observe(snap(2, [player(0, 0, PlayerState.DEAD)]), 0);
      const kinds = effects.active(0).map((a) => a.effect.kind);
      expect(kinds).toContain(EffectKind.DEATH);
      expect(kinds.filter((k) => k === EffectKind.DEATH)).toHaveLength(1);
    });

    it('does not fire again on every snapshot the body stays down for', () => {
      effects.observe(snap(1, [player(0, 2)]), 0);
      effects.observe(snap(2, [player(0, 0, PlayerState.DEAD)]), 0);
      effects.observe(snap(3, [player(0, 0, PlayerState.DEAD)]), 0);
      effects.observe(snap(4, [player(0, 0, PlayerState.DEAD)]), 0);
      const deaths = effects.active(0).filter((a) => a.effect.kind === EffectKind.DEATH);
      expect(deaths).toHaveLength(1);
    });

    it('fires again for a second death after coming back', () => {
      effects.observe(snap(1, [player(0, 2)]), 0);
      effects.observe(snap(2, [player(0, 0, PlayerState.DEAD)]), 0);
      effects.observe(snap(3, [player(0, 10)]), 0);
      effects.observe(snap(4, [player(0, 0, PlayerState.DEAD)]), 0);
      const deaths = effects.active(0).filter((a) => a.effect.kind === EffectKind.DEATH);
      expect(deaths).toHaveLength(2);
    });
  });

  describe('running out', () => {
    it('reports how far through an effect is', () => {
      effects.observe(snap(1, [player(0, 10)]), 0);
      effects.observe(snap(2, [player(0, 8)]), 1000);
      expect(effects.active(1000 + HIT_MS / 2)[0]!.progress).toBeCloseTo(0.5, 2);
    });

    it('drops a hit once its time is up', () => {
      effects.observe(snap(1, [player(0, 10)]), 0);
      effects.observe(snap(2, [player(0, 8)]), 0);
      expect(effects.active(HIT_MS - 1)).toHaveLength(1);
      expect(effects.active(HIT_MS)).toHaveLength(0);
    });

    it('keeps a death on screen longer than a hit', () => {
      expect(DEATH_MS).toBeGreaterThan(HIT_MS);
    });
  });

  it('caps a burst rather than letting it grow without limit', () => {
    effects.observe(snap(0, [player(0, 100)]), 0);
    for (let i = 1; i <= 40; i++) effects.observe(snap(i, [player(0, 100 - i)]), 0);
    expect(effects.active(0).length).toBeLessThanOrEqual(24);
  });
});

describe('the direction a hit is drawn in', () => {
  const at = (id: number, x: number, y: number, hp: number): EntitySnapshot => ({
    id, kind: EntityKind.PLAYER, x, y, hp, state: PlayerState.ALIVE,
  });
  const teams = new Map([[0, 0], [1, 1], [2, 1], [3, 0]]);
  const teamOf = (id: number) => teams.get(id);

  it('points from the nearest foe to the body that was hit', () => {
    const effects = new HitEffects();
    effects.observe(snap(1, [at(0, 100, 100, 10), at(1, 0, 100, 10)]), 0, teamOf);
    effects.observe(snap(2, [at(0, 100, 100, 8), at(1, 0, 100, 10)]), 0, teamOf);
    expect(effects.active(0)[0]!.effect.angle).toBeCloseTo(0);
  });

  it('takes the nearest foe of several', () => {
    const effects = new HitEffects();
    const far = at(1, 100, 900, 10);
    const near = at(2, 100, 40, 10);
    effects.observe(snap(1, [at(0, 100, 100, 10), far, near]), 0, teamOf);
    effects.observe(snap(2, [at(0, 100, 100, 8), far, near]), 0, teamOf);
    expect(effects.active(0)[0]!.effect.angle).toBeCloseTo(Math.PI / 2);
  });

  it('never takes a teammate, however close', () => {
    const effects = new HitEffects();
    const mate = at(3, 110, 100, 10);
    const foe = at(1, 100, 300, 10);
    effects.observe(snap(1, [at(0, 100, 100, 10), mate, foe]), 0, teamOf);
    effects.observe(snap(2, [at(0, 100, 100, 8), mate, foe]), 0, teamOf);
    expect(effects.active(0)[0]!.effect.angle).toBeCloseTo(-Math.PI / 2);
  });

  it('never takes a dead foe', () => {
    const effects = new HitEffects();
    // Packed as the server packs it: a fallen body keeps the aim it had.
    const state = packPlayerState({ ...unpackPlayerState(0), dead: true, aim: Math.PI });
    const dead: EntitySnapshot = { ...at(2, 100, 120, 0), state };
    const foe = at(1, 0, 100, 10);
    effects.observe(snap(1, [at(0, 100, 100, 10), dead, foe]), 0, teamOf);
    effects.observe(snap(2, [at(0, 100, 100, 8), dead, foe]), 0, teamOf);
    expect(effects.active(0)[0]!.effect.angle).toBeCloseTo(0);
  });

  it('has no direction when no foe stands on the field', () => {
    const effects = new HitEffects();
    effects.observe(snap(1, [at(0, 100, 100, 10)]), 0, teamOf);
    effects.observe(snap(2, [at(0, 100, 100, 8)]), 0, teamOf);
    expect(effects.active(0)[0]!.effect.angle).toBeNull();
  });
});

describe('HitEffects, as the clock a posed body reads', () => {
  let effects: HitEffects;

  beforeEach(() => { effects = new HitEffects(); });

  it('remembers when each body was last hit, for its recoil', () => {
    effects.observe(snap(1, [player(0, 10), player(1, 10)]), 0);
    effects.observe(snap(2, [player(0, 8), player(1, 10)]), 40);
    effects.observe(snap(3, [player(0, 6), player(1, 10)]), 90);
    expect(effects.struckAt(0)).toBe(90);
    expect(effects.struckAt(1)).toBeUndefined();
  });

  it('remembers when a body went down, for its fall', () => {
    effects.observe(snap(1, [player(0, 2)]), 0);
    effects.observe(snap(2, [player(0, 0, PlayerState.DEAD)]), 70);
    expect(effects.downAt(0)).toBe(70);
  });

  it('has no fall for a body already down when first seen', () => {
    // A late joiner sees a corpse, not a death: it lies still from the start.
    effects.observe(snap(1, [player(0, 0, PlayerState.DEAD)]), 50);
    expect(effects.downAt(0)).toBeUndefined();
  });
});
