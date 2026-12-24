/**
 * Look B of the labyrinth: the ossuary.
 *
 * Carved bone-coloured stone, quarried for the dead. Long stretches of wall are
 * stacked skulls and thigh bones between dressed piers; the rest carries burial
 * niches, sealed plates and candles nobody relights. The floor is large worn
 * slabs, some of them graves, and a kerbed way for the processions.
 *
 * Everything is lit from the upper left. The floor is a dark umber that never
 * reaches the tone of the walls, so the bone colour always means solid.
 */

import { TILE } from '../sim/tilemap';
import {
  armsOf, capRim, contact, coursed, dim, drift, eachCap, fadeRim, footShade, FRONT_TOP, isWall, lineReach, patchDepth, remembered, runOf, seedOf,
  shade, showsFront, standsOut, thrifty, wallReach, type Coursed, type Courses, type Field, type Rim,
} from './maze-parts';
import { stamp, type Palette } from './paint-kit';
import { pixelEllipse, pixelRect, setPixel, type PixelGrid } from './pixel-grid';
import {
  hash01, paintBigQuarter, paintPool, pick, TILE_GRID, wholeBig,
  type AnimatedPalette, type PoolTones, type TilePainter, type TilePainters, type TileSite, type TileTheme,
} from './tile-kit';

const N = TILE_GRID;

/** Dressed stone in the front of a wall. */
const STONE = { deep: '#16100b', joint: '#3b2f20', dark: '#5c4c35', mid: '#6f5d42', light: '#826f50', hi: '#9c8862' } as const;

/** The slabs that close a wall, in the light. */
const SLAB = { joint: '#5f5039', dark: '#836f50', mid: '#927f5d', light: '#9f8c68', hi: '#cab88d', dust: '#ad9b76' } as const;

const SLAB_RIM: Rim = { lit: SLAB.hi, dark: '#67573d', lip: '#b7a57c' };

/** Bone, brighter than the stone it lies in. */
const BONE = { dark: '#735f42', mid: '#a58f69', light: '#c8b48a', hi: '#e0d0a6', hole: '#1b130c' } as const;

/** The floor's slabs, in pairs: against the wall, and worn by feet. */
const FLOOR = {
  joint: '#1c1610', soft: '#292018', lit: '#4d4130',
  stones: ['#30281f', '#342b22', '#2c241d', '#322a1f'], worn: ['#3c3226', '#42372a', '#372e23', '#3e3528'],
  cut: '#241d16', crack: '#201912',
} as const;

/** Earth and bone dust where the paving has sunk. */
const DUST = { deep: '#241c13', body: '#473a29', lit: '#544432', tip: '#62523b' } as const;

const WAY = { kerb: '#5b4d37', kerbLit: '#766547', stones: ['#483d2d', '#4e4230', '#43382b'], joint: '#2b2219', inlay: '#5a3428', ring: '#6b5b40' } as const;

const WAX = { dark: '#8a7c58', mid: '#bcae84', light: '#dfd5b0', wick: '#1c160f' } as const;

const WEB = { dim: '#4c463a', lit: '#736b59' } as const;

// ---------------------------------------------------------------------------
// Floor
// ---------------------------------------------------------------------------

/** Slabs in uneven courses, longer than a tile, their uprights set by seed. */
const SLABS: Courses = { rows: [13, 9, 16, 11], length: 20, play: 7, salt: 171 };

/** What is cut into a grave slab, one per stone. */
const GRAVE_CUTS: readonly ((u: number, v: number, w: number, h: number) => boolean)[] = [
  // A cross on its long arm.
  (u, v, w, h) => { const m = w >> 1; return (u === m && v > 3 && v < h - 3) || (v === 6 && Math.abs(u - m) < 3); },
  // Three lines of a worn epitaph.
  (u, v, w) => (v === 5 || v === 8 || v === 11) && u > 4 && u < w - 4 - (v % 3) && (u * 7 + v) % 5 !== 0,
  // A ring cut round a dot.
  (u, v, w, h) => { const r = Math.hypot(u - w / 2, v - h / 2); return (r > 2.6 && r < 3.7) || r < 0.8; },
];

/** The cut into a grave slab at one of its cells: a border line, and the slab's own sign. */
function graveCut(s: Coursed): boolean {
  const { u, v, w, h } = s;
  if (u === 2 || u === w - 2 || v === 2 || v === h - 2) return u >= 2 && u <= w - 2 && v >= 2 && v <= h - 2;
  return GRAVE_CUTS[pick(s.stone, 10, GRAVE_CUTS.length)]!(u, v, w, h);
}

