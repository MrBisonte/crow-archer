/**
 * Cavern look A, the living cave: damp blue limestone worn into ledges, moss and
 * ferns where water reaches, glowing teal fungus, and a trickle running through.
 *
 * Complete by itself: it shares shapes with cavern-parts.ts and nothing with
 * the other look, so either look can be dropped by deleting its file.
 *
 * Solid things stand up: a lit rim, strong tones and a shadow at the foot. What
 * is walked on stays within a few steps of the floor's own tone.
 */

import { isGrass, TILE } from '../sim/tilemap';
import { pixelEllipse, pixelRect, setPixel, type PixelGrid } from './pixel-grid';
import { hash01, pick, wholeBig, type TilePainter, type TilePainters, type TileSite, type TileTheme } from './tile-kit';
import {
  bigSeed, CAST_SHADE, CLUMP_LAYOUTS, curve, distanceTo, eachCell, groundTones, keptPerTile, layMass, layQuarter, layRockShadow, massOf, N, openingsOf, originOf, outlineOf, pathExits, plateAt,
  remembered, smoothNoise, stamp, standsAlone, thrifty, type Inks, type MassPaint, type Outline, type Sprite,
} from './cavern-parts';

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

const FLOOR = {
  joint: '#121c26', dark: '#17222d', base: '#1b2833', light: '#213241', fleck: '#2d4354',
  pebble: '#34495a', pebbleHi: '#4a6375', damp: '#14232c',
} as const;

/** The top of a rock mass, darkest first. */
const TOP = ['#121c28', '#22313f', '#2e4252', '#3a5264', '#4f6c7e', '#83a2b0'] as const;

/** Its front face, darkest first. */
const FRONT = ['#101a24', '#1c2b38', '#2a3e4e', '#3b5466', '#547286', '#7b9aaa'] as const;

const MOSS = { deep: '#17323a', body: '#1c3d42', lit: '#25504f', tip: '#31695f', glow: '#4fa58a' } as const;

const POOL = { body: '#0f3f4c', wet: '#0a2832', crust: '#6f8f97', crustLow: '#42606c', wall: '#0c1f29' } as const;

const RILL = { deep: '#1d4a58', body: '#286070', glint: '#6fb0b8', bed: '#13222b', stone: '#3a5060', stoneHi: '#5b7788' } as const;

/** Fungus inks: outline, cap tones, spots, gills, stalk tones. */
const caps = (k: string, d: string, m: string, l: string, h: string, w: string, g: string): Inks => ({
  k, d, m, l, h, w, g, S: '#4d6469', s: '#8ba39c', t: '#c4d6c6', b: '#0d2228',
});
const TEAL = caps('#0b2a30', '#14574f', '#1f8271', '#35b094', '#7fe6c0', '#d2ffe6', '#0f403f');
const BLUE = caps('#141f3e', '#28406f', '#3a5f98', '#5a88c2', '#9cc4ec', '#e2f3ff', '#1c2d54');
const PALE = caps('#1c3038', '#54757a', '#83a5a2', '#b2cec2', '#e2f4e4', '#ffffff', '#35525a');

// ---------------------------------------------------------------------------
// Floor
// ---------------------------------------------------------------------------

/**
 * The worn limestone floor at one map pixel: broad stains, and the joints of
 * slabs larger than a tile, broken off wherever the stone is worn smooth.
 */
function floorTone(mx: number, my: number): string {
  // Sampled two pixels wide, so the marks are clusters rather than grain.
  const x = mx >> 1 << 1;
  const wear = smoothNoise(x, my, 34, 1);
  if (wear > 0.42) {
    const slab = plateAt(mx, my, 27, 19, 3);
    if (slab.joint < 1.1) return FLOOR.joint;
    if (slab.joint < 2.3 && slab.dx + slab.dy < 0) return FLOOR.light;
  }
  const stain = smoothNoise(x, my, 13, 7) * 0.65 + smoothNoise(x, my, 5, 8) * 0.35;
  return stain < 0.33 ? FLOOR.dark : stain > 0.67 ? FLOOR.light : FLOOR.base;
}

const floorOf = keptPerTile(() => floorTone);

/** The floor under a tile, darker in the shadow of rock up or left of it. */
function layFloor(grid: PixelGrid, site: TileSite): void {
  const floor = floorOf(site);
  eachCell(site, (x, y) => setPixel(grid, x, y, floor[y * N + x]!));
  layRockShadow(grid, site);
  shoreline(grid, site);
}

/** Mineral crust in patches and damp stone beyond it, where a floor tile meets a pool. */
function shoreline(grid: PixelGrid, site: TileSite): void {
  const far = distanceTo(site.at, (t) => t === TILE.WATER);
  if (far(8, 8) === Infinity) return;
  eachCell(site, (x, y, mx, my) => {
    const d = far(x, y), reach = smoothNoise(mx, my, 6, 21) * 6 - 1.4;
    if (d <= reach) setPixel(grid, x, y, smoothNoise(mx, my, 3, 22) > 0.62 ? POOL.crust : d > reach - 1 ? RILL.stone : POOL.crustLow);
    else if (d <= reach + 2.5) setPixel(grid, x, y, FLOOR.damp);
  });
}

