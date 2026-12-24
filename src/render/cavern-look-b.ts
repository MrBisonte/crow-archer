/**
 * Cavern look B, the crystal mine: violet slate the garrison is digging out,
 * veins of crystal in the rock, timber against the walls, rails across the
 * floor, sumps lined with planks and amber fungus growing on the old wood.
 *
 * Complete by itself: it shares shapes with cavern-parts.ts and nothing with
 * the other look, so either look can be dropped by deleting its file.
 *
 * Solid things stand up: a lit rim, strong tones and a shadow at the foot. What
 * is walked on stays within a few steps of the floor's own tone.
 */

import { isGrass, TILE } from '../sim/tilemap';
import { pixelEllipse, pixelRect, setPixel, type PixelGrid } from './pixel-grid';
import { line, pick, wholeBig, type TilePainter, type TilePainters, type TileSite, type TileTheme } from './tile-kit';
import {
  bigSeed, CAST_SHADE, CLUMP_LAYOUTS, distanceTo, eachCell, groundTones, keptPerTile, latticeHash, layMass, layQuarter, layRockShadow, massOf, N, openingsOf, originOf,
  outlineOf, pathExits, plateAt, remembered, smoothNoise, stamp, standsAlone, thrifty, type Inks, type Mass, type MassPaint, type Outline, type Sprite,
} from './cavern-parts';

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

const FLOOR = {
  joint: '#17131f', dark: '#1e1a29', base: '#241f30', light: '#2c263a', fleck: '#3a334c',
  chip: '#494160', chipHi: '#635a7c', damp: '#1a1a2c',
} as const;

/** The top of a rock mass, darkest first. */
const TOP = ['#15111d', '#2a243c', '#3b3450', '#4a4162', '#635a7e', '#9d92b6'] as const;

/** Its hewn front, darkest first. */
const FRONT = ['#120e19', '#271f37', '#403657', '#594d74', '#786b94', '#a294bc'] as const;

/** Crystal in the rock and out of it, darkest first. */
const CRYSTAL = ['#3a1d63', '#6a35a8', '#9a5cdc', '#c896f8', '#f0dcff'] as const;

/** Timber, darkest first. */
const WOOD = ['#21170f', '#3b2a1c', '#57402a', '#77593a', '#9a784f'] as const;

const SUMP = { body: '#1b2c5c', wet: '#111a38' } as const;

const IRON = { dark: '#3a3a4a', body: '#5c6074', lit: '#868ca2' } as const;

const SPOIL = { base: '#2b2639', dark: '#211d2d', stone: '#3d3650', stoneHi: '#544b6c' } as const;

/** Fungus inks: outline, cap tones, spots, gills, stalk tones; upper case for the timber it grows on. */
const caps = (k: string, d: string, m: string, l: string, h: string, w: string, g: string): Inks => ({
  k, d, m, l, h, w, g, S: '#6b5a50', s: '#a8937c', t: '#d8c6a6', b: '#2a1712',
  B: WOOD[0], C: WOOD[1], D: WOOD[2], E: WOOD[3], H: WOOD[4], i: IRON.dark, I: IRON.lit,
});
const AMBER = caps('#33180d', '#7d3f16', '#b0651e', '#d9922f', '#f6c765', '#fff0bc', '#4a2410');
const RUST = caps('#2c1212', '#6b2a22', '#94402c', '#bc6240', '#e29a6c', '#f8d8b4', '#3f1a18');

// ---------------------------------------------------------------------------
// Floor
// ---------------------------------------------------------------------------

/**
 * The mine floor at one map pixel: beds of slate split along the grain, long
 * across and short down, with trodden dust lying over the joints in places.
 */
function floorTone(mx: number, my: number): string {
  const x = mx >> 1 << 1;
  const dust = smoothNoise(x, my, 28, 1);
  if (dust < 0.62) {
    const bed = plateAt(mx + smoothNoise(mx, my, 20, 5) * 10, my, 31, 11, 3);
    if (bed.joint < 1) return FLOOR.joint;
    if (bed.joint < 2.2 && bed.dy < 0) return bed.id > 0.35 ? FLOOR.light : FLOOR.base;
    if (bed.id < 0.22) return FLOOR.dark;
    if (bed.id > 0.86) return FLOOR.light;
  }
  const stain = smoothNoise(x, my, 11, 7) * 0.6 + smoothNoise(x, my, 4, 8) * 0.4;
  return stain < 0.32 ? FLOOR.dark : stain > 0.68 ? FLOOR.light : FLOOR.base;
}

const floorOf = keptPerTile(() => floorTone);

/** The floor under a tile, darker in the shadow of rock up or left of it, damp beside a sump. */
function layFloor(grid: PixelGrid, site: TileSite): void {
  const far = distanceTo(site.at, (t) => t === TILE.WATER);
  const floor = floorOf(site);
  eachCell(site, (x, y, mx, my) => {
    const gap = far(x, y);
    const seep = gap < 6 && gap < 1 + smoothNoise(mx, my, 5, 21) * 5;
    setPixel(grid, x, y, seep ? FLOOR.damp : floor[y * N + x]!);
  });
  layRockShadow(grid, site);
}

/** A chip of slate with its lit corner and its shadow. */
function chip(grid: PixelGrid, x: number, y: number): void {
  pixelRect(grid, x + 1, y + 1, 2, 1, FLOOR.joint);
  pixelRect(grid, x, y, 2, 1, FLOOR.chip);
  setPixel(grid, x, y, FLOOR.chipHi);
}