/** Whether a slab is a grave: one in six of those large enough to carry the cutting. */
const isGrave = (s: Coursed): boolean => s.h > 14 && s.w > 15 && hash01(s.stone, 7) < 0.17;

/** The colour of the paving at one cell, before the walls shade it. */
function slabTone(s: Coursed, trod: boolean): string {
  if (s.joint) return trod && hash01(s.stone, 6) < 0.45 ? FLOOR.soft : FLOOR.joint;
  if (isGrave(s) && graveCut(s)) return FLOOR.cut;
  if (s.v === 1 && hash01(s.stone, 5) < 0.7) return FLOOR.lit;
  // Pits and scuffs, held to the slab they are in.
  const speck = hash01(seedOf(s.stone, s.u * 32 + s.v), 11);
  if (speck < 0.012) return FLOOR.crack;
  if (speck > 0.99) return FLOOR.lit;
  // Broken corners show the bed.
  if (s.u + s.v < 4 && hash01(s.stone, 8) < 0.3) return FLOOR.joint;
  return (trod ? FLOOR.worn : FLOOR.stones)[pick(s.stone, 4, 4)]!;
}

/** Worn slabs, laid over the whole map. */
function paintSlabs(grid: PixelGrid, site: TileSite): void {
  const reach = wallReach(site.at), dark = contact(site.at);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const s = coursed(SLABS, site.col * N + x, site.row * N + y);
      const trod = reach(x, y) > 4 + 3 * hash01(s.stone, 9);
      setPixel(grid, x, y, shade(slabTone(s, trod), dark(x, y)));
    }
}

/** A mark on the floor, shaded with the floor it lies on. */
function mark(grid: PixelGrid, site: TileSite, x: number, y: number, w: number, c: string): void {
  const dark = contact(site.at);
  for (let i = 0; i < w; i++) if (x + i < N) setPixel(grid, x + i, y, shade(c, dark(x + i, y)));
}

/** What lies on a plain floor tile, one per seed: mostly nothing. */
const LITTER = ['none', 'none', 'none', 'none', 'crack', 'crack', 'crack', 'dust', 'dust', 'splinter', 'wax'] as const;

/** One of LITTER. */
type Litter = (typeof LITTER)[number];

const LITTER_PAINTERS: Record<Litter, (grid: PixelGrid, site: TileSite) => void> = {
  none: () => undefined,
  crack: (g, s) => {
    let x = 2 + pick(s.seed, 20, 5), y = 4 + pick(s.seed, 21, 8);
    for (let i = 0; i < 6; i++) {
      mark(g, s, x, y, 2, FLOOR.crack);
      x += 2;
      y += pick(s.seed, 22 + i, 3) - 1;
    }
  },
  dust: (g, s) => {
    for (let i = 0; i < 4; i++) mark(g, s, 1 + pick(s.seed, 30 + i, 11), 4 + pick(s.seed, 34 + i, 11), 2 + pick(s.seed, 38 + i, 2), DUST.body);
  },
  splinter: (g, s) => {
    const x = 2 + pick(s.seed, 42, 9), y = 5 + pick(s.seed, 43, 7);
    mark(g, s, x, y, 2, '#6a5a40');
    mark(g, s, x + 1, y + 1, 2, '#5a4c36');
    mark(g, s, x + 2, y + 2, 2, FLOOR.joint);
    if (pick(s.seed, 47, 2) === 0) mark(g, s, x + 5, y + 1, 1, '#6a5a40');
  },
  wax: (g, s) => {
    const x = 3 + pick(s.seed, 44, 9), y = 5 + pick(s.seed, 45, 8);
    mark(g, s, x, y - 1, 2, '#62543c');
    mark(g, s, x - 1, y, 4, '#53472f');
    mark(g, s, x, y + 1, 2, '#53472f');
    mark(g, s, x + 4, y + 2, 1, '#53472f');
  },
};

/** A cobweb across the corner where a wall above meets one beside it. */
function cornerWeb(grid: PixelGrid, site: TileSite): void {
  const { at, seed } = site;
  if (!isWall(at(-1, 0)) || pick(seed, 50, 3) === 0) return;
  for (const [side, x0, dx] of [[at(0, -1), 0, 1], [at(0, 1), N - 1, -1]] as const) {
    if (!isWall(side)) continue;
    for (let i = 0; i < 7; i++) {
      setPixel(grid, x0 + dx * i, 6 - i, i % 3 === 1 ? WEB.lit : WEB.dim);
      if (i < 4) setPixel(grid, x0 + dx * i, 3 - i, WEB.dim);
      if (i < 5) setPixel(grid, x0 + dx * i, i, WEB.dim);
    }
  }
}

