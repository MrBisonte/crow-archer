/** The keys a first run teaches, one step at a time, while the run goes on. */

/** One thing to do once. */
export type Lesson = 'up' | 'left' | 'down' | 'right' | 'attack' | 'special' | 'third';

/** What is on screen together, in the order the steps are shown. */
const STEPS = [
  { step: 'walk', lessons: ['up', 'left', 'down', 'right'] },
  { step: 'mouse', lessons: ['attack', 'special'] },
  { step: 'third', lessons: ['third'] },
] as const satisfies ReadonlyArray<{ step: string; lessons: readonly Lesson[] }>;
export type HintStep = (typeof STEPS)[number]['step'];

/** How long a step stays after the last new key, in seconds. */
export const HINT_SECS = 5;
/** How long a finished step stays, so the last key is seen to dim. */
export const BEAT_SECS = 0.4;

export class FirstRunHints {
  readonly #used = new Set<Lesson>();
  #at: number;
  #secs = HINT_SECS;

  constructor(newPlayer: boolean) { this.#at = newPlayer ? 0 : STEPS.length; }

  /** The step on screen, or null when there is nothing left to teach. */
  step(): HintStep | null { return STEPS[this.#at]?.step ?? null; }

  /** Whether the player has done it, in this step or before it. */
  used(lesson: Lesson): boolean { return this.#used.has(lesson); }

  /** The player did it. Only a new key of the step on screen gives it more time. */
  did(lesson: Lesson): void {
    if (this.#used.has(lesson)) return;
    this.#used.add(lesson);
    const lessons: readonly Lesson[] = STEPS[this.#at]?.lessons ?? [];
    if (lessons.includes(lesson)) this.#secs = this.#finished() ? BEAT_SECS : HINT_SECS;
  }

  tick(dt: number): void {
    this.#secs -= dt;
    if (this.#secs > 0) return;
    do this.#at++; while (this.#at < STEPS.length && this.#finished());
    this.#secs = HINT_SECS;
  }

  #finished(): boolean { return STEPS[this.#at]!.lessons.every((l) => this.#used.has(l)); }
}
