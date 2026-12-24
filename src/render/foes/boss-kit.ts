/**
 * The drawing kit the three posed bosses share, and the contract they implement.
 *
 * A boss is drawn the way a posed hero is (see `../heroes/hero-art.ts`): one
 * `Pose` in, one memoized grid out. A boss carries no team, so its grid is
 * keyed by pose only, and its rig gives the cells a live glow is
 * stamped over (the eyes) rather than a weapon's attachment points.
 *
 * Parts are drawn as masks and then shaded, not painted cell by cell. A
 * `Mask` collects the cells of one part (a thigh, a hood, a blade); `shade`
 * colours them from a four-tone ramp, lit from the upper left the way the
 * forest tiles are: the top and left rims take the highlight, the bottom and
 * right rims the shadow, and the body steps from the lit tone to the mid tone
 * across the part. Where a part's edge lies over a part drawn before it, the
 * edge is a seam in the shadow tone. Drawn back to front, then outlined, every
 * part reads as a volume without a hand-placed highlight or line.
 */

import { makePixelGrid, setPixel, selectiveOutline, type PixelGrid } from '../pixel-grid';
import { poseKey, type Pose } from '../pose';
import { posedCanvas, type Placed, type Tint } from '../posed-canvas';
import { memoBy } from '../paint-kit';

/** A point in grid cells. */
export interface Cell { readonly x: number; readonly y: number }

/** Four tones of one material: highlight, lit, mid, shadow. */
export type Tone4 = readonly [string, string, string, string];

/** The outline ink every boss is cut out with. */
export const BOSS_INK = '#06040A';

// ── Masks ───────────────────────────────────────────────────────────────────

/** The cells of one part, before it is coloured. */
export class Mask {
  private readonly on: Uint8Array;

  constructor(readonly w: number, readonly h: number) {
    this.on = new Uint8Array(w * h);
  }

  has(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h && this.on[y * this.w + x] === 1;
  }

  set(x: number, y: number): this {
    const xi = Math.round(x), yi = Math.round(y);
    if (xi >= 0 && yi >= 0 && xi < this.w && yi < this.h) this.on[yi * this.w + xi] = 1;
    return this;
  }

  clear(x: number, y: number): this {
    const xi = Math.round(x), yi = Math.round(y);
    if (xi >= 0 && yi >= 0 && xi < this.w && yi < this.h) this.on[yi * this.w + xi] = 0;
    return this;
  }

  rect(x: number, y: number, w: number, h: number): this {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.set(xx, yy);
    return this;
  }

  /**
   * Two cells by two with their upper left corner on `c`: the smallest mark
   * that reaches the screen. The canvas only scales down, and a mark one cell
   * across drops out (`CLAUDE.md`, Sprites).
   */
  block(c: Cell): this {
    return this.rect(Math.round(c.x), Math.round(c.y), 2, 2);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number): this {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.set(x, y);
      }
    return this;
  }

  /** Every cell whose centre lies inside the polygon. */
  poly(pts: readonly Cell[]): this {
    if (pts.length < 3) return this;
    const ys = pts.map((p) => p.y), xs = pts.map((p) => p.x);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++)
      for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++)
        if (inside(pts, x + 0.5, y + 0.5)) this.set(x, y);
    return this;
  }

  /** A stroke from `a` to `b`, its width easing from `w0` to `w1`. Never thinner than two cells. */
  taper(a: Cell, b: Cell, w0: number, w1: number): this {
    const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const w = Math.max(2, Math.round(w0 + (w1 - w0) * t));
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      const x0 = Math.round(x - (w - 1) / 2), y0 = Math.round(y - (w - 1) / 2);
      this.rect(x0, y0, w, w);
    }
    return this;
  }

  line(a: Cell, b: Cell, w: number): this {
    return this.taper(a, b, w, w);
  }

  /** A limb through a joint: two strokes sharing the joint. */
  limb(a: Cell, joint: Cell, b: Cell, w0: number, w1: number): this {
    const wj = Math.round((w0 + w1) / 2);
    return this.taper(a, joint, w0, wj).taper(joint, b, wj, w1);
  }

  /** Removes every cell another mask has. */
  cut(other: Mask): this {
    for (let i = 0; i < this.on.length; i++) if (other.on[i]) this.on[i] = 0;
    return this;
  }

  /** Keeps only the cells another mask has. */
  clip(to: Mask): this {
    for (let i = 0; i < this.on.length; i++) if (!to.on[i]) this.on[i] = 0;
    return this;
  }

  /**
   * Drops every cell that is not part of a two by two block of the mask, so a
   * mark cut to fit a part keeps no sliver one cell across.
   */
  solid(): this {
    const keep = new Mask(this.w, this.h);
    for (const { x, y } of this.cells()) {
      if (this.has(x + 1, y) && this.has(x, y + 1) && this.has(x + 1, y + 1)) keep.block({ x, y });
    }
    return this.clip(keep);
  }

  /** The cells as a list, row by row. */
  cells(): Cell[] {
    const out: Cell[] = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.on[y * this.w + x]) out.push({ x, y });
    return out;
  }
}

