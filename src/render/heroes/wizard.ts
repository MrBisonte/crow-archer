/**
 * The wizard's pixel art. Moved here unchanged from character-grids.ts.
 */

import { makePixelGrid, setPixel, pixelRect, pixelOutline, type AnimFrame, type PixelGrid } from '../pixel-grid';
import { BOOT_ROW, strideOf, paintLeg, paintBoots } from './stride';

export const WIZARD_SPRITE = { w: 24, h: 32 };

/**
 * The wizard's stance: as wide as the archer's, on a shorter throw.
 *
 * He walks at 175 px/s against the archer's 200 and he is old, so the step is
 * a shuffle rather than a stride. What makes it read at all is that the robe
 * stops at mid-calf: a hem on the floor leaves nothing below it to move.
 */
const WIZARD_STANCE_BACK = 7;
const WIZARD_STANCE_FRONT = 16;

/**
 * Where the robe's hem falls: one row above the boots, and no lower.
 *
 * A wizard's robe reaches the floor, so it is set as low as it can go while
 * still leaving the boots to show under it. That means the legs are hidden for
 * the whole cycle and the walk is carried by two boots parting beneath a
 * swinging hem — but the legs still have to be there, because they are what
 * puts the boots where they go.
 */
const WIZARD_HEM_ROW = BOOT_ROW - 1;

/**
 * The wizard in profile, facing +x, three baked stride frames off walk phase.
 *
 * A pointed hat and a beard are the two most recognisable things a wizard has,
 * and both are shapes that only exist side-on: face-on the hat is a triangle
 * and the beard is a bib, which is what he shipped as. In profile the brim
 * projects fore and aft and the beard hangs off the jaw, so the silhouette
 * says wizard before any colour does.
 *
 * The staff and orb are **not** baked. They were, and the renderers painted a
 * live staff over the top of them — two staffs, the baked one pointing wherever
 * the art happened to put it while the real one tracked the aim. `paintStaff`
 * in render/characters.ts and its legacy twin own the weapon now, the same
 * split the archer's bow uses.
 */
export function buildWizardGrid(frame: AnimFrame, trim: string): PixelGrid {
  const C = {
    robe: '#14143A', robeHi: '#22225A', robeSh: '#0A0A22',
    skin: '#D9B98A', skinSh: '#A88A5E',
    beard: '#DCDCEC', beardSh: '#9A9AB4',
    // Trousers are a warm grey against a cold robe, so the shins below the hem
    // are a different value from the cloth above them rather than a darker one.
    trouser: '#4A4458', trouserHi: '#6A6480', boot: '#241608',
    star: '#FFB400',
    outline: '#0A0F0A',
  };
  const g = makePixelGrid(WIZARD_SPRITE.w, WIZARD_SPRITE.h);
  const s = strideOf(frame, WIZARD_STANCE_BACK, WIZARD_STANCE_FRONT, 2);
  const sway = frame === 'a' ? -1 : frame === 'b' ? 1 : 0;

  // ---- legs, under everything ---------------------------------------------

  // Both legs go down before the robe goes over them: only what falls below
  // the hem is meant to show, and the skirt painted afterwards is what decides
  // where that is.
  paintLeg(g, s, 10, s.back, 20, BOOT_ROW, C.trouser, C.trouserHi);
  paintLeg(g, s, 14, s.front, 20, BOOT_ROW, C.trouser, C.trouserHi);
  paintBoots(g, s, BOOT_ROW, C.boot, C.trouserHi);

  // ---- robe ----------------------------------------------------------------

  // Shoulders down to the waist, then a skirt flaring the whole way to the
  // boots. The back edge carries the full sway and the front takes half of it:
  // loose at the back and pinned at the front reads as a flag rather than as
  // cloth being walked in, and a front edge on the full sway swings into the
  // beard.
  pixelRect(g, 9, 13, 8, 7, C.robe);
  pixelRect(g, 9, 13, 8, 2, C.robeHi);
  pixelRect(g, 9, 15, 2, 5, C.robeSh);
  for (let y = 20; y < WIZARD_HEM_ROW; y++) {
    const t = (y - 20) / (WIZARD_HEM_ROW - 20);
    const back = Math.round(8 - 4 * t) + sway;
    const front = Math.round(17 + 3 * t) + (sway > 0 ? 1 : 0);
    pixelRect(g, back, y, front - back, 1, C.robe);
    setPixel(g, back, y, C.robeSh);
    setPixel(g, front - 1, y, C.robeHi);
    // Two folds running the length of the skirt, carried by the sway rather
    // than pinned to a column: a fold at a fixed x slides across the garment
    // as it swings, which reads as the pattern moving and not the cloth.
    if (y > 21) {
      setPixel(g, Math.round(11 + t) + sway, y, C.robeSh);
      setPixel(g, Math.round(15 + 2 * t), y, C.robeSh);
    }
  }
  // Sleeve out to where the live staff starts, so the weapon leaves a hand.
  pixelRect(g, 16, 15, 4, 3, C.robe);
  pixelRect(g, 16, 15, 4, 1, C.robeHi);
  setPixel(g, 20, 17, C.skin);
  setPixel(g, 20, 16, C.skin);

  // The stars that say what he is, spread down the longer skirt. The low ones
  // ride the sway so they travel with the cloth they are stitched to.
  setPixel(g, 11, 17, C.star);
  setPixel(g, 16, 22, C.star);
  setPixel(g, 9 + sway, 24, C.star);
  setPixel(g, 13 + sway, 27, C.star);

  // Hem trim, the one team-readable stripe. It rides the hem, which makes it
  // the clearest single thing on him saying the robe is in motion.
  pixelRect(g, 6 + sway, WIZARD_HEM_ROW - 1, 13, 1, trim);

  // ---- head ----------------------------------------------------------------

  // Face and the nose off the front of it. Drawn before the hat, so the brim's
  // shadow lands on the brow rather than under it.
  pixelRect(g, 12, 8, 5, 5, C.skin);
  setPixel(g, 17, 9, C.skin);
  setPixel(g, 17, 10, C.skin);
  setPixel(g, 15, 9, C.outline);

  // Pointed hat: a cone leaning back off the crown, over a brim that projects
  // both ways. The lean is the whole reason this reads as a hat in profile —
  // a cone standing straight up reads as a funnel.
  for (let i = 0; i <= 7; i++) {
    const w = Math.max(1, 5 - Math.round(i * 0.7));
    pixelRect(g, 10 - Math.round(i * 0.6), 6 - i, w, 1, C.robe);
    if (w > 1) setPixel(g, 10 - Math.round(i * 0.6), 6 - i, C.robeHi);
  }
  pixelRect(g, 7, 7, 12, 1, C.robeHi);
  pixelRect(g, 7, 8, 12, 1, C.robeSh); // brim underside, shaded away from the light
  pixelRect(g, 8, 6, 8, 1, C.star);    // the band around the base of the cone
  setPixel(g, 4, 0, C.star);

  // Beard, hanging off the jaw and forward of the chest — the shape that only
  // exists in profile. Painted after the robe, because it hangs in front of it.
  const beardRun = [5, 6, 6, 5, 4, 3, 2];
  for (const [i, w] of beardRun.entries()) {
    pixelRect(g, 13, 12 + i, w, 1, C.beard);
    setPixel(g, 13, 12 + i, C.beardSh);
    setPixel(g, 12 + w, 12 + i, C.beardSh);
  }
  // Moustache, bridging the nose to the beard so the face is not a gap in it.
  pixelRect(g, 15, 11, 3, 1, C.beard);

  return pixelOutline(g, C.outline);
}
