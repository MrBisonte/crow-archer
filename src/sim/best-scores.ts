/**
 * The best score on each single-player mode.
 *
 * One number per mode, because a brawl score and a siege score count different
 * enemies over different lengths and comparing them says nothing. Kept out of
 * `game.js` so the save file's reader can be checked without a browser.
 */
import { SINGLE_PLAYER_MODES, type SinglePlayerMode } from './game-mode';
import { countFrom } from './upgrades';

export type BestScores = Readonly<Record<SinglePlayerMode, number>>;

/** Builds a record by asking for each mode's score, so no mode is forgotten. */
const perMode = (score: (mode: SinglePlayerMode) => number): BestScores =>
  Object.fromEntries(SINGLE_PLAYER_MODES.map((m) => [m, score(m)])) as Record<SinglePlayerMode, number>;

/** Nothing scored yet. Zero stands for no score: a run of zero is no record. */
export const NO_BESTS: BestScores = perMode(() => 0);

/** Reads a save. Anything that is not a whole positive score reads as none. */
export function bestScoresFrom(raw: unknown): BestScores {
  const saved = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return perMode((mode) => countFrom(saved[mode]));
}
