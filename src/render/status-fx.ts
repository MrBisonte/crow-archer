/**
 * What a body carries, and what an area effect leaves, in cells: the shield's
 * halo, LAST STAND, ice, poison, and the ring that shows how far a blast reached.
 *
 * Every size comes from the caller, which reads it off the body or off the
 * figure the damage used. Single player and a match draw from here.
 */

import type { BodyBox } from './body-box';
import { arcPoints, blocks, type Pt } from './cell-plot';
import { ICE, litShape, type Form } from './lit-form';
import { memoBy } from './paint-kit';
import { selectiveOutline, type PixelGrid } from './pixel-grid';
import { posedCanvas, TRUE_COLOURS } from './posed-canvas';
import { clamp01, rasteriseSolid } from './stamps';

const TAU = Math.PI * 2;

// ── The ring of an area effect ───────────────────────────────────────────────

/** Where a ring is: how far it has opened, and how far through its life it is (0 to 1). */
export interface RingPose {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly age: number;
  readonly colour: string;
}

/** A ring opening out: a solid edge, and a broken one that trails inside it and thins out as it dies. */
export function paintShockRing(ctx: CanvasRenderingContext2D, p: RingPose): void {
  const alpha = ctx.globalAlpha, left = 1 - clamp01(p.age);
  ctx.globalAlpha = alpha * left * 0.9;
  blocks(ctx, arcPoints(p.x, p.y, p.radius), 3, p.colour);
  ctx.globalAlpha = alpha * left * 0.5;
  const trail = p.radius - 5 - 5 * p.age;
  if (trail > 4) blocks(ctx, arcPoints(p.x, p.y, trail).filter((_, i) => i % 6 < 1 + left * 4), 2, p.colour);
  ctx.globalAlpha = alpha;
}

// ── The shield ───────────────────────────────────────────────────────────────

const GOLD_RIM = '#FFB400', GOLD_DEEP = '#B87414', GOLD_LIT = '#FFF0B0';

/** The part of a circle a guard covers, in radians. All of it is a halo. */
export interface Span { readonly from: number; readonly to: number }
const ALL_ROUND: Span = { from: 0, to: TAU };

/** A shield's halo round (x, y): two tones of gold, with two glints that run along it. */
export function paintHalo(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, loopT: number, span: Span = ALL_ROUND): void {
  const alpha = ctx.globalAlpha, size = r + Math.round(Math.sin(loopT * 5.2));
  const wide = span.to - span.from, pts = arcPoints(x, y, size, span.from, span.to);
  ctx.globalAlpha = alpha * (0.7 + 0.25 * Math.sin(loopT * 4));
  blocks(ctx, arcPoints(x, y, size - 2, span.from, span.to), 2, GOLD_DEEP);
  blocks(ctx, pts, 2, GOLD_RIM);
  const run = ((loopT * 1.6) / TAU) % 1, glint = Math.max(3, Math.round(pts.length * 0.07));
  for (const at of wide >= TAU ? [run, (run + 0.5) % 1] : [run]) {
    const i = Math.floor(at * pts.length);
    blocks(ctx, pts.slice(i, i + glint), 2, GOLD_LIT);
  }
  ctx.globalAlpha = alpha;
}

// ── Last Stand ───────────────────────────────────────────────────────────────

const STAND_RED = '#FF5A4A', STAND_DEEP = '#8A1E22', STAND_LIT = '#FFE9D0';
/** Outside the shield's halo and the knight's two rings. */
const SURGE_R = 33, SAFE_R = 38;
/** The safe ring blinks for this long before it goes, in seconds. */
const SAFE_WARNING = 0.5;

/** What is left of a LAST STAND. */
export interface StandPose {
  /** The share of the surge still to run, 0 to 1. */
  readonly surge: number;
  /** Seconds in which nothing hurts. */
  readonly safe: number;
}

/** A red ring that empties with the surge, and a pale one outside it while nothing hurts. */
export function paintStand(ctx: CanvasRenderingContext2D, x: number, y: number, pose: StandPose): void {
  if (pose.surge > 0) {
    blocks(ctx, arcPoints(x, y, SURGE_R), 2, STAND_DEEP);
    blocks(ctx, arcPoints(x, y, SURGE_R, -TAU / 4, -TAU / 4 + TAU * clamp01(pose.surge)), 3, STAND_RED);
  }
  const lit = pose.safe > SAFE_WARNING || Math.floor(pose.safe * 12) % 2 === 1;
  if (pose.safe > 0 && lit) blocks(ctx, arcPoints(x, y, SAFE_R), 3, STAND_LIT);
}

// ── Ice ──────────────────────────────────────────────────────────────────────

/** Cells of frame round the ice, for its outline. */
export const ICE_PAD = 3;

/** The side planes of the block meet the front at this share of its half width. */
const FRONT = 0.55;

