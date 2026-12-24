/**
 * The knight's pixel art. Moved here unchanged from character-grids.ts.
 */

import { makePixelGrid, setPixel, pixelRect, pixelEllipse, pixelOutline, type AnimFrame, type PixelGrid } from '../pixel-grid';
import { strideOf, type Stride } from './stride';

export const KNIGHT_SPRITE = { w: 30, h: 36 };

/**
 * The knight's stance, on plate.
 *
 * The shortest throw on the roster, which is what 150 px/s looks like from
 * inside twelve points of armour. Three-column shins rather than the cloth
 * heroes' two — a greave is a thicker thing than a trouser leg — and the
 * stance is wide enough that even so the closed frame keeps four columns of
 * daylight. `strideOf` is given the width so it checks against the legs that
 * actually get drawn.
 */
const KNIGHT_STANCE_BACK = 9;
const KNIGHT_STANCE_FRONT = 22;
const KNIGHT_SHIN_W = 4;

/** The knight is four rows taller than the others, so his boots land lower. */
const KNIGHT_BOOT_ROW = 34;

/**
 * One armoured leg: cuisse, knee cop, greave, in three plates rather than one
 * tapering run.
 *
 * `paintLeg` deliberately does not do this job. It draws a leg the way cloth
 * hangs — two or three columns narrowing evenly from hip to ankle — and a
 * knight drawn with it is the archer's leg in a different colour, which is
 * exactly what it looked like. Plate is not a taper: it is a stack of separate
 * pieces, each wider than the joint below it, and the knee is the widest thing
 * on the leg rather than a patch of highlight on the way past.
 *
 * A new implementation rather than a flag on the shared one, per CLAUDE.md: a
 * parameter that switched between "cloth" and "plate" would be two functions
 * sharing a name.
 */
function paintPlateLeg(
  g: PixelGrid, s: Stride, hipX: number, footX: number, topY: number, bootRow: number,
  plate: string, lit: string, dark: string,
): void {
  const span = bootRow - 1 - topY;
  /** The leg's centre at a row, walking from the hip across to the foot. */
  const at = (y: number): number => Math.round(hipX + (footX - hipX) * ((y - topY) / span));
  const half = Math.floor(s.shin / 2);
  // The knee sits three rows down, leaving four for the greave below it. The
  // first attempt put it at four and left two, so the shin ran out above the
  // sabaton and the foot read as a ski hung off nothing.
  const kneeY = topY + 3;

  // Cuisse: the thigh plate, widest at the top where it meets the tasset.
  for (let y = topY; y < kneeY; y++) {
    const w = s.shin + (y === topY ? 2 : 1);
    pixelRect(g, at(y) - Math.floor(w / 2), y, w, 1, plate);
    setPixel(g, at(y) - Math.floor(w / 2), y, lit);
    setPixel(g, at(y) - Math.floor(w / 2) + w - 1, y, dark);
  }
  // Knee cop: a rounded plate standing proud of both thigh and shin. It is the
  // joint, so it is the one place an armoured leg gets *wider* going down —
  // which is the whole difference from a leg that just tapers to an ankle.
  pixelRect(g, at(kneeY) - half - 1, kneeY, s.shin + 2, 2, plate);
  pixelRect(g, at(kneeY) - half - 1, kneeY, s.shin, 1, lit);
  setPixel(g, at(kneeY) + half + 1, kneeY + 1, dark);
  // Greave: the shin, straight-sided rather than tapering, with a lit near
  // edge and a shadow down the far one so it reads as a tube, not a bar.
  for (let y = kneeY + 2; y < bootRow; y++) {
    const x = at(y) - half;
    pixelRect(g, x, y, s.shin, 1, plate);
    pixelRect(g, x, y, 2, 1, lit);
    setPixel(g, x + s.shin - 1, y, dark);
  }
}

/**
 * Sabatons: the armoured foot, which is a different shape from a boot.
 *
 * `paintBoots` hangs a rectangle entirely outside the ankle, which is right for
 * cloth — it buys back the column of daylight the legs need. A sabaton is
 * longer than the shin and comes to a point in front, so it has to sit *under*
 * the greave as well as ahead of it, or the foot reads as detached.
 */