/** The small things on open floor: slate chips, pick scars, a splinter of wood, a crumb of crystal. */
function floorMarks(grid: PixelGrid, seed: number): void {
  const x = 1 + pick(seed, 31, 11), y = 2 + pick(seed, 32, 11);
  const mark = pick(seed, 30, 13);
  if (mark === 0) { chip(grid, x, y); chip(grid, (x + 6) % 13, (y + 4) % 14); }
  else if (mark === 1) chip(grid, x, y);
  else if (mark === 2) stamp(grid, SCAR, { a: FLOOR.fleck, o: FLOOR.joint }, x, y);
  else if (mark === 3) pixelRect(grid, x, y, 3, 1, WOOD[1]);
  else if (mark === 4) { pixelRect(grid, x, y, 2, 1, FLOOR.fleck); pixelRect(grid, (x + 7) % 14, (y + 5) % 15, 2, 2, FLOOR.fleck); }
  else if (mark === 5) { pixelRect(grid, x, y, 2, 1, CRYSTAL[1]); setPixel(grid, x, y, CRYSTAL[2]); }
}

/** Two strokes of a pick that missed. */
const SCAR: Sprite = ['..a..', '.ao.a', '.o.ao', '...o.'];

const paintFloor: TilePainter = (grid, site) => {
  layFloor(grid, site);
  floorMarks(grid, site.seed);
};

// ---------------------------------------------------------------------------
// Rock: one mass, however many tiles it covers
// ---------------------------------------------------------------------------

const ROCK_OUTLINE: Outline = { wander: 2, corner: 5, foot: 2, sole: 0, salt: 40 };

/**
 * Which bed of slate shows at a map pixel. The beds dip across the map, so their
 * edges cross tiles at a slant, and they break off in steps three pixels wide.
 */
const bedAt = (mx: number, my: number): number => {
  const x = Math.floor(mx / 3) * 3;
  return Math.floor((my + x * 0.42 + smoothNoise(x, my, 40, 50) * 26 + smoothNoise(x, my, 7, 51) * 9) / 13);
};

/**
 * The crystal at a map pixel, as an index into CRYSTAL, or -1 for plain rock.
 * Crystals crowd along seams that wander through the map. Each is a facet lit on
 * its left edge, whole or absent, so a seam reads as stones and not as a stripe.
 */
function crystalAt(mx: number, my: number): number {
  // Far from any seam the exact test below cannot pass, and it costs a plate.
  if (Math.abs(smoothNoise(mx, my, 37, 62) - 0.5) > 0.3) return -1;
  const c = plateAt(mx + my * 0.4, my, 5, 8, 65);
  const y = my - c.dy, x = mx + my * 0.4 - c.dx - y * 0.4;
  const off = Math.abs(smoothNoise(x, y, 37, 62) - 0.5);
  const rich = smoothNoise(x, y, 26, 64);
  if (off > Math.min(0.045, (rich - 0.38) * 0.24) || c.id < 0.22) return -1;
  if (c.joint < 0.9) return 0;
  if (c.dy < -2.4 && c.dx < 0.4) return 4;
  return c.dx < -0.9 ? 3 : c.dx < 0.8 ? 2 : 1;
}

/** The beds showing around one tile. */
type Beds = (mx: number, my: number) => number;

/**
 * The top of the mass at a map pixel: tilted beds of slate, each with a broken
 * lit edge and a drop of shadow under it. Between the edges the slate has split
 * into flakes that each catch the light a little differently.
 */
function topTone(mx: number, my: number, beds: Beds): number {
  const bed = beds(mx, my);
  if (beds(mx, my + 1) !== bed) return 4;
  if (beds(mx, my - 1) !== bed) return 0;
  if (beds(mx, my - 2) !== bed) return 1;
  const flake = plateAt(mx + my * 0.5, my - mx * 0.25, 13, 7, 53);
  if (flake.joint < 0.8) return 1;
  if (flake.joint < 1.9 && flake.dy < 0 && flake.id > 0.5) return 3;
  return flake.id < 0.25 ? 1 : flake.id > 0.78 ? 3 : 2;
}

/**
 * The hewn front at a map column, `down` rows below the lip and `up` rows above
 * the foot: slabs of slate standing on end, split at a slant, each broken off
 * at its own height with the one behind it in shadow above.
 */
function frontTone(mx: number, down: number, up: number): number {
  if (down === 0) return 5;
  if (up === 0) return 0;
  const slab = plateAt(mx + down * 0.45, 0, 7, 400, 55);
  if (slab.joint < 0.9) return 1;
  const brink = slab.id < 0.62 ? 0 : 2 + Math.floor((slab.id - 0.62) * 9);
  if (down < brink) return slab.dx < 0 ? 3 : 2;
  if (brink > 0 && down === brink) return 1;
  if (down === brink + 1) return 4;
  const face = slab.dx < -1 ? 4 : slab.dx < 1.6 ? 3 : 2;
  return up < 3 ? face - 1 : face;
}

const MASS: MassPaint = {
  rim: TOP[5],
  lee: TOP[0],
  top: keptPerTile((site) => {
    const beds = remembered(site, bedAt);
    return (mx, my) => CRYSTAL[crystalAt(mx, my)] ?? TOP[topTone(mx, my, beds)]!;
  }),
  front: (mx, my, down, up) =>
    (up > 0 && down > 0 ? CRYSTAL[crystalAt(mx, my)] : undefined) ?? FRONT[frontTone(mx, down, up)]!,
};

