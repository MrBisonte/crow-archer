/**
 * Painting primitives for a bird in profile: shaded volumes, feathers, a wing
 * that folds and flaps, and an outline lit from the upper left.
 *
 * The crows and the crow king are drawn from the same parts at two sizes, so
 * the parts live here and the birds' proportions and palettes live in
 * `./crows.ts`. Everything is computed in a body frame (x toward the beak,
 * y down, origin at the body's centre) and mapped onto the grid through a
 * `Frame`, so a pitched body pitches its wings, head and tail with it.
 *
 * Light comes from the upper left and a little toward the viewer, as on the
 * forest tiles. A volume picks one of five tones per cell from the angle of
 * its surface to that light, so every part is shaded the same way.
 */

import { setPixel, type PixelGrid } from '../pixel-grid';

/** A point, in cells. */
export interface Pt { readonly x: number; readonly y: number }

/** Five tones of one material, lit to dark. */
export interface Ramp {
  readonly hi: string;
  readonly lit: string;
  readonly mid: string;
  readonly shade: string;
  readonly deep: string;
}

/** Three tones for a thin part: its lit edge, its body and its dark edge. */
export interface Edge3 { readonly lit: string; readonly body: string; readonly dark: string }

const LIGHT = (() => {
  const v = [-0.5, -0.66, 0.56] as const;
  const n = Math.hypot(...v);
  return { x: v[0] / n, y: v[1] / n, z: v[2] / n };
})();

/** The tone of a surface whose lit fraction is `i`, from -1 (away) to 1 (facing the light). */
export function toneAt(r: Ramp, i: number): string {
  if (i > 0.9) return r.hi;
  if (i > 0.68) return r.lit;
  if (i > 0.32) return r.mid;
  if (i > -0.1) return r.shade;
  return r.deep;
}

/**
 * Where the body frame sits on the grid: its origin, its pitch, and whether it
 * is turned belly up. Pitch is positive with the beak down.
 */
export interface Frame {
  readonly at: Pt;
  readonly pitch: number;
  /** 1 upright, -1 belly up (mirrored top to bottom about the body's axis). */
  readonly up: 1 | -1;
}

/** A body-frame point on the grid. */
export function place(f: Frame, p: Pt): Pt {
  const c = Math.cos(f.pitch), s = Math.sin(f.pitch);
  const y = p.y * f.up;
  return { x: f.at.x + p.x * c - y * s, y: f.at.y + p.x * s + y * c };
}

/** A body-frame direction on the grid (no translation). */
export function turn(f: Frame, v: Pt): Pt {
  const c = Math.cos(f.pitch), s = Math.sin(f.pitch);
  const y = v.y * f.up;
  return { x: v.x * c - y * s, y: v.x * s + y * c };
}

const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
const scale = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

// ── Volumes ──────────────────────────────────────────────────────────────────

/**
 * A shaded ellipse on the grid, centred at `c`, turned by `rot` radians.
 * `bias` darkens (negative) or lifts the whole volume, for a part on the far side.
 */
export function shadedEllipse(
  g: PixelGrid, c: Pt, rx: number, ry: number, rot: number, ramp: Ramp, bias = 0,
): void {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const r = Math.max(rx, ry) + 1;
  for (let y = Math.floor(c.y - r); y <= Math.ceil(c.y + r); y++) {
    for (let x = Math.floor(c.x - r); x <= Math.ceil(c.x + r); x++) {
      const px = x + 0.5 - c.x, py = y + 0.5 - c.y;
      const u = (px * cos + py * sin) / rx, v = (-px * sin + py * cos) / ry;
      const d = u * u + v * v;
      if (d > 1) continue;
      const z = Math.sqrt(1 - d);
      const nx = u * cos - v * sin, ny = u * sin + v * cos;
      setPixel(g, x, y, toneAt(ramp, nx * LIGHT.x + ny * LIGHT.y + z * LIGHT.z + bias));
    }
  }
}

/** True when the cell centre (x + 0.5, y + 0.5) is inside the polygon. */
function inside(pts: readonly Pt[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!, b = pts[j]!;
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/** Fills a polygon, asking `colour` for each cell inside it; null leaves the cell alone. */
export function fillPoly(
  g: PixelGrid, pts: readonly Pt[], colour: (x: number, y: number) => string | null,
): void {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
    for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) {
      if (!inside(pts, x + 0.5, y + 0.5)) continue;
      const c = colour(x, y);
      if (c) setPixel(g, x, y, c);
    }
  }
}

/**
 * A feather, or any tapering stroke, from `a` to `b`.
 *
 * Walks the long axis a cell at a time and lays a run `w` cells thick across
 * it, so the stroke never comes out thinner than its width at any angle. The
 * width tapers from `w0` at the root to `w1` at the tip. The run's first cell
 * (top or left, toward the light) takes the lit tone and its last the dark.
 */