/** The floor every other kind of ground lies on. */
const paintFloor: TilePainter = (grid, site) => {
  paintSlabs(grid, site);
  LITTER_PAINTERS[LITTER[pick(site.seed, 19, LITTER.length)]!](grid, site);
  cornerWeb(grid, site);
};

/** Dust and earth drifted over sunken paving, `floor` setting how much stone still shows. */
function paintDrift(grid: PixelGrid, site: TileSite, floor: number): void {
  const inside = (t: number | undefined): boolean =>
    t === undefined || t === TILE.MEADOW || t === TILE.FLOWERS || t === TILE.TALL_GRASS || t === TILE.ROCK;
  const depth = patchDepth(site.at, inside), dark = contact(site.at);
  const deep = remembered((x, y) => {
    const gx = site.col * N + x, gy = site.row * N + y;
    return depth(x, y) > 1 + 5 * drift(gx, gy, 5, 181) && drift(gx, gy, 9, 182) > floor;
  });
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (!deep(x, y)) continue;
      const gx = site.col * N + x, gy = site.row * N + y;
      const c = !deep(x, y + 1) ? DUST.deep : !deep(x, y - 1) ? DUST.tip : drift(gx, gy * 2.5, 6, 183) > 0.6 ? DUST.lit : DUST.body;
      setPixel(grid, x, y, shade(c, dark(x, y)));
    }
}

/** Shards of slab half sunk in the drift, as letters: lit edge, face, shaded edge. */
const SHARD: Palette = { h: '#6f654a', s: '#554c37', d: '#3f3828', o: '#14100b' };
const SHARDS: readonly (readonly string[])[] = [
  ['.hhh..', 'hssss.', '.dssdo', '..ooo.'],
  ['hhhhh', 'sssdo', 'dddo.', '.oo..'],
  ['..hh', '.hsd', 'hssd', 'dddo', '.oo.'],
  ['hhh.', 'ssdo', '.oo.'],
];

const paintSunken: TilePainter = (grid, site) => {
  paintSlabs(grid, site);
  paintDrift(grid, site, 0.22);
  const n = pick(site.seed, 61, 3);
  for (let i = 0; i < n; i++)
    stamp(grid, SHARDS[pick(site.seed, 62 + i, SHARDS.length)]!, 1 + i * 7 + pick(site.seed, 65 + i, 3), 4 + pick(site.seed, 68 + i, 7), SHARD);
};

// ---------------------------------------------------------------------------
// The processional way
// ---------------------------------------------------------------------------

/** How far the way and its kerb reach from the middle line, in art pixels. */
const WAY_HALF = 6;

/** Pale worn stones between two kerbs, one line through the corridors; a carved plate where it turns. */
const paintWay: TilePainter = (grid, site) => {
  paintSlabs(grid, site);
  const arms = armsOf(site.at), dark = contact(site.at);
  const across = arms.left && arms.right && !arms.up && !arms.down;
  const down = arms.up && arms.down && !arms.left && !arms.right;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = lineReach(arms, x, y);
      if (d > WAY_HALF) continue;
      const lit = lineReach(arms, x, y - 1) > WAY_HALF || lineReach(arms, x - 1, y) > WAY_HALF;
      const run = across ? site.col * N + x : site.row * N + y;
      const c = d > WAY_HALF - 1 ? (lit ? WAY.kerbLit : WAY.kerb) : d > WAY_HALF - 2 ? WAY.joint : wayStone(run, d, across || down);
      setPixel(grid, x, y, shade(c, dark(x, y)));
    }
  if (!across && !down) wayPlate(grid);
};

/** One cell of the way between its kerbs: stones by length, with an inlaid lozenge on every other one. */
function wayStone(run: number, d: number, straight: boolean): string {
  const stone = Math.floor(run / 8), u = run % 8;
  if (straight && u === 0) return WAY.joint;
  if (straight && hash01(stone, 75) < 0.45 && Math.abs(u - 4) + d < 3) return WAY.inlay;
  return WAY.stones[straight ? pick(stone, 74, 3) : 1]!;
}