/** What the miners left standing against a front, or grew out of it. Rows run down to the foot. */
const FRONT_PIECES: readonly { readonly art: Sprite; readonly inks: Inks }[] = [
  { // A propped frame.
    inks: { B: WOOD[0], C: WOOD[1], D: WOOD[2], E: WOOD[3], H: WOOD[4] },
    art: [
      'HHHHHHHHHHHHHH',
      'EDDEDDDEDDDDEC',
      'BCCBBBBBBBBCCB',
      '.HDCB....HDCB.',
      '.HDC......HDC.',
      '.EDC......EDC.',
      '.EDC......EDC.',
      '.EDC......EDC.',
      '.DCB......DCB.',
    ],
  },
  { // A single raking shore.
    inks: { B: WOOD[0], C: WOOD[1], D: WOOD[2], E: WOOD[3], H: WOOD[4] },
    art: [
      '...EHHE.......',
      '...BDCB.......',
      '...HDC........',
      '...HDC...HE...',
      '...EDC..HDB...',
      '...EDC.EDB....',
      '...EDCEDB.....',
      '...EDCDB......',
      '...DCBCB......',
    ],
  },
  { // Crystal breaking out of the foot.
    inks: { k: CRYSTAL[0], d: CRYSTAL[1], m: CRYSTAL[2], l: CRYSTAL[3], w: CRYSTAL[4] },
    art: [
      '......w.......',
      '.....klm......',
      '.....wlmk.w...',
      '..w..llmkklk..',
      '.klk.wlmkwmk..',
      '.wmdkllmdlmdk.',
      '.lmdwllmdlmdk.',
      'kkmdlmmddmmdkk',
      'dkkdkmddkkdkkd',
    ],
  },
];

/** Sets a piece against a front wide enough to hold one, on three of seven such tiles. */
function dressFront(grid: PixelGrid, site: TileSite, mass: Mass): void {
  const o = mass.open;
  if (!o.s || o.w || o.e || !o.sw || !o.se) return;
  const roll = pick(site.seed, 70, 7);
  const piece = FRONT_PIECES[roll];
  if (piece) stamp(grid, piece.art, piece.inks, 1, N - piece.art.length);
}

const paintRock: TilePainter = (grid, site) => {
  layFloor(grid, site);
  if (standsAlone(site.at)) {
    const lone = LONE[pick(site.seed, 41, LONE.length)]!;
    stamp(grid, lone.art, lone.inks);
    return;
  }
  const mass = massOf(site, ROCK_OUTLINE);
  layMass(grid, site, mass, MASS);
  dressFront(grid, site, mass);
};

const SLATE: Inks = {
  k: TOP[0], d: TOP[1], m: TOP[2], l: TOP[3], h: TOP[4], w: TOP[5],
  1: CRYSTAL[0], 2: CRYSTAL[1], 3: CRYSTAL[2], 4: CRYSTAL[3], 5: CRYSTAL[4],
};

/** Rock that stands alone on the floor: two crystals, a veined boulder, a cut pillar. */
const LONE: readonly { readonly art: Sprite; readonly inks: Inks }[] = [
  { inks: SLATE, art: [
    '.......5........',
    '......1441......',
    '......5432......',
    '.....15432..5...',
    '.....144321141..',
    '..5..14432.5321.',
    '.141.1443214321.',
    '.542114432143221',
    '15421144321432.1',
    '1443254432214321',
    '1.43214432243221',
    'k1432243221322kk',
    'kh432443221321dk',
    'khhl22322122ddk,',
    ',kmmddkmmddddk,,',
    ',,kkkk,kkkkkk,,,',
  ] },
  { inks: SLATE, art: [
    '................',
    '.....kkkkkk.....',
    '...kkwwwhhlkk...',
    '..kwwhhhlllmdk..',
    '.kwhhhlll42mddk.',
    '.kwhhlll432mmdk.',
    'kwhhlll5432mmddk',
    'khhlll45321mmddk',
    'khlll4432mmmmddk',
    'khll5432mmmmdddk',
    'kll4432mmmmddddk',
    'kml321mmmmdddddk',
    'kmmmmmmmdddddkkk',
    ',kddmmdddddkhhdk',
    ',,kkddddkkkkmddk',
    ',,,,kkkk,,,kkkk,',
  ] },
  { inks: SLATE, art: [
    '................',
    '...kkkkkkkkk....',
    '..kwwwwwwwwhk...',
    '..kwhhhhhhhhmk..',
    '..kwhhhhhhhlmk..',
    '..kwwwwwwwwhdk..',
    '..khllllmllmdk..',
    '..khlllkmmmmdk..',
    '..kkkkkkkkkkdk..',
    '..khllmllllmdk..',
    '..khlmmllkmmdk..',
    '..khlmmllmkmdkk.',
    '..kkkkkkkkkkkhdk',
    '.khlllmmkmmddkkk',
    '.kmmmmddkdddddk,',
    ',,kkkkkkkkkkkk,,',
  ] },
  { inks: SLATE, art: [
    '................',
    '........5.......',
    '...5...144......',
    '..144..543211...',
    '..543215432241..',
    '.1543214432432..',
    '.14432443214321.',
    '15443243211432k.',
    '144322432214321k',
    'k432443221332kkk',
    'khh42432214321dk',
    'whhll3221432ldk.',
    'khllllm2132mmddk',
    'kmlmmmmmmmmmdddk',
    ',kddddkkddddddk,',
    ',,kkkk,,kkkkkk,,',
  ] },
];

// ---------------------------------------------------------------------------
// The sump
// ---------------------------------------------------------------------------

/**
 * Water standing in a dug pit lined with planks. The live water covers all but
 * two pixels on each land side, so the lining is those two: the plank's worn top
 * and its wet inner face, pegged at intervals and butted at the corners.
 */
