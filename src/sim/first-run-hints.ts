/** The keys a first run teaches, one at a time, while the run goes on. */

/** What the hints teach, in the order they are shown. */
export type Lesson = 'move' | 'shoot' | 'special';
const LESSONS: readonly Lesson[] = ['move', 'shoot', 'special'];

/** The longest one hint stays up, in seconds. */
export const HINT_SECS = 5;

export class FirstRunHints {
  #left: Lesson[];
  #secs = HINT_SECS;

  constructor(newPlayer: boolean) { this.#left = newPlayer ? [...LESSONS] : []; }

  /** The hint to show, or null when there is nothing left to teach. */
  current(): Lesson | null { return this.#left[0] ?? null; }

  /** The player did it: its hint goes, or never comes. */
  did(lesson: Lesson): void {
    if (this.current() === lesson) this.#next();
    else this.#left = this.#left.filter((l) => l !== lesson);
  }

  tick(dt: number): void {
    this.#secs -= dt;
    if (this.#secs <= 0) this.#next();
  }

  #next(): void {
    this.#left = this.#left.slice(1);
    this.#secs = HINT_SECS;
  }
}
