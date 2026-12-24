/**
 * The four heroes' pixel art: one grid builder per character, shared between
 * the legacy single-player renderer (src/legacy/game.js) and the multiplayer
 * renderer (src/render/characters.ts). Single-player has no team concept and
 * multiplayer has no fire-sword powerup in its Pose, so neither is baked in
 * here — both are just a `trim` colour the caller supplies: single-player
 * passes a fixed thematic colour, multiplayer passes the team's.
 *
 * Grid *data* is intentionally not cached here — building one is a few dozen
 * pixelRect/pixelEllipse calls, cheap enough to redo on every call. The
 * expensive part, painting it into a canvas, is what stamps.ts caches (see
 * pixel-sprite.ts's spriteCanvas), keyed by whatever the caller passes in,
 * trim colour included.
 *
 * Each hero now lives in its own file under ./heroes/, with the shared stride
 * in ./heroes/stride.ts. This module re-exports them so that no caller changes.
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

export { ARCHER_SPRITE, buildArcherGrid } from './heroes/archer';
export { WIZARD_SPRITE, buildWizardGrid } from './heroes/wizard';
export { RANGER_SPRITE, buildRangerGrid } from './heroes/ranger';
export { KNIGHT_SPRITE, buildKnightGrid, type KnightKind } from './heroes/knight';
export { SAPPER_SPRITE, buildSapperGrid } from './heroes/sapper';