/** The plate where the way bends, forks or ends: a ring cut round a cross. */
function wayPlate(grid: PixelGrid): void {
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const r = Math.hypot(x - 7.5, y - 7.5);
      if (r < 4.6 && r > 3.4) setPixel(grid, x, y, WAY.ring);
    }
  pixelRect(grid, 7, 6, 2, 4, WAY.inlay);
  pixelRect(grid, 6, 7, 4, 2, WAY.inlay);
}

// ---------------------------------------------------------------------------
// Small things on the floor
// ---------------------------------------------------------------------------

const RELIC: Palette = {
  o: '#120e09', d: BONE.dark, b: BONE.mid, B: BONE.light, h: BONE.hi, k: BONE.hole,
  w: WAX.dark, W: WAX.mid, L: WAX.light, i: '#2a2723', I: '#4b463d', g: '#716a5a', r: '#54291f', R: '#7a4231',
};

/** Bones, candle stubs and broken urns; two of these to a tile. */
const RELICS: readonly (readonly string[])[] = [
  ['.hBBb.', 'hBBBBd', 'BkBkBd', '.BBbbo', '.bdbo.'],
  ['h....h', 'BBbbBB', 'b.oo.b'],
  ['.k....', '.L..k.', '.LW.L.', '.LW.LW', 'wWWwWw'],
  ['....hB', '..hBb.', 'hBb.o.', 'bbo...'],
  ['.RRr..', 'RRrrr.', '.rrko.', '..oo.R'],
  ['.gI..i', 'I..I.I', 'I..Iig', '.iI.oo'],
];

/** Where the two relics of a tile may lie. */
const RELIC_SLOTS: readonly (readonly [number, number])[] = [[1, 4], [8, 3], [2, 10], [9, 10]];

const paintRelics: TilePainter = (grid, site) => {
  paintSlabs(grid, site);
  paintDrift(grid, site, 0.45);
  const first = pick(site.seed, 40, RELICS.length), slot = pick(site.seed, 41, RELIC_SLOTS.length);
  const other = (first + 1 + pick(site.seed, 42, RELICS.length - 1)) % RELICS.length;
  for (const [i, kind] of [first, other].entries()) {
    const [x, y] = RELIC_SLOTS[(slot + i * 3) % RELIC_SLOTS.length]!;
    stamp(grid, RELICS[kind]!, x, y, RELIC);
  }
};

/** What the dead left in heaps, dimmer than a relic so a body standing in it stays clear. */
const HEAP: Palette = { k: BONE.hole, h: '#a5906a', B: '#85724e', b: '#5f5038' };

/** Large heaps: ribs standing out of the drift, crossed thigh bones, a skull beside two long bones. */
const HEAPS: readonly (readonly string[])[] = [
  ['....hB...hB...', '...hB...hB...h', '..hB...hB...hB', '..B....B....B.', '..B....B....B.', '..BB...BB...BB', 'hBhBBhBhBBhBhB', 'BBbBBbBbBBbBbB', '...bb...bb...b'],
  ['hB.......hB.', 'BBB.....hBBB', '..BB...hBB..', '...BB.hBB...', '....BhBB....', '....hBBb....', '...hBBBBb...', '..hBB..BBb..', 'hBBB....BBBB', 'BBb......BB.'],
  ['.hBBBb........', 'hBBBBBb.hB..hB', 'BkBBkBb.BBBBBB', 'BBBkBBb.BB..BB', '.BbBbb........', '..hB..hB......', '..BBBBBB.hB.hB', '..BB..BB.BBBBB', '.........BB.BB'],
];

/** A stamp turned left to right, so three heaps make six. */
const mirrored = (rows: readonly string[]): readonly string[] => rows.map((row) => [...row].reverse().join(''));

const paintHeap: TilePainter = (grid, site) => {
  paintSlabs(grid, site);
  paintDrift(grid, site, 0);
  const { seed } = site;
  const heap = HEAPS[pick(seed, 101, HEAPS.length)]!;
  stamp(grid, pick(seed, 100, 2) === 0 ? heap : mirrored(heap), pick(seed, 102, 3) - 1, 1 + pick(seed, 103, 3), HEAP);
};

