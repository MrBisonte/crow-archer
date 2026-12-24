/**
 * The maze rat, in profile facing +x, in every pose and in two looks.
 *
 * The body is 1.4x the 14x10 it shipped at. The frame is 34x18, wider and
 * taller than the body, so the tail trails, a lunge reaches forward and a rat
 * flipped on its back has room for its legs. The paws stand on row 15, two
 * rows under the origin row 13, as row 9 stood two under the old frame's
 * origin, so the feet keep the same world point. The hitbox is unchanged.
 *
 * The maze floor is a dark warm flagstone (`#2a2622`, `MAZE_TILE_PAINTERS`),
 * so both looks keep their lit fur well above it in value and the outline
 * ink below it:
 *
 * - **A, the sewer rat.** Sleek grey fur, a pale belly, pink ears, paws and
 *   tail, black bead eyes with a glint.
 * - **B, the plague rat.** Mangy brown fur in ragged tufts along the spine,
 *   bald scabbed patches, a torn ear, a kinked tail and red eyes.
 */

import { makePixelGrid, pixelEllipse, pixelRect, selectiveOutline, setPixel, type PixelGrid } from '../pixel-grid';
import type { Pose, WalkFrame, IdleFrame, AttackFrame, DeathFrame } from '../pose';
import type { Look } from '../heroes/looks';
import { blank, fromOrigin, memoFoe, rod, stamp, type Cell, type FoeArt, type Palette } from './skeleton-kit';

/** A rat has one kind. The type exists so it shares the skeleton's art contract. */
export type RatKind = 'rat';

export const RAT_SPRITE = { w: 34, h: 18 } as const;

/**
 * Columns every part is drawn right of where the figure places it. The tail
 * trails six columns behind the rump and the lunge carries the nose seven past
 * the head, so the body sits a little behind the frame's centre to fit both.
 */
const OX = 4;

/** The grid row on the body's origin. The paws stand on row 15, two below it. */
export const RAT_ORIGIN_ROW = 13;

/** The row the paws stand on. */
const GROUND = 15;

// ── Palettes ───────────────────────────────────────────────────────────────
//
// `1 2 3 4` are the fur ramp, lit to dark, from the upper left. `P p o` the
// bare pink skin of ears, paws and nose, `L l` the tail's scaled skin, `E e`
// the eye and its glint, `T` the teeth, `X x` look B's mange (bald skin and
// scab).

const PALETTES: Record<Look, Palette> = {
  a: {
    1: '#C0C0BA', 2: '#94948E', 3: '#6A6A66', 4: '#42423F',
    P: '#F2AEAC', p: '#CC8286', o: '#8E5258', L: '#C49A98', l: '#8A6466',
    E: '#0C0C0E', e: '#FFFFFF', T: '#F6F0D0', X: '#94948E', x: '#6A6A66',
  },
  b: {
    1: '#BC9464', 2: '#926A40', 3: '#684828', 4: '#3E2A16',
    P: '#D8988E', p: '#AE6E66', o: '#764440', L: '#B4867C', l: '#7A504A',
    E: '#FF3A1C', e: '#FFD8A0', T: '#E8D8A0', X: '#C09484', x: '#8A3428',
  },
};

const INK = '#0A0806';

// ── The figure ──────────────────────────────────────────────────────────────

/** One paw: its column at the ground and how far it is lifted. */
interface Paw { readonly x: number; readonly lift: number }

/** How the eye reads. */
type Eye = 'open' | 'shut' | 'dead';

/** Whether the jaw is open. */
type Mouth = 'shut' | 'open';

/** Where the ears lie: up and listening, or flat back. */
type Ears = 'up' | 'back';

/** Everything that moves between poses, as numbers. */
interface Figure {
  /** Columns the whole body sits forward of rest. */
  readonly x: number;
  /** Rows the body sits above rest (negative is lower). */
  readonly rise: number;
  /** Columns the chest and head sit forward of the haunch: a stretch, or, negative, a hunch. */
  readonly stretch: number;
  /** Rows the head sits above the line of the back. */
  readonly head: number;
  readonly mouth: Mouth;
  readonly eye: Eye;
  readonly ears: Ears;
  /** The paws: far hind, near hind, far fore, near fore. */
  readonly paws: readonly [Paw, Paw, Paw, Paw];
  /** Rows the tail's tip sits above the floor line. */
  readonly tail: number;
}

