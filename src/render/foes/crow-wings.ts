/**
 * The small crow's wings, drawn by hand.
 *
 * At 28x22 a rasterised wing comes out as a block: there are not enough
 * cells for a computed fan of feathers to separate. These are drawn cell by
 * cell instead, facing +x, one per wing position, and pinned to the body at
 * the shoulder. The crow king is large enough for `paintWing` and does not
 * use them.
 *
 * Letters:
 *
 *     L  the leading edge, catching the light
 *     l  the lit coverts          c  the coverts          C  the shaded coverts
 *     f  a flight feather's lit edge
 *     F  a flight feather         D  the dark between feathers
 *     x  a feather a torn wing has lost (drawn as F on a whole wing)
 *     y  a ragged spike only a torn wing has (drawn as D)
 */

/** One hand-drawn wing and the cell that sits on the shoulder. */
export interface WingStamp {
  readonly rows: readonly string[];
  readonly shoulder: { readonly x: number; readonly y: number };
}

/** Every wing position the crow is drawn in. */
export const WING_POSITIONS = [
  'up', 'upBack', 'level', 'down', 'rising', 'folded', 'tucked', 'brake', 'flat',
] as const;
export type WingPosition = (typeof WING_POSITIONS)[number];

export const CROW_WINGS: Record<WingPosition, WingStamp> = {
  // The top of the stroke: raised high, leaning back, four fingers spread
  // with a slit of sky between each.
  up: {
    shoulder: { x: 8, y: 12 },
    rows: [
      'ff.ff.ff.L..',
      'fD.fD.fD.LL.',
      'fD.fD.fDlLL.',
      '.fDxfDDllcL.',
      '.fDFfDlccCL.',
      '..fDFlccCL..',
      '..yFllcCCL..',
      '...FlccCL...',
      '...DlcCCL...',
      '....lcCL....',
      '....lcC.....',
      '.....cC.....',
      '.....cC.....',
    ],
  },
  // Sweeping down: a blade back and up, the fingers trailing behind.
  upBack: {
    shoulder: { x: 12, y: 9 },
    rows: [
      'ff............',
      'fD.ff.........',
      '.fD.fD.ff.....',
      '..fDxfD.fDLL..',
      '...fDFfDlllL..',
      '....yDFllccL..',
      '.....DFlcccL..',
      '......DFccCL..',
      '........DcCL..',
      '..........cC..',
    ],
  },
  // Passing the level: nearly end-on, a band behind the shoulder.
  level: {
    shoulder: { x: 11, y: 1 },
    rows: [
      '.......LLLL..',
      'ff.ffLLlllcc.',
      'fDxfDFFcccCC.',
      '.DD.DDDDCC...',
      '....y........',
    ],
  },
  // The bottom of the stroke: swept down and back under the body, the
  // fingers pointing at the ground.
  down: {
    shoulder: { x: 9, y: 0 },
    rows: [
      '......llllL.',
      '.....lcccCL.',
      '....lccCCF..',
      '...cCCCFFD..',
      '..CCFxFFD...',
      '..fDfFDy....',
      '.fD.fDfD....',
      '.fD.fD.fD...',
      'fD.fD.fD....',
      'ff.ff.ff....',
    ],
  },
  // Coming up: the wrist leads, the hand trails back and down.
  rising: {
    shoulder: { x: 10, y: 1 },
    rows: [
      '.....LLLLL..',
      '...LLlllccL.',
      '.ffllcCCCC..',
      'fDfDFxDD....',
      'fD.fDy......',
      'ff.ff.......',
    ],
  },
  // The wrist high over the back, the hand folded down behind it.
  folded: {
    shoulder: { x: 8, y: 9 },
    rows: [
      '......LL...',
      '.....LllL..',
      '....LlccL..',
      '...LlcCcL..',
      '..fFcCCcL..',
      '.fDFxCCcL..',
      'fD.fDFCCL..',
      'fD.fDyFC...',
      'ff.ff.DF...',
      '.......F...',
    ],
  },
  // Folded flat along the back for a dive.
  tucked: {
    shoulder: { x: 11, y: 1 },
    rows: [
      '.....LLLLLL..',
      '.ffLlllcccL..',
      'fDFxFCCCCC...',
      '.DD.yD.......',
    ],
  },
  // Thrown forward and up to brake, fingers reaching ahead of the head.
  brake: {
    shoulder: { x: 1, y: 9 },
    rows: [
      '.......ff.ff.',
      '......fD.fD.f',
      '.....fD.fD.fD',
      '....FFDFFxDD.',
      '...cFFFFFDD..',
      '..LccFFFDD...',
      '.LlccCFDy....',
      'LllcCDD......',
      'LlcCD........',
      '.LC..........',
    ],
  },
  // Spread on the ground under a fallen bird.
  flat: {
    shoulder: { x: 14, y: 1 },
    rows: [
      '.......LLLLLL....',
      'ff.ff.LllllcccL..',
      'fD.fDxFFCCCCCCC..',
      'DDDDyDDDDDDDDD...',
    ],
  },
};
