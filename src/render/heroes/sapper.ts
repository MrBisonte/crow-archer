/**
 * The sapper's pixel art. Moved here unchanged from character-grids.ts.
 */

import { makePixelGrid, setPixel, pixelRect, pixelEllipse, pixelCurve, pixelOutline, type AnimFrame, type PixelGrid } from '../pixel-grid';
import { BOOT_ROW, strideOf, paintLeg, paintBoots } from './stride';

export const SAPPER_SPRITE = { w: 24, h: 32 };

/**
 * The sapper's stance: the archer's body, stood wider and built on thicker legs.
 *
 * He and the archer share a row in `CHARACTER_STATS` — 9 health, 200 px/s —
 * and the art is where the two of them stop being the same man. Same speed, so
 * the same two-column throw; three-column legs and a wider base, because he is
 * the one carrying a keg of powder.
 */
const SAPPER_STANCE_BACK = 5;
const SAPPER_STANCE_FRONT = 16;
const SAPPER_SHIN_W = 3;

/**
 * The sapper in profile, facing +x, three baked stride frames off walk phase.
 *
 * Redrawn from the fixed front-facing pose he shipped in, which had no walk at
 * all: he crossed the map at 200 px/s without moving.
 *
 * Read against the archer, who is his own body in every number: same height,
 * same speed, and the silhouette is the whole difference. A flat-brimmed helm
 * instead of a hood, a powder keg where the quiver sits, an apron instead of a
 * tunic, and a stance a good deal wider than a bowman's.
 *
 * The charge is not baked. Both renderers hold it out along the live aim with
 * its fuse guttering, which is the only warning anyone gets.
 */
export function buildSapperGrid(frame: AnimFrame, trim: string): PixelGrid {
  const C = {
    apron: '#5A4228', apronHi: '#7C5C36', apronSh: '#31220F',
    soot: '#2A2622', sootHi: '#3B3630',
    keg: '#6B4A24', kegHi: '#8A6430', band: '#8A6A22',
    skin: '#D9B98A', skinSh: '#A88A5E',
    // Trousers and boots are their own two values. Legs in the apron's colour
    // vanish into it, and the stride is the only thing the walk has.
    trouser: '#3A3228', trouserHi: '#544838', boot: '#171310',
    ember: '#C6501B',
    outline: '#0A0F0A',
  };
  const g = makePixelGrid(SAPPER_SPRITE.w, SAPPER_SPRITE.h);
  const s = strideOf(frame, SAPPER_STANCE_BACK, SAPPER_STANCE_FRONT, 2, SAPPER_SHIN_W);

  // ---- behind the body -----------------------------------------------------

  // Powder keg slung on the back, hooped in brass, where the archer's quiver
  // sits. Painted first so the shoulder comes down over its inner edge.
  pixelEllipse(g, 6, 15, 3, 5, C.keg);
  pixelEllipse(g, 5, 13, 1.2, 2.2, C.kegHi);
  pixelRect(g, 3, 12, 6, 1, C.band);
  pixelRect(g, 3, 17, 6, 1, C.band);

  // Trailing leg first, so the apron and the leading leg overlap it.
  paintLeg(g, s, 10, s.back, 20, BOOT_ROW, C.trouser, C.trouserHi);

  // ---- body ----------------------------------------------------------------

  // Heavy shoulders, then a leather apron hanging straight from them. Squarer
  // than the archer's tunic on purpose: he is the wide one of the pair.
  pixelRect(g, 9, 11, 9, 4, C.soot);
  pixelRect(g, 9, 11, 9, 1, C.sootHi);
  pixelRect(g, 9, 15, 9, 7, C.apron);
  pixelRect(g, 9, 15, 2, 7, C.apronSh);
  pixelRect(g, 16, 15, 2, 6, C.apronHi);
  pixelRect(g, 9, 21, 9, 2, C.soot);
  setPixel(g, 13, 18, C.apronSh);
  setPixel(g, 15, 17, C.apronHi);

  // Leading leg over the apron's hem.
  paintLeg(g, s, 14, s.front, 20, BOOT_ROW, C.trouser, C.trouserHi);
  paintBoots(g, s, BOOT_ROW, C.boot, C.trouserHi, 4);

  // ---- head ----------------------------------------------------------------

  // Flat-brimmed helm: the brim projects both ways, which is the shape that
  // tells him apart from the archer's hood at a glance and across the arena.
  pixelEllipse(g, 12, 6, 3.6, 3, C.soot);
  pixelEllipse(g, 10.5, 4.6, 2, 1.4, C.sootHi);
  pixelRect(g, 6, 8, 13, 1, C.soot);
  pixelRect(g, 6, 9, 13, 1, C.apronSh); // brim underside, shaded away from the light
  // Face under the brim: jaw, and a nose off the front of it.
  pixelRect(g, 13, 10, 5, 4, C.skin);
  setPixel(g, 18, 11, C.skin);
  pixelRect(g, 13, 10, 5, 1, C.skinSh);
  pixelRect(g, 13, 13, 4, 1, C.skinSh);
  setPixel(g, 16, 11, C.outline);

  // ---- arms ----------------------------------------------------------------

  // Trailing arm swings opposite the foot on its own side; the throwing arm
  // stays out, because the live charge is drawn from it.
  const armSwing = -s.swing;
  pixelRect(g, 10 + armSwing, 13, 3, 4, C.sootHi);
  setPixel(g, 11 + armSwing, 17, C.skin);
  pixelRect(g, 16, 13, 3, 3, C.soot);
  setPixel(g, 19, 15, C.skin);

  // Trim last, over the apron: a bandolier of charges corner to corner, which
  // is the one marker a player reads a side off.
  pixelCurve(g, [9, 20], [12, 16], [17, 12], trim, 20);
  setPixel(g, 11, 18, C.ember);
  setPixel(g, 15, 14, C.ember);

  return pixelOutline(g, C.outline);
}