const paw = (x: number, lift = 0): Paw => ({ x, lift });

/**
 * The scurry: diagonal pairs (near hind with far fore, far hind with near
 * fore) swing together, the moving pair lifted. The haunch gathers and the
 * chest reaches on alternate beats, so the body pulses as it runs.
 */
const SCURRY = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;
const LIFT_A = [0, 1, 1, 0, 0, 0] as const;
const LIFT_B = [0, 0, 0, 0, 1, 1] as const;

function walkFigure(f: WalkFrame): Figure {
  const s = Math.round(SCURRY[f] * 1.5);
  return {
    x: 0, rise: f === 1 || f === 4 ? 1 : 0, stretch: [1, 0, -1, 1, 0, -1][f]!, head: 0,
    mouth: 'shut', eye: 'open', ears: 'up',
    paws: [paw(7 + s, LIFT_B[f]), paw(9 - s, LIFT_A[f]), paw(16 - s, LIFT_A[f]), paw(18 + s, LIFT_B[f])],
    tail: [0, 1, 2, 1, 0, 0][f]!,
  };
}

/** The sniff: the head comes up, the nose works twice, the head drops, the tail flicks. */
function idleFigure(f: IdleFrame): Figure {
  return {
    x: 0, rise: 0, stretch: f === 1 || f === 2 ? 1 : 0, head: [0, 2, 1, 0][f]!,
    mouth: 'shut', eye: 'open', ears: 'up',
    paws: [paw(6), paw(10), paw(16), paw(20)],
    tail: f === 3 ? 3 : 1,
  };
}

/**
 * The lunge and bite. 0 gathers back on the haunches, 1 rears with the jaw
 * open, 2 throws the body forward with the fore paws off the floor, 3 snaps
 * the jaw shut at full reach.
 */
function attackFigure(f: AttackFrame): Figure {
  const x = [-1, -1, 0, 1][f]!;
  return {
    x, rise: [0, 1, 1, 0][f]!, stretch: [-1, 0, 2, 1][f]!, head: [-1, 2, 1, 0][f]!,
    mouth: f === 1 || f === 2 ? 'open' : 'shut', eye: 'open', ears: f === 0 ? 'back' : 'up',
    paws: f === 2
      ? [paw(6), paw(9), paw(19, 2), paw(21, 2)]
      : f === 3
        ? [paw(6), paw(10), paw(18), paw(22)]
        : [paw(5), paw(9), paw(14), paw(18)],
    tail: f === 0 ? 3 : 0,
  };
}

/** The flinch: hunched back, eyes screwed shut, ears flat, tail jerked up. */
const HIT_FIGURE: Figure = {
  x: -1, rise: 0, stretch: -2, head: -1,
  mouth: 'open', eye: 'shut', ears: 'back',
  paws: [paw(5), paw(9), paw(13), paw(17)],
  tail: 4,
};

/** The first death frame: thrown up off the floor, legs splayed, jaw open. */
const DEATH_JOLT: Figure = {
  x: -1, rise: 2, stretch: 1, head: 1,
  mouth: 'open', eye: 'shut', ears: 'back',
  paws: [paw(5, 1), paw(9, 2), paw(16, 2), paw(21, 1)],
  tail: 5,
};

/** The body it lies on its back in: legs drawn up, eye gone. */
const DEATH_CURLED: Figure = {
  x: 0, rise: 0, stretch: 0, head: 0,
  mouth: 'open', eye: 'dead', ears: 'back',
  paws: [paw(6, 1), paw(10, 1), paw(15, 1), paw(19, 1)],
  tail: 0,
};

// ── Painting ─────────────────────────────────────────────────────────────────

