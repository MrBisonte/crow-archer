/**
 * The one rule every hero's walk is held to: how much daylight the closed
 * frame of a stride needs between the legs. Each hero paints its own legs;
 * its test checks them against this figure.
 */

/**
 * How wide the closed frame may be before `pixelOutline` welds the legs.
 *
 * The pass fills any empty cell orthogonally touching a filled one, from both
 * sides, so two columns of daylight become two columns of outline and the legs
 * fuse for exactly one frame of the cycle: the frame nobody screenshots.
 * Three is the floor.
 */
export const MIN_LEG_GAP = 3;
