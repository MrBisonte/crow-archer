/** A death in a match as the one who died gets it, from a real world through the real view. */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { unpackPlayerState } from '../net/entity-state';
import { INTRO_TICKS } from '../net/match-intro';
import type { PlayerStart, Snapshot } from '../net/protocol';
import type { Transport } from '../net/transport';
import { Terrain } from '../sim/arena-map';
import { BattleWorld } from '../sim/battle-world';
import { Button, type InputCommand } from '../sim/input';
import { noiseFor } from '../sim/noise';
import { Team } from '../sim/team';
import { EffectKind, HitEffects } from './hit-effects';
import { MatchView } from './match-view';
import { recorder } from './screen-testkit';

beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => recorder().ctx }) });
});
afterAll(() => { vi.unstubAllGlobals(); });

const TICK_MS = 1000 / 60;
/** Open ground in this forest, both bodies on one row. */
const AT = { seed: 7, y: 200, mage: 200, archer: 320 } as const;

/** Plays until the archer has shot the mage down, with the mage aiming left and holding Shift and D. */
function shotDown() {
  const starts: PlayerStart[] = [
    { id: 0, character: 'wizard', team: Team.A, x: AT.mage, y: AT.y },
    { id: 1, character: 'archer', team: Team.B, x: AT.archer, y: AT.y },
  ];
  const terrain = Terrain.fromSeed(AT.seed, noiseFor, 'forest');
  const world = new BattleWorld({ seed: AT.seed, mode: 'deathmatch', noise: noiseFor, terrain, starts });
  const { ctx, drawn } = recorder();
  const effects = new HitEffects();
  let now = 1000;
  let sent: InputCommand | undefined;
  const view = new MatchView({
    ctx, canvasW: 1760, canvasH: 1120, starts, you: 0, mode: 'deathmatch', win: { kind: 'frags', target: 10 },
    seed: AT.seed, mapKind: 'forest', now: () => now,
    transport: { send: (m: { cmd: InputCommand }) => { sent = m.cmd; } } as unknown as Transport,
  });
  const show = (tick: number): void => {
    const snap: Snapshot = {
      tick, entities: world.snapshot(), acks: [{ id: 0, seq: sent?.seq ?? 0 }], scores: { a: 0, b: 0 },
    };
    view.apply(snap);
    effects.observe(snap, now);
  };
  const isDead = (): boolean => unpackPlayerState(world.snapshot().find((e) => e.id === 0)!.state).dead;
  for (let tick = 1; tick < 1800 && !isDead(); tick++) {
    world.step(1 / 60, new Map([
      [0, { seq: tick, buttons: 0, aimAngle: Math.PI }],
      [1, { seq: tick, buttons: Button.FIRE, aimAngle: Math.PI }],
    ]));
    now += TICK_MS;
    show(INTRO_TICKS + tick);
  }
  expect(isDead()).toBe(true);
  drawn.length = 0;
  now += TICK_MS;
  view.frame({ Shift: true, d: true });
  return { drawn, effects, now, sent: () => sent };
}

describe('dying in a match', () => {
  it('says so, sends no held key, and is seen as a death', () => {
    const { drawn, effects, now, sent } = shotDown();
    expect(drawn.map((d) => d.text)).toContain('DOWN  ·  BACK SHORTLY');
    expect(sent()?.buttons).toBe(0);
    expect(effects.active(now).map((a) => a.effect.kind)).toContain(EffectKind.DEATH);
  });
});