/** A pebble with its lit corner and its shadow. */
function pebble(grid: PixelGrid, x: number, y: number): void {
  pixelRect(grid, x + 1, y + 1, 2, 1, FLOOR.joint);
  pixelRect(grid, x, y, 2, 1, FLOOR.pebble);
  setPixel(grid, x, y, FLOOR.pebbleHi);
}

/** The small things on open floor: pebbles, chips, a hairline crack, a drip's ring. */
function floorMarks(grid: PixelGrid, seed: number): void {
  const x = 1 + pick(seed, 31, 12), y = 1 + pick(seed, 32, 12);
  const mark = pick(seed, 30, 9);
  if (mark === 0) { pebble(grid, x, y); pebble(grid, (x + 5) % 13, (y + 3) % 14); }
  else if (mark === 1) pebble(grid, x, y);
  else if (mark === 2) { pixelRect(grid, x, y, 2, 1, FLOOR.fleck); pixelRect(grid, (x + 6) % 14, (y + 5) % 15, 2, 1, FLOOR.fleck); }
  else if (mark === 3) stamp(grid, DRIP, { r: FLOOR.fleck, o: FLOOR.damp }, Math.min(x, 9), Math.min(y, 11));
  else if (mark === 4) pixelRect(grid, x, y, 2, 2, FLOOR.fleck);
}

/** Water dripping from the roof has worn a small dish. */
const DRIP: Sprite = [
  '..rrr..',
  '.roooo.',
  '.oooo..',
];

const paintFloor: TilePainter = (grid, site) => {
  layFloor(grid, site);
  floorMarks(grid, site.seed);
};

// ---------------------------------------------------------------------------
// Rock: one mass, however many tiles it covers
// ---------------------------------------------------------------------------

const ROCK_OUTLINE: Outline = { wander: 2, corner: 7, foot: 4, sole: 1, salt: 40 };

/** Height of the mass at a map pixel, in whole ledges, each a tile or two across. */
const ledgeAt = (mx: number, my: number): number =>
  Math.floor((smoothNoise(mx, my, 30, 50) * 0.72 + smoothNoise(mx, my, 9, 51) * 0.28) * 5);

/** The height of the mass around one tile. */
type Ledges = (mx: number, my: number) => number;

/**
 * The top of the mass at a map pixel: ledges that step down toward the viewer
 * across several tiles, each with a lit brink and a drop in shadow, and between
 * them stone split into plates that each catch the light a little differently.
 */
function topTone(mx: number, my: number, ledge: Ledges): number {
  const here = ledge(mx, my);
  if (ledge(mx, my + 1) < here) return 4;
  if (ledge(mx, my - 1) > here) return 0;
  if (ledge(mx, my - 3) > here) return 1;
  // Bending the sample point keeps the plates from looking laid by hand.
  const bend = smoothNoise(mx, my, 14, 53) * 12;
  const p = plateAt(mx + bend, my - bend * 0.7, 13, 8, 52);
  if (p.joint < 0.9) return 1;
  if (p.joint < 2.4 && p.dx + p.dy < -1) return p.id > 0.4 ? 4 : 3;
  return p.id < 0.25 ? 1 : p.id > 0.72 ? 3 : 2;
}

/** Whether moss has taken a patch of the top. */
const mossOnTop = (mx: number, my: number): boolean => smoothNoise(mx, my, 19, 60) * 0.75 + smoothNoise(mx, my, 4, 61) * 0.25 > 0.68;

/**
 * The front at a map column, `down` rows below the lip and `up` rows above the
 * foot. Broad columns of flowstone stand side by side, each lit on its left and
 * cracked across at its own height; one in three is a stalagmite with a dark
 * hollow behind it. Features are six pixels wide or more: finer ones turn to grit.
 */
function frontTone(mx: number, down: number, up: number): number {
  if (down === 0) return 5;
  if (up === 0) return 0;
  const col = plateAt(mx, 0, 7, 400, 55);
  if (col.id > 0.68) {
    const half = (down - 0.5) * 0.52;
    if (Math.abs(col.dx) > half) return down === 1 ? 2 : 1;
    return col.dx < -half * 0.35 ? 5 : col.dx < half * 0.4 ? 4 : 2;
  }
  if (col.joint < 1) return 1;
  const side = col.dx < -1.4 ? 4 : col.dx < 1.2 ? 3 : 2;
  const crack = 3 + Math.floor(col.id * 7);
  if (down === crack) return 1;
  return down === crack + 1 ? Math.min(4, side + 1) : up < 3 ? side - 1 : side;
}

/** Moss over the top's tones, from the drop under a ledge to its brink. */
const MOSSED = [TOP[0], MOSS.deep, MOSS.lit, MOSS.tip, MOSS.glow] as const;

