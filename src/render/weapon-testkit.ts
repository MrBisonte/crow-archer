/**
 * Test-only readings of a live weapon painter: the rectangles it asks a canvas
 * for, in the order it asks, with the colour each was made in.
 *
 * The bow, the crossbow and the staff are plotted straight onto the context,
 * not into a grid, so the grid readings in `grid-testkit.ts` cannot see them.
 * These are the same readings, taken from a recording context instead.
 */

/** One `fillRect`, with the `fillStyle` it was made in. */
export interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly style: string }

/** A stand-in for the 2D context that records every `fillRect` and ignores the rest. */
export function recorder(): { ctx: CanvasRenderingContext2D; rects: Rect[] } {
  const rects: Rect[] = [];
  const ctx = {
    fillStyle: '#000000', strokeStyle: '#000000', shadowColor: '', shadowBlur: 0, globalAlpha: 1, lineWidth: 1,
    fillRect(x: number, y: number, w: number, h: number) { rects.push({ x, y, w, h, style: String(this.fillStyle) }); },
    save() {}, restore() {}, beginPath() {}, arc() {}, stroke() {},
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, rects };
}

/** The unit cells a rectangle covers, as `x,y` keys. */
function cellsOf(r: Rect): string[] {
  const out: string[] = [];
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out.push(`${x},${y}`);
  return out;
}

/** The rectangles in `style` narrower than two cells in either axis: marks the canvas scaling down deletes. */
export function hairlines(rects: readonly Rect[], style: string): Rect[] {
  return rects.filter((r) => r.style === style && (r.w < 2 || r.h < 2));
}

/**
 * The mean cell of the rectangles in `style`. Compare one axis at a time, the
 * one across the line under test: a lit edge runs a little shorter than the
 * mark it lies on, so the other axis says nothing about which side it is on.
 */
export function meanCell(rects: readonly Rect[], style: string): { x: number; y: number } {
  const cells = rects.filter((r) => r.style === style).flatMap(cellsOf);
  if (cells.length === 0) throw new Error(`nothing painted in ${style}`);
  let x = 0, y = 0;
  for (const c of cells) {
    const [cx, cy] = c.split(',').map(Number);
    x += cx!;
    y += cy!;
  }
  return { x: x / cells.length, y: y / cells.length };
}
