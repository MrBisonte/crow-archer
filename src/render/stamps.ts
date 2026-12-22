/**
 * Pre-rendered sprites for glowing primitives. Painting happens once per key.
 * At runtime a stamp costs one drawImage instead of a shadowBlur raster pass
 * per draw, which is what made dense particle frames stall.
 */

export type StampPainter = (g: CanvasRenderingContext2D, w: number, h: number) => void;

export class StampCache {
  private map = new Map<string, HTMLCanvasElement>();

  get(key: string, w: number, h: number, painter: StampPainter): HTMLCanvasElement {
    let s = this.map.get(key);
    if (!s) {
      s = document.createElement('canvas');
      s.width = Math.ceil(w);
      s.height = Math.ceil(h);
      const g = s.getContext('2d');
      if (g) painter(g, s.width, s.height);
      this.map.set(key, s);
    }
    return s;
  }

  get size(): number {
    return this.map.size;
  }
}

export const stamps = new StampCache();

/**
 * Clamps to 0..1. A painter's pose comes from a sim timer that can overshoot a
 * frame, and `globalAlpha` out of range is ignored, which silently keeps the
 * previous alpha.
 */
export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Fills a stamp one cell at a time, with one `fillRect` per run of equal colour
 * in a row. `colourAt` gets a cell's column and row and returns null for an
 * empty cell. Every filled cell is opaque, so the stamp has hard edges only.
 */
export function fillRuns(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  colourAt: (x: number, y: number) => string | null,
): void {
  for (let y = 0; y < h; y++) {
    let colour: string | null = null;
    let start = 0;
    // One past the row deliberately: the sentinel closes the last run without
    // repeating the fill after the loop.
    for (let x = 0; x <= w; x++) {
      const here = x === w ? null : colourAt(x, y);
      if (here === colour) continue;
      if (colour !== null) {
        g.fillStyle = colour;
        g.fillRect(start, y, x - start, 1);
      }
      colour = here;
      start = x;
    }
  }
}

/** A colour at one point: `u` cells along a heading, `v` cells across it. */
export type CellShape = (u: number, v: number) => string | null;

/**
 * Samples `shape` on a square grid `side` cells wide, centred, with `u`
 * pointing along `angle` (radians), and keeps only cells inside a filled 2x2
 * block. Returns the colour of a cell by column and row, for {@link fillRuns}.
 *
 * The canvas only scales down, to 0.69 at the smallest, and a mark one cell
 * wide loses whole rows on the way (`a-hairline-mark-is-deleted-not-thinned`).
 * Rotating a band onto the grid leaves one-cell nibs at its ends and corners,
 * so they are dropped here rather than left for the scale to delete.
 */
export function rasteriseSolid(side: number, angle: number, shape: CellShape): (x: number, y: number) => string | null {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const raw = new Array<string | null>(side * side);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const dx = x + 0.5 - side / 2;
      const dy = y + 0.5 - side / 2;
      raw[y * side + x] = shape(dx * cos + dy * sin, dy * cos - dx * sin);
    }
  }
  const block = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x + 1 >= side || y + 1 >= side) return false;
    const i = y * side + x;
    return raw[i] != null && raw[i + 1] != null && raw[i + side] != null && raw[i + side + 1] != null;
  };
  return (x, y) =>
    block(x, y) || block(x - 1, y) || block(x, y - 1) || block(x - 1, y - 1) ? (raw[y * side + x] ?? null) : null;
}

/**
 * Radius is quantized to 0.25 px and blur to 1 px, so shrinking particles
 * reuse stamps and the cache stays bounded.
 */
export function glowDotStamp(color: string, r: number, blur: number): HTMLCanvasElement {
  const rq = Math.max(0.25, Math.round(r * 4) / 4);
  const bq = Math.max(1, Math.round(blur));
  const size = (rq + bq * 2 + 2) * 2;
  return stamps.get(`dot|${color}|${rq}|${bq}`, size, size, (g, w, h) => {
    g.shadowColor = color;
    g.shadowBlur = bq;
    g.fillStyle = color;
    g.beginPath();
    g.arc(w / 2, h / 2, rq, 0, Math.PI * 2);
    g.fill();
  });
}

export function glowRectStamp(
  color: string,
  rw: number,
  rh: number,
  blur: number,
): HTMLCanvasElement {
  const bq = Math.max(1, Math.round(blur));
  const pad = bq * 2 + 2;
  return stamps.get(`rect|${color}|${rw}x${rh}|${bq}`, rw + pad * 2, rh + pad * 2, (g, w, h) => {
    g.shadowColor = color;
    g.shadowBlur = bq;
    g.fillStyle = color;
    g.fillRect((w - rw) / 2, (h - rh) / 2, rw, rh);
  });
}
