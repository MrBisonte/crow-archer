/**
 * The ground detail every map gets on top of its walls, pools and cover.
 *
 * Read through MAP_GEN, the same door a run uses, against a build of the same
 * generator without the detail. What has to hold is that the detail only ever
 * takes open ground: the walls, pools and cover a seed gives do not move.
 */
import { describe, expect, it } from 'vitest';

import { MAP_COLS, MAP_DECOR, MAP_GEN, MAP_KINDS, MAP_ROWS, type MapKind } from './arena-map';
import { BastionTerrain, laneRows } from './bastion-terrain';
import { CavernTerrain, MazeTerrain, NoiseTerrain, openTilesConnected, type MapGenerator } from './map-generators';
import { isCrowCorridor, isSpawnZone } from './mapgen';
import { noiseFor } from './noise';
import { mulberry32 } from './rng';
import { TILE, tilePassable, type TileGrid, type TileId } from './tilemap';

/** Each map's generator with its settings, and no ground detail. */
const PLAIN: Record<MapKind, MapGenerator> = {
  forest: new NoiseTerrain({ density: 0.45 }),
  castle: new NoiseTerrain({ density: 0.5 }),
  maze: new MazeTerrain({ braid: 0.15, cells: 180 }),
  cavern: new CavernTerrain({ fill: 0.44, smoothing: 4, pools: 0.1, fungus: 0.1 }),
  bastion: new BastionTerrain({ scatter: 0.08 }),
};

const GROUND: readonly TileId[] = [TILE.PATH, TILE.MEADOW, TILE.FLOWERS, TILE.TALL_GRASS];
const SEEDS = Array.from({ length: 20 }, (_, i) => i * 7919 + 3);

const build = (gen: MapGenerator, seed: number): TileGrid =>
  gen.generate(MAP_ROWS, MAP_COLS, mulberry32(seed), noiseFor(seed));
const count = (grid: TileGrid, tile: TileId): number => grid.flat().filter((t) => t === tile).length;

describe.each(MAP_KINDS)('the ground of the %s', (kind) => {
  it('takes only tiles that were open, so walls, pools and cover stay where a seed puts them', () => {
    for (const seed of SEEDS) {
      const before = build(PLAIN[kind], seed);
      const after = build(MAP_GEN[kind], seed);
      after.forEach((row, r) => row.forEach((t, c) => {
        if (t !== before[r]?.[c]) expect(before[r]?.[c], `seed ${seed} at ${r},${c}`).toBe(TILE.EMPTY);
      }));
    }
  });

  it('has patches, clumps, scatter and a path', () => {
    for (const seed of SEEDS) {
      const grid = build(MAP_GEN[kind], seed);
      for (const tile of [TILE.MEADOW, TILE.FLOWERS, TILE.TALL_GRASS]) expect(count(grid, tile)).toBeGreaterThan(5);
    }
    const withPath = SEEDS.filter((seed) => count(build(MAP_GEN[kind], seed), TILE.PATH) > 3).length;
    // A path that never finds an open tile to start from is left out, which a
    // maze's walls make happen now and then.
    expect(withPath).toBeGreaterThanOrEqual(SEEDS.length - 1);
  });

  it('covers the shares its row in MAP_DECOR names', () => {
    for (const seed of SEEDS) {
      const grid = build(MAP_GEN[kind], seed);
      // The bastion's tracks go down before the shares are measured.
      const tracks = kind === 'bastion' ? count(grid, TILE.PATH) : 0;
      const open = count(build(PLAIN[kind], seed), TILE.EMPTY) - tracks;
      const decor = MAP_DECOR[kind];
      for (const [tile, share] of [
        [TILE.MEADOW, decor.meadow], [TILE.TALL_GRASS, decor.tallGrass], [TILE.FLOWERS, decor.flowers],
      ] as const) expect(count(grid, tile)).toBe(Math.round(open * share));
    }
  });

  it('leaves the start block and the crow corridor as plain ground', () => {
    for (const seed of SEEDS) {
      build(MAP_GEN[kind], seed).forEach((row, r) => row.forEach((t, c) => {
        if (isSpawnZone(r, c, MAP_ROWS) || isCrowCorridor(c, MAP_COLS)) expect([...GROUND, TILE.OAK]).not.toContain(t);
      }));
    }
  });
});

describe('the big 2x2 object', () => {
  it('stands only where a body can walk all the way round it, in the castle and the cavern', () => {
    for (const kind of ['castle', 'cavern'] as const) {
      let placed = 0;
      for (const seed of SEEDS) {
        const grid = build(MAP_GEN[kind], seed);
        const oaks = count(grid, TILE.OAK);
        placed += oaks;
        expect(oaks % 4).toBe(0);
        grid.forEach((row, r) => row.forEach((t, c) => {
          if (t !== TILE.OAK) return;
          for (let dr = -1; dr <= 1; dr++)
            for (let dc = -1; dc <= 1; dc++) {
              const near = grid[r + dr]?.[c + dc];
              expect(near === TILE.OAK || tilePassable(near), `${kind} ${seed} at ${r},${c}`).toBe(true);
            }
        }));
      }
      expect(placed / 4 / SEEDS.length).toBeGreaterThan(1.5);
    }
  });

  it('never stands in the maze or on the siege ground, where it could close a way through', () => {
    for (const kind of ['maze', 'bastion'] as const)
      for (const seed of SEEDS) expect(count(build(MAP_GEN[kind], seed), TILE.OAK)).toBe(0);
  });

  it('never splits a cavern in two', () => {
    for (let seed = 0; seed < 120; seed++) expect(openTilesConnected(build(MAP_GEN.cavern, seed)), `seed ${seed}`).toBe(true);
  });
});

describe('the bastion tracks', () => {
  it('run along both flank lanes, from the corner tower to the corridor', () => {
    const grid = build(MAP_GEN.bastion, 5);
    for (const lane of laneRows(MAP_ROWS))
      for (let c = 5; c < MAP_COLS - 2; c++) expect(grid[lane]?.[c], `${lane},${c}`).toBe(TILE.PATH);
  });
});