const paintSump: TilePainter = (grid, site) => {
  const open = openingsOf(site.at, (t) => t === TILE.WATER);
  const [ox, oy] = originOf(site);
  pixelRect(grid, 0, 0, N, N, SUMP.body);
  /** The plank's top at a point along a side: boards about eleven pixels long. */
  const plank = (m: number, side: number): string => {
    const board = Math.floor((m + side * 5) / 11);
    if ((m + side * 5) % 11 === 0) return WOOD[0];
    return latticeHash(board, side, 70) > 0.5 ? WOOD[4] : WOOD[3];
  };
  for (let i = 0; i < N; i++) {
    if (open.w) { setPixel(grid, 0, i, plank(oy + i, 1)); setPixel(grid, 1, i, WOOD[1]); }
    if (open.e) { setPixel(grid, N - 1, i, plank(oy + i, 2)); setPixel(grid, N - 2, i, SUMP.wet); }
  }
  for (let i = 0; i < N; i++) {
    if (open.n) { setPixel(grid, i, 0, plank(ox + i, 3)); setPixel(grid, i, 1, WOOD[1]); }
    if (open.s) { setPixel(grid, i, N - 1, plank(ox + i, 4)); setPixel(grid, i, N - 2, SUMP.wet); }
  }
  for (const [v, h, x, y] of [[open.n, open.w, 0, 0], [open.n, open.e, N - 2, 0], [open.s, open.w, 0, N - 2], [open.s, open.e, N - 2, N - 2]] as const) {
    if (!v || !h) continue;
    pixelRect(grid, x, y, 2, 2, WOOD[2]);
    setPixel(grid, x, y, WOOD[4]);
  }
};

// ---------------------------------------------------------------------------
// Rails
// ---------------------------------------------------------------------------

/** How far each rail runs from the middle of the track, and how far the sleepers reach, in pixels. */
const GAUGE = 3.5;
const SLEEPER = 5.6;

/** Where a cell lies against the track: how far from its middle line, and how far along it. */
interface TrackPoint { off: number; along: number }

type Track = (x: number, y: number) => TrackPoint;

/** The track through a tile from its two exits: straight across, or a quarter circle about the corner between them. */
function trackThrough(a: readonly [number, number], b: readonly [number, number]): Track {
  if (a[0] === b[0]) return (x, y) => ({ off: Math.abs(x - 7.5), along: y });
  if (a[1] === b[1]) return (x, y) => ({ off: Math.abs(y - 7.5), along: x });
  const cx = a[0] === 7.5 ? b[0] : a[0], cy = a[1] === 7.5 ? b[1] : a[1];
  return (x, y) => ({
    off: Math.abs(Math.hypot(x - cx, y - cy) - 8),
    along: (Math.atan2(Math.abs(y - cy), Math.abs(x - cx)) * 24) / Math.PI,
  });
}

/** One track: crushed stone, sleepers every fourth pixel, and two worn rails. */
function layTrack(grid: PixelGrid, site: TileSite, track: Track): void {
  eachCell(site, (x, y, mx, my) => {
    const { off, along } = track(x, y);
    const fray = smoothNoise(mx, my, 3, 91) * 2.4;
    if (off > SLEEPER + fray) return;
    const step = ((Math.floor(along + 0.5) % 4) + 4) % 4;
    if (Math.abs(off - GAUGE) <= 0.5) setPixel(grid, x, y, step === 1 ? IRON.lit : IRON.body);
    else if (off <= SLEEPER && step < 2) setPixel(grid, x, y, step === 0 ? WOOD[2] : WOOD[1]);
    else setPixel(grid, x, y, smoothNoise(mx, my, 2, 92) > 0.66 ? SPOIL.stone : SPOIL.dark);
  });
}

/** Where three tracks meet, or one ends short: a plank deck, with rails let into it. */
const DECK: Sprite = [
  '.kEEEEEEEEEEEk..',
  'kEDDDDDDDDDDDCk.',
  'kDDrDDDDDDDrDCk.',
  'kCCrCCCCCCCrCCk.',
  'kEErEEDDEEErEDk.',
  'kDDrDDDDDDDrDCk.',
  'kDDrDDDDDDDrDCk.',
  'kCCrCCCCCCCrCCk.',
  'kEErEEEEDDErEDk.',
  'kDDrDDDDDDDrDCk.',
  'kCCrCCCCCCCrCCk.',
  'kDDrDDEEEEDrDDk.',
  'kDDDDDDDDDDDDCk.',
  '.kCCCCCCCCCCCk..',
];

const paintRails: TilePainter = (grid, site) => {
  layFloor(grid, site);
  const exits = pathExits(site, 'straight');
  const [a, b] = exits;
  if (exits.length === 2 && a && b) { layTrack(grid, site, trackThrough(a, b)); return; }
  for (const e of exits) {
    const track = trackThrough(e, e[0] === 7.5 ? [7.5, 15 - e[1]] : [15 - e[0], 7.5]);
    layTrack(grid, site, (x, y) => (Math.hypot(x - e[0], y - e[1]) < 9 ? track(x, y) : { off: Infinity, along: 0 }));
  }
  stamp(grid, DECK, { k: WOOD[0], C: WOOD[1], D: WOOD[2], E: WOOD[3], r: IRON.body }, 0, 1);
};

// ---------------------------------------------------------------------------
// Spoil, dropped things and bristle fungus
// ---------------------------------------------------------------------------

const SPOIL_OUTLINE: Outline = { wander: 4, corner: 8, foot: 8, sole: 4, salt: 110 };