/** Loose bones in front of a walker's feet, low enough to leave the ankles clear. */
const HEAP_FRONTS: readonly (readonly string[])[] = [
  ['...........h..', 'h......h..hB..', 'BB....hB..B...', '.BB...B..BB...', '..BB..BB.BBBBB'],
  ['....hB........', 'h..hB......hB.', 'BB.B....hBBBBB', '.B.BB...BB.BB.', '.BB.BB........'],
  ['.........hBBb.', 'hB...hB.hBBBBb', 'BBBBBBB.BkBkBb', 'BB...BB.BBBBBb', '.........BbBb.'],
];

const paintHeapFront: TilePainter = (grid, { seed }) => {
  const rows = HEAP_FRONTS[pick(seed, 140, HEAP_FRONTS.length)]!;
  stamp(grid, rows, pick(seed, 141, 3), N - rows.length, HEAP);
};

// ---------------------------------------------------------------------------
// Walls
// ---------------------------------------------------------------------------

/** What a front can be. The bones run over several tiles; the rest is one tile each. */
export const BONE_FRONTS = ['plain', 'bones', 'niche', 'plate', 'candles', 'crack'] as const;

/** One of BONE_FRONTS. */
export type BoneFront = (typeof BONE_FRONTS)[number];

/** What a front that stands out carries, by weight. */
const FRONT_ODDS: readonly BoneFront[] = ['niche', 'niche', 'niche', 'plate', 'plate', 'candles', 'candles', 'crack'];

/** Tiles in one stretch of bones, piers included. */
const STRETCH = 4;

/** The seed of the stretch of wall a tile belongs to; stretches start at a different column in each row. */
const stretchOf = (row: number, col: number): number => seedOf(Math.floor((col + pick(row, 16, STRETCH)) / STRETCH), row);

/** Whether the stretch a tile belongs to is stacked bones. */
const inBones = (row: number, col: number): boolean => hash01(stretchOf(row, col), 17) < 0.36;

/** What this front is. */
export function boneFront(site: TileSite): BoneFront {
  if (inBones(site.row, site.col)) return 'bones';
  if (!standsOut(site, 15)) return 'plain';
  return FRONT_ODDS[pick(site.seed, 13, FRONT_ODDS.length)]!;
}

/** Dressed blocks in two courses. */
const BLOCKS: Courses = { rows: [5, 4], length: 11, play: 3, salt: 111 };

/** The front of a wall in dressed blocks: each lit along its upper edge, dark at the foot. */
function paintBlocks(grid: PixelGrid, site: TileSite): void {
  pixelRect(grid, 0, FRONT_TOP, N, 1, STONE.deep);
  for (let y = FRONT_TOP + 1; y < N; y++)
    for (let x = 0; x < N; x++) {
      const b = coursed(BLOCKS, site.col * N + x, site.row * 9 + y - FRONT_TOP - 1);
      const v = pick(b.stone, 3, 4);
      const body = v === 0 ? STONE.dark : v === 3 ? STONE.light : STONE.mid;
      const c = b.joint ? STONE.joint : b.v === 1 ? (v === 3 ? STONE.hi : STONE.light) : b.u === b.w - 1 ? STONE.dark : body;
      setPixel(grid, x, y, y === N - 1 ? shade(c, 0.7) : c);
    }
}

// Two tones and the dark between them: a tile holds thirteen of these, and every tone is a fill.
const SKULL: readonly string[] = ['.BBBB.', 'hBBBBb', 'BkBkBb', 'BBBBBb', '.b.b..'];
const KNOB: readonly string[] = ['Bb', 'bb'];

/** Older bone, for one skull or knob in three. */
const OLD_BONE: Palette = { ...RELIC, h: BONE.mid, B: BONE.mid, b: BONE.dark };

/** How a stretch is stacked: the rows of knobs and of skulls, down from the lip, and how far apart the skulls sit. */
interface Stack {
  readonly knobs: readonly number[];
  readonly skulls: number;
  readonly every: number;
}

/** The three ways a stretch is stacked. */
const STACKS: readonly Stack[] = [
  { knobs: [6, 9], skulls: 1, every: 6 },
  { knobs: [1], skulls: 4, every: 6 },
  { knobs: [1, 4, 7], skulls: 3, every: 13 },
];

/** Stamps one shape along a row of the stack, each picking new or old bone by its own seed. */
function boneRow(grid: PixelGrid, site: TileSite, rows: readonly string[], y: number, every: number): void {
  const from = site.col * N;
  for (let i = Math.floor(from / every); i * every < from + N; i++)
    stamp(grid, rows, i * every - from + (y % 2), FRONT_TOP + y, pick(seedOf(i, site.row * 16 + y), 19, 3) === 0 ? OLD_BONE : RELIC);
}