const MASS: MassPaint = {
  rim: TOP[5],
  lee: TOP[0],
  top: keptPerTile((site) => {
    const ledge = remembered(site, ledgeAt);
    return (mx, my) => (mossOnTop(mx, my) ? MOSSED : TOP)[topTone(mx, my, ledge)]!;
  }),
  front: (mx, _my, down, up) => FRONT[frontTone(mx, down, up)]!,
};

const paintRock: TilePainter = (grid, site) => {
  layFloor(grid, site);
  if (standsAlone(site.at)) stamp(grid, STALAGMITES[pick(site.seed, 41, STALAGMITES.length)]!, STONE_INKS);
  else layMass(grid, site, massOf(site, ROCK_OUTLINE), MASS);
};

const STONE_INKS: Inks = { k: FRONT[0], d: FRONT[1], m: FRONT[3], l: FRONT[4], h: '#67879a', w: '#94b2be', g: MOSS.tip, G: MOSS.lit };

/** Rock that stands alone on the floor. */
const STALAGMITES: readonly Sprite[] = [
  [
    '......kk........',
    '.....khlk.......',
    '.....khlk.......',
    '.....whmk..k....',
    '....khlmk.khk...',
    '....khlmdkhlk...',
    '....whlmdkhmk...',
    '.k..khlmdkhmdk..',
    'khk.whlmddklmdk.',
    'khlkhhlmmdhlmdk.',
    'whmkhllmmdklmddk',
    'hlmdklmmmddlmmdk',
    'hlmdglmmddkmmddk',
    'kmmdGgmmdddmdddk',
    ',kddkkddddkkddk,',
    ',,kkk,kkkk,,kk,,',
  ],
  [
    '................',
    '....kkkkkk......',
    '..kkwwhhhlkk....',
    '.kwhhlllllmmk...',
    '.whllgGllmmmdk..',
    'kwllGgglmmmmdkk.',
    'khllmmmmmmmddkhk',
    'kkhlllmmmmddkhlk',
    'khkkkddddkkkwlmk',
    'khlmdkhlmdkkhlmd',
    'khlmdkhlmdkhllmd',
    'khlmdkhlmddhlmmd',
    'kklmdkhlmmdklmdk',
    ',kmddkkmmddkmddk',
    ',,kkk,,kddkkkkk,',
    ',,,,,,,,kk,,,,,,',
  ],
  [
    '................',
    '..........kk....',
    '.........khlk...',
    '...kk....whmk...',
    '..khlk..khlmk...',
    '..whlk..khlmdk..',
    '..khmdk.whlmdk..',
    '.khlmdk.hllmdk..',
    '.whlmdkkhlmmddk.',
    '.hllmddkhlmmddk.',
    'khlmmddkllmmddk.',
    'khlmmdkhklmmdddk',
    'klmmddhlmkmmdddk',
    'kmmmddklmdkddddk',
    ',kddddkmddkkddk,',
    ',,kkkk,kkk,,kk,,',
  ],
  [
    '................',
    '......kkkk......',
    '....kkwwhlkk....',
    '...kwhhlllmmk...',
    '..kwhllllmmmdk..',
    '..whlllkllmmdk..',
    '.kwhllkdlmmmddk.',
    '.whlllmkkmmmddk.',
    '.hlllmmmdkmmdddk',
    'khllgmmmmddkdddk',
    'khlGggmmmddddddk',
    'klmmGgmmddddkkdk',
    'kmmmmmddddkkhlkk',
    ',kdmmdddkkkklmdk',
    ',,kkddkk,,,kddk,',
    ',,,,kk,,,,,,kk,,',
  ],
];

// ---------------------------------------------------------------------------
// Still water
// ---------------------------------------------------------------------------

/**
 * A pool in its basin. The live water covers all but two pixels on each land
 * side, so the bank is those two: crust on the rim, wet stone going down. The
 * top side shows the basin's inner wall, which puts the water below the floor.
 */
const paintPool: TilePainter = (grid, site) => {
  const open = openingsOf(site.at, (t) => t === TILE.WATER);
  const [ox, oy] = originOf(site);
  pixelRect(grid, 0, 0, N, N, POOL.body);
  const rim = (i: number, m: number): string => [POOL.wet, RILL.stone, POOL.crustLow, POOL.crust][Math.floor(smoothNoise(m * 40, i, 3, 71) * 3.99)]!;
  for (let i = 0; i < N; i++) {
    if (open.w) { setPixel(grid, 0, i, rim(1, oy + i)); setPixel(grid, 1, i, POOL.wet); }
    if (open.e) { setPixel(grid, N - 1, i, rim(2, oy + i)); setPixel(grid, N - 2, i, POOL.wet); }
  }
  for (let i = 0; i < N; i++) {
    if (open.n) { setPixel(grid, i, 0, rim(3, ox + i)); setPixel(grid, i, 1, POOL.wall); }
    if (open.s) { setPixel(grid, i, N - 1, rim(4, ox + i)); setPixel(grid, i, N - 2, POOL.wet); }
  }
  roundPool(grid, site, open);
};

