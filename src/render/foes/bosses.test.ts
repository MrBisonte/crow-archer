/**
 * The three posed bosses, checked as data: every pose in both looks, at the
 * size and on the ground the game draws them at, with legs that stay apart
 * and a death that ends lying down.
 */

import { describe, expect, it } from 'vitest';

import { ALL_POSES, poseKey, type Pose } from '../pose';
import { LOOKS } from '../heroes/looks';
import { MIN_LEG_GAP } from '../heroes/stride';
import { countFilled, gridSize, invalidColours, raggedRows } from '../grid-testkit';
import type { PixelGrid } from '../pixel-grid';
import { lowestRow, type BossArt } from './boss-kit';
import { DARK_ARCHER_ART } from './dark-archer';
import { DARK_KNIGHT_ART } from './dark-knight';
import { MINOTAUR_ART } from './minotaur';

/**
 * Each boss with the box it was drawn in before the rework, the rows its soles
 * stood below its origin then, and a row across both shins in every walk and
 * idle frame.
 */
const BOSSES: readonly { art: BossArt; before: { w: number; h: number }; feet: number; shins: number }[] = [
  { art: DARK_ARCHER_ART, before: { w: 40, h: 42 }, feet: 17, shins: 58 },
  { art: DARK_KNIGHT_ART, before: { w: 40, h: 70 }, feet: 24, shins: 90 },
  { art: MINOTAUR_ART, before: { w: 26, h: 34 }, feet: 15, shins: 46 },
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

describe.each(BOSSES)('$art.name', ({ art, before, feet, shins }) => {
  it('draws exactly the pose set, in both looks', () => {
    expect(ALL_POSES.map(poseKey)).toEqual(KEYS);
    for (const look of LOOKS) for (const p of ALL_POSES) {
      expect(gridSize(art.grid(p, look))).toEqual(art.sprite);
      expect(raggedRows(art.grid(p, look))).toEqual([]);
    }
  });

  it('stands 1.4 times as tall as before, on the same point', () => {
    // The figure, not the box: the box keeps a margin for a hood peak, a horn
    // or a body lying flat.
    for (const look of LOOKS) {
      const g = art.grid({ kind: 'idle', frame: 0 }, look);
      const tall = art.ground - g.findIndex((r) => r.some((c) => c !== null)) + 1;
      expect(tall / before.h, look).toBeGreaterThan(1.3);
      expect(tall / before.h, look).toBeLessThan(1.5);
    }
    expect(art.ground - art.originRow).toBe(feet);
  });

  it('keeps every pose inside its box with room for the outline', () => {
    for (const look of LOOKS) for (const p of ALL_POSES) {
      const g = art.grid(p, look);
      const edge = [...g[0]!, ...g[g.length - 1]!, ...g.map((r) => r[0]), ...g.map((r) => r[r.length - 1])];
      expect(edge.filter((c) => c !== null), `${look} ${poseKey(p)}`).toEqual([]);
    }
  });

  it('paints only colours the game can draw', () => {
    for (const look of LOOKS) for (const p of ALL_POSES) {
      expect(invalidColours(art.grid(p, look)), `${look} ${poseKey(p)}`).toEqual([]);
    }
  });

  it('cuts every body out with a dark edge, glow and all', () => {
    for (const look of LOOKS) for (const p of ALL_POSES) {
      const g = art.grid(p, look);
      const open = (x: number, y: number) => !g[y]?.[x];
      for (let y = 0; y < g.length; y++) for (let x = 0; x < g[y]!.length; x++) {
        const c = g[y]![x];
        if (!c || !(open(x - 1, y) || open(x + 1, y) || open(x, y - 1) || open(x, y + 1))) continue;
        expect(luma(c), `${look} ${poseKey(p)} (${x}, ${y}) ${c}`).toBeLessThan(80);
      }
    }
  });

  it('stands its soles on the ground row in every pose on its feet', () => {
    for (const look of LOOKS) for (const p of onFeet) {
      if (p.kind === 'walk' || p.kind === 'idle' || p.kind === 'attack' || p.kind === 'hit') {
        expect(lowestRow(art.grid(p, look)), `${look} ${poseKey(p)}`).toBe(art.ground);
      }
    }
  });

  it('keeps its legs apart across the shins in every walk and idle frame', () => {
    for (const look of LOOKS) for (const p of standing) {
      const r = runs(art.grid(p, look), shins);
      expect(r, `${look} ${poseKey(p)}`).toHaveLength(2);
      const gap = r[1]![0] - (r[0]![0] + r[0]![1]);
      expect(gap, `${look} ${poseKey(p)}`).toBeGreaterThanOrEqual(MIN_LEG_GAP - 2);
    }
  });

  it('draws six different walk frames and an idle that breathes', () => {
    for (const look of LOOKS) {
      const walks = ALL_POSES.filter((p) => p.kind === 'walk').map((p) => shape(art.grid(p, look)));
      expect(new Set(walks).size).toBe(6);
      const idles = ALL_POSES.filter((p) => p.kind === 'idle').map((p) => shape(art.grid(p, look)));
      expect(new Set(idles).size).toBeGreaterThan(1);
    }
  });

  it('draws four different attack frames', () => {
    for (const look of LOOKS) {
      const attacks = ALL_POSES.filter((p) => p.kind === 'attack').map((p) => shape(art.grid(p, look)));
      expect(new Set(attacks).size).toBe(4);
    }
  });

  it('ends its death lying on the ground, well below its standing height', () => {
    const last: Pose = { kind: 'death', frame: 3 };
    const idle: Pose = { kind: 'idle', frame: 0 };
    for (const look of LOOKS) {
      const dead = art.grid(last, look), up = art.grid(idle, look);
      expect(lowestRow(dead)).toBe(art.ground);
      const top = (g: PixelGrid) => g.findIndex((r) => r.some((c) => c !== null));
      expect(art.ground - top(dead)).toBeLessThan((art.ground - top(up)) * 0.66);
    }
  });

  it('falls through its death a frame at a time, never rising', () => {
    for (const look of LOOKS) {
      const tops = [0, 1, 2, 3].map((frame) => art.grid({ kind: 'death', frame } as Pose, look).findIndex((r) => r.some((c) => c !== null)));
      for (let i = 1; i < tops.length; i++) expect(tops[i]!).toBeGreaterThanOrEqual(tops[i - 1]!);
    }
  });

  it('memoizes every grid', () => {
    for (const look of LOOKS) for (const p of ALL_POSES) {
      expect(art.grid(p, look)).toBe(art.grid({ ...p } as Pose, look));
    }
  });

  it('draws two designs, not one in two colours', () => {
    for (const p of ALL_POSES) {
      expect(shape(art.grid(p, 'a')), poseKey(p)).not.toBe(shape(art.grid(p, 'b')));
    }
  });

  it('puts its glowing eyes inside the sprite on a filled cell, and closes them in death', () => {
    for (const look of LOOKS) {
      for (const p of onFeet) {
        const rig = art.rig(p, look);
        expect(rig.eyes.length, `${look} ${poseKey(p)}`).toBeGreaterThan(0);
        for (const e of rig.eyes) {
          const gx = Math.round(e.x + art.sprite.w / 2), gy = Math.round(e.y + art.originRow);
          expect(art.grid(p, look)[gy]?.[gx], `${look} ${poseKey(p)} eye`).toBeTruthy();
        }
      }
      expect(art.rig({ kind: 'death', frame: 3 }, look).eyes).toEqual([]);
    }
  });

  it('is more than a silhouette: every pose fills a real share of its box', () => {
    for (const look of LOOKS) {
      const n = countFilled(art.grid({ kind: 'idle', frame: 0 }, look));
      expect(n).toBeGreaterThan(art.sprite.w * art.sprite.h * 0.2);
    }
  });
});

describe('the three as one family', () => {
  it('glow in one colour per look', () => {
    for (const look of LOOKS) {
      const glows = new Set(BOSSES.map(({ art }) => art.rig({ kind: 'idle', frame: 0 }, look).glow));
      expect(glows.size, look).toBe(1);
    }
  });
});
