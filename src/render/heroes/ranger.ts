/**
 * The ranger's pixel art. Moved here unchanged from character-grids.ts.
 */

import { makePixelGrid, setPixel, pixelRect, pixelEllipse, pixelCurve, pixelOutline, type AnimFrame, type PixelGrid } from '../pixel-grid';
import { BOOT_ROW, strideOf, paintLeg, paintBoots } from './stride';

export const RANGER_SPRITE = { w: 24, h: 32 };

/**
 * Where the ranger stands, and how far he throws a foot.
 *
 * Eleven columns apart against the archer's nine, and a three-column throw
 * against his two, which is the widest stride on the roster. That is his speed
 * said in the body rather than only in `CHARACTER_STATS`: he covers 250 px/s
 * against the archer's 200, and a hero who outruns everyone on a shorter step
 * reads as skating. The closed frame lands on exactly MIN_LEG_GAP, so this
 * stance cannot be narrowed without shortening the throw — `strideOf` says so
 * rather than letting the legs quietly weld.
 */
const RANGER_STANCE_BACK = 5;
const RANGER_STANCE_FRONT = 16;

/**
 * The ranger in profile, facing +x, three baked stride frames off walk phase.
 *
 * Redrawn from the front-facing 3/4 he shipped in, for the reason
 * `buildArcherGrid` gives: face-on, his three frames differed only by a
 * one-column cloak sway over a floor-length hem, so the fastest hero on the
 * roster walked without visibly moving a leg.
 *
 * Read against the archer, who is deliberately the body next to him: the
 * ranger is lighter everywhere. A half-cape cut at the waist rather than a
 * cloak to the shin, a narrower chest, a longer step, and the head carried
 * forward of the hips so the whole silhouette leans into the run.
 *
 * The crossbow is not baked, the same way the archer's bow is not: both
 * renderers rotate it to the live aim.
 */