/** Lets the floor into a pool's outer corners, as far as the live water leaves free. */
function roundPool(grid: PixelGrid, site: TileSite, open: ReturnType<typeof openingsOf>): void {
  const [ox, oy] = originOf(site);
  for (const [v, h, y0, x0] of [[open.n, open.w, 0, 0], [open.n, open.e, 0, N - 1], [open.s, open.w, N - 1, 0], [open.s, open.e, N - 1, N - 1]] as const) {
    if (!v || !h) continue;
    const sx = x0 === 0 ? 1 : -1, sy = y0 === 0 ? 1 : -1;
    for (const [i, j] of [[0, 0], [1, 0], [0, 1]] as const)
      setPixel(grid, x0 + i * sx, y0 + j * sy, floorTone(ox + x0 + i * sx, oy + y0 + j * sy));
    setPixel(grid, x0 + sx, y0 + sy, POOL.crustLow);
  }
}

// ---------------------------------------------------------------------------
// The trickle
// ---------------------------------------------------------------------------

/** Points along the trickle through this tile, bending toward the middle. */
function rillCourse(site: TileSite): readonly (readonly [number, number])[] {
  const exits = pathExits(site, 'meander');
  const via = [4.5 + pick(site.seed, 90, 7), 4.5 + pick(site.seed, 91, 7)] as const;
  if (exits.length === 2) return curve(exits[0]!, via, exits[1]!, 24);
  if (exits.length === 0) return [via];
  return exits.flatMap((e) => curve(e, via, via, 14));
}

/**
 * A shallow trickle, narrow enough to step over: a wet bed, a ribbon of running
 * water with short glints, and stones lying in it. It keeps to the middle third
 * of its tile, which is what tells it from a pool.
 */
const paintRill: TilePainter = (grid, site) => {
  layFloor(grid, site);
  const course = rillCourse(site);
  eachCell(site, (x, y, mx, my) => {
    const d = Math.min(...course.map(([px, py]) => Math.hypot(px - x, py - y))) + smoothNoise(mx, my, 5, 92) * 3 - 1.7;
    if (d < 0.7) setPixel(grid, x, y, RILL.body);
    else if (d < 1.9) setPixel(grid, x, y, RILL.deep);
    else if (d < 4) setPixel(grid, x, y, RILL.bed);
  });
  for (let i = 0; i < 2; i++) {
    const [px, py] = course[pick(site.seed, 86 + i, course.length)]!;
    pixelRect(grid, Math.round(px), Math.round(py), 2, 1, RILL.glint);
  }
  rillStones(grid, site.seed, course);
};

/** One to three stones beside or in the water. */
function rillStones(grid: PixelGrid, seed: number, course: readonly (readonly [number, number])[]): void {
  const stones = 1 + pick(seed, 93, 3);
  for (let i = 0; i < stones; i++) {
    const [px, py] = course[pick(seed, 94 + i, course.length)]!;
    const x = Math.round(px) + pick(seed, 97 + i, 7) - 3, y = Math.round(py) + pick(seed, 100 + i, 5) - 2;
    pixelRect(grid, x + 1, y + 1, 2, 1, RILL.bed);
    pixelRect(grid, x, y, 2, 1, RILL.stone);
    setPixel(grid, x, y, RILL.stoneHi);
  }
}

// ---------------------------------------------------------------------------
// Moss, scatter and reeds
// ---------------------------------------------------------------------------

const MOSS_OUTLINE: Outline = { wander: 4, corner: 8, foot: 8, sole: 4, salt: 110 };

/** A cushion of moss over the floor, frayed where bare stone begins. */
function layMoss(grid: PixelGrid, site: TileSite): void {
  layFloor(grid, site);
  const inside = outlineOf(site, openingsOf(site.at, isGrass), MOSS_OUTLINE);
  eachCell(site, (x, y, mx, my) => {
    const fray = smoothNoise(mx, my, 4, 113);
    if (!inside(x, y) || fray < 0.14) return;
    const nap = smoothNoise(mx, my, 3, 111), swell = smoothNoise(mx, my, 9, 112);
    const c = nap < 0.3 ? MOSS.deep : nap + swell > 1.12 ? MOSS.lit : MOSS.body;
    setPixel(grid, x, y, c);
  });
  layRockShadow(grid, site);
}

const paintMoss: TilePainter = (grid, site) => {
  layMoss(grid, site);
  const buds = 1 + pick(site.seed, 115, 3);
  for (let i = 0; i < buds; i++) {
    const x = 3 + pick(site.seed, 116 + i, 10), y = 3 + pick(site.seed, 119 + i, 10);
    pixelRect(grid, x, y, 1, 2, MOSS.tip);
    pixelRect(grid, x + 1, y, 1, 1, MOSS.glow);
  }
};

/** One small thing on the floor. */
type Bit = Sprite;