function paintSabatons(
  g: PixelGrid, s: Stride, bootRow: number, plate: string, lit: string,
): void {
  const foot = (x: number, toe: number): void => {
    pixelRect(g, x, bootRow - 1, 6, 2, plate);
    pixelRect(g, x, bootRow - 1, 6, 1, lit);
    setPixel(g, toe, bootRow, plate);
  };
  foot(s.back - 4, s.back - 5);
  foot(s.front - 2, s.front + 4);
}

const KNIGHT_KIND_PALETTE = {
  // Reads as metal, not cloth: a genuine value jump from armorShadow to
  // armorHi, not just a slightly-lighter dark tone — pixel art has no
  // gradients or glow to imply a reflective surface, so the contrast itself
  // has to carry that read. Every plate gets its own highlight.
  normal: {
    armor: '#3A4258', armorShadow: '#20242E', armorHi: '#C4CEE2',
    pauldron: '#2E3446', pauldronHi: '#8894AC',
    leg: '#323850', legHi: '#7884A0',
    helm: '#323850', helmHi: '#8894AC',
    visor: '#39FF14',
    rivet: '#D8DCE4',
    strap: '#181C24',
  },
  fireSword: {
    armor: '#5A3018', armorShadow: '#301A0C', armorHi: '#F8C088',
    pauldron: '#442410', pauldronHi: '#E89858',
    leg: '#4A2818', legHi: '#C87838',
    helm: '#4A2818', helmHi: '#E89858',
    visor: '#FF5500',
    rivet: '#F0C090',
    strap: '#241004',
  },
} as const;

export type KnightKind = keyof typeof KNIGHT_KIND_PALETTE;

/**
 * The knight in profile, facing +x, three baked stride frames off walk phase.
 *
 * Redrawn from the front-facing 3/4 he shipped in. Face-on and symmetrical, a
 * suit of plate reads as a machine rather than a man — two eye slits over a
 * grille, two identical pauldrons, two identical legs — and nothing about it
 * moved. In profile the helm has a front and a back, one pauldron sits nearer
 * than the other, and the greaves can step.
 *
 * He is the heavy of the roster and the art says so the way the numbers do:
 * the shortest step, the thickest legs, and the deepest bob (`paintKnight`
 * carries that half).
 *
 * The spear is not baked. Both renderers rotate it to the aim and extend it
 * through the thrust, which is the game's only feedback that a swing landed.
 *
 * `trim` is the crest, which is the one thing a player reads a side off at
 * this size: a fixed thematic blue or orange in single-player, the team's
 * colour in multiplayer.
 */