function inside(pts: readonly Cell[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!, b = pts[j]!;
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/**
 * Colours a part from its ramp, lit from the upper left.
 *
 * A rim cell open to the upper left takes the highlight, one open to the lower
 * right the shadow; a cell open both ways (a part two cells thin) stays lit.
 * Inside, the part steps from lit to mid along the light's direction, so a
 * broad part turns its form rather than reading as one flat colour.
 */
export function shade(g: PixelGrid, m: Mask, t: Tone4, split = 0.5): void {
  const cs = m.cells();
  if (cs.length === 0) return;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const c of cs) {
    minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
    minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y);
  }
  const spanX = Math.max(1, maxX - minX), spanY = Math.max(1, maxY - minY);
  // A rim cell laid over a part already drawn is a seam: it takes the shadow,
  // so an arm across a chest of the same hide still reads as an arm.
  const over = (x: number, y: number): boolean => !m.has(x, y) && (g[y]?.[x] ?? null) !== null;
  const seams = cs.filter(({ x, y }) => over(x + 1, y) || over(x, y + 1) || over(x - 1, y) || over(x, y - 1));
  for (const { x, y } of cs) {
    const tl = !m.has(x - 1, y) || !m.has(x, y - 1);
    const br = !m.has(x + 1, y) || !m.has(x, y + 1);
    const v = 0.55 * ((x - minX) / spanX) + 0.45 * ((y - minY) / spanY);
    let c = v < split ? t[1] : t[2];
    if (tl && !br) c = t[0];
    else if (br && !tl) c = t[3];
    setPixel(g, x, y, c);
  }
  // Only where the part is thick enough to keep a lit body inside the seam.
  if (cs.length > 12) for (const { x, y } of seams) setPixel(g, x, y, t[3]);
}

/** Shades a part with one flat colour: a glow, a rune, an eye. */
export function fill(g: PixelGrid, m: Mask, colour: string): void {
  for (const { x, y } of m.cells()) setPixel(g, x, y, colour);
}

/**
 * The darker strands of a pelt: tufts two cells wide and three tall, one every
 * few cells, kept inside the pelt's edge so its lit rim stays whole.
 */
export function strands(pelt: Mask): Mask {
  const out = new Mask(pelt.w, pelt.h);
  for (const { x, y } of pelt.cells()) {
    const tuft = (Math.floor(x / 2) * 3 + Math.floor(y / 3)) % 5 === 0;
    if (tuft && pelt.has(x, y - 1) && pelt.has(x + 1, y)) out.set(x, y);
  }
  return out.solid();
}

/** A ramp one step darker: the far arm and leg, so near and far never share a value. */
export const far = (t: Tone4, deep: string): Tone4 => [t[1], t[2], t[3], deep];

// ── Axes ────────────────────────────────────────────────────────────────────

/**
 * A body part's own frame: an origin and a tilt. `ang` 0 stands upright; a
 * positive angle tips the top toward +x, the way a body leans into a step.
 */
export interface Axis { readonly o: Cell; readonly ang: number }

/** A point `fwd` cells toward the front and `up` cells up the axis, in grid cells. */
export function on(ax: Axis, fwd: number, up: number): Cell {
  const s = Math.sin(ax.ang), c = Math.cos(ax.ang);
  return { x: ax.o.x + s * up + c * fwd, y: ax.o.y - c * up + s * fwd };
}

/** The same polygon, given in an axis's own frame. */
export function polyOn(ax: Axis, pts: readonly (readonly [number, number])[]): Cell[] {
  return pts.map(([f, u]) => on(ax, f, u));
}

export const add = (a: Cell, dx: number, dy: number): Cell => ({ x: a.x + dx, y: a.y + dy });

/**
 * Where a two-bone limb's middle joint goes, so the limb reaches from `root`
 * to `end` with bones of the given lengths. `bend` 1 puts the joint behind the
 * line from root to end (an elbow, for a hand hanging below its shoulder); -1
 * puts it in front (a knee). Out of reach, the limb straightens toward `end`.
 */
export function joint(root: Cell, end: Cell, upper: number, lower: number, bend: 1 | -1): Cell {
  const dx = end.x - root.x, dy = end.y - root.y;
  const d = Math.hypot(dx, dy) || 1;
  const reach = Math.min(d, upper + lower - 0.01);
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
  const off = Math.sqrt(Math.max(0, upper * upper - along * along));
  const ux = dx / d, uy = dy / d;
  return { x: root.x + ux * along - uy * off * bend, y: root.y + uy * along + ux * off * bend };
}
// ── Grids ───────────────────────────────────────────────────────────────────

/** A boss's sprite box. */
export interface Sprite { readonly w: number; readonly h: number }

/** A fresh grid in a sprite's box. */
export const blank = (s: Sprite): PixelGrid => makePixelGrid(s.w, s.h + SINK);