const SHROOM_TALL: Bit = ['.kkk..', 'khllk.', 'hwlmdk', 'kmmmdk', '.kgtk.', '..ts..', '.,,s,.'];
const SHROOM_MID: Bit = ['.hl.', 'hlmk', 'kmdk', '.ts.', '.,,.'];
const SHROOM_BUD: Bit = ['hl', 'mk', 's,'];
const SHARD_BIG: Bit = ['...w..', '..hlk.', 'h.hlk.', 'lkhlkh', 'lkhmkl', 'kmkmkm', '.,,,,.'];
const SHARD_SMALL: Bit = ['.h..', '.lkh', 'hlkl', 'kmkm', ',,,.'];
const CHIP: Bit = ['hl', ',,'];
const SKULL: Bit = ['.tts.', 'tttss', 'tktks', '.tss,', ',,,,.'];
const BONE: Bit = ['tt....', 'tst...', ',,st..', '..,st.', '...,tt', '....t.'];
const RIB: Bit = ['.tt.', 't..s', 's,,.'];
const PICK: Bit = ['.hllk..', 'k...lk.', '....clk', '...c.k.', '..c,...', '.c,....', 'c,.....'];
const STONE: Bit = ['.hh.', 'hlmk', 'kmdk', ',,,.'];

const CRYSTAL: Inks = { w: '#d8fbf6', h: '#9adfe0', l: '#58a9b4', m: '#35707f', k: '#1b414c' };
const BONES: Inks = { t: '#8d998e', s: '#5f6d68', k: '#18242b' };
const TOOL: Inks = { h: '#8a9eaa', l: '#5f7582', k: '#33454f', c: '#5e4a38', m: '#3f5363', d: '#2a3a47' };

/** What a tile of scatter holds: one story per tile, each thing with its corner. */
const SCATTER: readonly { readonly inks: Inks; readonly bits: readonly (readonly [Bit, number, number])[] }[] = [
  { inks: TEAL, bits: [[SHROOM_TALL, 2, 1], [SHROOM_MID, 9, 5], [SHROOM_BUD, 6, 11]] },
  { inks: TEAL, bits: [[SHROOM_MID, 5, 2], [SHROOM_MID, 2, 8], [SHROOM_TALL, 8, 7]] },
  { inks: BLUE, bits: [[SHROOM_TALL, 7, 4], [SHROOM_MID, 3, 8], [SHROOM_BUD, 5, 3]] },
  { inks: PALE, bits: [[SHROOM_MID, 8, 2], [SHROOM_TALL, 3, 6], [SHROOM_BUD, 11, 9]] },
  { inks: CRYSTAL, bits: [[SHARD_BIG, 2, 3], [SHARD_SMALL, 9, 8], [CHIP, 11, 3]] },
  { inks: CRYSTAL, bits: [[SHARD_SMALL, 3, 9], [SHARD_BIG, 8, 2], [CHIP, 4, 4], [CHIP, 12, 12]] },
  { inks: BONES, bits: [[BONE, 7, 6], [SKULL, 3, 3], [RIB, 3, 10], [RIB, 9, 2]] },
  { inks: TOOL, bits: [[PICK, 3, 3], [STONE, 10, 9], [CHIP, 5, 12]] },
];

const paintScatter: TilePainter = (grid, site) => {
  layFloor(grid, site);
  const { inks, bits } = SCATTER[pick(site.seed, 130, SCATTER.length)]!;
  bits.forEach(([bit, x, y], i) => stamp(grid, bit, inks, x + pick(site.seed, 131 + i, 3) - 1, y + pick(site.seed, 136 + i, 2)));
};

const REED = { body: '#1f4c44', lit: '#2d6a5a', tip: '#459079', bulb: '#a4f0cc' } as const;

const REEDS: Inks = { b: REED.body, l: REED.lit, t: REED.tip, w: REED.bulb };

/** Clumps of reeds, upright blades from one root, which cost one rect a blade; some carry glowing bulbs. */
const CLUMPS: readonly Sprite[] = [
  ['....t....', '....l.t..', '.t..l.l..', '.l.tl.l.t', '.l.bl.lbl', 't.lbl.lbl', 'l.lblblb.', '.llblblb.', '..,,,,,..'],
  ['...w.....', '...l...t.', '.t.l...l.', '.l.l.w.l.', '.l.lbl.l.', '.llblbl..', 't.lblbl.t', '.llblblb.', '..,,,,,..'],
  ['.....t...', '..t..l...', '..l..l.t.', '..l.tl.l.', 't.l.bl.l.', 'l.lblbl..', '.llblbl.t', '.bblblbb.', '..,,,,,..'],
  ['...t...', '.t.l...', '.l.l.t.', '.l.lbl.', '.lblbl.', 't.lblb.', '.llblb.', '..,,,..'],
];

const paintReeds: TilePainter = (grid, site) => {
  layMoss(grid, site);
  const start = pick(site.seed, 150, CLUMPS.length);
  CLUMP_LAYOUTS[pick(site.seed, 149, CLUMP_LAYOUTS.length)]!.forEach(([x, y], i) =>
    stamp(grid, CLUMPS[(start + i) % CLUMPS.length]!, REEDS, x + pick(site.seed, 151 + i, 2), y));
};

/** Low blades over a walker's feet. */
const LOW_BLADES: Sprite = ['..t..', 't.l.t', 'l.l.b', 'lbl.b'];

