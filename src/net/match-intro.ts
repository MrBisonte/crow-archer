/**
 * The first seconds of a match: 3, 2, 1, FIGHT, then play.
 *
 * It is counted in the match's own ticks. The server moves nothing until the
 * intro is over, and every client reads where it is from the tick on the
 * snapshot, so no player starts ahead of another and nothing extra is sent.
 */

import { TICK_HZ, ticks } from '../sim/tick';

const COUNT_TICKS = ticks(1);
const FIGHT_TICKS = ticks(0.75);
const BEATS = ['3', '2', '1', 'fight'] as const;

/** Ticks from the first of the count to the last of FIGHT. Play begins after them. */
export const INTRO_TICKS = 3 * COUNT_TICKS + FIGHT_TICKS;

/** What the start of a match is showing, and how far into it the match is, 0 to 1. */
export interface Intro {
  /** `wait` is tick 0, held until every player has loaded. */
  readonly beat: 'wait' | (typeof BEATS)[number] | 'play';
  readonly into: number;
}

/** Where in its intro a match is at this tick. */
export function introAt(tick: number): Intro {
  if (tick <= 0) return { beat: 'wait', into: 0 };
  if (tick >= INTRO_TICKS) return { beat: 'play', into: 0 };
  const past = tick - 1;
  const at = Math.min(3, Math.floor(past / COUNT_TICKS));
  const beat = BEATS[at]!;
  return { beat, into: (past - at * COUNT_TICKS) / (beat === 'fight' ? FIGHT_TICKS : COUNT_TICKS) };
}

/** Seconds of play at this tick. The intro takes nothing off a time limit. */
export const playedSecs = (tick: number): number => Math.max(0, tick - INTRO_TICKS) / TICK_HZ;