/** Crushed stone tipped on the floor, thinning out at its edge. */
function laySpoil(grid: PixelGrid, site: TileSite): void {
  layFloor(grid, site);
  const inside = outlineOf(site, openingsOf(site.at, isGrass), SPOIL_OUTLINE);
  eachCell(site, (x, y, mx, my) => {
    const lump = plateAt(mx, my, 5, 4, 111);
    if (!inside(x, y) || lump.id < 0.16) return;
    const c = lump.joint < 0.8 ? SPOIL.dark : lump.id < 0.62 ? SPOIL.base : lump.dx + lump.dy < -0.6 ? SPOIL.stoneHi : SPOIL.stone;
    setPixel(grid, x, y, c);
  });
  layRockShadow(grid, site);
}

const paintSpoil: TilePainter = (grid, site) => {
  laySpoil(grid, site);
  if (pick(site.seed, 115, 3) > 0) return;
  const x = 3 + pick(site.seed, 116, 9), y = 3 + pick(site.seed, 117, 9);
  pixelRect(grid, x, y, 2, 2, CRYSTAL[1]);
  setPixel(grid, x, y, CRYSTAL[3]);
};

/** One small thing on the floor. */
type Bit = Sprite;

const SHARD_BIG: Bit = ['...5..', '..143.', '5.1431', '431432', '431432', '.21321', '.,,,,.'];
const SHARD_SMALL: Bit = ['.5..', '.435', '5432', '1321', ',,,.'];
const SPLINTER: Bit = ['.4', '43', ',,'];
const SHROOM: Bit = ['.kkk..', 'khllk.', 'hwlmdk', 'kmmmdk', '.kgtk.', '..ts..', '.,,s,.'];
const SHROOM_MID: Bit = ['.hl.', 'hlmk', 'kmdk', '.ts.', '.,,.'];
const PICK: Bit = ['.Iiik..', 'I...iI.', '....DiI', '...D..i', '..D,...', '.D,....', 'D,.....'];
const ORE: Bit = ['...hh...', '..hl4m..', '.hl43mk.', 'hlmhl4mk', 'kmm43mdk', '.,,,,,,.'];
const ROPE: Bit = ['.ttts..', 'tSSSSs.', 't,tt,s.', 'tSSSSs.', '.ssss.t', '.,,,ts,'];
const WEDGE: Bit = ['HHE.', 'CDDB', '.,,,'];
const PLANKS: Bit = ['EHHHEEEEED', 'CDDDCCDDCB', '.,,,,,,,,,', '..HHEEEED.', '..CDDCCCB.', '...,,,,,,.'];

const GEM: Inks = { 1: CRYSTAL[0], 2: CRYSTAL[1], 3: CRYSTAL[2], 4: CRYSTAL[3], 5: CRYSTAL[4] };

/** What a tile of scatter holds: one story per tile, each thing with its corner. */
const SCATTER: readonly { readonly inks: Inks; readonly bits: readonly (readonly [Bit, number, number])[] }[] = [
  { inks: GEM, bits: [[SHARD_BIG, 2, 2], [SHARD_SMALL, 9, 8], [SPLINTER, 11, 3]] },
  { inks: GEM, bits: [[SHARD_SMALL, 3, 9], [SHARD_BIG, 8, 3], [SPLINTER, 4, 3]] },
  { inks: AMBER, bits: [[SHROOM, 2, 1], [SHROOM_MID, 9, 6], [SHROOM_MID, 4, 9]] },
  { inks: RUST, bits: [[SHROOM, 8, 5], [SHROOM_MID, 3, 8], [SHROOM_MID, 5, 2]] },
  { inks: { ...AMBER, ...GEM }, bits: [[PICK, 2, 3], [SHARD_SMALL, 10, 9]] },
  { inks: { ...SLATE, ...GEM }, bits: [[ORE, 4, 5], [SPLINTER, 12, 4], [SPLINTER, 3, 12]] },
  { inks: { ...AMBER, t: '#9a8566', s: '#6e5c46', S: '#3a3030' }, bits: [[ROPE, 5, 6], [WEDGE, 3, 3]] },
  { inks: AMBER, bits: [[PLANKS, 3, 5]] },
];

const paintScatter: TilePainter = (grid, site) => {
  layFloor(grid, site);
  const { inks, bits } = SCATTER[pick(site.seed, 130, SCATTER.length)]!;
  bits.forEach(([bit, x, y], i) => stamp(grid, bit, inks, x + pick(site.seed, 131 + i, 3) - 1, y + pick(site.seed, 136 + i, 2)));
};

const BRISTLE: Inks = { b: '#3e2e2a', l: '#584133', t: '#755839', w: '#bd883c' };

/** Clumps of bristle fungus: wiry stalks from one root, one rect a stalk, amber heads on the ripe ones. */
const CLUMPS: readonly Sprite[] = [
  ['....t....', '....l.t..', '.t..l.l..', '.l.tl.l.w', '.l.bl.lbl', 'w.lbl.lbl', 'l.lblblb.', '.llblblb.', '..,,,,,..'],
  ['...w.....', '...l...t.', '.t.l...l.', '.l.l.w.l.', '.l.lbl.l.', '.llblbl..', 'w.lblbl.t', '.llblblb.', '..,,,,,..'],
  ['.....w...', '..t..l...', '..l..l.t.', '..l.tl.l.', 't.l.bl.l.', 'l.lblbl..', '.llblbl.w', '.bblblbb.', '..,,,,,..'],
  ['...w...', '.t.l...', '.l.l.t.', '.l.lbl.', '.lblbl.', 't.lblb.', '.llblb.', '..,,,..'],
];

const paintBristle: TilePainter = (grid, site) => {
  laySpoil(grid, site);
  const start = pick(site.seed, 150, CLUMPS.length);
  CLUMP_LAYOUTS[pick(site.seed, 149, CLUMP_LAYOUTS.length)]!.forEach(([x, y], i) =>
    stamp(grid, CLUMPS[(start + i) % CLUMPS.length]!, BRISTLE, x + pick(site.seed, 151 + i, 2), y));
};