const paintReedFront: TilePainter = (grid, site) => {
  for (let i = 0; i < 3; i++)
    stamp(grid, LOW_BLADES, REEDS, i * 5 + pick(site.seed, 240 + i, 2), N - 4 - pick(site.seed, 243 + i, 2));
};

// ---------------------------------------------------------------------------
// Fungus
// ---------------------------------------------------------------------------

/** The kinds of fungus a TREE tile can hold. */
const FUNGI: readonly { readonly art: Sprite; readonly inks: Inks }[] = [
  { // One broad parasol.
    inks: TEAL,
    art: [
      '................',
      '.....kkkkkk.....',
      '...kkhhllmmkk...',
      '..khhllwllmmmk..',
      '.khllllllmmwmdk.',
      '.klwwllmmmmmmdk.',
      'kllwwmmmwwmmmddk',
      'kmmmmmmmwwmmdddk',
      '.kddmmmmmmmdddk.',
      '..kgbgbbgbgbgk..',
      '...kkkktsSkkk...',
      '......ktsSk.....',
      '......ktsSk.....',
      '....,,ktssSk,,..',
      '...,,ktsssSSk,,.',
      '....,,kkkkkk,,..',
    ],
  },
  { // A family of three, one tall.
    inks: TEAL,
    art: [
      '.....kkkk.......',
      '...kkhllmkk.....',
      '..khhllwmmdk....',
      '..kllwllmmdk....',
      '.klllllmmwmdk...',
      '.kmmmmmmmmddk...',
      '..kgbgbgbgkkkk..',
      '...kkktsSkhhlmk.',
      '......tsSkllwmdk',
      '.kkk..tsSkmmmmdk',
      'khlmk.tsSkkgbgk.',
      'klwmdktsS..ktS..',
      'kkgbkktsSk.ktS,.',
      '.,tS.ktssSkktS,,',
      ',,tS,ktssSSktSk,',
      ',,kk,,kkkkk,kk,.',
    ],
  },
  { // Tall blue bells.
    inks: BLUE,
    art: [
      '......kk........',
      '.....khlk.......',
      '....khllmk......',
      '....khlmmk.kk...',
      '...khllmmdkhlk..',
      '...kllwlmdkhlmk.',
      '...klllmwdhllmdk',
      '..kllwmmmdkwlmdk',
      '..kmmmmmddkmmmdk',
      '..kgkgktgkgktkgk',
      '......ts...ts...',
      '..kk..ts...tS...',
      '.khmk.tsS..tS...',
      '.kwmk.ktS,,tS,,.',
      ',,ts,,ktSk,tSk,.',
      ',,kk,,,kk,,kk,,.',
    ],
  },
  { // Puffballs, pale and round.
    inks: PALE,
    art: [
      '................',
      '....kkkkkk......',
      '...khhhllmkk....',
      '..khwhllllmmk...',
      '.khwhhlllmmmdk..',
      '.khhhlllmldmdk..',
      '.khllllmmmmmdk..',
      '.kllldmmmmmddkk.',
      '.kmmlmmmdmmdkhlk',
      '..kmmmmmmddkhwlm',
      '..kkdmmddkkkhllm',
      '.khhkkkkkkkkllmd',
      'khwllmksSSkkmmdk',
      'kllmmdkSSk,,kkk,',
      '.kmddkkkk,,,,,,.',
      ',,kkk,,,,,,,,...',
    ],
  },
  { // A coral of branching fingers.
    inks: BLUE,
    art: [
      '....w......w....',
      '....h..w...h....',
      '..w.lk.h.w.lk...',
      '..h.lk.lkh.lk.w.',
      '..lklmklklklmkh.',
      'w.lmkmklmlklmkl.',
      'h.kmkmmlmmlmkkl.',
      'lkkmmkmlmkmmklmk',
      'lmkkmmmlmmmkkmdk',
      '.kmkkmmlmmdkmdk.',
      '..kmmkmlmdkmdk..',
      '...kmmmlmmmdk...',
      '....kmmlmddk....',
      '...,,kmmmdk,,...',
      '..,,,kmmddk,,,..',
      '...,,,kkkk,,,...',
    ],
  },
  { // Shelves on a dead stump.
    inks: { ...TEAL, B: '#2a2a2c', c: '#45423f', C: '#625c54', H: '#857c6e' },
    art: [
      '......kkk.......',
      '....kkHCck.kk...',
      '...khhllmkkhlk..',
      '..khllwllmmlmdk.',
      '..kmmllmmmmmddk.',
      '...kkbgbgbgbkk..',
      '....kHCCccBBkkk.',
      '.kkkkHCcccBkhlmk',
      'khhllkkCcckhlwmd',
      'kllwlmdkccBkmmdk',
      'kmmmmddkccBBkgk.',
      '.kbgbgkCccBBk...',
      '...kHCCcccBBk,,.',
      '..,kHCcccBcBBk,,',
      '.,,kCkccBkBkBk,,',
      '...,kkkkk,kk,,,.',
    ],
  },
];

