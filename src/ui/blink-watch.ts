/**
 * Whether this client's blink is ready, and whether its last one was refused.
 *
 * Neither is on the wire. Both follow from it: the snapshot that acknowledges
 * the press shows the body arriving, or it does not, and then the server had
 * nowhere to put it. Pure, on the client's clock.
 */

import { AbilityPhase } from '../net/entity-state';
import { BLINK_COOLDOWN_SECS } from '../sim/weapon-figures';

/** How long a refusal stays on screen, in seconds. */
export const REFUSAL_SECS = 0.9;

export class BlinkWatch {
  /** The input that pressed the key, until the server has answered it. */
  #pressed: number | null = null;
  #held = false;
  #readyAt = -Infinity;
  #refusedAt = -Infinity;

  /** Notes one input as it is sent. Only a fresh press asks for a blink. */
  sent(seq: number, held: boolean, now: number): void {
    if (held && !this.#held && now >= this.#readyAt) this.#pressed = seq;
    this.#held = held;
  }

  /** Reads the server's answer: the last input it ran, and what the body is doing after it. */
  answered(acked: number, phase: AbilityPhase, now: number): void {
    if (this.#pressed === null || acked < this.#pressed) return;
    this.#pressed = null;
    if (phase === AbilityPhase.SURGING) this.#readyAt = now + BLINK_COOLDOWN_SECS * 1000;
    else this.#refusedAt = now;
  }

  /** Whole seconds until the next blink, 0 when it is ready. */
  secsLeft(now: number): number {
    return Math.max(0, Math.ceil((this.#readyAt - now) / 1000));
  }

  /** How far through its time on screen a refusal is, 0 to 1, or null when there is none. */
  refusal(now: number): number | null {
    const age = (now - this.#refusedAt) / (REFUSAL_SECS * 1000);
    return age < 1 ? age : null;
  }
}