/** Low stalks over a walker's feet. */
const LOW_STALKS: Sprite = ['..t..', 't.l.t', 'l.l.b', 'lbl.b'];

const paintBristleFront: TilePainter = (grid, site) => {
  for (let i = 0; i < 3; i++)
    stamp(grid, LOW_STALKS, BRISTLE, i * 5 + pick(site.seed, 240 + i, 2), N - 4 - pick(site.seed, 243 + i, 2));
};

// ---------------------------------------------------------------------------
// Fungus on old timber
// ---------------------------------------------------------------------------

/** The kinds of growth a TREE tile can hold. All of it burns: cap or wood. */
const FUNGI: readonly { readonly art: Sprite; readonly inks: Inks }[] = [
  { // A stack of pit logs, overgrown.
    inks: AMBER,
    art: [
      '.....kkkk.......',
      '...kkhllmkk.....',
      '..khhlwllmdk....',
      '..kllllmmmdkkk..',
      '..kmmmmmmddkhlk.',
      '...kgggggkkhlmdk',
      '....kktsSk.kgk..',
      '..EEEEtsSEEEtEB.',
      '..DDDDDDDDDDCHEB',
      '..CCCCCCCCCCCEDB',
      '..BBBBBBBBBBBBB.',
      '.EHHHHEEEEEEEB..',
      '.DDDDDDDDDDDCHEB',
      '.DDDCCCDDDDDCEDB',
      '.CCCCCCCCCCCCDCB',
      ',,BBBBBBBBBBBBB,',
    ],
  },
  { // A sawn prop with shelves up it.
    inks: AMBER,
    art: [
      '.....BBBBB......',
      '....BHHEHHB.....',
      '....BHEBEHBkk...',
      '..kkBEHHEDkhlk..',
      '.khlkBBBBkhlwmk.',
      'khwllkDDCkmmmddk',
      'kllmmmkCCBkgbgk.',
      'kmmmmddkCBB.....',
      '.kbgbgkCCBkkkk..',
      '....BHDDCkhhlmk.',
      '....BHDCkhlwlmdk',
      '.kkkBEDCkmmmmmdk',
      'khlmkEDCBkgbgbk.',
      'kmmdkEDDCBB,,,..',
      '.kgkBEDDCCB,,,,.',
      '.,,,BBBBBBB,,,..',
    ],
  },
  { // Rust caps, a family.
    inks: RUST,
    art: [
      '......kkkk......',
      '....kkhllmkk....',
      '...khhllwlmdk...',
      '..khlllllmmmdk..',
      '..kllwlmmmwmdk..',
      '..kmmmmmmmmddk..',
      '.kkkkgbgbgbkk...',
      'khhlkkktsSk.kkk.',
      'klwlmdktsSkkhlmk',
      'kmmmmdktsSkhlwmd',
      '.kgbgk.tsSkmmmdk',
      '..ktSk.tsS.kgbk.',
      '..ktSk.tsS..tS,.',
      '.,ktSkktssSktS,,',
      ',,ktSkktssSktSk,',
      '.,,kk,,kkkk,kk,.',
    ],
  },
  { // Tall amber caps on thin stalks.
    inks: AMBER,
    art: [
      '......kkk.......',
      '....kkhllkk.....',
      '...khhllwlmk....',
      '..khlwllmmmdk...',
      '..kmmmmmmwddk...',
      '...kgbgbgbkkkkk.',
      '.....ktsk.khhlmk',
      '.kkk..tsk.kllwmd',
      'khhlk.tskkkmmmdk',
      'klwmdktsk..kgbk.',
      'kmmddktsS..ktk..',
      '.kgbk.tsS..tsk..',
      '..tS..tsS..tS...',
      '..tS,,tsSk,tS,,.',
      '.,tSk,tssSktSk,,',
      '..,kk,kkkk,kk,,.',
    ],
  },
  { // A crate that burst with it.
    inks: AMBER,
    art: [
      '......kk........',
      '....kkhlkk......',
      '...khhlwlmkkk...',
      '..kklllmmmdkhlk.',
      '.khlkmmmmddklwmk',
      '.klmdkgbgbkkmmdk',
      '.kkgkktsStkkgbk.',
      'EHHHHHEEEEEEEEEB',
      'EDDDDDDDDDDDDDCB',
      'BBBBBBBBBBBBBBBB',
      'EHDEEEEEEEEEEHCB',
      'EDDDDDDDDDDDDDCB',
      'BBBBBBBBBBBBBBBB',
      'EHDEEEEEEEEEEHCB',
      'EDDDDDDDDDDDDDCB',
      ',BBBBBBBBBBBBBB,',
    ],
  },
  { // A barrel, caps on its lid.
    inks: RUST,
    art: [
      '.....kkkk.......',
      '...kkhllmkkkk...',
      '..khhlwlmdkhlk..',
      '..kmllmmmdkmmdk.',
      '...kgbgbkBkgkB..',
      '..BHEktSHEHtEDB.',
      '..BEDCDDDDDDCCB.',
      '..iIIIiIIiiiiii.',
      '.BHEDEDDCDDCDCCB',
      '.BHEDEDDCDDCDCCB',
      '.BEEDEDDCDDCDCBB',
      '.iIIIiIIIiiiiiii',
      '..BEDDDDCDDCCCB,',
      '..BEDDDDCDCCCCB,',
      ',,iIIIiiiiiiiii,',
      ',,,BBBBBBBBBBB,,',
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

const SOOT = { base: '#17141a', dark: '#100e13', light: '#211d23', spore: '#5a4528', char: '#0b090c', burnt: '#33261f' } as const;

const ASH_OUTLINE: Outline = { wander: 4, corner: 6, foot: 6, sole: 4, salt: 190 };

/** Ground a fire crossed: soot in drifts, the slate's joints still showing, rust spores settled on it. */
function layAsh(grid: PixelGrid, site: TileSite): void {
  layFloor(grid, site);
  const inside = outlineOf(site, openingsOf(site.at, (t) => t === TILE.ASH || t === TILE.SAPLING), ASH_OUTLINE);
  eachCell(site, (x, y, mx, my) => {
    if (!inside(x, y)) return;
    const drift = smoothNoise(mx >> 1 << 1, my, 7, 170);
    const joint = plateAt(mx + smoothNoise(mx, my, 20, 5) * 10, my, 31, 11, 3).joint < 1;
    setPixel(grid, x, y, joint || drift < 0.24 ? SOOT.dark : drift > 0.7 ? SOOT.light : SOOT.base);
  });
  for (let i = 0; i < 3; i++) setPixel(grid, 4 + pick(site.seed, 171 + i, 8), 4 + pick(site.seed, 174 + i, 8), SOOT.spore);
}

/** What the fire left: a charred stump, fallen ends of timber. */
const BURNT: readonly Sprite[] = [
  ['.kskk..', 'ksskkk.', 'kskkkk.', '.kkkk,,', '.,,,,,.'],
  ['ss...k.', '.kss.ks', '..,kks,', '.kk,,k.', 'ks,,,,.'],
];

const paintAsh: TilePainter = (grid, site) => {
  layAsh(grid, site);
  if (pick(site.seed, 178, 3) === 0)
    stamp(grid, BURNT[pick(site.seed, 179, BURNT.length)]!, { k: SOOT.char, s: SOOT.burnt }, 2 + pick(site.seed, 180, 7), 4 + pick(site.seed, 181, 6));
};

/** Buds on burnt ground: knee high, so they read as something still walked over. */
const BUDS: readonly Sprite[] = [
  ['...hl.....', '..hllm....', '..kmmk.hl.', '.hl.ts.kmk', 'klmkts..t.', '.t..ts,.t.', ',,,,,,,,,.'],
  ['......hl..', '.hl..hllm.', 'hllm.klmmk', 'kmmk..ts..', '.ts,..ts,.', '.,,,,,,,,.'],
  ['....hl....', '.hl.kmk.hl', 'klmk.t.hlm', '.ts..t.kmk', '.ts,.t,.t.', ',,,,,,,,,.'],
];

const paintBuds: TilePainter = (grid, site) => {
  layAsh(grid, site);
  stamp(grid, BUDS[pick(site.seed, 185, BUDS.length)]!, AMBER, 2 + pick(site.seed, 186, 3), 5 + pick(site.seed, 187, 4));
};

// ---------------------------------------------------------------------------
// The 2x2 objects
// ---------------------------------------------------------------------------

/** Half the width of a dome `h` rows tall at one of its rows. */
const domeHalf = (row: number, h: number, half: number): number => Math.round(half * Math.sqrt(1 - ((h - row - 0.5) / h) ** 2));

/** A great cap, lit from the upper left, spotted, with gills showing under its brim. */
function greatCap(g: PixelGrid, cx: number, top: number, h: number, half: number, k: Inks, salt: number): void {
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
    const x = cx - w + pick(salt, 210 + i, w * 2 + 1), big = pick(salt, 220 + i, 2);
    pixelRect(g, x, top + r, 2 + big, 1 + big, x > cx + half * 0.4 ? k.l! : k.w!);
  }
}

/** A squared timber from one point to another, lit along its upper side. */
function beam(g: PixelGrid, x0: number, y0: number, x1: number, y1: number): void {
  const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  [WOOD[4], WOOD[2], WOOD[1], WOOD[0]].forEach((c, i) =>
    line(g, x0 + (steep ? i - 1 : 0), y0 + (steep ? 0 : i - 1), x1 + (steep ? i - 1 : 0), y1 + (steep ? 0 : i - 1), c));
}

/** A great stalk: lit left, shaded right, spreading over its last three rows. */
function greatStalk(g: PixelGrid, cx: number, top: number, foot: number, half: number, k: Inks): void {
  for (let y = top; y <= foot; y++) {
    const w = half + Math.max(0, y - foot + 3);
    pixelRect(g, cx - w, y, w * 2, 1, k.s!);
    pixelRect(g, cx - w, y, 2, 1, k.t!);
    pixelRect(g, cx + 2, y, w - 2, 1, k.S!);
    setPixel(g, cx - w - 1, y, k.k!);
    setPixel(g, cx + w, y, k.k!);
  }
}

/** Two rust caps that have taken over a crib of cross-laid logs. */
function crib(g: PixelGrid): void {
  pixelEllipse(g, 17, 28, 14, 3.4, CAST_SHADE);
  greatStalk(g, 12, 12, 23, 3, RUST);
  greatStalk(g, 24, 18, 23, 2, RUST);
  greatCap(g, 24, 11, 7, 7, RUST, 5);
  greatCap(g, 12, 1, 11, 11, RUST, 8);
  for (const y of [22, 26]) beam(g, 3, y, 28, y);
  for (const x of [5, 13, 21]) stamp(g, ['BEHB', 'EHDC', 'HDDC', 'BCCB'], RUST, x, 24);
  pixelRect(g, 3, 29, 26, 1, WOOD[0]);
}

/** The miners' lookout: a great amber cap shored with timber, a ladder up its stalk. */
function lookout(g: PixelGrid): void {
  pixelEllipse(g, 17, 28, 14, 3.4, CAST_SHADE);
  beam(g, 5, 17, 5, 29);
  beam(g, 27, 17, 27, 29);
  greatStalk(g, 16, 14, 29, 4, AMBER);
  greatCap(g, 16, 1, 14, 15, AMBER, 3);
  for (let y = 18; y < 30; y++) {
    pixelRect(g, 13, y, 1, 1, WOOD[4]);
    pixelRect(g, 18, y, 1, 1, WOOD[2]);
    if (y % 3 === 0) pixelRect(g, 14, y, 4, 1, WOOD[3]);
  }
}

/** The hoist: a timber headframe with its wheel, rope and bucket over a planked shaft. */
function hoist(g: PixelGrid): void {
  pixelEllipse(g, 17, 28, 14, 3.4, CAST_SHADE);
  pixelRect(g, 3, 25, 26, 5, WOOD[0]);
  for (let x = 4; x < 28; x += 4) { pixelRect(g, x, 25, 3, 4, WOOD[2]); pixelRect(g, x, 25, 3, 1, WOOD[3]); }
  pixelRect(g, 11, 26, 10, 3, FRONT[0]);
  beam(g, 13, 7, 5, 27);
  beam(g, 19, 7, 27, 27);
  beam(g, 9, 18, 23, 18);
  beam(g, 6, 7, 26, 7);
  pixelEllipse(g, 16, 5.5, 5.5, 5.5, IRON.dark);
  pixelEllipse(g, 16, 5.5, 4.5, 4.5, IRON.lit);
  pixelEllipse(g, 16, 5.5, 3.3, 3.3, WOOD[1]);
  pixelRect(g, 12, 5, 8, 1, WOOD[3]);
  pixelRect(g, 15, 2, 1, 7, WOOD[3]);
  pixelRect(g, 20, 6, 1, 12, '#a8937c');
  pixelRect(g, 16, 11, 1, 9, '#a8937c');
  stamp(g, ['EEHEEDD', 'EHDDCCB', 'IIiiiii', 'EHDDCCB', '.EDDCB.'], AMBER, 13, 20);
  stamp(g, SHROOM_MID, AMBER, 3, 21);
  stamp(g, SHROOM, AMBER, 23, 20);
}

/** The 2x2 burnables, each in its own 32x32 picture. */
const GREAT = [
  wholeBig(lookout),
  wholeBig(hoist),
  wholeBig(crib),
] as const;

const paintGreat: TilePainter = (grid, site) => {
  layFloor(grid, site);
  layQuarter(grid, GREAT[pick(bigSeed(site, TILE.OAK), 230, GREAT.length)]!(), site.at, TILE.OAK);
};

/** The powder store: a squat slate hut with a plank roof and a barred door. */
const STORE = wholeBig((g) => {
  pixelEllipse(g, 17, 28, 15, 3.4, CAST_SHADE);
  for (let y = 14; y < 30; y++)
    for (let x = 3; x < 29; x++) {
      const block = plateAt(x, y, 7, 4, 240);
      setPixel(g, x, y, x === 3 ? FRONT[5] : x > 26 ? FRONT[0] : block.joint < 0.9 ? FRONT[1] : FRONT[block.id > 0.6 ? 4 : 3]!);
    }
  for (let y = 2; y < 16; y++)
    for (let x = 1; x < 31; x++) {
      const board = Math.floor((x + (y >> 2) * 3) / 6);
      const seam = (x + (y >> 2) * 3) % 6 === 0;
      setPixel(g, x, y, y === 2 || x === 1 ? WOOD[4] : y % 4 === 1 || seam ? WOOD[0] : WOOD[latticeHash(board, y >> 2, 242) > 0.5 ? 3 : 2]!);
    }
  pixelRect(g, 1, 15, 30, 2, WOOD[0]);
  pixelRect(g, 9, 19, 9, 11, WOOD[0]);
  for (let x = 10; x < 17; x += 2) pixelRect(g, x, 20, 1, 10, WOOD[3]);
  for (let x = 11; x < 17; x += 2) pixelRect(g, x, 20, 1, 10, WOOD[2]);
  pixelRect(g, 9, 22, 9, 1, IRON.body);
  pixelRect(g, 9, 27, 9, 1, IRON.body);
  pixelRect(g, 21, 20, 4, 4, FRONT[0]);
  pixelRect(g, 21, 21, 4, 1, IRON.body);
});

const paintStore: TilePainter = (grid, site) => {
  layFloor(grid, site);
  layQuarter(grid, STORE(), site.at, TILE.HUT);
};

// ---------------------------------------------------------------------------
// The theme
// ---------------------------------------------------------------------------

const TILES: TilePainters = thrifty({
  [TILE.EMPTY]: paintFloor,
  [TILE.ROCK]: paintRock,
  [TILE.WATER]: paintSump,
  [TILE.TREE]: paintFungus,
  [TILE.ASH]: paintAsh,
  [TILE.HUT]: paintStore,
  [TILE.SAPLING]: paintBuds,
  [TILE.PATH]: paintRails,
  [TILE.MEADOW]: paintSpoil,
  [TILE.FLOWERS]: paintScatter,
  [TILE.TALL_GRASS]: paintBristle,
  [TILE.OAK]: paintGreat,
}, groundTones(Object.values(FLOOR), Object.values(SPOIL), Object.values(SOOT)));

/** The crystal mine. */
export const CAVERN_LOOK_B: TileTheme = {
  tiles: TILES,
  tops: { [TILE.TALL_GRASS]: paintBristleFront },
  live: {
    waterBase: [SUMP.body, '#203468'],
    waterRipple: ['#35508c', '#142248'],
    treeFlicker: (a) => `rgba(255,205,110,${a.toFixed(2)})`,
  },
};