const paintFungus: TilePainter = (grid, site) => {
  layFloor(grid, site);
  const kind = FUNGI[pick(site.seed, 7, FUNGI.length)]!;
  // The outline takes the floor's own tone: it parts one cap from the next, and is no extra line against the floor.
  stamp(grid, kind.art, { ...kind.inks, k: FLOOR.base });
};

// ---------------------------------------------------------------------------
// Burnt ground and what grows back
// ---------------------------------------------------------------------------

const DUST = { base: '#14191d', dark: '#0f1316', light: '#1c2427', spore: '#38514b', char: '#0a0d0f' } as const;

const ASH_OUTLINE: Outline = { wander: 4, corner: 6, foot: 6, sole: 4, salt: 190 };

/** Ground a fire crossed: soot in drifts, the floor's joints still showing, spore dust settled on it. */
function layAsh(grid: PixelGrid, site: TileSite): void {
  layFloor(grid, site);
  const inside = outlineOf(site, openingsOf(site.at, (t) => t === TILE.ASH || t === TILE.SAPLING), ASH_OUTLINE);
  eachCell(site, (x, y, mx, my) => {
    if (!inside(x, y)) return;
    const drift = smoothNoise(mx >> 1 << 1, my, 7, 170);
    const joint = plateAt(mx, my, 27, 19, 3).joint < 1.1;
    setPixel(grid, x, y, joint || drift < 0.24 ? DUST.dark : drift > 0.7 ? DUST.light : DUST.base);
  });
  for (let i = 0; i < 3; i++) setPixel(grid, 4 + pick(site.seed, 171 + i, 8), 4 + pick(site.seed, 174 + i, 8), DUST.spore);
}

/** What the fire left of a cluster: collapsed stalks. */
const BURNT: readonly Sprite[] = [
  ['..k....', '..ks.k.', 'k.ks.ks', 'ks,s,ks', ',,,,,,.'],
  ['.kkk...', 'k,,sk..', '.ks,,ks', ',,,,,,.'],
];

const paintAsh: TilePainter = (grid, site) => {
  layAsh(grid, site);
  if (pick(site.seed, 178, 3) === 0)
    stamp(grid, BURNT[pick(site.seed, 179, 2)]!, { k: DUST.char, s: '#2a3331' }, 2 + pick(site.seed, 180, 7), 4 + pick(site.seed, 181, 6));
};

/** Buds on burnt ground: knee high, so they read as something still walked over. */
const BUDS: readonly Sprite[] = [
  ['...hl.....', '..hllm....', '..kmmk.hl.', '.hl.ts.kmk', 'klmkts..t.', '.t..ts,.t.', ',,,,,,,,,.'],
  ['......hl..', '.hl..hllm.', 'hllm.klmmk', 'kmmk..ts..', '.ts,..ts,.', '.,,,,,,,,.'],
  ['....hl....', '.hl.kmk.hl', 'klmk.t.hlm', '.ts..t.kmk', '.ts,.t,.t.', ',,,,,,,,,.'],
];

const paintBuds: TilePainter = (grid, site) => {
  layAsh(grid, site);
  stamp(grid, BUDS[pick(site.seed, 185, BUDS.length)]!, TEAL, 2 + pick(site.seed, 186, 3), 5 + pick(site.seed, 187, 4));
};

// ---------------------------------------------------------------------------
// The 2x2 objects
// ---------------------------------------------------------------------------

/** One row span of a dome: half-width at a row of a cap `h` rows tall. */
const domeHalf = (row: number, h: number, half: number): number => Math.round(half * Math.sqrt(1 - ((h - row - 0.5) / h) ** 2));

/** A giant's cap, lit from the upper left, spotted, with gills showing under its brim. */
function giantCap(g: PixelGrid, cx: number, top: number, h: number, half: number, k: Inks, salt: number): void {
  pixelEllipse(g, cx, top + h, half, 4, k.k!);
  pixelEllipse(g, cx, top + h, half - 1, 3, k.g!);
  for (let x = Math.ceil(cx - half + 3); x < cx + half - 2; x += 2) pixelRect(g, x, top + h, 1, 3, k.b!);
  for (let r = 0; r < h; r++) {
    const w = domeHalf(r, h, half);
    for (let x = -w; x < w; x++) {
      const across = (x + w * 0.35) / w + (r / h) * 0.55;
      const c = x === -w || x === w - 1 || r === 0 ? k.k! : across < -0.28 ? k.h! : across < 0.28 ? k.l! : across < 0.95 ? k.m! : k.d!;
      setPixel(g, cx + x, top + r, c);
    }
  }
  for (let i = 0; i < 9; i++) {
    const r = 2 + pick(salt, 200 + i, h - 4), w = domeHalf(r, h, half) - 4;
    const x = Math.round(cx - w + hash01(salt, 210 + i) * w * 2);
    const big = pick(salt, 220 + i, 2) === 0;
    pixelRect(g, x, top + r, big ? 3 : 2, big ? 2 : 1, x > cx + half * 0.4 ? k.l! : k.w!);
  }
}