/**
 * Shades a body mask from the upper left: the top rim in the lit tone, the
 * flanks in the body tone, the underside in the two shadow tones.
 *
 * Painting a rounded volume by rule rather than by hand means every pose's
 * body is lit the same way however it is stretched.
 */
function shadeMask(g: PixelGrid, mask: PixelGrid, pal: Palette): void {
  const on = (x: number, y: number): boolean => Boolean(mask[y]?.[x]);
  for (let y = 0; y < mask.length; y++) {
    for (let x = 0; x < (mask[y]?.length ?? 0); x++) {
      if (!on(x, y)) continue;
      let c = pal[2]!;
      // The rim toward the light: the top row, and the second row on the
      // back half, where the light falls across the haunch.
      if (!on(x, y - 1) || (!on(x, y - 2) && x < 14)) c = pal[1]!;
      else if (!on(x + 1, y) || !on(x, y + 2)) c = pal[3]!;
      if (!on(x, y + 1)) c = pal[4]!;
      setPixel(g, x, y, c);
    }
  }
}

/** The row the body's ovals are centred on, at rest. */
const BODY_ROW = 9;

/** The head's top-left cell in a figure: the head oval, the snout and the eye hang off it. */
function headCell(f: Figure): Cell {
  return { x: 18 + f.x + OX + f.stretch, y: Math.round(BODY_ROW - f.rise - 1 - f.head) };
}

/** The body's mask: haunch, chest and head as three overlapping ovals, and the snout. */
function bodyMask(f: Figure): { mask: PixelGrid; head: Cell } {
  const m = makePixelGrid(RAT_SPRITE.w, RAT_SPRITE.h);
  const y0 = BODY_ROW - f.rise;
  const x0 = f.x + OX;
  pixelEllipse(m, 9.5 + x0, y0, 5.6, 3.9, '#000000');
  pixelEllipse(m, 14 + x0 + f.stretch / 2, y0 + 0.6, 3.6, 3.1, '#000000');
  const head = headCell(f);
  pixelEllipse(m, head.x + 0.5, head.y + 1.2, 3.2, 2.7, '#000000');
  // The snout: three rows narrowing to the nose.
  pixelRect(m, head.x + 2, head.y, 3, 3, '#000000');
  pixelRect(m, head.x + 4, head.y + 1, 2, 2, '#000000');
  pixelRect(m, head.x + 6, head.y + 2, 1, 1, '#000000');
  return { mask: m, head };
}

function paintRat(g: PixelGrid, f: Figure, look: Look, pal: Palette): void {
  const { mask, head } = bodyMask(f);
  const hip: Cell = { x: 9 + f.x + OX, y: 10 - f.rise };
  const shoulder: Cell = { x: 16 + f.x + OX + f.stretch, y: 10 - f.rise };

  // ---- behind the body: the tail, the far legs ------------------------------
  paintTail(g, { x: 5 + f.x + OX, y: 10 - f.rise }, f.tail, look, pal);
  paintLeg(g, hip, f.paws[0], pal[3]!, pal[4]!, pal.p!, 'hind');
  paintLeg(g, shoulder, f.paws[2], pal[3]!, pal[4]!, pal.p!, 'fore');

  // ---- the body -------------------------------------------------------------
  shadeMask(g, mask, pal);
  if (look === 'b') paintMange(g, f, mask, pal);

  // ---- the near legs, in front ---------------------------------------------
  paintLeg(g, hip, f.paws[1], pal[2]!, pal[3]!, pal.P!, 'hind');
  paintLeg(g, shoulder, f.paws[3], pal[2]!, pal[3]!, pal.P!, 'fore');

  paintHead(g, head, f, look, pal);
}

/** Which pair a leg belongs to: a hind leg has a long foot, a fore leg a small paw. */
type Limb = 'hind' | 'fore';

function paintLeg(g: PixelGrid, from: Cell, p: Paw, lit: string, dark: string, skin: string, limb: Limb): void {
  const sole = GROUND - p.lift;
  const x = p.x + OX;
  rod(g, from, { x, y: sole - 1 }, lit, dark);
  // The paw: a strip of pink skin, a hind foot three cells long, a fore paw two.
  pixelRect(g, x, sole, limb === 'hind' ? 3 : 2, 1, skin);
}