export function stroke(g: PixelGrid, a: Pt, b: Pt, w0: number, w1: number, t: Edge3): void {
  const dx = b.x - a.x, dy = b.y - a.y;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  const across = Math.abs(dx) >= Math.abs(dy) ? 'v' : 'h';
  for (let i = 0; i <= n; i++) {
    const p = lerp(a, b, i / n);
    const w = Math.max(1, Math.round(w0 + (w1 - w0) * (i / n)));
    for (let k = 0; k < w; k++) {
      const c = k === 0 && w >= 2 ? t.lit : k === w - 1 && w >= 3 ? t.dark : t.body;
      if (across === 'v') setPixel(g, Math.round(p.x), Math.round(p.y - (w - 1) / 2) + k, c);
      else setPixel(g, Math.round(p.x - (w - 1) / 2) + k, Math.round(p.y), c);
    }
  }
}

// ── The wing ─────────────────────────────────────────────────────────────────

/** A wing's build: how long, how many feathers, and which are missing or broken. */
export interface WingBuild {
  /** Root to wingtip along the leading edge, fully spread, in cells. */
  readonly span: number;
  /** How far the secondaries trail behind the arm. */
  readonly chord: number;
  /** How much longer the outermost primary is than the chord. */
  readonly reach: number;
  readonly secondaries: number;
  readonly primaries: number;
  /** Feather widths at the root and the tip. Two at least, or a feather is a hairline. */
  readonly featherW: readonly [number, number];
  /** Primaries (counted from the innermost) torn out entirely. */
  readonly torn: readonly number[];
  /** Primaries broken short, as fractions of their length. Missing index = whole. */
  readonly broken: Readonly<Record<number, number>>;
  /** How far apart the primaries fan, radians from the innermost to the outermost. */
  readonly fan: number;
}

/**
 * Where a wing is in a pose, in the body frame.
 *
 * `dir` is the screen angle of the arm from the shoulder (−π/2 straight up,
 * π/2 straight down, π straight back). `reach` is how much of the span shows:
 * 1 spread flat to the viewer, near 0 seen end-on. `fold` bends the hand back
 * at the wrist, 0 open to 1 folded against the arm.
 */
export interface WingPose {
  readonly root: Pt;
  readonly dir: number;
  readonly reach: number;
  readonly fold: number;
  /** Turns the trailing direction off straight back; positive turns it down. */
  readonly trail: number;
}

/** The colours a wing is painted in: feathers alternate between two tones so each reads alone. */
export interface WingInk {
  readonly coverts: Ramp;
  readonly feather: Edge3;
  readonly featherAlt: Edge3;
  readonly primary: Edge3;
  /** The tips of the primaries, when they are a different colour from the rest. */
  readonly tip: string | null;
}

/** Where the leading edge, the feathers and the covert patch of a wing fall on the grid. */
interface WingLayout {
  readonly feathers: readonly { readonly base: Pt; readonly tip: Pt; readonly primary: boolean; readonly k: number }[];
  readonly coverts: readonly Pt[];
  readonly wrist: Pt;
}

/**
 * Lays the wing out in its own plane (a along the arm, c back along the chord),
 * then maps that plane onto the grid. The map is affine, so a wing seen end-on
 * keeps its chord and loses its span, which is what a wingbeat looks like
 * from the side.
 */
function wingLayout(f: Frame, b: WingBuild, w: WingPose): WingLayout {
  const arm = turn(f, { x: Math.cos(w.dir) * w.reach, y: Math.sin(w.dir) * w.reach });
  const back = turn(f, { x: -Math.cos(w.trail), y: Math.sin(w.trail) });
  const root = place(f, w.root);
  const wristA = b.span * 0.5;
  const foldAng = w.fold * 1.9;
  // A point of the wing plane on the grid. Past the wrist the hand turns back
  // about it by the fold.
  const map = (a: number, c: number): Pt => {
    if (a <= wristA) return add(root, add(scale(arm, a), scale(back, c)));
    const da = a - wristA;
    return add(root, add(scale(arm, wristA + da * Math.cos(foldAng)), scale(back, c + da * Math.sin(foldAng))));
  };
  const feathers: { base: Pt; tip: Pt; primary: boolean; k: number }[] = [];
  for (let k = 0; k < b.secondaries; k++) {
    const a = b.span * (0.12 + (0.38 * k) / Math.max(1, b.secondaries - 1));
    const len = b.chord * (0.9 + 0.1 * (k / Math.max(1, b.secondaries - 1)));
    feathers.push({ base: map(a, 0), tip: map(a, len), primary: false, k });
  }
  for (let j = 0; j < b.primaries; j++) {
    if (b.torn.includes(j)) continue;
    const t = j / Math.max(1, b.primaries - 1);
    const a = b.span * (0.56 + 0.44 * t);
    const ang = b.fan * t;
    const len = (b.chord + b.reach * Math.pow(t, 0.7)) * (b.broken[j] ?? 1);
    // Lay the feather in the plane at `ang` toward the arm, then map both ends.
    const tipA = a + Math.sin(ang) * len, tipC = Math.cos(ang) * len;
    feathers.push({ base: map(a, 0), tip: map(tipA, tipC), primary: true, k: j });
  }
  const covertC = b.chord * 0.5;
  const coverts = [
    map(0, -1), map(wristA, -1), map(b.span * 0.72, -0.5), map(b.span * 0.7, covertC * 0.7),
    map(wristA, covertC), map(b.span * 0.1, covertC), map(0, covertC * 0.6),
  ];
  return { feathers, coverts, wrist: map(wristA, 0) };
}