export function buildRangerGrid(frame: AnimFrame, trim: string): PixelGrid {
  const C = {
    tunic: '#4A5D2E', tunicHi: '#5C7238', tunicSh: '#36461F',
    cape: '#0E1410', capeHi: '#1C2A18',
    hood: '#24301A', hoodHi: '#324018',
    skin: '#D9B98A', skinSh: '#A88A5E',
    // Trousers carry their own value for the reason the archer's do: legs in
    // the cape's colour vanish into it and the stride has nothing to show.
    trouser: '#2E2A1A', trouserHi: '#46402A', boot: '#141008',
    satchel: '#5A4A2A', satchelHi: '#7A6438',
    quiver: '#3A2A16', bolt: '#C8C0A8', brass: '#B08A2E',
    outline: '#0A0F0A',
  };
  const g = makePixelGrid(RANGER_SPRITE.w, RANGER_SPRITE.h);
  const s = strideOf(frame, RANGER_STANCE_BACK, RANGER_STANCE_FRONT, 3);
  // The cape lags the step, as the archer's cloak does.
  const sway = frame === 'a' ? -1 : frame === 'b' ? 1 : 0;

  // ---- behind the body -----------------------------------------------------

  // Half-cape off the trailing shoulder, cut at the waist. Short on purpose:
  // a hem at the shin is a third vertical run at the row that decides whether
  // the legs read as two, and this is the hero whose legs matter most.
  for (let y = 10; y <= 19; y++) {
    const t = (y - 10) / 9;
    const back = Math.round(9 - 4 * t) + sway;
    pixelRect(g, back, y, 10 - back, 1, C.cape);
    setPixel(g, back, y, C.capeHi);
  }

  // Satchel high on the back, and the bolt case standing off the same shoulder.
  pixelRect(g, 4, 16, 4, 4, C.satchel);
  pixelRect(g, 4, 16, 4, 1, C.satchelHi);
  setPixel(g, 6, 18, C.brass);
  pixelRect(g, 6, 12, 3, 6, C.quiver);
  pixelRect(g, 6, 11, 1, 2, C.bolt);
  pixelRect(g, 8, 11, 1, 2, C.bolt);

  // Trailing leg first, so the torso and the leading leg overlap it.
  paintLeg(g, s, 10, s.back, 20, BOOT_ROW, C.trouser, C.trouserHi);

  // ---- body ----------------------------------------------------------------

  // Chest carried forward of the hips: six columns against the archer's seven,
  // and set one to the right of centre, which is what makes the stance read as
  // a lean rather than a slouch.
  pixelRect(g, 11, 11, 6, 9, C.tunic);
  pixelRect(g, 11, 11, 6, 2, C.tunicHi);
  pixelRect(g, 11, 13, 2, 6, C.tunicSh);
  pixelEllipse(g, 16, 15, 1.4, 3, C.tunicHi);
  setPixel(g, 13, 16, C.tunicSh);
  setPixel(g, 15, 14, C.tunicHi);
  // Belt and buckle across the waist.
  pixelRect(g, 11, 19, 6, 1, C.cape);
  pixelRect(g, 13, 19, 2, 1, C.brass);

  // Leading leg over the tunic's hem.
  paintLeg(g, s, 15, s.front, 20, BOOT_ROW, C.trouser, C.trouserHi);
  paintBoots(g, s, BOOT_ROW, C.boot, C.trouserHi);

  // ---- head ----------------------------------------------------------------

  // Peaked hood swept back off the brow, which is the ranger's own head shape
  // against the archer's rounder one. The shadow row under the brim is what
  // sets the face inside the hood instead of flush with it.
  pixelEllipse(g, 12.5, 6, 3.8, 3.8, C.hood);
  // The peak, swept back off the crown and rising as it goes: the ranger's own
  // head shape against the archer's rounder hood. Drawn as a tapering tail
  // rather than a triangle — pixelTriangleUp builds *upward* from its base
  // row, so anything peaked near the top of a 32-row grid loses its point off
  // the edge and the remainder reads as a bar floating clear of the head.
  for (let i = 0; i <= 5; i++) {
    pixelRect(g, 9 - i, 4 - Math.round(i * 0.6), i < 3 ? 2 : 1, Math.max(1, 3 - Math.round(i * 0.5)), C.hood);
  }
  pixelEllipse(g, 11, 4.5, 2, 1.6, C.hoodHi);
  pixelRect(g, 9, 7, 4, 4, C.hood);
  pixelRect(g, 14, 4, 4, 2, C.hood);
  // Face under the brim: cheek, jaw, and a nose off the front.
  pixelRect(g, 14, 6, 4, 4, C.skin);
  setPixel(g, 18, 7, C.skin);
  pixelRect(g, 14, 6, 4, 1, C.skinSh);
  pixelRect(g, 14, 10, 3, 1, C.skinSh);
  setPixel(g, 16, 8, C.outline);

  // ---- arms ----------------------------------------------------------------

  // Trailing arm swings opposite the foot on its own side; the crossbow arm
  // stays put, because a levelled weapon that wandered with the stride would
  // be lying about where it points.
  const armSwing = -s.swing;
  pixelRect(g, 11 + armSwing, 13, 3, 4, C.tunicHi);
  setPixel(g, 12 + armSwing, 17, C.skin);
  // Leading arm out to the crossbow's stock.
  pixelRect(g, 16, 13, 3, 2, C.tunic);
  pixelRect(g, 18, 13, 2, 2, C.capeHi);
  setPixel(g, 19, 15, C.skin);

  // Trim last, over the chest: a baldric rather than the hood brim it used to
  // sit on. A stripe at head height reads as a blindfold, and the one marker a
  // player reads a side off should not be competing with the face.
  pixelCurve(g, [11, 17], [13, 14], [16, 12], trim, 14);
  setPixel(g, 12, 16, C.brass);

  return pixelOutline(g, C.outline);
}
