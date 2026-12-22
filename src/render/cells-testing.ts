/**
 * Test helpers for painters that bake cells through `rasteriseSolid`. Used
 * only by tests; nothing in the game imports this.
 */

/** Every filled cell of a `side`-square frame, as [x, y]. */
export function filledCells(cell: (x: number, y: number) => string | null, side: number): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) if (cell(x, y) !== null) out.push([x, y]);
  return out;
}

/**
 * The first cell that breaks the rules every baked frame keeps, or null: each
 * filled cell sits inside a filled 2x2 block, so no mark is one cell wide
 * (`a-hairline-mark-is-deleted-not-thinned`), and none touches the stamp's
 * edge, where it would be clipped.
 */
export function brokenCell(cells: readonly [number, number][], side: number): [number, number] | null {
  const on = new Set(cells.map(([x, y]) => y * side + x));
  const has = (x: number, y: number): boolean => on.has(y * side + x);
  const block = (x: number, y: number): boolean => has(x, y) && has(x + 1, y) && has(x, y + 1) && has(x + 1, y + 1);
  for (const [x, y] of cells) {
    const solid = block(x, y) || block(x - 1, y) || block(x, y - 1) || block(x - 1, y - 1);
    const inside = x > 0 && y > 0 && x < side - 1 && y < side - 1;
    if (!solid || !inside) return [x, y];
  }
  return null;
}