/** The head's details: ear, eye, nose, teeth, whiskers' roots. */
function paintHead(g: PixelGrid, head: Cell, f: Figure, look: Look, pal: Palette): void {
  // The ear: a round pink cup on top of the head, laid back when it flinches.
  const ear = f.ears === 'up' ? { x: head.x - 2, y: head.y - 2 } : { x: head.x - 4, y: head.y };
  pixelRect(g, ear.x, ear.y, 3, 3, pal[3]!);
  pixelRect(g, ear.x, ear.y, 2, 2, pal.P!);
  setPixel(g, ear.x, ear.y, pal[1]!);
  // Look B's ear is torn: a notch out of its rim.
  if (look === 'b') setPixel(g, ear.x + 2, ear.y, pal.x!);
  // The eye: two cells, the glint up and forward.
  const eye = { x: head.x + 1, y: head.y + 1 };
  if (f.eye === 'open') {
    pixelRect(g, eye.x, eye.y, 2, 2, pal.E!);
    setPixel(g, eye.x + 1, eye.y, pal.e!);
  } else if (f.eye === 'shut') {
    pixelRect(g, eye.x, eye.y + 1, 2, 1, pal[4]!);
  } else {
    // A cross for a dead eye.
    setPixel(g, eye.x, eye.y, pal[4]!);
    setPixel(g, eye.x + 1, eye.y + 1, pal[4]!);
    setPixel(g, eye.x + 1, eye.y, pal[4]!);
    setPixel(g, eye.x, eye.y + 1, pal[4]!);
  }
  // The nose, pink at the tip of the snout.
  pixelRect(g, head.x + 6, head.y + 1, 2, 2, pal.P!);
  setPixel(g, head.x + 7, head.y + 2, pal.p!);
  // The teeth: two long incisors, bared when the jaw opens.
  if (f.mouth === 'open') {
    pixelRect(g, head.x + 2, head.y + 3, 5, 2, pal.o!);
    pixelRect(g, head.x + 5, head.y + 3, 2, 2, pal.T!);
  } else {
    pixelRect(g, head.x + 5, head.y + 3, 2, 1, pal.T!);
  }
}

/**
 * The tail, from the rump back along the floor and up at the tip.
 *
 * Two cells thick its whole length: a one-cell tail arrives on screen as
 * dashes. Look B's carries a kink a third of the way along.
 */
function paintTail(g: PixelGrid, root: Cell, tipRise: number, look: Look, pal: Palette): void {
  const pts: Cell[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const x = Math.round(root.x - t * 6);
    let y = Math.round(root.y + 2.5 * Math.sin(t * Math.PI * 0.8) - t * tipRise);
    if (look === 'b' && i === 3) y -= 1;
    // It lies along the floor rather than through it: the paws own the floor row.
    pts.push({ x, y: Math.min(y, GROUND - 3) });
  }
  for (let i = 1; i < pts.length; i++) rod(g, pts[i - 1]!, pts[i]!, pal.L!, pal.l!);
  // The root is furred.
  pixelRect(g, root.x, root.y, 2, 2, pal[3]!);
}

/**
 * One mange tuft, in fur ramp letters, standing on the back's top row: two
 * cells square, lit at its tip. A one-cell spike does not reach the screen.
 */
export const MANGE_TUFT: readonly string[] = ['23', '33'];

/** Look B's mange: spiky tufts along the spine and bald patches on the flank, scabbed along the lower edge. */
function paintMange(g: PixelGrid, f: Figure, mask: PixelGrid, pal: Palette): void {
  // Tufts: every fourth column of the back raises one, two columns of
  // daylight between each so the outline does not weld them into a ridge.
  for (let x = 6 + f.x + OX; x <= 15 + f.x + OX; x += 4) {
    const top = mask.findIndex((row) => Boolean(row[x]));
    if (top < 0) continue;
    stamp(g, MANGE_TUFT, x, top - 2, pal);
  }
  // Bald patches with a scab in each.
  for (const [dx, dy] of [[8, 9], [13, 11]] as const) {
    const x = dx + f.x + OX, y = dy - f.rise;
    if (!mask[y]?.[x]) continue;
    pixelRect(g, x, y, 3, 2, pal.X!);
    pixelRect(g, x, y + 1, 2, 1, pal.x!);
  }
}