/**
 * Paints a wing: the flight feathers first, outermost primary last so it lies
 * on top, then the covert patch over their roots, lit along the leading edge.
 */
export function paintWing(g: PixelGrid, f: Frame, b: WingBuild, w: WingPose, ink: WingInk): void {
  const L = wingLayout(f, b, w);
  const [w0, w1] = b.featherW;
  for (const fe of L.feathers) {
    const t = fe.primary ? ink.primary : fe.k % 2 === 0 ? ink.feather : ink.featherAlt;
    stroke(g, fe.base, fe.tip, w0, w1, t);
    if (fe.primary && ink.tip) {
      // The last third of a primary in the tip colour.
      stroke(g, lerp(fe.base, fe.tip, 0.66), fe.tip, Math.max(2, w0 - 1), w1, { lit: ink.tip, body: ink.tip, dark: ink.tip });
    }
  }
  const lead = L.coverts.slice(0, 3);
  fillPoly(g, L.coverts, (x, y) => {
    // Distance from the leading edge decides the band: lit along it, then
    // the covert body, then a shaded row where the coverts overlap the quills.
    let best = Infinity;
    for (let i = 0; i < lead.length - 1; i++) best = Math.min(best, segDist({ x: x + 0.5, y: y + 0.5 }, lead[i]!, lead[i + 1]!));
    const span = Math.max(2, b.chord * 0.45);
    const t = best / span;
    return t < 0.28 ? ink.coverts.lit : t < 0.62 ? ink.coverts.mid : ink.coverts.shade;
  });
}

/** Where a wing's wrist lands, for anything that hangs off it. */
export function wristOf(f: Frame, b: WingBuild, w: WingPose): Pt {
  return wingLayout(f, b, w).wrist;
}

function segDist(p: Pt, a: Pt, b: Pt): number {
  const vx = b.x - a.x, vy = b.y - a.y;
  const l2 = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l2));
  return Math.hypot(p.x - (a.x + vx * t), p.y - (a.y + vy * t));
}

// ── Cleaning up ──────────────────────────────────────────────────────────────

/**
 * Takes out the noise a rasterised shape leaves: a cell sticking out of the
 * silhouette by itself (one filled neighbour or none) is cleared, and a cell
 * whose colour none of its four neighbours share takes the colour most of
 * them have. Hand-drawn pixel art has neither, and both read as dirt.
 */
export function despeckle(g: PixelGrid): PixelGrid {
  const h = g.length, w = g[0]?.length ?? 0;
  const out: (string | null)[][] = g.map((row) => row.slice());
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = g[y]?.[x];
      if (!c) continue;
      const ns = [g[y - 1]?.[x], g[y + 1]?.[x], g[y]?.[x - 1], g[y]?.[x + 1]].filter((n): n is string => !!n);
      const row = out[y]!;
      if (ns.length <= 1) { row[x] = null; continue; }
      if (ns.length < 4 || ns.includes(c)) continue;
      const count = new Map<string, number>();
      for (const n of ns) count.set(n, (count.get(n) ?? 0) + 1);
      const [best, k] = [...count.entries()].sort((a, b) => b[1] - a[1])[0]!;
      if (k >= 3) row[x] = best;
    }
  }
  return out;
}

// ── The outline ──────────────────────────────────────────────────────────────

/** The two colours of a rim: the side toward the light and the side away from it. */
export interface Rim { readonly lit: string; readonly dark: string }

/**
 * An outline that catches the light.
 *
 * Fills the cells `pixelOutline` fills, every empty cell orthogonally touching
 * a filled one, except a one-cell slit between two filled cells. A cell on the upper or left side of the shape (its
 * filled neighbour is below it or to its right) takes `rim.lit`; every other
 * takes `rim.dark`. A black bird on a dark floor keeps its silhouette this
 * way, and the rim reads as gloss rather than as a drawn line.
 */
export function rimOutline(g: PixelGrid, rim: Rim): PixelGrid {
  const h = g.length, w = g[0]?.length ?? 0;
  const out: (string | null)[][] = g.map((row) => row.slice());
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (g[y]?.[x]) continue;
      const below = !!g[y + 1]?.[x], right = !!g[y]?.[x + 1];
      const above = !!g[y - 1]?.[x], left = !!g[y]?.[x - 1];
      if (!(below || right || above || left)) continue;
      // A one-cell slit between two filled cells (between two fingers of a
      // wing) stays open, or the outline would weld them into a paddle.
      if ((left && right && !above && !below) || (above && below && !left && !right)) continue;
      const row = out[y];
      if (row) row[x] = (below || right) && !above ? rim.lit : rim.dark;
    }
  }
  return out;
}
