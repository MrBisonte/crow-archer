/**
 * Things on screen that last a set time: how they age out, and how the fallen
 * fade before they go.
 *
 * A shot crow, a killed soldier, a skeleton's remains and a fallen guard all
 * lie for a set time and fade over its last part. A blast, a hit flare and a
 * rain hit age the same way and are dropped at their end.
 */

/**
 * Ages every record in `list` by `dt` on its `key` field, and drops in place
 * each one that has reached `lastSecs`.
 */
export function ageOut<K extends string>(list: Array<Record<K, number>>, key: K, lastSecs: number, dt: number): void {
  for (let i = list.length - 1; i >= 0; i--) {
    list[i]![key] += dt;
    if (list[i]![key] >= lastSecs) list.splice(i, 1);
  }
}

/**
 * How opaque a body is `secsDown` after it fell, when it lies `lastSecs` in
 * all and fades over the last `fadeSecs` of that: 1, then down to 0, then 0.
 */
export function fadeOut(secsDown: number, lastSecs: number, fadeSecs: number): number {
  return Math.max(0, Math.min(1, (lastSecs - secsDown) / fadeSecs));
}