/** A block of ice `rx` by `ry` (half sizes): a flat front, side planes that fall away, a chipped top and cracks. */
function iceForm(rx: number, ry: number): Form {
  return (x, y) => {
    const across = Math.abs(x) / rx, high = -y / ry;
    // The crown is chipped, a different height every few cells.
    const crown = 1 - 0.16 * ((Math.floor((x + rx) / 4) * 7) % 5) / 4;
    if (across > 1 || high > crown || high < -1 || across + Math.max(0, Math.abs(high) - 0.6) * 0.9 > 1.06) return null;
    const front = across < FRONT ? 4 : 4 - (across - FRONT) * 12;
    const crack = Math.abs(x * 0.8 + y * 0.45 - rx * 0.25) < 1.1 && high < 0.7 && high > -0.35;
    return { height: front + high * 1.2, tones: ICE, polish: 'gloss', ...(crack ? { fixed: 5 } : {}) };
  };
}

/** The size of the ice for a body, in whole cells: half its width and half its height. */
const iceSize = ({ rx, ry }: BodyBox): { rx: number; ry: number } => ({ rx: Math.ceil(rx), ry: Math.ceil(ry) });

const iceKey = (rx: number, ry: number): string => `ice|${rx}|${ry}`;

/** The block round a body of half size `rx` by `ry`, outlined, {@link ICE_PAD} cells of room on every side. */
export const iceGrid = memoBy(iceKey, (rx: number, ry: number): PixelGrid => {
  const w = (rx + ICE_PAD) * 2, h = (ry + ICE_PAD) * 2, side = Math.max(w, h);
  const at = rasteriseSolid(side, 0, litShape(iceForm(rx, ry), 0));
  const [ox, oy] = [(side - w) / 2, (side - h) / 2];
  return selectiveOutline(Array.from({ length: h }, (_, y) => Array.from({ length: w }, (__, x) => at(x + ox, y + oy))), ICE[0]);
});

/** How solid the ice is. The body inside it has to stay readable. */
const ICE_ALPHA = 0.62;

/** Shuts a body whose origin is at (x, y) in ice. `hold` is 1 while it lasts and falls to 0 as it melts. */
export function paintIce(ctx: CanvasRenderingContext2D, x: number, y: number, box: BodyBox, hold: number): void {
  const { rx, ry } = iceSize(box), alpha = ctx.globalAlpha;
  const s = posedCanvas({
    key: iceKey(rx, ry), grid: iceGrid(rx, ry), sprite: { w: (rx + ICE_PAD) * 2, h: (ry + ICE_PAD) * 2 },
    origin: { col: rx + ICE_PAD, row: ry + ICE_PAD }, tint: TRUE_COLOURS,
  });
  ctx.globalAlpha = alpha * ICE_ALPHA * clamp01(hold);
  ctx.drawImage(s.canvas, Math.round(x) + s.dx, Math.round(y + box.cy) + s.dy);
  ctx.globalAlpha = alpha;
}

// ── Poison ───────────────────────────────────────────────────────────────────

const VENOM = { deep: '#2E5A12', body: '#6ABF2A', lit: '#C4F078' } as const;
const BUBBLES = 5;

/** The cells of a haze over a body: a checker of two cells, thinner toward its edge. `beat` shifts it. */
export function hazePoints(box: BodyBox, beat: number): Pt[] {
  const out: Pt[] = [];
  for (let y = -Math.ceil(box.ry / 2); y <= box.ry / 2; y++)
    for (let x = -Math.ceil(box.rx / 2); x <= box.rx / 2; x++) {
      const d = Math.hypot((x * 2) / box.rx, (y * 2) / box.ry);
      if (d > 1 || (x + y + beat) % 2 !== 0 || (d > 0.75 && (x - y + beat) % 4 !== 0)) continue;
      out.push({ x: x * 2, y: box.cy + y * 2 });
    }
  return out;
}

/** Venom on a body whose origin is at (x, y): a haze that crawls, and bubbles that rise off it. */
export function paintVenom(ctx: CanvasRenderingContext2D, x: number, y: number, box: BodyBox, loopT: number): void {
  const alpha = ctx.globalAlpha, px = Math.round(x), py = Math.round(y);
  ctx.globalAlpha = alpha * 0.5;
  blocks(ctx, hazePoints(box, Math.floor(loopT * 5) % 2).map((p) => ({ x: px + p.x, y: py + p.y })), 2, VENOM.body);
  for (let k = 0; k < BUBBLES; k++) {
    const t = (loopT * 0.6 + k / BUBBLES) % 1, size = k % 2 === 0 ? 5 : 4;
    const at = { x: px + Math.sin(k * 2.3 + loopT * 2) * box.rx * 0.8, y: py + box.cy + box.ry * (0.6 - 1.8 * t) };
    ctx.globalAlpha = alpha * Math.min(1, (1 - t) * 1.6);
    blocks(ctx, [at], size, VENOM.deep);
    blocks(ctx, [at], size - 2, VENOM.body);
    blocks(ctx, [{ x: at.x - 1, y: at.y - 1 }], 2, VENOM.lit);
  }
  ctx.globalAlpha = alpha;
}