// ── Upside down ─────────────────────────────────────────────────────────────

/** The rat flipped onto its back, lifted `rise` rows off the floor. */
function paintFlipped(g: PixelGrid, f: Figure, look: Look, pal: Palette, rise: number): void {
  const up = makePixelGrid(RAT_SPRITE.w, RAT_SPRITE.h);
  paintRat(up, f, look, pal);
  // The back's lowest row once turned over is its highest row standing.
  const top = up.findIndex((row) => row.some((c) => c !== null));
  const h = RAT_SPRITE.h;
  // Standing row `y` lands on `h - 1 - y + shift`; put the back on the floor.
  const shift = GROUND - rise - (h - 1 - top);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < RAT_SPRITE.w; x++) {
      const c = up[y]?.[x];
      if (c) setPixel(g, x, h - 1 - y + shift, c);
    }
  }
}

// ── The builder ──────────────────────────────────────────────────────────────

/** A pose's drawing: a standing figure, or a figure flipped on its back and how high. */
type Drawing =
  | { readonly kind: 'upright'; readonly figure: Figure }
  | { readonly kind: 'flipped'; readonly figure: Figure; readonly rise: number };

const upright = (figure: Figure): Drawing => ({ kind: 'upright', figure });

function drawingOf(pose: Pose): Drawing {
  switch (pose.kind) {
    case 'walk': return upright(walkFigure(pose.frame));
    case 'idle': return upright(idleFigure(pose.frame));
    case 'attack': return upright(attackFigure(pose.frame));
    case 'hit': return upright(HIT_FIGURE);
    case 'death': return deathDrawing(pose.frame);
  }
}

function deathDrawing(f: DeathFrame): Drawing {
  switch (f) {
    case 0: return upright(DEATH_JOLT);
    // Over in the air, legs still splayed.
    case 1: return { kind: 'flipped', figure: { ...DEATH_JOLT, eye: 'shut' }, rise: 3 };
    // Down on its back, legs kicking.
    case 2: return { kind: 'flipped', figure: { ...DEATH_JOLT, eye: 'dead', paws: [paw(5), paw(10, 1), paw(15, 1), paw(21)] }, rise: 0 };
    case 3: return { kind: 'flipped', figure: DEATH_CURLED, rise: 0 };
  }
}

function buildRat(pose: Pose, _kind: RatKind, look: Look): PixelGrid {
  const pal = PALETTES[look];
  const g = blank(RAT_SPRITE);
  const d = drawingOf(pose);
  if (d.kind === 'flipped') paintFlipped(g, d.figure, look, pal, d.rise);
  else paintRat(g, d.figure, look, pal);
  return selectiveOutline(g, INK);
}

/** Where the eye is in a pose, in grid cells; none when it is shut or dead. */
function eyeCells(pose: Pose): Cell[] {
  const d = drawingOf(pose);
  if (d.kind === 'flipped' || d.figure.eye !== 'open') return [];
  const head = headCell(d.figure);
  return [{ x: head.x + 2, y: head.y + 1 }];
}

/** The rat, as a posed foe. */
export const RAT_ART: FoeArt<RatKind> = {
  name: 'rat',
  sprite: RAT_SPRITE,
  originRow: RAT_ORIGIN_ROW,
  // A short, quick scurry: at 215 px/s, four and a half strides a second.
  strideCyclePx: 48,
  grid: memoFoe(buildRat),
  eyes: (pose) => eyeCells(pose).map((c) => fromOrigin(c, RAT_SPRITE.w, RAT_ORIGIN_ROW)),
};

/** The colour of the eye light in a look: look B's red eyes glow, look A's black ones only glint. */
export const ratEyeGlow = (look: Look): string | null => (look === 'b' ? PALETTES.b.E! : null);
