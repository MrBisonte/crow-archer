/**
 * The archer's pixel art. Moved here unchanged from character-grids.ts.
 */

import { makePixelGrid, setPixel, pixelRect, pixelEllipse, pixelOutline, type AnimFrame, type PixelGrid } from '../pixel-grid';
import { BOOT_ROW, strideOf, paintLeg, paintBoots } from './stride';

export const ARCHER_SPRITE = { w: 24, h: 32 };

/**
 * Where the feet sit at rest, as two columns rather than a centre and a spread.
 *
 * Nine columns apart, which is wide for a man, and the width is what pays for
 * the swing: the closed frame brings the feet to within five of each other, and
 * with two-column shins that still leaves three columns of daylight. Narrow the
 * rest stance or thicken the shins and the closed frame drops to two, which
 * pixelOutline fills from both sides — the legs weld for one frame of the walk.
 */
const STANCE_BACK = 6;
const STANCE_FRONT = 15;

/**
 * The archer in profile, facing +x, three baked stride frames off walk phase.
 *
 * Profile rather than the front-facing 3/4 the other heroes are drawn in, and
 * it is the walk that forces it: face-on, a stride can only lift a boot a
 * pixel, which is invisible at 24x32. Side-on it swings the whole leg through
 * seven columns. Every guard in guard-grids.ts is already drawn this way, the
 * foot archer included, so the convention is the codebase's rather than new.
 *
 * The caller mirrors the whole sprite for the other heading — see `facing` in
 * render/characters.ts and `player.facing` in the legacy renderer, both of
 * which already flip on the sign of the aim.
 *
 * The bow is not baked: it swings to the aim, bends through a held power shot
 * and snaps forward on release, which no fixed number of frames can carry.
 * render/archer-bow.ts draws it, and both renderers call that one painter.
 */
export function buildArcherGrid(frame: AnimFrame, trim: string): PixelGrid {
  const C = {
    tunic: '#1F4A19', tunicHi: '#2C5A22', tunicSh: '#14330F',
    leather: '#1A2A1A', leatherHi: '#243424',
    skin: '#D9B98A', skinSh: '#A88A5E',
    wood: '#5B3A1F', woodHi: '#A07828',
    fletch: '#8A1010', fletchAlt: '#E8D8A0',
    // Trousers are their own value on purpose. Legs drawn in the cloak's
    // colour vanish into it, and the stride is the only thing the walk has.
    trouser: '#4A3A22', trouserHi: '#66512F', boot: '#241A10',
    outline: '#0A0F0A',
  };
  const g = makePixelGrid(ARCHER_SPRITE.w, ARCHER_SPRITE.h);

  // Two columns each way, not one: a single column of travel is a shuffle at
  // this size, and the throw has to carry against a 24-wide body.
  const s = strideOf(frame, STANCE_BACK, STANCE_FRONT, 2);
  // The cloak lags the step rather than leading it.
  const sway = frame === 'a' ? -1 : frame === 'b' ? 1 : 0;

  // ---- behind the body -----------------------------------------------------

  // Cloak, hung off the shoulder and widening to the hem, swinging with the
  // step. It stops above the boots: a cloak drawn to the floor is a third
  // vertical run at the row that decides whether the legs read as two.
  for (let y = 11; y <= 23; y++) {
    const t = (y - 11) / 12;
    const back = Math.round(9 - 4 * t) + sway;
    pixelRect(g, back, y, 10 - back, 1, C.leather);
    setPixel(g, back, y, C.leatherHi);
  }

  // Quiver slung across the back, and three arrows standing out of it over the
  // trailing shoulder. Alternating fletching so the bundle reads as separate
  // shafts rather than one block.
  pixelEllipse(g, 8, 15, 2.2, 4.6, C.wood);
  pixelEllipse(g, 7.2, 13, 1, 2.2, C.woodHi);
  pixelRect(g, 6, 19, 5, 1, C.leather);
  pixelRect(g, 6, 5, 1, 5, C.fletch);
  pixelRect(g, 7, 4, 1, 6, C.fletchAlt);
  pixelRect(g, 8, 5, 1, 5, C.fletch);

  // Trailing leg first, so the torso and the leading leg overlap it.
  paintLeg(g, s, 10, s.back, 20, BOOT_ROW, C.trouser, C.trouserHi);

  // ---- body ----------------------------------------------------------------

  // Torso in profile: chest forward, shoulder blade back, narrowing to a belt.
  pixelRect(g, 10, 11, 7, 10, C.tunic);
  pixelRect(g, 10, 11, 7, 2, C.tunicHi);
  pixelRect(g, 10, 13, 2, 7, C.tunicSh);
  pixelEllipse(g, 16, 15, 1.6, 3.4, C.tunicHi);
  pixelRect(g, 10, 20, 7, 2, C.leather);
  pixelRect(g, 12, 20, 2, 2, C.woodHi);
  // Folds down the tunic, and the quiver's belt running to the buckle.
  setPixel(g, 12, 17, C.tunicSh); setPixel(g, 14, 18, C.tunicSh);
  setPixel(g, 13, 13, C.tunicHi); setPixel(g, 15, 17, C.tunicHi);
  pixelRect(g, 9, 18, 3, 1, C.wood);
  pixelRect(g, 10, 12, 1, 8, C.tunicSh);

  // Leading leg over the torso's hem.
  paintLeg(g, s, 15, s.front, 20, BOOT_ROW, C.trouser, C.trouserHi);

  paintBoots(g, s, BOOT_ROW, C.boot, C.trouserHi);

  // ---- head ----------------------------------------------------------------

  // Hood: the bulk sits behind the skull and a brim reaches forward over the
  // brow, which is what makes a profile read as hooded rather than helmeted.
  // The shadow row under the brim is what sets the face inside it.
  pixelEllipse(g, 11.5, 6.5, 4, 4, C.leather);
  pixelEllipse(g, 10, 5, 2.2, 1.8, C.leatherHi);
  pixelRect(g, 8, 8, 4, 4, C.leather);
  pixelRect(g, 13, 4, 4, 2, C.leather);
  // Face: cheek and jaw under the brim, a nose off the front of it, and the
  // brim's own shadow along the brow so the face sits inside the hood.
  pixelRect(g, 13, 6, 4, 4, C.skin);
  setPixel(g, 17, 7, C.skin);
  setPixel(g, 17, 8, C.skin);
  pixelRect(g, 13, 6, 4, 1, C.skinSh);
  pixelRect(g, 13, 10, 3, 1, C.skinSh);
  setPixel(g, 15, 8, C.outline);

  // ---- arms and bow --------------------------------------------------------

  // Trailing arm swings against the legs — opposite the foot on its own side,
  // which is what an arm does and what stops the walk reading as a shuffle.
  // The bow arm deliberately does not swing: it is holding a bow at a target,
  // and an archer whose aim wandered with his stride would be lying about it.
  const armSwing = -s.swing;
  pixelRect(g, 11 + armSwing, 13, 3, 4, C.tunicHi);
  setPixel(g, 12 + armSwing, 17, C.skin);
  setPixel(g, 13 + armSwing, 17, C.skin);
  // Leading arm out to the bow, bracer over the forearm.
  pixelRect(g, 16, 13, 3, 2, C.tunic);
  pixelRect(g, 18, 13, 2, 3, C.leatherHi);
  setPixel(g, 19, 15, C.skin);


  // Trim last, over everything on the torso: it is the one marker a player
  // reads a side off, and anything painted after it could bury it.
  pixelRect(g, 11, 15, 6, 1, trim);
  setPixel(g, 10, 16, trim);

  return pixelOutline(g, C.outline);
}
