/**
 * Whether this client's blink is ready, and whether its last one was refused.
 *
 * Neither is on the wire. Both follow from it. A body that starts to arrive has
 * blinked, and its wait is counted in the match's ticks, as the server counts
 * it. A held key that the server ran without the body arriving was refused. Pure.
 */

import { AbilityPhase, type PlayerVisualState } from '../net/entity-state';
import { TICK_HZ, ticks } from '../sim/tick';
import { BLINK_COOLDOWN_SECS } from '../sim/weapon-figures';

/** How long a refusal stays on screen, in seconds. */
export const REFUSAL_SECS = 0.9;

const WAIT_TICKS = ticks(BLINK_COOLDOWN_SECS);

export class BlinkWatch {
  /** The commands that held the key, first to last, until the server has answered them. */
  #press: { readonly from: number; to: number } | null = null;
  #held = false;
  #arriving = false;
  #readyTick = 0;
  #refusedAt = -Infinity;

  /**
   * Notes one command as it is sent, at the newest tick this client has. A press
   * made during the wait is not watched: the server may be ready a moment before
   * the screen is, so it can blink, but it cannot be called refused.
   */
  sent(seq: number, held: boolean, tick: number): void {
    if (held && !this.#held) this.#press = tick >= this.#readyTick ? { from: seq, to: seq } : null;
    else if (held && this.#press) this.#press.to = seq;
    this.#held = held;
  }

  /** Reads one snapshot: the last command the server ran, and how the body is after it. */
  answered(acked: number, body: Pick<PlayerVisualState, 'ability' | 'dead'>, tick: number, now: number): void {
    const arriving = body.ability === AbilityPhase.SURGING;
    if (arriving && !this.#arriving) {
      this.#readyTick = tick + WAIT_TICKS;
      this.#press = null;
    }
    this.#arriving = arriving;
    if (!this.#press || acked < this.#press.from) return;
    // Past the last held command, the server may have skipped them all: it runs
    // only the newest it has, and a tap can arrive in one burst with its release.
    if (acked <= this.#press.to && !body.dead) this.#refusedAt = now;
    this.#press = null;
  }

  /** Whole seconds until the next blink, 0 when it is ready. */
  secsLeft(tick: number): number {
    return Math.max(0, Math.ceil((this.#readyTick - tick) / TICK_HZ));
  }

  /** How far through its time on screen a refusal is, 0 to 1, or null when there is none. */
  refusal(now: number): number | null {
    const age = (now - this.#refusedAt) / (REFUSAL_SECS * 1000);
    return age < 1 ? age : null;
  }
}
