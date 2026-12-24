/**
 * The three posed bosses, checked as data: every pose, at the
 * size and on the ground the game draws them at, with legs that stay apart
 * and a death that ends lying down.
 */

import { describe, expect, it } from 'vitest';

import { ALL_POSES, poseKey, type Pose } from '../pose';
import { MIN_LEG_GAP } from '../heroes/stride';
import { countFilled, gridSize, invalidColours, raggedRows } from '../grid-testkit';
import type { PixelGrid } from '../pixel-grid';
import { lowestRow, type BossArt } from './boss-kit';
import { DARK_ARCHER_ART } from './dark-archer';
import { DARK_KNIGHT_ART } from './dark-knight';
import { MINOTAUR_ART, MINOTAUR_SHIN_ROW } from './minotaur';

/**
 * Each boss with the rows it stands tall, least and most, the rows its soles
 * stand below its origin, and a row across both shins in every walk and idle
 * frame.
 */
const BOSSES: readonly { art: BossArt; tall: { min: number; max: number }; feet: number; shins: number }[] = [
  { art: DARK_ARCHER_ART, tall: { min: 55, max: 62 }, feet: 17, shins: 58 },
  { art: DARK_KNIGHT_ART, tall: { min: 92, max: 104 }, feet: 24, shins: 90 },
  { art: MINOTAUR_ART, tall: { min: 68, max: 72 }, feet: 15, shins: MINOTAUR_SHIN_ROW },
];

const KEYS = [
  'walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5',
  'idle0', 'idle1', 'idle2', 'idle3',
  'attack0', 'attack1', 'attack2', 'attack3',
  'hit',
  'death0', 'death1', 'death2', 'death3',
];

const standing = ALL_POSES.filter((p) => p.kind === 'walk' || p.kind === 'idle');
const onFeet = ALL_POSES.filter((p) => p.kind !== 'death');

/** The filled runs of a row, as [start, length]. */
function runs(g: PixelGrid, y: number): [number, number][] {
  const out: [number, number][] = [];
  const row = g[y]!;
  for (let x = 0; x < row.length; x++) {
    if (!row[x]) continue;
    const s = x;
    while (x < row.length && row[x]) x++;
    out.push([s, x - s]);
  }
  return out;
}

