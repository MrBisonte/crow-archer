/** What a match makes heard, from the snapshots alone. */

import { describe, expect, it } from 'vitest';

import { AbilityPhase, packPlayerState } from '../net/entity-state';
import { EntityKind, type EntitySnapshot } from '../net/protocol';
import {
  DYNAMITE_BLAST_RADIUS, STORM_BLAST_RADIUS, WHIRLWIND_BLAST_RADIUS, WHIRLWIND_DURATION_TICKS,
  WHIRLWIND_TICK_INTERVAL_TICKS,
} from '../sim/weapons';
import { HitEffects } from './hit-effects';
import { MatchCues } from './match-cues';

const YOU = 0;
const FOE = 1;

const body = (id: number, hp: number, is: { dead?: boolean; shielded?: boolean } = {}): EntitySnapshot => ({
  id, kind: EntityKind.PLAYER, x: 100 + id * 300, y: 200, hp,
  state: packPlayerState({
    dead: is.dead ?? false, shielded: is.shielded ?? false, aim: 1, swing: 0, secondaryAmmo: 3,
    ability: AbilityPhase.NONE, marked: false,
  }),
});

/** Feeds snapshots of bodies in and answers what the last one made heard. */
function heard(...snaps: EntitySnapshot[][]): string[] {
  const cues = new MatchCues(YOU);
  const effects = new HitEffects();
  let last: string[] = [];
  snaps.forEach((entities, i) => {
    cues.bodies(entities, effects.observe({ tick: i, entities, acks: [], scores: { a: 0, b: 0 } }, i));
    last = cues.take();
  });
  return last;
}

describe('what a match makes heard', () => {
  it('is quiet while nobody is hurt', () => {
    expect(heard([body(YOU, 9), body(FOE, 9)])).toEqual([]);
    expect(heard([body(YOU, 9), body(FOE, 9)], [body(YOU, 9), body(FOE, 9)])).toEqual([]);
  });

  it('tells a hit on you from a hit on anyone else', () => {
    expect(heard([body(YOU, 9), body(FOE, 9)], [body(YOU, 8), body(FOE, 9)])).toEqual(['struck']);
    expect(heard([body(YOU, 9), body(FOE, 9)], [body(YOU, 9), body(FOE, 8)])).toEqual(['landed']);
  });

  it('tells your death from anyone else\'s, once', () => {
    const down = [body(YOU, 0, { dead: true }), body(FOE, 9)];
    expect(heard([body(YOU, 1), body(FOE, 9)], down)).toEqual(['died']);
    expect(heard([body(YOU, 1), body(FOE, 9)], down, down)).toEqual([]);
    expect(heard([body(YOU, 9), body(FOE, 1)], [body(YOU, 9), body(FOE, 0, { dead: true })])).toEqual(['felled']);
  });

  it('hears a shield take a hit, and not one coming back with its body', () => {
    expect(heard([body(FOE, 9, { shielded: true })], [body(FOE, 9)])).toEqual(['blocked']);
    expect(heard([body(FOE, 0, { dead: true })], [body(FOE, 9, { shielded: true })])).toEqual([]);
  });

  it('says one thing once however many snapshots a frame catches up on', () => {
    const cues = new MatchCues(YOU);
    for (let i = 0; i < 30; i++) cues.blast({ x: 50 * i, y: 0, radius: DYNAMITE_BLAST_RADIUS }, i * 40, 'blast');
    expect(cues.take()).toEqual(['blast']);
    expect(cues.take()).toEqual([]);
  });
});

describe('blasts', () => {
  it('sounds a whirlwind as it starts and not on each of its ticks', () => {
    const cues = new MatchCues(YOU);
    const said: string[] = [];
    // He walks through it, at the knight's 150 px a second.
    for (let t = 0; t <= WHIRLWIND_DURATION_TICKS; t += WHIRLWIND_TICK_INTERVAL_TICKS) {
      cues.blast({ x: 200 + (t / 60) * 150, y: 300, radius: WHIRLWIND_BLAST_RADIUS }, t, 'blast');
      said.push(...cues.take());
    }
    expect(said).toEqual(['blast']);
  });

  it('sounds dynamite on the knight who is turning, and not his next tick', () => {
    const cues = new MatchCues(YOU);
    const at = (radius: number, tick: number): string[] => {
      cues.blast({ x: 200, y: 300, radius }, tick, 'blast');
      return cues.take();
    };
    expect(at(WHIRLWIND_BLAST_RADIUS, 0)).toEqual(['blast']);
    expect(at(WHIRLWIND_BLAST_RADIUS, 13)).toEqual([]);
    expect(at(DYNAMITE_BLAST_RADIUS, 17)).toEqual(['blast']);
    expect(at(WHIRLWIND_BLAST_RADIUS, 26)).toEqual([]);
  });

  it('sounds a second whirlwind elsewhere, and one on the same spot later', () => {
    const cues = new MatchCues(YOU);
    const at = (x: number, tick: number): string[] => {
      cues.blast({ x, y: 300, radius: WHIRLWIND_BLAST_RADIUS }, tick, 'blast');
      return cues.take();
    };
    expect(at(200, 0)).toEqual(['blast']);
    expect(at(700, 6)).toEqual(['blast']);
    expect(at(200, 13)).toEqual([]);
    expect(at(200, 200)).toEqual(['blast']);
  });

  it('gives a storm its own', () => {
    const cues = new MatchCues(YOU);
    cues.blast({ x: 1, y: 1, radius: STORM_BLAST_RADIUS }, 0, 'storm');
    expect(cues.take()).toEqual(['storm']);
  });
});
