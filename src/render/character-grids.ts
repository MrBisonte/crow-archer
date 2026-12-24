/**
 * The old hero frame's origin row, and the heroes' sprite sizes re-exported
 * from their own modules, for the legacy single-player renderer
 * (src/legacy/game.js) and the multiplayer renderer (src/render/characters.ts).
 *
 * No grid is built here. Each hero lives in its own file under ./heroes/ and
 * exports a `HeroArt` whose `grid(pose, trim, look)` is memoized by
 * `memoGrids` (./heroes/hero-art.ts), keyed by the look, the pose and the
 * trim: a grid is built once and reused. This module re-exports the sizes so
 * that no caller changes.
 */

/**
 * Which row of a hero grid sits on the body's origin — the ground between the
 * feet, which is the point the world positions them by.
 *
 * Both renderers drew the sprite at a literal `dy = -22`, and the
 * character-select preview needed the same number to put a live weapon in a
 * baked hand. Three copies of an offset is how a weapon ends up at an ankle,
 * so it is stated once here.
 */
export const SPRITE_ORIGIN_ROW = 22;

export { ARCHER_SPRITE } from './heroes/archer';
export { WIZARD_SPRITE } from './heroes/wizard';
export { RANGER_SPRITE } from './heroes/ranger';
export { KNIGHT_SPRITE, type KnightKind } from './heroes/knight';
export { SAPPER_SPRITE } from './heroes/sapper';
