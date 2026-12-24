/**
 * The retinue on the pose contract, checked as data (see ./grid-testkit.ts for
 * why a picture is not the assertion). Every pose of every kind is built
 * here, so a pose a runtime can ask for and the art cannot draw fails
 * by name.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { GUARD_KINDS, MAX_RANK, type GuardKind } from '../sim/guards';
import { countFilled, gridSize, invalidColours, raggedRows } from './grid-testkit';
import { TILE } from '../sim/tilemap';
import { BASTION_THEME } from './bastion-tiles';
import { TILE_GRID } from './tile-kit';
import { luma, makePixelGrid, type PixelGrid } from './pixel-grid';
import { ALL_POSES, poseKey, type Pose } from './pose';
import {
  CROSS_RED, GUARD_ORIGIN_ROWS, GUARD_SPRITES, RANK_GOLD, clampRank, guardGrid, guardKey,
} from './guard-grids';
import { MIN_GAP } from './guards/figure';
import { GUARD_INK } from './guards/foot';
import { HOOF_ROW } from './guards/mounted';
import { HORSE, baseColours, paletteFor } from './guards/palettes';
import { SOLDIER_PALETTES } from './soldier-grids';
import { COMMANDER_COLOURS } from './commander-grids';
import { MISSING } from './paint-kit';

const KINDS: readonly GuardKind[] = GUARD_KINDS;
const RANKS: readonly number[] = Array.from({ length: MAX_RANK + 1 }, (_, r) => r);
const TRIM = '#39FF14';
const OTHER_TRIM = '#E0301E';
const FOOT_KINDS = ['archer', 'foot_soldier', 'priest'] as const;

const poses = (kind: Pose['kind']): Pose[] => ALL_POSES.filter((p) => p.kind === kind);
const shape = (g: PixelGrid): string => g.map((r) => r.map((c) => c ?? '.').join(',')).join('/');
const mask = (g: PixelGrid): string => g.map((r) => r.map((c) => (c ? 1 : 0)).join('')).join('/');
const count = (g: PixelGrid, colour: string): number => g.flat().filter((c) => c === colour).length;
const topRow = (g: PixelGrid): number => g.findIndex((r) => r.some((c) => c !== null));

/**
 * The runs of leg-coloured cells along a row, and the narrowest gap between
 * two of them. Anything held near the legs (a bow tip, a sword, a staff) is
 * not in the leg colours, so it neither adds a run nor closes a gap.
 */