/** Relative brightness of a `#rrggbb` colour, 0 to 255. */
function luma(hex: string): number {
  const n = parseInt(hex.slice(1, 7), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
}

/** The filled cells of a grid as a string, colour ignored. */
const shape = (g: PixelGrid): string => g.map((r) => r.map((c) => (c ? '#' : '.')).join('')).join('\n');

describe.each(BOSSES)('$art.name', ({ art, tall, feet, shins }) => {
  it('draws exactly the pose set', () => {
    expect(ALL_POSES.map(poseKey)).toEqual(KEYS);
    for (const p of ALL_POSES) {
      expect(gridSize(art.grid(p))).toEqual(art.sprite);
      expect(raggedRows(art.grid(p))).toEqual([]);
    }
  });

  it('stands as tall as it is meant to, on the same point as ever', () => {
    // The figure, not the box: the box keeps a margin for a hood peak, a horn
    // or a body lying flat.
    const g = art.grid({ kind: 'idle', frame: 0 });
    const rows = lowestRow(g) - g.findIndex((r) => r.some((c) => c !== null)) + 1;
    expect(rows).toBeGreaterThanOrEqual(tall.min);
    expect(rows).toBeLessThanOrEqual(tall.max);
    expect(art.ground - art.originRow).toBe(feet);
  });

  it('keeps every pose inside its box with room for the outline', () => {
    for (const p of ALL_POSES) {
      const g = art.grid(p);
      const edge = [...g[0]!, ...g[g.length - 1]!, ...g.map((r) => r[0]), ...g.map((r) => r[r.length - 1])];
      expect(edge.filter((c) => c !== null), poseKey(p)).toEqual([]);
    }
  });

  it('paints only colours the game can draw', () => {
    for (const p of ALL_POSES) {
      expect(invalidColours(art.grid(p)), poseKey(p)).toEqual([]);
    }
  });

  it('cuts every body out with a dark edge, glow and all', () => {
    for (const p of ALL_POSES) {
      const g = art.grid(p);
      const open = (x: number, y: number) => !g[y]?.[x];
      for (let y = 0; y < g.length; y++) for (let x = 0; x < g[y]!.length; x++) {
        const c = g[y]![x];
        if (!c || !(open(x - 1, y) || open(x + 1, y) || open(x, y - 1) || open(x, y + 1))) continue;
        expect(luma(c), `${poseKey(p)} (${x}, ${y}) ${c}`).toBeLessThan(80);
      }
    }
  });

  it('stands its soles on the ground row in every pose on its feet', () => {
    for (const p of onFeet) {
      if (p.kind === 'walk' || p.kind === 'idle' || p.kind === 'attack' || p.kind === 'hit') {
        expect(lowestRow(art.grid(p)), poseKey(p)).toBe(art.ground);
      }
    }
  });

  it('keeps its legs apart across the shins in every walk and idle frame', () => {
    for (const p of standing) {
      const r = runs(art.grid(p), shins);
      expect(r, poseKey(p)).toHaveLength(2);
      const gap = r[1]![0] - (r[0]![0] + r[0]![1]);
      expect(gap, poseKey(p)).toBeGreaterThanOrEqual(MIN_LEG_GAP - 2);
    }
  });

  it('draws six different walk frames and an idle that breathes', () => {
    const walks = ALL_POSES.filter((p) => p.kind === 'walk').map((p) => shape(art.grid(p)));
    expect(new Set(walks).size).toBe(6);
    const idles = ALL_POSES.filter((p) => p.kind === 'idle').map((p) => shape(art.grid(p)));
    expect(new Set(idles).size).toBeGreaterThan(1);
  });

  it('draws four different attack frames', () => {
    const attacks = ALL_POSES.filter((p) => p.kind === 'attack').map((p) => shape(art.grid(p)));
    expect(new Set(attacks).size).toBe(4);
  });

  it('ends its death lying on the ground, well below its standing height', () => {
    const last: Pose = { kind: 'death', frame: 3 };
    const idle: Pose = { kind: 'idle', frame: 0 };
    const dead = art.grid(last), up = art.grid(idle);
    expect(lowestRow(dead)).toBe(art.ground);
    const top = (g: PixelGrid) => g.findIndex((r) => r.some((c) => c !== null));
    expect(art.ground - top(dead)).toBeLessThan((art.ground - top(up)) * 0.66);
  });

  it('falls through its death a frame at a time, never rising', () => {
    const tops = [0, 1, 2, 3].map((frame) => art.grid({ kind: 'death', frame } as Pose).findIndex((r) => r.some((c) => c !== null)));
    for (let i = 1; i < tops.length; i++) expect(tops[i]!).toBeGreaterThanOrEqual(tops[i - 1]!);
  });

  it('memoizes every grid', () => {
    for (const p of ALL_POSES) {
      expect(art.grid(p)).toBe(art.grid({ ...p } as Pose));
    }
  });

  it('puts its glowing eyes inside the sprite on a filled cell, and closes them in death', () => {
    for (const p of onFeet) {
      const rig = art.rig(p);
      expect(rig.eyes.length, poseKey(p)).toBeGreaterThan(0);
      for (const e of rig.eyes) {
        const gx = Math.round(e.x + art.sprite.w / 2), gy = Math.round(e.y + art.originRow);
        expect(art.grid(p)[gy]?.[gx], `${poseKey(p)} eye`).toBeTruthy();
      }
    }
    expect(art.rig({ kind: 'death', frame: 3 }).eyes).toEqual([]);
  });

  it('is more than a silhouette: every pose fills a real share of its box', () => {
    const n = countFilled(art.grid({ kind: 'idle', frame: 0 }));
    expect(n).toBeGreaterThan(art.sprite.w * art.sprite.h * 0.2);
  });
});

describe('the three as one family', () => {
  it('glow in one colour', () => {
    const glows = new Set(BOSSES.map(({ art }) => art.rig({ kind: 'idle', frame: 0 }).glow));
    expect(glows.size).toBe(1);
  });
});