/** A fresh mask over the same area as `blank`. */
export const partMask = (s: Sprite): Mask => new Mask(s.w, s.h + SINK);

/**
 * Rows painted below the box. A body that kneels or folds can reach under the
 * ground before it is settled back onto it; painted into the box alone, that
 * part would be cut off and lose its outline.
 */
const SINK = 16;

/** The finished grid: every part cut out with the boss ink, lit edges kept. */
export const finish = (g: PixelGrid): PixelGrid => selectiveOutline(g, BOSS_INK);

/** The lowest filled row of a grid, or -1. */
export function lowestRow(g: PixelGrid): number {
  for (let y = g.length - 1; y >= 0; y--) if (g[y]!.some((c) => c !== null)) return y;
  return -1;
}

/** Moves every cell of a grid down `dy` rows (up when negative). */
export function shiftRows(g: PixelGrid, dy: number): PixelGrid {
  const h = g.length, w = g[0]?.length ?? 0;
  const out = makePixelGrid(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = g[y]![x];
    if (c) setPixel(out, x, y + dy, c);
  }
  return out;
}

// ── The contract ────────────────────────────────────────────────────────────

/** What a live overlay needs from a boss's body in a pose: where its eyes are. */
export interface BossRig {
  /** Eye cells, in pixels from the origin, facing +x. Empty when the eyes are shut or hidden. */
  readonly eyes: readonly Cell[];
  /** The colour the eyes glow. */
  readonly glow: string;
}

/** A posed boss's drawing. */
export interface BossArt {
  readonly name: string;
  readonly sprite: Sprite;
  /** The grid row drawn on the body's origin. */
  readonly originRow: number;
  /** The row the soles stand on. */
  readonly ground: number;
  /** The body in `pose`. Memoized by the module. */
  grid(pose: Pose): PixelGrid;
  rig(pose: Pose): BossRig;
}

/** A body as painted, before the outline, and where its eyes ended up. */
export interface Drawn { readonly grid: PixelGrid; readonly eyes: readonly Cell[] }

/** What a boss module hands over to become a `BossArt`. */
export interface BossSpec {
  readonly name: string;
  readonly sprite: Sprite;
  readonly originRow: number;
  /** The row the soles stand on. A body on the ground is settled onto it. */
  readonly ground: number;
  /** The body in a pose, unoutlined. Called once per pose. */
  paint(pose: Pose): Drawn;
  /** The colour the eyes glow. */
  readonly glow: string;
}

/**
 * Makes a `BossArt` from a painter: outlines each drawing, settles every
 * death frame onto the ground (the third a row above it, still falling), so a
 * body that kneels or folds never sinks through the floor, and memoizes the result in a module-level cache keyed by
 * everything that varies. `stamps.get` returns a cached canvas without calling
 * its painter, so a grid built per frame is built and thrown away every
 * frame. See `CLAUDE.md`.
 */
export function bossArt(spec: BossSpec): BossArt {
  const drawn = memoBy(poseKey, (pose: Pose): Drawn => settle(spec, pose, spec.paint(pose)));
  const art: BossArt = {
    name: spec.name,
    sprite: spec.sprite,
    originRow: spec.originRow,
    ground: spec.ground,
    grid: (pose) => drawn(pose).grid,
    rig: (pose) => ({
      eyes: drawn(pose).eyes.map((c) => fromOrigin(art, c)),
      glow: spec.glow,
    }),
  };
  return art;
}

function settle(spec: BossSpec, pose: Pose, d: Drawn): Drawn {
  const crop = (g: PixelGrid): PixelGrid => g.slice(0, spec.sprite.h);
  const grid = finish(d.grid);
  if (pose.kind !== 'death') return { grid: crop(grid), eyes: d.eyes };
  const target = pose.frame === 2 ? spec.ground - 1 : spec.ground;
  const dy = target - lowestRow(grid);
  return { grid: crop(shiftRows(grid, dy)), eyes: d.eyes.map((c) => add(c, 0, dy)) };
}

/** An oval as a polygon, in an axis's own frame: centre and radii along fwd and up. */
export function ovalPts(cf: number, cu: number, rf: number, ru: number, n = 20): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([cf + Math.cos(a) * rf, cu + Math.sin(a) * ru]);
  }
  return out;
}

/** The cached canvas for a posed boss, and where to draw it relative to the origin. */
export function bossCanvas(art: BossArt, pose: Pose, tint: Tint): Placed {
  return posedCanvas({
    key: `${art.name}|${poseKey(pose)}`, grid: art.grid(pose), sprite: art.sprite,
    origin: { col: art.sprite.w / 2, row: art.originRow }, tint,
  });
}

/** Converts a grid cell to pixels from the origin of a boss's sprite. */
export const fromOrigin = (art: { sprite: Sprite; originRow: number }, c: Cell): Cell =>
  ({ x: c.x - art.sprite.w / 2, y: c.y - art.originRow });