function legRuns(row: readonly (string | null)[], legColours: ReadonlySet<string>): { runs: number; gap: number } {
  const s = row.map((c) => (c && legColours.has(c) ? '#' : '.')).join('');
  const runs = s.match(/#+/g) ?? [];
  const gaps = [...s.matchAll(/#(\.+)(?=#)/g)].map((m) => m[1]!.length);
  return { runs: runs.length, gap: gaps.length ? Math.min(...gaps) : -1 };
}

describe('guard grids', () => {
  it('has a sprite and an origin row for every kind, and nothing else', () => {
    expect(new Set(Object.keys(GUARD_SPRITES))).toEqual(new Set(KINDS));
    expect(new Set(Object.keys(GUARD_ORIGIN_ROWS))).toEqual(new Set(KINDS));
  });

  it('draws exactly the poses the contract names', () => {
    const expected = [
      'walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5',
      'idle0', 'idle1', 'idle2', 'idle3',
      'attack0', 'attack1', 'attack2', 'attack3',
      'hit',
      'death0', 'death1', 'death2', 'death3',
    ];
    expect(new Set(ALL_POSES.map(poseKey))).toEqual(new Set(expected));
  });

  it('is 1.4x the old guards, standing on the same ground point', () => {
    // 16x24 on foot and 34x28 mounted: 1.4x the height, at least 1.4x the width.
    // The mount adds two rows of headroom for the lance.
    expect(GUARD_SPRITES.archer.h).toBe(Math.round(24 * 1.4));
    expect(GUARD_SPRITES.knight.h).toBe(Math.round(28 * 1.4) + 2);
    expect(GUARD_SPRITES.archer.w).toBeGreaterThanOrEqual(Math.round(16 * 1.4));
    expect(GUARD_SPRITES.knight.w).toBeGreaterThanOrEqual(Math.round(34 * 1.4));
    // Soles six rows under the origin on foot, hooves ten when mounted, as before.
    for (const kind of FOOT_KINDS) {
      const sole = GUARD_ORIGIN_ROWS[kind] + 6;
      for (const p of [...poses('idle'), ...poses('attack')]) {
        const g = guardGrid(kind, p, 0, TRIM);
        expect(g[sole]!.some((c) => c !== null), `${kind} ${poseKey(p)}`).toBe(true);
        expect(g.slice(sole + 2).flat().some((c) => c !== null), `${kind} ${poseKey(p)} below the sole`).toBe(false);
      }
    }
    expect(HOOF_ROW - GUARD_ORIGIN_ROWS.knight).toBe(10);
  });

  describe('every kind', () => {
    it.each(KINDS)('builds every pose of %s at every rank inside its frame, in real colours', (kind) => {
      for (const pose of ALL_POSES)
        for (const rank of RANKS) {
          const g = guardGrid(kind, pose, rank, TRIM);
          const at = `${kind} ${poseKey(pose)} r${rank}`;
          expect(gridSize(g), at).toEqual(GUARD_SPRITES[kind]);
          expect(raggedRows(g), at).toEqual([]);
          expect(invalidColours(g), at).toEqual([]);
          expect(count(g, MISSING), `${at} painted a letter its palette lacks`).toBe(0);
          expect(countFilled(g), at).toBeGreaterThan(kind === 'knight' ? 500 : 180);
        }
    });

    it.each(FOOT_KINDS)('keeps the legs of %s apart on every walk and idle frame', (kind) => {
      // Hose and boots only: a weapon held low is not a leg.
      const pal = paletteFor(kind, TRIM);
      const legs = new Set(['P', 'p', 'o', 'O', 'B', 'b', 'M'].map((ch) => pal[ch]!));
      for (const pose of [...poses('walk'), ...poses('idle')]) {
        const g = guardGrid(kind, pose, 0, TRIM);
        for (const y of [29, 30]) {
          const { runs, gap } = legRuns(g[y]!, legs);
          expect(runs, `${kind} ${poseKey(pose)} row ${y}`).toBe(2);
          // Three columns, so the outline pass cannot fill the whole gap from both sides.
          expect(gap, `${kind} ${poseKey(pose)} row ${y}`).toBeGreaterThanOrEqual(MIN_GAP);
        }
      }
    });

    it('stands the horse on two separate pairs of legs on every walk frame', () => {
      const pal = paletteFor('knight', TRIM);
      const hooves = new Set([pal['7']!]);
      for (const pose of poses('walk')) {
        const g = guardGrid('knight', pose, 0, TRIM);
        const rows = [HOOF_ROW, HOOF_ROW - 1, HOOF_ROW - 2, HOOF_ROW - 3].map((y) => legRuns(g[y]!, hooves).runs);
        expect(rows.reduce((a, b) => a + b, 0), poseKey(pose)).toBeGreaterThanOrEqual(3);
      }
    });

    it.each(KINDS)('moves %s on every walk frame and breathes when it stands', (kind) => {
      const walks = poses('walk').map((p) => shape(guardGrid(kind, p, 0, TRIM)));
      expect(new Set(walks).size).toBe(6);
      const idles = poses('idle').map((p) => shape(guardGrid(kind, p, 0, TRIM)));
      expect(new Set(idles).size).toBeGreaterThan(1);
      const attacks = poses('attack').map((p) => shape(guardGrid(kind, p, 0, TRIM)));
      expect(new Set(attacks).size, 'four distinct attack frames').toBe(4);
    });

    it.each(KINDS)('drops %s all the way: the last death frame lies on the ground', (kind) => {
      const h = GUARD_SPRITES[kind].h;
      const standing = guardGrid(kind, { kind: 'idle', frame: 0 }, 0, TRIM);
      const fallen = guardGrid(kind, { kind: 'death', frame: 3 }, 0, TRIM);
      expect(topRow(standing)).toBeLessThan(h * 0.15);
      expect(topRow(fallen)).toBeGreaterThan(h * 0.35);
      // And the fall moves down frame by frame.
      const tops = poses('death').map((p) => topRow(guardGrid(kind, p, 0, TRIM)));
      for (let i = 1; i < tops.length; i++) expect(tops[i], `death${i}`).toBeGreaterThanOrEqual(tops[i - 1]!);
    });

    it.each(KINDS)('wears the team trim on %s in every pose, and the trim changes nothing else', (kind) => {
      for (const pose of ALL_POSES) {
        const a = guardGrid(kind, pose, 1, TRIM).flat();
        const b = guardGrid(kind, pose, 1, OTHER_TRIM).flat();
        expect(a.includes(TRIM), poseKey(pose)).toBe(true);
        // Every cell that differs is a trim cell, its shade, or an outline cell next to one.
        const changed = a.filter((c, i) => c !== b[i]).length;
        const trimCells = a.filter((c) => c === TRIM).length;
        expect(changed, poseKey(pose)).toBeLessThanOrEqual(trimCells * 4);
        expect(b.includes(TRIM), poseKey(pose)).toBe(false);
      }
    });

    it.each(KINDS)('counts %s\'s rank in gold studs, one more per rank, and nothing else gold', (kind) => {
      for (const pose of [...poses('idle'), ...poses('walk'), ...poses('attack'), { kind: 'hit' } as const]) {
        const studs = RANKS.map((r) => count(guardGrid(kind, pose, r, TRIM), RANK_GOLD));
        expect(studs[0], `${poseKey(pose)} marks a recruit`).toBe(0);
        for (let r = 1; r < studs.length; r++) {
          expect(studs[r], `${poseKey(pose)} rank ${r}`).toBe(studs[r - 1]! + 4);
        }
      }
      expect(baseColours(kind)).not.toContain(RANK_GOLD);
    });

    it.each(KINDS)('marks %s\'s rank rather than redrawing it', (kind) => {
      const recruit = guardGrid(kind, { kind: 'idle', frame: 0 }, 0, TRIM);
      const veteran = guardGrid(kind, { kind: 'idle', frame: 0 }, MAX_RANK, TRIM);
      const changed = recruit.flat().filter((c, i) => c !== veteran.flat()[i]).length;
      expect(changed / countFilled(recruit)).toBeLessThanOrEqual(0.06);
    });
  });

  it('clamps an out-of-range rank instead of throwing, and keys the clamped rank', () => {
    const pose: Pose = { kind: 'idle', frame: 0 };
    for (const kind of KINDS) {
      const top = guardGrid(kind, pose, MAX_RANK, TRIM);
      for (const over of [MAX_RANK + 1, 99, Number.POSITIVE_INFINITY]) {
        expect(shape(guardGrid(kind, pose, over, TRIM)), `${kind} rank ${over}`).toBe(shape(top));
      }
      expect(shape(guardGrid(kind, pose, -1, TRIM))).toBe(shape(guardGrid(kind, pose, 0, TRIM)));
      expect(guardGrid(kind, pose, 2.9, TRIM)).toBe(guardGrid(kind, pose, 2, TRIM));
    }
    expect(clampRank(Number.NaN)).toBe(0);
  });

  it('builds each grid once and keys it on everything that varies', () => {
    const pose: Pose = { kind: 'walk', frame: 2 };
    expect(guardGrid('archer', pose, 1, TRIM)).toBe(guardGrid('archer', pose, 1, TRIM));
    const keys = new Set<string>();
    for (const kind of KINDS)
      for (const p of ALL_POSES)
        for (const rank of RANKS)
          for (const trim of [TRIM, OTHER_TRIM]) keys.add(guardKey(kind, p, rank, trim));
    expect(keys.size).toBe(KINDS.length * ALL_POSES.length * RANKS.length * 2);
  });

  it('gives the priest the red cross, worn by nothing else', () => {
    for (const pose of ALL_POSES.filter((p) => p.kind !== 'death')) {
      expect(count(guardGrid('priest', pose, 0, TRIM), CROSS_RED), poseKey(pose)).toBeGreaterThanOrEqual(8);
      for (const kind of KINDS.filter((k) => k !== 'priest'))
        expect(count(guardGrid(kind, pose, 0, TRIM), CROSS_RED), kind).toBe(0);
    }
  });

  it('keeps the priest\'s blessing light inside the frame on every cast frame', () => {
    // The light is the glow's two colours. The outline needs row 0 for its
    // ink, so light on row 0 is light the top of the frame has cut.
    const pal = paletteFor('priest', TRIM);
    const light = new Set([pal['!']!, pal['?']!]);
    for (const pose of poses('attack')) {
      const g = guardGrid('priest', pose, 0, TRIM);
      const top = g.findIndex((r) => r.some((c) => c !== null && light.has(c)));
      expect(top, poseKey(pose)).toBeGreaterThan(0);
    }
  });

  it('keeps the spearman\'s resting spearhead on the grid on every walk and idle frame', () => {
    // The head is five rows of steel past the shaft's end. The shaft is the
    // leftmost wood under the head; the helmet's steel starts two columns
    // right of the spear, so steel within a column of the shaft is the head.
    const pal = paletteFor('foot_soldier', TRIM);
    const steel = new Set([pal.Z!, pal.z!]);
    for (const pose of [...poses('walk'), ...poses('idle')]) {
      const g = guardGrid('foot_soldier', pose, 0, TRIM);
      const shaft = Math.min(...g.slice(8, 15).flatMap((r) => r.flatMap((c, x) => (c === pal.R ? [x] : []))));
      const head = g.slice(0, 14).filter((r) => r.slice(shaft, shaft + 3).some((c) => c !== null && steel.has(c)));
      expect(head.length, poseKey(pose)).toBeGreaterThanOrEqual(4);
    }
  });

  it('keeps a cell of air between the upright spearhead and the helmet, at rest and in the recoil', () => {
    // The spearhead spans the shaft's two columns and one past them. On each
    // of its rows, the cell beyond its right edge holds nothing painted: it is
    // empty or the outline's ink. A spearhead touching the helmet has the
    // helmet's steel there.
    const pal = paletteFor('foot_soldier', TRIM);
    const painted = new Set(Object.values(pal));
    const steel = new Set([pal.Z!, pal.z!]);
    for (const pose of [...poses('walk'), ...poses('idle'), { kind: 'hit' } as const]) {
      const g = guardGrid('foot_soldier', pose, 0, TRIM);
      const shaft = Math.min(...g.slice(8, 15).flatMap((r) => r.flatMap((c, x) => (c === pal.R ? [x] : []))));
      let rows = 0;
      for (let y = 0; y < 6; y++) {
        const row = g[y]!;
        const edge = Math.max(-1, ...[shaft, shaft + 1, shaft + 2].filter((x) => steel.has(row[x] ?? '')));
        if (edge < 0) continue;
        rows++;
        const next = row[edge + 1] ?? null;
        expect(next !== null && painted.has(next), `${poseKey(pose)} row ${y} col ${edge + 1}`).toBe(false);
      }
      expect(rows, `${poseKey(pose)} spearhead rows`).toBeGreaterThanOrEqual(4);
    }
  });

  describe('on the bastion floor', () => {
    /** Every seed the ground painter tells apart: its moduli 3 to 8 repeat after 840. */
    const FLOOR_SEEDS = 840;
    /** Brightness steps, of 255, between the cloth and the floor. */
    const CLEAR_OF_FLOOR = 80;
    const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

    /** The mean brightness of the floor the game paints. */
    const floor = mean(Array.from({ length: FLOOR_SEEDS }, (_, seed) => {
      const tile = makePixelGrid(TILE_GRID, TILE_GRID);
      BASTION_THEME.tiles[TILE.EMPTY]!(tile, { seed, row: Math.floor(seed / 40), col: seed % 40, at: () => TILE.EMPTY });
      return mean(tile.flatMap((r) => r.flatMap((c) => (c ? [luma(c)] : []))));
    }));

    it.each(KINDS)('dresses %s in cloth far brighter than the floor, in every pose', (kind) => {
      const pal = paletteFor(kind, TRIM);
      const cloth = new Set([pal.C!, pal.c!, pal.d!, pal.D!]);
      for (const pose of ALL_POSES) {
        const cells = guardGrid(kind, pose, 0, TRIM).flatMap((r) => r.flatMap((c) => (c !== null && cloth.has(c) ? [luma(c)] : [])));
        expect(cells.length, `${poseKey(pose)} shows cloth`).toBeGreaterThan(20);
        expect(mean(cells) - floor, poseKey(pose)).toBeGreaterThan(CLEAR_OF_FLOOR);
      }
    });

    /** The heroes' trims, which the retinue wears (`SP_TRIM` in `legacy/game.js`). */
    const HERO_TRIMS = ['#39FF14', '#FFB400', '#FFCC00', '#FF7A1A', '#3A5CC8', '#CC3300'];

    it.each(KINDS)('keeps the cloth of %s apart from steel, skin, the rank gold and every trim', (kind) => {
      // Straight distance between two colours, channel by channel.
      const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const apart = (a: string, b: string): number => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]!));
      for (const trim of HERO_TRIMS) {
        const pal = paletteFor(kind, trim);
        for (const cloth of ['C', 'c', 'd', 'D'])
          for (const other of ['Z', 'z', 'v', 'V', 'S', 's', 'k', '+', '*', '#'])
            expect(apart(pal[cloth]!, pal[other]!), `${cloth} ${pal[cloth]} beside ${other} ${pal[other]}`).toBeGreaterThanOrEqual(28);
      }
    });
  });

  it('shares no colour with the garrison: the soldiers and the commander', () => {
    // An allied guard and an enemy painted in one colour read as one side.
    // The team trim is the hero's to pick and is left out. The garrison's
    // palettes are flattened however they nest.
    const colours = (o: unknown): string[] =>
      typeof o === 'string' ? [o] : Object.values(o as Record<string, unknown>).flatMap(colours);
    const enemy = new Set([...colours(SOLDIER_PALETTES), ...colours(COMMANDER_COLOURS)].map((c) => c.toUpperCase()));
    const shared = new Set<string>();
    for (const kind of KINDS) {
      const { '*': _trim, '#': _shade, ...own } = paletteFor(kind, TRIM);
      for (const [letter, c] of Object.entries(own)) if (enemy.has(c.toUpperCase())) shared.add(`${kind} ${letter} ${c}`);
    }
    expect([...shared]).toEqual([]);
  });

  it('puts the knight on a horse that is actually visible', () => {
    const coat = new Set(['1', '2', '3', '4'].map((k) => HORSE[k]!));
    const g = guardGrid('knight', { kind: 'idle', frame: 0 }, 0, TRIM);
    expect(g.flat().filter((c) => c && coat.has(c)).length).toBeGreaterThan(250);
  });

  it('gives the foot soldier a shield: a solid slab on its leading side where the archer has a bow', () => {
    // Interior cells, filled on all four sides, past the chest: a slab has
    // dozens, a bow stave and an arm have next to none.
    const leading = (kind: GuardKind): number => {
      const g = guardGrid(kind, { kind: 'idle', frame: 0 }, 0, TRIM);
      let n = 0;
      for (let y = 1; y < g.length - 1; y++)
        for (let x = 23; x < g[0]!.length - 1; x++)
          if (g[y]![x] && g[y - 1]![x] && g[y + 1]![x] && g[y]![x - 1] && g[y]![x + 1]) n++;
      return n;
    };
    expect(leading('foot_soldier')).toBeGreaterThan(leading('archer'));
  });

  it('draws every kind differently', () => {
    const idle: Pose = { kind: 'idle', frame: 0 };
    const masks = KINDS.map((k) => mask(guardGrid(k, idle, 0, TRIM)));
    expect(new Set(masks).size).toBe(KINDS.length);
  });

  /**
   * Structure is never painted in the outline ink: the ink is what
   * `selectiveOutline` darkens toward, and a part painted in it reads as a
   * seam. Checked against the source, since a finished grid cannot tell them apart.
   */
  it('reaches for the outline ink nowhere but the outline calls', () => {
    const dir = resolve(dirname(fileURLToPath(import.meta.url)), 'guards');
    const offenders: string[] = [];
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))) {
      const code = readFileSync(resolve(dir, file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      for (const line of code.split('\n')) {
        if (!line.includes('GUARD_INK')) continue;
        if (/selectiveOutline\(g, GUARD_INK\)|export const GUARD_INK|import .*GUARD_INK/.test(line)) continue;
        offenders.push(`${file}: ${line.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
    for (const kind of KINDS) expect(baseColours(kind)).not.toContain(GUARD_INK);
  });
});
