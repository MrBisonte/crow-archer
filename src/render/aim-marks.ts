/**
 * The marks that say where a press will go and how far it will reach, in
 * cells: the aim line, the ring of a reach, and the reticle of each hero.
 *
 * A reach is the caller's to state. The outer edge of a ring lands on it.
 * Every painter here multiplies the alpha it is lent and hands it back.
 */

import type { CharacterKind } from '../net/protocol';
import { arcPoints, blocks, dashed, linePoints, type Pt } from './cell-plot';
import { clamp01 } from './stamps';

/** Cells drawn and cells left out along a dashed run. */
interface Dash { readonly on: number; readonly off: number }

/** How a reach is drawn: a broken ring for what may still happen, a whole one for what is settled. */
export type RingLook = 'dashed' | 'whole';
const RING_DASH: Dash = { on: 3, off: 3 };

/** The points of a ring whose marks, two cells wide, end on the reach `r`. */
const ringPoints = (x: number, y: number, r: number): Pt[] => arcPoints(Math.round(x), Math.round(y), Math.max(1, r - 1));

/** A ring at a reach of `r`. `crawl` is how many cells its dashes have moved along it. */
export function paintReach(
  ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string, look: RingLook, crawl = 0,
): void {
  const at = ringPoints(x, y, r);
  blocks(ctx, look === 'whole' ? at : dashed(at, RING_DASH.on, RING_DASH.off, crawl), 2, colour);
}

/** Paints with the lent alpha times `share`, and hands the alpha back. */
function faded(ctx: CanvasRenderingContext2D, share: number, paint: () => void): void {
  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * clamp01(share);
  paint();
  ctx.globalAlpha = alpha;
}

/** In how many steps an aim line fades out. */
const LINE_STEPS = 5;

/** A dashed line from `from` to `to` that fades to nothing at its far end. */
export function paintAimLine(ctx: CanvasRenderingContext2D, from: Pt, to: Pt, colour: string, dash: Dash = { on: 4, off: 4 }): void {
  const run = linePoints(from, to), each = Math.ceil(run.length / LINE_STEPS);
  // Dashed first, so the dashes run on through the steps of the fade.
  const lit = new Set(dashed(run, dash.on, dash.off));
  for (let k = 0; k < LINE_STEPS; k++) {
    const part = run.slice(k * each, (k + 1) * each).filter((p) => lit.has(p));
    if (part.length > 0) faded(ctx, 1 - (k + 0.5) / LINE_STEPS, () => blocks(ctx, part, 2, colour));
  }
}

/** Four arms round (x, y), from `near` to `far` out, turned by `turn`. */
export function crossPoints(x: number, y: number, near: number, far: number, turn = 0): Pt[] {
  return [0, 1, 2, 3].flatMap((k) => {
    const a = turn + (k * Math.PI) / 2, cos = Math.cos(a), sin = Math.sin(a);
    return linePoints({ x: x + cos * near, y: y + sin * near }, { x: x + cos * far, y: y + sin * far });
  });
}

// ── The reticles ────────────────────────────────────────────────────────────

/** What a reticle needs to know of the hero behind it. */
export interface ReticleState {
  /** The aim, in radians. */
  readonly aim: number;
  /** Seconds, for the pulse. */
  readonly t: number;
  /** How far a bomb thrown here reaches. */
  readonly blast: number;
  /** The volleys left in the magazine, or how far the magazine is wound back up (0 to 1). */
  readonly magazine: { readonly kind: 'ready'; readonly left: number; readonly of: number } | { readonly kind: 'winding'; readonly done: number };
}

const INK = '#061006';

/** Marks two cells wide with a dark rim, which keeps them readable over grass and stone alike. */
function inked(ctx: CanvasRenderingContext2D, at: readonly Pt[], colour: string): void {
  faded(ctx, 0.55, () => blocks(ctx, at, 4, INK));
  blocks(ctx, at, 2, colour);
}

const pulseOf = (t: number): number => 0.7 + 0.3 * Math.sin(t * 4);
const CENTRE: readonly Pt[] = [{ x: 0, y: 0 }];

/** The points of a shape drawn along the aim: `along` it and `across` it. */
const onAim = (aim: number, at: readonly (readonly [along: number, across: number])[]): Pt[] => {
  const cos = Math.cos(aim), sin = Math.sin(aim);
  return at.map(([u, v]) => ({ x: cos * u - sin * v, y: sin * u + cos * v }));
};

/** Whole numbers from `a` to `b`. */
const span = (a: number, b: number): number[] => Array.from({ length: b - a + 1 }, (_, i) => a + i);