export function buildKnightGrid(kind: KnightKind, frame: AnimFrame, trim: string): PixelGrid {
  const C = KNIGHT_KIND_PALETTE[kind];
  const outline = '#0A0F0A';
  const g = makePixelGrid(KNIGHT_SPRITE.w, KNIGHT_SPRITE.h);
  const s = strideOf(frame, KNIGHT_STANCE_BACK, KNIGHT_STANCE_FRONT, 2, KNIGHT_SHIN_W);

  // ---- behind the body -----------------------------------------------------

  // Everything on the far side is painted in the shadow value, nothing else.
  // A profile in plate lives or dies on that one split: drawn in the same
  // metal as the near side, both shoulders and both legs fuse into one slab
  // and he reads as the front-facing machine he was.
  pixelEllipse(g, 12, 18, 3.4, 4, C.armorShadow);
  pixelRect(g, 10, 21, 3, 6, C.armorShadow);
  paintPlateLeg(g, s, 12, s.back, 26, KNIGHT_BOOT_ROW, C.pauldron, C.armor, C.armorShadow);

  // ---- body ----------------------------------------------------------------

  // Breastplate: a chest that swells forward over a back that falls straight,
  // which is the profile of a cuirass and the reason it is not a box. The
  // highlight runs down the front edge rather than sitting in the middle —
  // light catches the curve of a plate at its rim.
  pixelRect(g, 9, 17, 13, 10, C.armor);
  pixelRect(g, 9, 17, 3, 10, C.armorShadow);
  pixelRect(g, 20, 18, 2, 8, C.armorHi);
  pixelRect(g, 19, 17, 1, 9, C.pauldronHi);
  pixelRect(g, 12, 24, 8, 3, C.armorShadow);
  setPixel(g, 14, 20, C.rivet); setPixel(g, 14, 23, C.rivet);

  // Gorget between helm and chest, in the dark value. Without a collar the
  // helm sits straight on the breastplate and the whole upper body reads as
  // one mass with a slit in it.
  pixelRect(g, 14, 14, 6, 3, C.armorShadow);
  pixelRect(g, 14, 14, 6, 1, C.pauldron);

  // Sword belt, and the tassets hanging off it over the hips.
  pixelRect(g, 9, 25, 13, 2, C.strap);
  pixelRect(g, 14, 25, 3, 2, C.rivet);
  pixelRect(g, 10, 27, 11, 3, C.pauldron);
  pixelRect(g, 10, 27, 11, 1, C.pauldronHi);
  pixelRect(g, 10, 29, 11, 1, C.armorShadow);

  // Near pauldron over the chest: the biggest plate on the body, and the one
  // that says which shoulder is nearer. Its rim is the light value so it reads
  // as a separate plate lying on top rather than as part of the breastplate.
  pixelEllipse(g, 13, 19, 4.6, 4.8, C.pauldron);
  pixelEllipse(g, 13, 17, 4.4, 2.2, C.pauldronHi);
  pixelEllipse(g, 12, 16, 2.4, 1.2, C.armorHi);
  setPixel(g, 14, 17, C.rivet);
  // Arm plate down from it, out to where the live spear is gripped.
  pixelRect(g, 17, 21, 4, 5, C.armor);
  pixelRect(g, 17, 21, 4, 1, C.pauldronHi);
  pixelRect(g, 20, 24, 3, 3, C.pauldron);
  pixelRect(g, 20, 24, 3, 1, C.pauldronHi);

  // Leading greave, then sabatons in the light value — a foot that vanishes
  // into the ground takes the stride with it.
  paintPlateLeg(g, s, 18, s.front, 26, KNIGHT_BOOT_ROW, C.leg, C.legHi, C.armorShadow);
  paintSabatons(g, s, KNIGHT_BOOT_ROW, C.pauldron, C.pauldronHi);

  // ---- helm ----------------------------------------------------------------

  // Great helm in profile: a rounded skull behind and a flat face forward.
  pixelEllipse(g, 16, 9.5, 4, 4.5, C.helm);
  pixelRect(g, 17, 6, 4, 8, C.helm);
  pixelRect(g, 13, 5, 8, 2, C.armorShadow);   // the crown, turned away from the light
  pixelRect(g, 13, 8, 8, 1, C.helmHi);         // brow band catching it
  setPixel(g, 14, 8, C.rivet); setPixel(g, 17, 8, C.rivet); setPixel(g, 20, 8, C.rivet);
  // One slit, forward. Face-on this was a letterbox band over a grille, and
  // two glowing eyes over a mouth is the single thing that made him read as a
  // machine rather than a man in a helmet. In profile a knight shows one eye.
  pixelRect(g, 17, 10, 4, 1, C.visor);
  setPixel(g, 21, 10, C.visor);
  // Breath holes, punched rather than barred.
  setPixel(g, 18, 12, C.armorShadow); setPixel(g, 20, 12, C.armorShadow);

  // ---- crest ---------------------------------------------------------------

  // Trim last and on top, where nothing can bury it. A horsehair plume laid
  // along the helm and swept back off it — low, and running fore-and-aft.
  // A crest that stands up tall is a cone, and a cone at this size is a
  // wizard's hat: it was, and the two heroes were not tellable apart.
  for (let i = 0; i <= 11; i++) {
    const t = i / 11;
    const top = 3 + Math.round(t * 2);
    const h = Math.max(1, 3 - Math.round(t * 1.5));
    pixelRect(g, 18 - i, top, 1, h, trim);
  }
  pixelRect(g, 16, 2, 4, 1, trim);
  pixelRect(g, 18, 3, 3, 1, trim);

  return pixelOutline(g, outline);
}