/** Skulls and the ends of thigh bones, stacked in a recess between two piers. */
function paintBones(grid: PixelGrid, site: TileSite): void {
  pixelRect(grid, 0, FRONT_TOP, N, N - FRONT_TOP, BONE.hole);
  const stack = STACKS[pick(stretchOf(site.row, site.col), 20, STACKS.length)]!;
  for (const y of stack.knobs) boneRow(grid, site, KNOB, y, 3);
  boneRow(grid, site, SKULL, stack.skulls, stack.every);
  for (const [dc, x] of [[-1, 0], [1, N - 3]] as const) if (endsBones(site, dc)) pier(grid, x);
}

/** Whether the stretch of bones stops on one side of this tile. */
const endsBones = (site: TileSite, dc: -1 | 1): boolean =>
  stretchOf(site.row, site.col + dc) !== stretchOf(site.row, site.col) || !isWall(site.at(0, dc)) || isWall(site.at(1, dc));

/** A dressed pier closing a stretch of bones. */
function pier(grid: PixelGrid, x: number): void {
  pixelRect(grid, x, FRONT_TOP + 1, 3, N - FRONT_TOP - 1, STONE.mid);
  pixelRect(grid, x, FRONT_TOP + 1, 1, N - FRONT_TOP - 1, STONE.hi);
  pixelRect(grid, x + 2, FRONT_TOP + 1, 1, N - FRONT_TOP - 1, STONE.dark);
  pixelRect(grid, x, FRONT_TOP + 5, 3, 1, STONE.joint);
}

/** What a dressed front carries, from the row under the lip down. */
const FRONT_STAMPS: Record<'niche' | 'plate' | 'candles' | 'crack', readonly string[]> = {
  niche: ['..eeeeee..', '.ekkkkkks.', 'ekkhBBkkks', 'ekhBBBBkks', 'ekBkBkBdks', 'ekBBkBbdks', 'ekkbdbdkks', 'eeeeeeeees', '.ssssssss.'],
  plate: ['jjjjjjjjjj', 'jeeeeeeetj', 'jettjjttsj', 'jejjjjjjsj', 'jettjjttsj', 'jettjjttsj', 'jttttttssj', 'jjjjjjjjjj'],
  candles: ['...........', '.f......f..', '.L...f..L..', '.LW..L..LW.', '.LW..LW.LW.', 'eeeeeeeeeee', 'sWssssWssss', '.w....w....'],
  crack: ['..j.......', '..jj......', '...jj.....', '....jjj...', '..jjj.jj..', '......kkj.', '.....jkkk.', '......kkkj'],
};

const FRONT_BITS: Palette = {
  ...RELIC, k: BONE.hole, e: STONE.hi, s: STONE.dark, j: STONE.joint, t: STONE.light, f: '#d08a3a',
};

/** The front of a wall. */
function paintFront(grid: PixelGrid, site: TileSite): void {
  const what = boneFront(site);
  if (what === 'bones') paintBones(grid, site); else paintBlocks(grid, site);
  if (what !== 'plain' && what !== 'bones') stamp(grid, FRONT_STAMPS[what], 2 + pick(site.seed, 14, 3), FRONT_TOP + 1, FRONT_BITS);
}

/** Slabs of a wall's top, cut across its run. */
const CAPSTONES: Courses = { rows: [N], length: 13, play: 4, salt: 131 };

/** The slabs of the rim, two tiles thick, where a wall has no run to follow. */
const RIM_SLABS: Courses = { rows: [12, 15, 13], length: 17, play: 6, salt: 141 };

/** The slab at each cell of a wall's top. `u` counts along the run and `v` across it. */
function capstones(site: TileSite): Field<Coursed> {
  const ox = site.col * N, oy = site.row * N;
  switch (runOf(site.at)) {
    case 'across': return (x, y) => joined(coursed(CAPSTONES, ox + x, oy + 1), y);
    case 'down': return (x, y) => joined(coursed(CAPSTONES, oy + y, ox + 1), x);
    case 'solid': return (x, y) => coursed(RIM_SLABS, ox + x, oy + y);
    case 'corner': return (x, y) => ({ stone: site.seed, joint: x === 0 || y === 0, u: Math.min(x, y), v: 0, w: N, h: N });
  }
}

/** A capstone cut only across its run: `v` is where the cell lies across the wall. */
const joined = (s: Coursed, v: number): Coursed => ({ ...s, joint: s.u === 0, v });

