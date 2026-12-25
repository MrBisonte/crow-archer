/**
 * What a match makes heard.
 *
 * The wire carries no sounds, so they are read off the same changes the screen
 * draws: health lost, a body down, a shield spent, a blast. This says what
 * happened and never how it sounds; the game owns the sounds.
 *
 * Pure: it is given snapshots and answers names. It counts in the server's
 * ticks, so a late snapshot does not change what is heard.
 */

import { unpackPlayerState } from '../net/entity-state';
import { EntityKind, type EntitySnapshot } from '../net/protocol';
import { WHIRLWIND_BLAST_RADIUS } from '../sim/weapons';
import { EffectKind, type Effect } from './hit-effects';

/** What can be heard. `struck` and `died` are you; `landed` and `felled` are anyone else. */
export type MatchCue = 'struck' | 'landed' | 'blocked' | 'died' | 'felled' | 'blast' | 'storm';

/**
 * How soon and how near the last one a whirlwind's blast is the same whirlwind
 * still turning. It sends one every 13 ticks for three seconds, and he walks
 * 33 px between them. A blast has no cause on the wire, so a whirlwind's is told
 * by its radius, which no other blast has.
 */
const SAME_SPIN_TICKS = 18;
const SAME_SPIN_PX = 60;

export class MatchCues {
  readonly #you: number;
  /** Heard since the last take. A set, so a frame that catches up on many snapshots is not a wall of noise. */
  readonly #due = new Set<MatchCue>();
  /** Who had a shield up in the last snapshot. */
  #shielded: ReadonlySet<number> = new Set();
  /** Whirlwind blasts young enough to be the last tick of one still turning. */
  #recent: { x: number; y: number; tick: number }[] = [];

  constructor(you: number) {
    this.#you = you;
  }

  /** One snapshot's bodies, with the hits and deaths already found in it. */
  bodies(entities: readonly EntitySnapshot[], fresh: readonly Effect[]): void {
    for (const e of fresh) this.#due.add(this.#cueOf(e));
    const up = new Set<number>();
    for (const e of entities) {
      if (e.kind !== EntityKind.PLAYER) continue;
      // Only a hit takes a shield off a body.
      if (unpackPlayerState(e.state).shielded) up.add(e.id);
      else if (this.#shielded.has(e.id)) this.#due.add('blocked');
    }
    this.#shielded = up;
  }

  /** One blast, the first time it is on the wire. */
  blast(at: { x: number; y: number; radius: number }, tick: number, kind: 'blast' | 'storm'): void {
    if (at.radius !== WHIRLWIND_BLAST_RADIUS) { this.#due.add(kind); return; }
    this.#recent = this.#recent.filter((b) => tick - b.tick <= SAME_SPIN_TICKS);
    const turning = this.#recent.some((b) => Math.hypot(at.x - b.x, at.y - b.y) <= SAME_SPIN_PX);
    this.#recent.push({ x: at.x, y: at.y, tick });
    if (!turning) this.#due.add(kind);
  }

  /** Everything heard since the last call. */
  take(): MatchCue[] {
    const due = [...this.#due];
    this.#due.clear();
    return due;
  }

  #cueOf(e: Effect): MatchCue {
    const you = e.id === this.#you;
    switch (e.kind) {
      case EffectKind.HIT: return you ? 'struck' : 'landed';
      case EffectKind.DEATH: return you ? 'died' : 'felled';
    }
  }
}
