/**
 * What a match makes heard, at the game's end of it. `match-cues.test.ts` holds
 * which cue a snapshot gives; this holds that each cue reaches the speaker.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { audio, removeWindow } from './counting-audio';
import type { MatchCue } from '../ui/match-cues';
import { devHooks as g } from './game.js';

removeWindow();

/** What the game handed the multiplayer screen to play cues with. */
const given = vi.hoisted(() => ({ play: null as ((cue: string) => void) | null }));

vi.mock('../ui/multiplayer-session', () => ({
  MultiplayerSession: class {
    wasLive = false;
    constructor(_canvas: unknown, _code: unknown, play: (cue: string) => void) { given.play = play; }
    async open() {}
    close() {}
  },
}));

const EVERY_CUE: Record<MatchCue, true> = {
  struck: true, landed: true, blocked: true, died: true, felled: true, blast: true, storm: true,
};

beforeEach(() => { given.play = null; vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it.each(Object.keys(EVERY_CUE))('sounds %s', (cue) => {
  g.go('menu');
  g.go('multiplayer');
  expect(given.play, 'the match screen was given nothing to play with').not.toBeNull();
  audio.started = 0;
  given.play?.(cue);
  // Some sounds are several notes, each on a timer of its own.
  vi.advanceTimersByTime(1000);
  expect(audio.started).toBeGreaterThan(0);
  g.go('menu');
});