/** Whether a crack runs through this cell: one capstone in four has one, leaning either way. */
function cracked(s: Coursed): boolean {
  if (s.h !== N || s.v === 0 || hash01(s.stone, 35) > 0.24) return false;
  const lean = pick(s.stone, 38, 2) === 0 ? s.v : N - s.v;
  return s.u === 3 + Math.floor((lean + pick(seedOf(s.stone, s.v >> 1), 36, 3)) / 3);
}

/** The colour of one cell of a wall's top: slabs as wide as the wall, lit where they start, some cracked. */
function capstoneTone(site: TileSite, s: Coursed, x: number, y: number): string {
  if (s.joint || cracked(s)) return SLAB.joint;
  const speck = hash01(seedOf(site.col * N + x, site.row * N + y), 37);
  if (speck < 0.05) return SLAB.dark;
  if (s.u === 1 || speck > 0.95) return SLAB.dust;
  return [SLAB.dark, SLAB.mid, SLAB.mid, SLAB.light][pick(s.stone, 33, 4)]!;
}

/** What was left standing on a wall: candles burnt down, a skull. Only where the top is a whole tile. */
const KEEPSAKES: readonly (readonly string[])[] = [
  ['..k....', '..L..k.', 'k.LW.L.', 'LWLW.LW', 'LWLWWLW', 'wWWWWww', '.jjjjjj'],
  ['.hBBb..', 'hBBBBd.', 'BkBkBdj', '.BBbbjj', '.bdbjj.'],
];

/** The top of a wall: slabs, their rim, and what was left up there. */
function paintTop(grid: PixelGrid, site: TileSite): void {
  const slab = capstones(site);
  eachCap(site, (x, y) => setPixel(grid, x, y, capstoneTone(site, slab(x, y), x, y)));
  capRim(grid, site, SLAB_RIM);
  if (runOf(site.at) === 'down' && !showsFront(site.at) && pick(site.seed, 38, 9) === 0)
    stamp(grid, KEEPSAKES[pick(site.seed, 39, 2)]!, 3 + pick(site.seed, 43, 4), 3 + pick(site.seed, 46, 6), { ...RELIC, j: SLAB.joint });
  fadeRim(grid, site);
}

const paintWall: TilePainter = (grid, site) => {
  if (showsFront(site.at)) paintFront(grid, site);
  paintTop(grid, site);
};

// ---------------------------------------------------------------------------
// Kinds the generator leaves out of the maze
// ---------------------------------------------------------------------------

/** A broken column used as a candle stand; the live pass flickers over its flames. */
const paintCandleStand: TilePainter = (grid, site) => {
  paintSlabs(grid, site);
  footShade(grid, 8, 14, 6, 2);
  stamp(grid, [
    '...f.....f..', '...L..f..L..', '.f.LW.L..LW.', '.L.LW.LW.LW.', '.LWLWWLWWLW.', '.ehhhhhhhhs.', '.jjjjjjjjjj.',
    '..etttttss..', '..etjttjss..', '..etjttjss..', '..etjttjss..', '.eetttttsss.',
  ], 2, 3, FRONT_BITS);
};

const POOL: PoolTones = {
  body: '#1b1a14', ground: FLOOR.joint, mud: SLAB.dark, wet: STONE.joint, stone: SLAB.hi, growth: SLAB.light,
};

/** A block of paving two tiles a side, for the large objects to stand on. */
function bigFloor(g: PixelGrid): void {
  pixelRect(g, 0, 0, N * 2, N * 2, FLOOR.stones[1]);
  pixelRect(g, 0, 11, N * 2, 1, FLOOR.joint);
  pixelRect(g, 0, 24, N * 2, 1, FLOOR.joint);
}