const SPEAR_SHAFT = span(-11, -3).map((u) => [u, 0] as const);
const SPEAR_HEAD = span(-3, 10).flatMap((u) => {
  const half = Math.floor(u < 0 ? 4 + u * 1.3 : 4 - u * 0.4);
  return span(-half, half).map((v) => [u, v] as const);
});
const SPEAR_RIDGE = span(-1, 7).map((u) => [u, 0] as const);
const WAND = span(-11, 3).map((u) => [u, 0] as const);
const WAND_STAR = [...span(2, 11).map((u) => [u, 0] as const), ...span(-5, 5).map((v) => [6, v] as const)];

type Reticle = (ctx: CanvasRenderingContext2D, s: ReticleState) => void;

/** Archer: a scope ring with the cross through it, for a longbow's precision. */
const archer: Reticle = (ctx, { t }) => {
  faded(ctx, 0.4 + 0.5 * pulseOf(t), () => inked(ctx, [...arcPoints(0, 0, 9), ...crossPoints(0, 0, 6, 13)], '#39FF14'));
  inked(ctx, CENTRE, '#39FF14');
};

/** Ranger: a plain crosshair for the crossbow's straight bolts, and his magazine under it. */
const ranger: Reticle = (ctx, { t, magazine }) => {
  // Dark arms while it winds: the tell for "this press will do nothing" has to be where the eye already is.
  const winding = magazine.kind === 'winding', colour = winding ? '#7A6410' : '#FFCC00';
  faded(ctx, winding ? 0.6 : 0.4 + 0.5 * pulseOf(t), () => inked(ctx, crossPoints(0, 0, 5, 11), colour));
  inked(ctx, CENTRE, colour);
  if (magazine.kind === 'winding') {
    inked(ctx, arcPoints(0, 0, 14, -Math.PI / 2, -Math.PI / 2 + clamp01(magazine.done) * Math.PI * 2), '#FFCC00');
    return;
  }
  // A block per volley left, spent ones left dim and in place, so the count reads as a magazine emptying.
  const w = 3, gap = 2, total = magazine.of * (w + gap) - gap;
  for (let i = 0; i < magazine.of; i++) {
    ctx.fillStyle = i < magazine.left ? '#FFCC00' : '#3A2E00';
    ctx.fillRect(Math.round(-total / 2) + i * (w + gap), 16, w, 4);
  }
};

/** Sapper: the only one that shows an area, because what a bomb reaches is the only thing he has to judge. */
const sapper: Reticle = (ctx, { t, blast }) => {
  faded(ctx, 0.2 + 0.3 * pulseOf(t), () => paintReach(ctx, 0, 0, blast, '#FF7A1A', 'dashed'));
  faded(ctx, 0.4 + 0.5 * pulseOf(t), () => inked(ctx, crossPoints(0, 0, 5, 10), '#FF7A1A'));
  inked(ctx, CENTRE, '#FF7A1A');
};

/** Knight: a spearhead that points the way the spear will thrust. */
const knight: Reticle = (ctx, { aim }) => {
  inked(ctx, onAim(aim, SPEAR_SHAFT), '#8C8CA8');
  inked(ctx, onAim(aim, SPEAR_HEAD), '#B4B8D0');
  blocks(ctx, onAim(aim, SPEAR_RIDGE), 2, '#F2F4FF');
};

/** Wizard: a wand along the aim, its tip sparking. */
const wizard: Reticle = (ctx, { aim, t }) => {
  const [tip] = onAim(aim, [[6, 0]]);
  inked(ctx, onAim(aim, WAND), '#8A5C34');
  faded(ctx, 0.55 + 0.45 * Math.sin(t * 6) ** 2, () => inked(ctx, onAim(aim, WAND_STAR), '#8888FF'));
  blocks(ctx, [tip!], Math.sin(t * 6) > 0 ? 6 : 4, '#D8D8FF');
};

const RETICLES: Record<CharacterKind, Reticle> = { archer, wizard, knight, ranger, sapper };

/** The reticle of `hero` round (x, y), on whole pixels. */
export function paintReticle(ctx: CanvasRenderingContext2D, hero: CharacterKind, x: number, y: number, s: ReticleState): void {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  RETICLES[hero](ctx, s);
  ctx.restore();
}

/** Rings a reticle when the game refuses a press. `left` falls from 1 to 0. */
export function paintRefusal(ctx: CanvasRenderingContext2D, x: number, y: number, left: number): void {
  faded(ctx, left, () => blocks(ctx, arcPoints(Math.round(x), Math.round(y), 15), 3, '#D02A20'));
}
