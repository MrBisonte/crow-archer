/**
 * The retinue on the pose contract, checked as data (see ./grid-testkit.ts for
 * why a picture is not the assertion). Every pose of every kind in both looks
 * is built here, so a pose a runtime can ask for and the art cannot draw fails
 * by name.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { GUARD_KINDS, MAX_RANK, type GuardKind } from '../sim/guards';
import { countFilled, gridSize, invalidColours, raggedRows } from './grid-testkit';
import type { PixelGrid } from './pixel-grid';
import { ALL_POSES, poseKey, type Pose } from './pose';
import { LOOKS, type Look } from './heroes/looks';
import {
  CROSS_RED, GUARD_ORIGIN_ROWS, GUARD_SPRITES, RANK_GOLD, clampRank, guardGrid, guardKey,
} from './guard-grids';
import { MIN_GAP } from './guards/figure';
import { GUARD_INK } from './guards/foot';
import { HOOF_ROW } from './guards/mounted';
import { MISSING } from './guards/paint';
import { HORSE, baseColours, paletteFor } from './guards/palettes';
import { SOLDIER_PALETTES } from './soldier-grids';
import { COMMANDER_PALETTES } from './commander-grids';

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

  it('draws exactly the poses the contract names, in both looks', () => {
    const expected = [
      'walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5',
      'idle0', 'idle1', 'idle2', 'idle3',
      'attack0', 'attack1', 'attack2', 'attack3',
      'hit',
      'death0', 'death1', 'death2', 'death3',
    ];
    expect(new Set(ALL_POSES.map(poseKey))).toEqual(new Set(expected));
    expect([...LOOKS]).toEqual(['a', 'b']);
  });

  it('is 1.4x the old guards, standing on the same ground point', () => {
    // 16x24 on foot and 34x28 mounted: 1.4x the height, at least 1.4x the width.
    // The mount adds two rows of headroom for the plume and the lance.
    expect(GUARD_SPRITES.archer.h).toBe(Math.round(24 * 1.4));
    expect(GUARD_SPRITES.knight.h).toBe(Math.round(28 * 1.4) + 2);
    expect(GUARD_SPRITES.archer.w).toBeGreaterThanOrEqual(Math.round(16 * 1.4));
    expect(GUARD_SPRITES.knight.w).toBeGreaterThanOrEqual(Math.round(34 * 1.4));
    // Soles six rows under the origin on foot, hooves ten when mounted, as before.
    for (const kind of FOOT_KINDS) {
      const sole = GUARD_ORIGIN_ROWS[kind] + 6;
      for (const p of [...poses('idle'), ...poses('attack')]) {
        const g = guardGrid(kind, p, 0, TRIM, 'a');
        expect(g[sole]!.some((c) => c !== null), `${kind} ${poseKey(p)}`).toBe(true);
        expect(g.slice(sole + 2).flat().some((c) => c !== null), `${kind} ${poseKey(p)} below the sole`).toBe(false);
      }
    }
    expect(HOOF_ROW - GUARD_ORIGIN_ROWS.knight).toBe(10);
  });

  for (const look of LOOKS) {
    describe(`look ${look}`, () => {
      it.each(KINDS)('builds every pose of %s at every rank inside its frame, in real colours', (kind) => {
        for (const pose of ALL_POSES)
          for (const rank of RANKS) {
            const g = guardGrid(kind, pose, rank, TRIM, look);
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
        const pal = paletteFor(kind, look, TRIM);
        const legs = new Set(['P', 'p', 'o', 'O', 'B', 'b', 'M'].map((ch) => pal[ch]!));
        for (const pose of [...poses('walk'), ...poses('idle')]) {
          const g = guardGrid(kind, pose, 0, TRIM, look);
          for (const y of [29, 30]) {
            const { runs, gap } = legRuns(g[y]!, legs);
            expect(runs, `${kind} ${poseKey(pose)} row ${y}`).toBe(2);
            // Three columns, so the outline pass cannot fill the whole gap from both sides.
            expect(gap, `${kind} ${poseKey(pose)} row ${y}`).toBeGreaterThanOrEqual(MIN_GAP);
          }
        }
      });

      it('stands the horse on two separate pairs of legs on every walk frame', () => {
        const pal = paletteFor('knight', look, TRIM);
        const hooves = new Set([pal['7']!]);
        for (const pose of poses('walk')) {
          const g = guardGrid('knight', pose, 0, TRIM, look);
          const rows = [HOOF_ROW, HOOF_ROW - 1, HOOF_ROW - 2, HOOF_ROW - 3].map((y) => legRuns(g[y]!, hooves).runs);
          expect(rows.reduce((a, b) => a + b, 0), poseKey(pose)).toBeGreaterThanOrEqual(3);
        }
      });

      it.each(KINDS)('moves %s on every walk frame and breathes when it stands', (kind) => {
        const walks = poses('walk').map((p) => shape(guardGrid(kind, p, 0, TRIM, look)));
        expect(new Set(walks).size).toBe(6);
        const idles = poses('idle').map((p) => shape(guardGrid(kind, p, 0, TRIM, look)));
        expect(new Set(idles).size).toBeGreaterThan(1);
        const attacks = poses('attack').map((p) => shape(guardGrid(kind, p, 0, TRIM, look)));
        expect(new Set(attacks).size, 'four distinct attack frames').toBe(4);
      });

      it.each(KINDS)('drops %s all the way: the last death frame lies on the ground', (kind) => {
        const h = GUARD_SPRITES[kind].h;
        const standing = guardGrid(kind, { kind: 'idle', frame: 0 }, 0, TRIM, look);
        const fallen = guardGrid(kind, { kind: 'death', frame: 3 }, 0, TRIM, look);
        expect(topRow(standing)).toBeLessThan(h * 0.15);
        expect(topRow(fallen)).toBeGreaterThan(h * 0.35);
        // And the fall moves down frame by frame.
        const tops = poses('death').map((p) => topRow(guardGrid(kind, p, 0, TRIM, look)));
        for (let i = 1; i < tops.length; i++) expect(tops[i], `death${i}`).toBeGreaterThanOrEqual(tops[i - 1]!);
      });

      it.each(KINDS)('wears the team trim on %s in every pose, and the trim changes nothing else', (kind) => {
        for (const pose of ALL_POSES) {
          const a = guardGrid(kind, pose, 1, TRIM, look).flat();
          const b = guardGrid(kind, pose, 1, OTHER_TRIM, look).flat();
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
          const studs = RANKS.map((r) => count(guardGrid(kind, pose, r, TRIM, look), RANK_GOLD));
          expect(studs[0], `${poseKey(pose)} marks a recruit`).toBe(0);
          for (let r = 1; r < studs.length; r++) {
            expect(studs[r], `${poseKey(pose)} rank ${r}`).toBe(studs[r - 1]! + 4);
          }
        }
        expect(baseColours(kind, look)).not.toContain(RANK_GOLD);
      });

      it.each(KINDS)('marks %s\'s rank rather than redrawing it', (kind) => {
        const recruit = guardGrid(kind, { kind: 'idle', frame: 0 }, 0, TRIM, look);
        const veteran = guardGrid(kind, { kind: 'idle', frame: 0 }, MAX_RANK, TRIM, look);
        const changed = recruit.flat().filter((c, i) => c !== veteran.flat()[i]).length;
        expect(changed / countFilled(recruit)).toBeLessThanOrEqual(0.06);
      });
    });
  }

  it('clamps an out-of-range rank instead of throwing, and keys the clamped rank', () => {
    const pose: Pose = { kind: 'idle', frame: 0 };
    for (const kind of KINDS) {
      const top = guardGrid(kind, pose, MAX_RANK, TRIM, 'a');
      for (const over of [MAX_RANK + 1, 99, Number.POSITIVE_INFINITY]) {
        expect(shape(guardGrid(kind, pose, over, TRIM, 'a')), `${kind} rank ${over}`).toBe(shape(top));
      }
      expect(shape(guardGrid(kind, pose, -1, TRIM, 'a'))).toBe(shape(guardGrid(kind, pose, 0, TRIM, 'a')));
      expect(guardGrid(kind, pose, 2.9, TRIM, 'a')).toBe(guardGrid(kind, pose, 2, TRIM, 'a'));
    }
    expect(clampRank(Number.NaN)).toBe(0);
  });

  it('builds each grid once and keys it on everything that varies', () => {
    const pose: Pose = { kind: 'walk', frame: 2 };
    expect(guardGrid('archer', pose, 1, TRIM, 'a')).toBe(guardGrid('archer', pose, 1, TRIM, 'a'));
    const keys = new Set<string>();
    for (const kind of KINDS)
      for (const look of LOOKS)
        for (const p of ALL_POSES)
          for (const rank of RANKS)
            for (const trim of [TRIM, OTHER_TRIM]) keys.add(guardKey(kind, p, rank, trim, look));
    expect(keys.size).toBe(KINDS.length * LOOKS.length * ALL_POSES.length * RANKS.length * 2);
  });

  it('gives the priest the red cross, worn by nothing else', () => {
    for (const look of LOOKS) {
      for (const pose of ALL_POSES.filter((p) => p.kind !== 'death')) {
        expect(count(guardGrid('priest', pose, 0, TRIM, look), CROSS_RED), `${look} ${poseKey(pose)}`)
          .toBeGreaterThanOrEqual(8);
        for (const kind of KINDS.filter((k) => k !== 'priest'))
          expect(count(guardGrid(kind, pose, 0, TRIM, look), CROSS_RED), `${kind} ${look}`).toBe(0);
      }
    }
  });

  it('keeps the household priest\'s gilt cross whole on the grid in every standing pose', () => {
    // The finial is a 2x7 upright and a 6x2 crossbar sharing four cells: 22
    // gilt cells, and nothing else on the priest is gilt. A cross lifted past
    // row 0, or a blessing's glow painted over it, shows fewer.
    const pal = paletteFor('priest', 'a', TRIM);
    const gilt = new Set([pal.g!, pal.G!]);
    for (const pose of ALL_POSES.filter((p) => p.kind !== 'death')) {
      const g = guardGrid('priest', pose, 0, TRIM, 'a');
      expect(g.flat().filter((c) => c !== null && gilt.has(c)).length, poseKey(pose)).toBe(22);
    }
  });

  it('keeps the militia spearman\'s resting spearhead on the grid on every walk and idle frame', () => {
    // The head is five rows of steel past the shaft's end. The shaft is the
    // leftmost wood under the head; the helmet's steel starts two columns
    // right of the spear, so steel within a column of the shaft is the head.
    const pal = paletteFor('foot_soldier', 'b', TRIM);
    const steel = new Set([pal.Z!, pal.z!]);
    for (const pose of [...poses('walk'), ...poses('idle')]) {
      const g = guardGrid('foot_soldier', pose, 0, TRIM, 'b');
      const shaft = Math.min(...g.slice(8, 15).flatMap((r) => r.flatMap((c, x) => (c === pal.R ? [x] : []))));
      const head = g.slice(0, 14).filter((r) => r.slice(shaft, shaft + 3).some((c) => c !== null && steel.has(c)));
      expect(head.length, poseKey(pose)).toBeGreaterThanOrEqual(4);
    }
  });

  it('shares no colour with the garrison: the soldiers and the commander', () => {
    // An allied guard and an enemy painted in one colour read as one side.
    // The team trim is the hero's to pick and is left out.
    const enemy = new Set([
      ...Object.values(SOLDIER_PALETTES).flatMap((p) => Object.values(p)),
      ...LOOKS.flatMap((look) => Object.values(COMMANDER_PALETTES[look])),
    ].map((c) => c.toUpperCase()));
    const shared = new Set<string>();
    for (const kind of KINDS)
      for (const look of LOOKS) {
        const { '*': _trim, '#': _shade, ...own } = paletteFor(kind, look, TRIM);
        for (const [letter, c] of Object.entries(own)) if (enemy.has(c.toUpperCase())) shared.add(`${kind} ${look} ${letter} ${c}`);
      }
    expect([...shared]).toEqual([]);
  });

  it('gives the household knight a plume two rows tall on every walk and idle frame', () => {
    // The plume is the trim off the back of the great helm: the topmost trim
    // on the knight. Its top row on row 0 or above would leave it cut.
    for (const pose of [...poses('walk'), ...poses('idle')]) {
      const g = guardGrid('knight', pose, 0, TRIM, 'a');
      const top = g.findIndex((r) => r.includes(TRIM));
      expect(top, poseKey(pose)).toBeGreaterThan(0);
      expect(g[top + 1]!.includes(TRIM), poseKey(pose)).toBe(true);
    }
  });

  it('puts the knight on a horse that is actually visible', () => {
    for (const look of LOOKS) {
      const coat = new Set(['1', '2', '3', '4'].map((k) => HORSE[look][k]!));
      const g = guardGrid('knight', { kind: 'idle', frame: 0 }, 0, TRIM, look);
      expect(g.flat().filter((c) => c && coat.has(c)).length, look).toBeGreaterThan(250);
    }
  });

  it('gives the foot soldier a shield: a solid slab on its leading side where the archer has a bow', () => {
    // Interior cells, filled on all four sides, past the chest: a slab has
    // dozens, a bow stave and an arm have next to none.
    const leading = (kind: GuardKind, look: Look): number => {
      const g = guardGrid(kind, { kind: 'idle', frame: 0 }, 0, TRIM, look);
      let n = 0;
      for (let y = 1; y < g.length - 1; y++)
        for (let x = 23; x < g[0]!.length - 1; x++)
          if (g[y]![x] && g[y - 1]![x] && g[y + 1]![x] && g[y]![x - 1] && g[y]![x + 1]) n++;
      return n;
    };
    for (const look of LOOKS) expect(leading('foot_soldier', look)).toBeGreaterThan(leading('archer', look));
  });

  it('draws every kind differently, and two designs per kind, not one in two colours', () => {
    const idle: Pose = { kind: 'idle', frame: 0 };
    for (const look of LOOKS) {
      const masks = KINDS.map((k) => mask(guardGrid(k, idle, 0, TRIM, look)));
      expect(new Set(masks).size, look).toBe(KINDS.length);
    }
    for (const kind of KINDS)
      expect(mask(guardGrid(kind, idle, 0, TRIM, 'a')), kind).not.toBe(mask(guardGrid(kind, idle, 0, TRIM, 'b')));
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
    for (const kind of KINDS) for (const look of LOOKS) expect(baseColours(kind, look)).not.toContain(GUARD_INK);
  });
});