/** A table tomb with a carved figure on its lid. */
const wholeTomb = wholeBig((g) => {
  bigFloor(g);
  pixelRect(g, 2, 27, 30, 4, FLOOR.joint);
  pixelRect(g, 2, 5, 28, 15, SLAB.mid);
  pixelRect(g, 2, 5, 28, 1, SLAB.hi);
  pixelRect(g, 2, 5, 1, 15, SLAB.hi);
  pixelRect(g, 4, 7, 24, 11, SLAB.dark);
  pixelEllipse(g, 8.5, 12.5, 3, 3, SLAB.hi);
  pixelEllipse(g, 9, 13, 2.4, 2.4, SLAB.dust);
  pixelRect(g, 12, 10, 13, 5, SLAB.light);
  pixelRect(g, 12, 10, 13, 1, SLAB.hi);
  pixelRect(g, 12, 15, 13, 1, SLAB.joint);
  for (const x of [16, 20]) pixelRect(g, x, 11, 1, 4, SLAB.dark);
  pixelRect(g, 25, 9, 2, 7, SLAB.dust);
  pixelRect(g, 2, 19, 28, 1, SLAB_RIM.lip);
  pixelRect(g, 3, 20, 26, 1, STONE.deep);
  pixelRect(g, 3, 21, 26, 8, STONE.mid);
  pixelRect(g, 3, 21, 1, 8, STONE.hi);
  for (const x of [6, 13, 20]) { pixelRect(g, x, 22, 6, 6, STONE.joint); pixelRect(g, x + 1, 23, 4, 4, STONE.dark); }
  pixelRect(g, 28, 21, 1, 8, STONE.dark);
});

/** A hooded mourner on a plinth, head bowed. */
const wholeMourner = wholeBig((g) => {
  bigFloor(g);
  pixelEllipse(g, 17, 28, 13, 3, FLOOR.joint);
  pixelRect(g, 6, 22, 20, 7, STONE.mid);
  pixelRect(g, 6, 22, 20, 2, SLAB.hi);
  pixelRect(g, 24, 24, 2, 5, STONE.dark);
  for (let y = 9; y < 23; y++) {
    const half = 5 + Math.floor((y - 9) / 4);
    pixelRect(g, 16 - half, y, half * 2, 1, SLAB.mid);
    pixelRect(g, 16 - half, y, 2, 1, SLAB.hi);
    pixelRect(g, 14 + half, y, 2, 1, STONE.dark);
  }
  for (const x of [13, 16, 19]) pixelRect(g, x, 14, 1, 8, SLAB.dark);
  pixelEllipse(g, 15.5, 6.5, 5, 5.5, SLAB.light);
  pixelEllipse(g, 14.5, 5.5, 3.5, 3.5, SLAB.hi);
  pixelEllipse(g, 16, 8, 2.8, 3, BONE.hole);
  pixelRect(g, 13, 13, 6, 2, SLAB.hi);
});

/** Slabs under a layer of soot. Nothing burns in the maze; the table is total. */
const paintSoot: TilePainter = (grid, site) => {
  paintSlabs(grid, site);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) dim(grid, x, y, 0.62);
  for (let i = 0; i < 4; i++) pixelRect(grid, pick(site.seed, 180 + i, 13), pick(site.seed, 184 + i, 15), 3, 1, '#292620');
};

/** Grave lilies coming up through the soot. */
const paintLily: TilePainter = (grid, site) => {
  paintSoot(grid, site);
  stamp(grid, ['.hB....', 'hBB..h.', '.g..hB.', '.g...g.', '.gg.gg.', '..ggg..'], 5, 8, { ...RELIC, g: '#4f5a36' });
};

// ---------------------------------------------------------------------------

const TILES: TilePainters = {
  [TILE.EMPTY]: thrifty(paintFloor),
  [TILE.ROCK]: thrifty(paintWall),
  [TILE.WATER]: (grid, { seed, at }) => paintPool(grid, seed, at, POOL),
  [TILE.TREE]: thrifty(paintCandleStand),
  [TILE.ASH]: thrifty(paintSoot),
  [TILE.HUT]: thrifty((grid, { at }) => paintBigQuarter(grid, wholeTomb(), at, TILE.HUT)),
  [TILE.SAPLING]: thrifty(paintLily),
  [TILE.PATH]: thrifty(paintWay),
  [TILE.MEADOW]: thrifty(paintSunken),
  [TILE.FLOWERS]: thrifty(paintRelics),
  [TILE.TALL_GRASS]: thrifty(paintHeap),
  [TILE.OAK]: thrifty((grid, { at }) => paintBigQuarter(grid, wholeMourner(), at)),
};

const LIVE: AnimatedPalette = {
  waterBase: [POOL.body, '#232119'],
  waterRipple: ['#383325', '#141310'],
  treeFlicker: (a) => `rgba(236,170,80,${a.toFixed(2)})`,
};

/** The ossuary, complete. */
export const MAZE_LOOK_B: TileTheme = { tiles: TILES, tops: { [TILE.TALL_GRASS]: paintHeapFront }, live: LIVE };