/** A giant's stalk: lit left, shaded right, flared at the foot, fibres running down it. */
function giantStalk(g: PixelGrid, cx: number, top: number, foot: number, half: number, k: Inks): void {
  for (let y = top; y <= foot; y++) {
    const w = half + (y > foot - 4 ? y - foot + 4 : 0);
    pixelRect(g, cx - w, y, w * 2, 1, k.s!);
    pixelRect(g, cx - w, y, 2, 1, k.t!);
    pixelRect(g, cx + Math.ceil(w / 3), y, w - Math.ceil(w / 3), 1, k.S!);
    setPixel(g, cx - w - 1, y, k.k!);
    setPixel(g, cx + w, y, k.k!);
    if (y % 5 < 3) setPixel(g, cx - 1, y, k.S!);
  }
  pixelRect(g, cx - half - 4, foot + 1, half * 2 + 8, 1, k.k!);
}

/** The giants: a single parasol, a twin, and a blue one, each in its own 32x32 picture. */
const GIANTS = [
  wholeBig((g) => {
    pixelEllipse(g, 17, 28, 13, 3.4, CAST_SHADE);
    giantStalk(g, 16, 14, 28, 4, TEAL);
    giantCap(g, 16, 1, 14, 15, TEAL, 3);
    stamp(g, SHROOM_MID, TEAL, 4, 25);
    stamp(g, SHROOM_BUD, TEAL, 9, 28);
    stamp(g, SHROOM_MID, TEAL, 24, 25);
  }),
  wholeBig((g) => {
    pixelEllipse(g, 17, 28, 14, 3.4, CAST_SHADE);
    giantStalk(g, 11, 12, 28, 3, TEAL);
    giantCap(g, 12, 0, 12, 12, TEAL, 8);
    giantStalk(g, 23, 20, 29, 2, TEAL);
    giantCap(g, 23, 12, 8, 8, TEAL, 5);
  }),
  wholeBig((g) => {
    pixelEllipse(g, 17, 28, 13, 3.4, CAST_SHADE);
    giantStalk(g, 15, 15, 28, 4, BLUE);
    giantCap(g, 16, 1, 15, 14, BLUE, 12);
    stamp(g, SHROOM_MID, BLUE, 23, 25);
    stamp(g, SHROOM_MID, TEAL, 5, 26);
  }),
] as const;

/** Copies the quarter of a 32x32 picture that stands on this tile over its floor. */
const paintGiant: TilePainter = (grid, site) => {
  layFloor(grid, site);
  layQuarter(grid, GIANTS[pick(bigSeed(site, TILE.OAK), 230, GIANTS.length)]!(), site.at, TILE.OAK);
};

/** A beehive hut of dry stone, moss on its crown and a low dark doorway. */
const HUT_WHOLE = wholeBig((g) => {
  pixelEllipse(g, 17, 28, 15, 3.4, CAST_SHADE);
  for (let r = 0; r < 24; r++) {
    const w = domeHalf(r, 24, 14);
    for (let x = -w; x < w; x++) {
      const stone = plateAt(x + 40, r, 6, 4, 240);
      const side = x === -w || r === 0 ? 5 : x > w - 2 ? 0 : x > w * 0.45 ? 2 : x < -w * 0.3 ? 4 : 3;
      setPixel(g, 16 + x, 5 + r, stone.joint < 0.9 ? FRONT[1] : FRONT[side]!);
      if (r < 8 && smoothNoise(x + 60, r, 5, 241) > 0.5) setPixel(g, 16 + x, 5 + r, x < 0 ? MOSS.tip : MOSS.lit);
    }
  }
  pixelEllipse(g, 14, 22, 4.5, 6, FRONT[5]);
  pixelEllipse(g, 14, 22.5, 3.5, 5.5, FRONT[0]);
  pixelRect(g, 9, 28, 10, 2, FRONT[1]);
});

const paintHut: TilePainter = (grid, site) => {
  layFloor(grid, site);
  layQuarter(grid, HUT_WHOLE(), site.at, TILE.HUT);
};

// ---------------------------------------------------------------------------
// The theme
// ---------------------------------------------------------------------------

const TILES: TilePainters = thrifty({
  [TILE.EMPTY]: paintFloor,
  [TILE.ROCK]: paintRock,
  [TILE.WATER]: paintPool,
  [TILE.TREE]: paintFungus,
  [TILE.ASH]: paintAsh,
  [TILE.HUT]: paintHut,
  [TILE.SAPLING]: paintBuds,
  [TILE.PATH]: paintRill,
  [TILE.MEADOW]: paintMoss,
  [TILE.FLOWERS]: paintScatter,
  [TILE.TALL_GRASS]: paintReeds,
  [TILE.OAK]: paintGiant,
}, groundTones(Object.values(FLOOR), Object.values(MOSS), Object.values(DUST)));

/** The living cave. */
export const CAVERN_LOOK_A: TileTheme = {
  tiles: TILES,
  tops: { [TILE.TALL_GRASS]: paintReedFront },
  live: {
    waterBase: [POOL.body, '#134a58'],
    waterRipple: ['#20687a', '#0b303c'],
    treeFlicker: (a) => `rgba(150,240,210,${a.toFixed(2)})`,
  },
};
