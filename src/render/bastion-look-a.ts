/**
 * Bastion, look A: the limestone keep.
 *
 * A pale stone fortress in late summer, on golden earth the assault has churned.
 * Ramparts of dressed limestone with battlements on every open edge, five round
 * towers under red flags, dry grass, burnt grass, and what ten waves left lying
 * about. Stone is the lightest thing on the map and only what is solid is made
 * of it, so a player reads "wall" from brightness alone; the ground stays
 * darker than every body that walks on it.
 */

import { TILE } from '../sim/tilemap';
import { makePixelGrid, pixelEllipse, pixelRect, setPixel, type PixelGrid } from './pixel-grid';
import {
  block, furrows, groundedArt, inReach, isRampart, latticeSeed, mapNoise, memoArt, patchField, raggedPatch, rampartGear, rampartSides, readable,
  scatterMarks, SHADOW, sketch, sootOver, stainedGround, stalks, stalksFront, stamp, stampQuarter, towerLook, wander,
  type CellField, type MarkPainter, type RampartSides,
} from './bastion-parts';
import {
  canopy, hash01, paintPool, pick, trunk, TILE_GRID,
  type AnimatedPalette, type PoolTones, type TilePainters, type TileSite, type TileTheme, type Tones,
} from './tile-kit';

/** Art pixels per tile side. */
const N = TILE_GRID;

const EARTH = {
  base: '#5e4a2f', dark: '#534128', light: '#695437', rut: '#47361f', rutLit: '#745e3e',
  stone: '#8b7b5c', stoneHi: '#a39270', stoneShade: '#3f311d', print: '#4a3922', shadow: '#33281a',
} as const;

const GRASS = { base: '#635831', mottle: '#6d6136', rim: '#4f4527', blade: '#7d7040', lit: '#948449' } as const;
const SCORCH = { base: '#463825', mottle: '#3b2f1f', rim: '#503f29', ash: '#645a47' } as const;
const TRACK = { base: '#695539', worn: '#735e41', rim: '#4a3a24', rut: '#42331e', rutLit: '#7e6849' } as const;
const WHEAT = { back: '#5b4d28', body: '#7d6b38', lit: '#988345', head: '#b39b58' } as const;

/** The limestone every solid thing is built of, from its lit edge to its joints. */
const STONE = {
  hi: '#efe4c6', light: '#d5c7a2', mid: '#b3a480', dark: '#8a7b5b', deep: '#655839', joint: '#75674a',
} as const;

const PAVING: { readonly joint: string; readonly tones: readonly string[] } = {
  joint: '#7a6b4d', tones: ['#a08f6d', '#a59573', '#ab9c79', '#8f7f60', '#a08f6d'],
};

const RED = { hi: '#bd4c38', mid: '#963226', dark: '#66211a' } as const;
/** The same red lying in the dirt: a shield or a flag nobody will pick up again. */
const FADED = { hi: '#8f4a38', mid: '#723628', dark: '#4d261c' } as const;
const WOOD = { hi: '#a37c4c', light: '#83603a', mid: '#64472a', dark: '#46301b' } as const;
const IRON = { light: '#8c8a84', mid: '#64625e', dark: '#3a3732' } as const;

const SOOT = { soot: '#2a231a', deep: '#1f1a13', ash: SCORCH.ash } as const;

/** The letters the sketches below are written in. */
const INK: Readonly<Record<string, string>> = {
  h: STONE.hi, l: STONE.light, m: STONE.mid, d: STONE.dark, k: STONE.deep,
  R: RED.hi, r: RED.mid, q: RED.dark,
  A: WOOD.hi, B: WOOD.light, b: WOOD.mid, c: WOOD.dark,
  I: IRON.light, i: IRON.mid, j: IRON.dark,
  O: '#8f9450', o: '#6f7538', D: '#515727', f: '#b9ae92', y: WHEAT.body, Y: WHEAT.lit, z: WHEAT.head, g: WHEAT.back,
};

// ---------------------------------------------------------------------------
// Ground
// ---------------------------------------------------------------------------

/** What lies on bare earth: pebbles, a line of boot prints, dry grass, a crack. */
const EARTH_MARKS: readonly MarkPainter[] = [
  (g, x, y) => {
    pixelRect(g, x, y + 1, 3, 1, EARTH.stoneShade);
    pixelRect(g, x, y, 2, 1, EARTH.stone);
    setPixel(g, x, y, EARTH.stoneHi);
  },
  (g, x, y) => {
    setPixel(g, x, y, EARTH.stone);
    setPixel(g, x + 3, y + 1, EARTH.stone);
    setPixel(g, x + 1, y + 3, EARTH.rutLit);
  },
  (g, x, y) => { for (const [dx, dy] of [[0, 0], [4, 3], [8, 1]] as const) bootPrint(g, x + dx, y + dy); },
  (g, x, y, s) => dryTuft(g, x, y, s),
  (g, x, y, s) => dryTuft(g, x, y, s),
  (g, x, y, s) => {
    pixelRect(g, x, y, 3, 1, EARTH.rut);
    pixelRect(g, x + 3, y + (pick(s, 1, 2) === 0 ? 1 : -1), 2, 1, EARTH.rut);
  },
];

/** A boot print heading west: the sole and, one pixel behind it, the heel. */
function bootPrint(g: PixelGrid, x: number, y: number): void {
  pixelRect(g, x, y, 2, 2, EARTH.print);
  setPixel(g, x + 3, y, EARTH.print);
}

/** The ways a few dry blades can stand: a tuft, two blades blown over, one stalk, a low fan. */
const TUFTS: readonly ((g: PixelGrid, x: number, y: number) => void)[] = [
  (g, x, y) => { pixelRect(g, x, y, 1, 2, GRASS.blade); pixelRect(g, x + 1, y - 1, 1, 3, GRASS.lit); setPixel(g, x + 2, y + 1, GRASS.blade); },
  (g, x, y) => { pixelRect(g, x, y, 1, 2, GRASS.lit); setPixel(g, x + 1, y - 1, GRASS.lit); pixelRect(g, x + 2, y, 1, 2, GRASS.blade); setPixel(g, x + 3, y - 1, GRASS.blade); },
  (g, x, y) => { pixelRect(g, x, y, 1, 2, GRASS.blade); setPixel(g, x + 1, y - 1, GRASS.lit); },
  (g, x, y) => { pixelRect(g, x, y, 4, 1, GRASS.blade); setPixel(g, x + 1, y - 1, GRASS.lit); setPixel(g, x + 3, y - 1, GRASS.lit); },
];

const dryTuft: MarkPainter = (g, x, y, s) => TUFTS[pick(s, 33, TUFTS.length)]!(g, x, y);

/** The ground itself: stained earth, dry grass, the cart track. What stands on a tile stands on this. */
function bed(grid: PixelGrid, site: TileSite): void {
  stainedGround(grid, site, EARTH);
  if (inReach(site.at, isMeadow)) meadow(grid, site);
  if (inReach(site.at, isTrack)) track(grid, site);
}

/** The ground of a tile with nothing standing on it, where the small marks have room. */
function openGround(grid: PixelGrid, site: TileSite): void {
  stainedGround(grid, site, EARTH);
  furrows(grid, site, EARTH);
  if (inReach(site.at, isMeadow)) { meadow(grid, site); meadowMarks(grid, site); }
  if (inReach(site.at, isTrack)) track(grid, site);
  scatterMarks(grid, site, 20, 0.6, (g, x, y, s) => EARTH_MARKS[pick(s, 30, EARTH_MARKS.length)]!(g, x, y, s));
}

const isMeadow = (t: number | undefined): boolean => t === TILE.MEADOW || t === TILE.TALL_GRASS;
const isTrack = (t: number | undefined): boolean => t === TILE.PATH;

/** How deep in dry grass a cell is, its edge ragged; above 0.42 is inside. */
const meadowDepth = (site: TileSite): CellField => raggedPatch(site, isMeadow, 5, 0.42);

/** Where a patch is burnt: above 0.6. Never under grass that still stands. */
function burnt(site: TileSite): CellField {
  const fire = mapNoise(site, 60, 7), edge = mapNoise(site, 4, 10);
  const standing = patchField(site.at, (t) => t === TILE.TALL_GRASS);
  return (x, y) => fire(x, y) + (edge(x, y) - 0.5) * 0.14 - standing(x, y) * 0.5;
}

/**
 * Dry grass the assault has trampled, and in places burnt. Where it is burnt
 * comes from noise far wider than a patch, so one patch may be half of each.
 */
function meadow(grid: PixelGrid, site: TileSite): void {
  const depth = meadowDepth(site), fire = burnt(site), lump = mapNoise(site, 6, 6, 1.6);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = depth(x, y);
      if (d < 0.42) continue;
      const t = fire(x, y) > 0.6 ? SCORCH : GRASS;
      setPixel(grid, x, y, d < 0.5 ? t.rim : lump(x, y) > 0.62 ? t.mottle : t.base);
    }
}

/** Blades over the grass, soot and ash over what burnt. */
function meadowMarks(grid: PixelGrid, site: TileSite): void {
  const depth = meadowDepth(site), fire = burnt(site);
  scatterMarks(grid, site, 40, 4.5, (g, x, y, s) => {
    if (!readable(x, y) || depth(x, y) < 0.56) return;
    if (fire(x, y) > 0.58) pixelRect(g, x, y, 1 + pick(s, 1, 2), 1, pick(s, 2, 3) === 0 ? SCORCH.ash : SCORCH.mottle);
    else dryTuft(g, x, y, s);
  });
}

/** Rows of the two ruts within a track tile. */
const RUT_ROWS = [4, 10] as const;

/** A cart track: packed earth with two deep ruts that wander together, and grass left standing between them. */
function track(grid: PixelGrid, site: TileSite): void {
  const inside = patchField(site.at, isTrack), ragged = mapNoise(site, 4, 8, 1.8), worn = mapNoise(site, 7, 9, 2);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = inside(x, y) + (ragged(x, y) - 0.5) * 0.3;
      if (d < 0.52) continue;
      setPixel(grid, x, y, d < 0.6 ? TRACK.rim : worn(x, y) > 0.6 ? TRACK.worn : TRACK.base);
    }
  if (!isTrack(site.at(0, 0))) return;
  const across = isTrack(site.at(0, -1)) || isTrack(site.at(0, 1)) || !(isTrack(site.at(-1, 0)) || isTrack(site.at(1, 0)));
  const lane = across ? site.row * 2 : site.col * 2 + 1;
  for (const rut of RUT_ROWS)
    for (let k = 0; k < N; k++) {
      const along = (across ? site.col : site.row) * N + k;
      const off = rut + Math.round((wander(along, 22, lane) - 0.5) * 4);
      const put = (o: number, c: string): void => (across ? setPixel(grid, k, off + o, c) : setPixel(grid, off + o, k, c));
      put(0, TRACK.rut); put(1, TRACK.rut); put(2, TRACK.rutLit);
    }
  if (pick(site.seed, 60, 2) === 0) dryTuft(grid, pick(site.seed, 61, 12), 8, site.seed);
}

// ---------------------------------------------------------------------------
// What lies and grows on the ground
// ---------------------------------------------------------------------------

/** What the waves left behind: small, flat and dim, never taller than half a body. */
export const LITTER_A: readonly PixelGrid[] = [
  ['.....f..', '....ff..', '...B....', '..B...f.', '.B...ff.', '.c..B...', '...B....', '...c....'],
  ['.f......', '.ff.....', '...B....', '....B.f.', '....c.f.', '......B.', '......B.', '......c.'],
  ['..rrr...', '.rRRrr..', 'rRRirrq.', 'rRiirqq.', '.rrrqq%.', '..qq%%..', '..%%....'],
  ['..iii...', '.iIIii..', '.IIiiij.', '.ijjjij.', '.ij.jij.', '..%%%%..'],
  ['......I.', '.....Ii.', '....Ii..', '.b.Ii...', '..bi....', '.B.b....', 'B.......'],
  ['b.......', 'brrr....', 'brRrrq..', 'b.rRrrq.', 'b...rq..', 'c.......', '.%%.....'],
  ['.A...A..', '.Bc..Bc.', '.Bc..Bc.', 'ABc..Bc.', '.Bc.%Bc%', '.%%%.%%.'],
].map((rows) => sketch(rows, { ...INK, R: FADED.hi, r: FADED.mid, q: FADED.dark }));

/** One piece of litter, and on some tiles a second. */
function litter(grid: PixelGrid, seed: number): void {
  stamp(grid, LITTER_A[pick(seed, 80, LITTER_A.length)]!, 1 + pick(seed, 81, 4), 1 + pick(seed, 82, 3), EARTH.shadow);
  if (pick(seed, 83, 3) === 0) stamp(grid, LITTER_A[pick(seed, 86, 2)]!, 7 + pick(seed, 84, 2), 7 + pick(seed, 85, 2), EARTH.shadow);
}

// ---------------------------------------------------------------------------
// Ramparts and rubble
// ---------------------------------------------------------------------------

/** Rows from one course of paving to the next, and columns along a flagstone; neither divides the tile, so its border does not show. */
const COURSE = 7, SLAB = 11;

/** The walkway: worn flagstones laid over the whole wall, darker than the parapet round them, here and there one cracked or scorched. */
function paving(grid: PixelGrid, site: TileSite): void {
  const top = site.row * N, left = site.col * N;
  for (let y = 0; y < N; y++) {
    const course = Math.floor((top + y) / COURSE), v = (top + y) % COURSE;
    const shift = pick(course, 91, SLAB);
    for (let x = 0; x < N; x++) {
      const slab = Math.floor((left + x + shift) / SLAB), u = (left + x + shift) % SLAB;
      const tone = pick(latticeSeed(slab, course), 92, PAVING.tones.length + 1);
      const cracked = tone === PAVING.tones.length && u === 4 + (v >> 1);
      setPixel(grid, x, y, v === 0 || u === 0 || cracked ? PAVING.joint : PAVING.tones[tone] ?? PAVING.tones[0]!);
    }
  }
}

/** A merlon seen from above and in front: a lit cap over a shaded face. */
function merlon(grid: PixelGrid, x: number, y: number, w: number, face: number): void {
  pixelRect(grid, x, y, w, 4, STONE.light);
  pixelRect(grid, x, y, w, 1, STONE.hi);
  pixelRect(grid, x, y, 1, 4, STONE.hi);
  pixelRect(grid, x, y + 4, w, face, STONE.dark);
}

/** What is left of a merlon a stone has struck: a low stump and its chips. */
function stump(grid: PixelGrid, x: number, y: number, w: number): void {
  pixelRect(grid, x, y + 3, w, 2, STONE.dark);
  pixelRect(grid, x, y + 3, w - 2, 1, STONE.light);
  setPixel(grid, x + 1, y + 1, STONE.light);
}

/** Whether the merlon numbered `k` along this side was knocked off. */
const isBroken = (site: TileSite, side: number, k: number): boolean =>
  hash01(latticeSeed(site.col * 2 + k, site.row), 95 + side) < 0.16;

/** A parapet down the left or right edge of the walkway, two merlons a tile, its shadow on the paving. */
function sideParapet(grid: PixelGrid, site: TileSite, side: 'left' | 'right'): void {
  const x = side === 'left' ? 0 : N - 5;
  pixelRect(grid, x, 0, 5, N, STONE.dark);
  pixelRect(grid, side === 'left' ? 0 : N - 1, 0, 1, N, side === 'left' ? STONE.mid : STONE.deep);
  if (side === 'left') pixelRect(grid, 5, 0, 2, N, PAVING.joint);
  for (const k of [0, 1])
    if (isBroken(site, side === 'left' ? 0 : 1, k)) stump(grid, x, k * 8, 5);
    else merlon(grid, x, k * 8, 5, 2);
}

/** The parapet along the wall's far edge, ground above it. */
function farParapet(grid: PixelGrid, site: TileSite): void {
  pixelRect(grid, 0, 0, N, 6, STONE.dark);
  pixelRect(grid, 0, 6, N, 2, PAVING.joint);
  for (const k of [0, 1])
    if (isBroken(site, 2, k)) stump(grid, k * 8 + 1, 0, 5);
    else merlon(grid, k * 8 + 1, 0, 5, 2);
}

/** First row of the wall's front face; the merlons of its near edge stand in the rows above. */
const FACE_TOP = 6;

/** The wall's front: a lit ledge, three dressed courses, darkest where they meet the ground. */
function frontFace(grid: PixelGrid, site: TileSite, open: RampartSides): void {
  pixelRect(grid, 0, 0, N, FACE_TOP, PAVING.joint);
  pixelRect(grid, 0, FACE_TOP - 1, N, N - FACE_TOP + 1, STONE.mid);
  for (const y of [9, 12]) pixelRect(grid, 0, y, N, 1, STONE.joint);
  const shift = pick(latticeSeed(site.col, site.row), 97, 4);
  for (const [x, y] of [[3, 7], [11, 7], [7, 10], [15, 10], [2, 13], [10, 13]] as const)
    pixelRect(grid, (x + shift) % N, y, 1, 2, STONE.joint);
  pixelRect(grid, 0, N - 1, N, 1, STONE.deep);
  if (open.left) pixelRect(grid, 0, FACE_TOP, 1, N - FACE_TOP, STONE.light);
  if (open.right) pixelRect(grid, N - 2, FACE_TOP, 2, N - FACE_TOP, STONE.deep);
  for (const k of [0, 1])
    if (isBroken(site, 3, k)) stump(grid, k * 8 + 1, 0, 5);
    else merlon(grid, k * 8 + 1, 0, 5, 3);
}

/** What hangs on a front face, on some tiles: a banner, an arrow slit, a scorch. */
function faceDressing(grid: PixelGrid, seed: number): void {
  const kind = pick(seed, 98, 6);
  if (kind === 0) {
    pixelRect(grid, 6, 8, 5, 6, RED.mid);
    pixelRect(grid, 6, 8, 1, 6, RED.hi);
    pixelRect(grid, 10, 8, 1, 6, RED.dark);
    setPixel(grid, 6, 14, RED.hi); setPixel(grid, 10, 14, RED.dark);
    pixelRect(grid, 5, 8, 7, 1, WOOD.dark);
  } else if (kind === 1) {
    pixelRect(grid, 7, 9, 2, 5, '#2b2418');
    pixelRect(grid, 6, 9, 1, 5, STONE.light);
  }
}

/** What stands on the walkway, on some tiles: a coil of rope, arrows in a tub, stones to drop, a crate, a crater, a pennant. */
const DECK_GEAR: readonly PixelGrid[] = [
  ['.bBBb.', 'bAccBb', 'BcffcB', 'bBccBb', '.bbbb%', '..%%%.'],
  ['f.f.f.', 'B.B.B.', 'BABAB%', 'bBBBc%', 'bBBBc%', '.ccc%.'],
  ['..hh..', '.hlmd.', 'hlhhmd', 'mlmmdd', '.kddk%'],
  ['ABBBc.', 'ABiBc%', 'ABBBc%', 'bbbbc%', '.%%%%.'],
  ['..jjj..', '.jccjjh', 'jcjjjkm', 'jjjjkk.', 'hkjjkhl', 'm.kk.mm'],
  ['cRR...', 'cRRRr.', 'crRRrq', 'crrq..', 'c.....', 'c.....', 'c%....'],
].map((rows) => sketch(rows, INK));

/** A rampart tile: paving, whatever stands on it, then a parapet on every open side. */
function rampart(grid: PixelGrid, site: TileSite): void {
  const open = rampartSides(site.at);
  paving(grid, site);
  const gear = open.bottom || open.top ? null : rampartGear(site.seed, DECK_GEAR.length);
  if (gear !== null)
    stamp(grid, DECK_GEAR[gear]!, open.left ? 7 : 2, 3 + pick(site.seed, 96, 6), PAVING.joint);
  if (open.left) sideParapet(grid, site, 'left');
  if (open.right) sideParapet(grid, site, 'right');
  if (open.top) farParapet(grid, site);
  if (!open.bottom) return;
  frontFace(grid, site, open);
  faceDressing(grid, site.seed);
}

/** Loose rock: fallen blocks, a stub of wall, a trebuchet's stone, blocks over a broken beam. */
export const RUBBLE_A: readonly PixelGrid[] = [
  [
    '................', '................', '....hhhhhh......', '....hllllmd.....', '....hllllmd.....', '....mmmmmmd.....',
    '.hhhhhhhhhhhhh..', '.hlllldhllllmd..', '.hlllldhllllmd..', '.hlllldhllllmd..', '.ddddddddddddd%.', '.kkkkkkkkkkkkk%%',
    '..%%%%%%%%%%%%%.', '....%%%%%%%%....',
  ],
  [
    '................', '..hhh...........', '..hlm...hhh.....', '..hlmhhhhlm.....', '..hlmlllllmd....', '..hlmlllllmd....',
    '..kkkkkkkkkk....', '..hllldhlllmd...', '..hllldhlllmd...', '..kkkkkkkkkkk%..', '..lldhllldhlm%..', '..lldhllldhlmhh.',
    '..ddddddddddddlm', '..kkkkkkkkkkkkkk', '...%%%%%%%%%%%%.',
  ],
  [
    '................', '................', '.....hhhhh......', '....hllllmm.....', '...hllllmmmd....', '...hllllkmmd....',
    '...hlllkmmmdd...', '...llllkmmmdd...', '...mmmmkmmddd%..', '....mmmmkmddd%..', '....dmmmmddd%%..', '.....ddddddk%hh.',
    '.hl...kkkkk%%lmd', '.md%%%%%%%%%%kk.', '....%%%%%%%%....',
  ],
  [
    '................', '................', '.........AB.....', '...hhhh.ABc.....', '...hllmABc......', '...hllABc.hhh...',
    '...mmABcchllmd..', '.hhhhBchhllmmd..', '.hlllmdhlllmmd..', '.hlllmdhlllmmd..', '.mmmmmdmmmmmmdhh', '.ddddddddddddklm',
    '..kkkkkkkkkk%%kk', '..%%%%%%%%%%%%..',
  ],
].map((rows) => sketch(rows, INK));

// ---------------------------------------------------------------------------
// Cover
// ---------------------------------------------------------------------------

/** Cover on the open field: a wind-bent olive, a hay cart, a stake barricade, a siege shield. */
export const COVER_A: readonly PixelGrid[] = [
  [
    '................', '......ooOOo.....', '....oOOOOOOoo...', '...oOOOoOOOoDo..', '....oOOOoOooDDo.', '.....ooDoODDDo..',
    '......oBD..DD...', '.......Bb.......', '......ABc.......', '......Bb........', '.....ABc........', '.....Bbc........',
    '....ABbc........', '...Bb.bcb.......', '....%%%%%%%%....', '.....%%%%%%.....',
  ],
  [
    '................', '................', '.....zYYYy......', '...zYYYYYYyy....', '..yYYYYYYYYyyg..', '.yYYzYYYYzYYyg..',
    '.yyyyyYYyyyyyg..', 'BAAAAAAAAAAAAAAc', 'BBBBBBBBBBBBBBBc', '.ccABBccccABBcc.', '..ABccB..ABccB..', '..ABccB..ABccB..',
    '...ABB%%%%ABB%%.', '..%%%%%%%%%%%%%.',
  ],
  [
    '................', '..A....A....A...', '..Bb...Bb...Bb..', '...Bb...Bb...Bb.', '...Bb...Bb...Bb.', 'AAAABAAAABAAAABA',
    'BBBBBBBBBBBBBBBB', 'cccccccccccccccc', '..bB...bB...bB..', '.bB...bB...bB...', '.bB%%.bB%%.bB%%.', 'bB%%%bB%%%bB%%%.',
    '..%%%%%%%%%%%%%.',
  ],
  [
    '................', '..AAAAAAAAAAAA..', '..ABBcABBcABBc..', '..ABBcABBcABBc..', '..iiiiiiiiiiij..', '..ABBcABBcABBc..',
    '..ABBcABBcABBc..', '..ABBcABBcABBc..', '..iiiiiiiiiiij..', '..ABBcABBcABBc..', '..cccccccccccc%.', '..ABB%%%%%ABB%%.',
    '..cBb%%%%%cBb%%.', '...%%%%%%%%%%%..',
  ],
].map((rows) => sketch(rows, INK));

/** What is left of a stake that burned. */
const STUB = sketch(['.c..', 'cj..', 'cjc.', 'cjj.'], { c: '#4a3a28', j: '#15110c' });

/** Burnt ground, a charred stub on some of it. */
function ash(grid: PixelGrid, site: TileSite): void {
  stainedGround(grid, site, EARTH);
  sootOver(grid, site, SOOT);
  if (pick(site.seed, 168, 2) === 0) stamp(grid, STUB, 6, 6, EARTH.shadow);
}

/** New growth on burnt ground: a low olive shoot, a third of a tree's height. */
function sapling(grid: PixelGrid, site: TileSite): void {
  ash(grid, { ...site, seed: site.seed * 2 + 1 });
  stamp(grid, sketch(['..O..', '.OoO.', 'OooDo', '.DBD.', '..b..', '.%%%.'], INK), 5 + pick(site.seed, 170, 2), 7, '#15110c');
}

/** A cistern pool. The generator places none. */
const POOL: PoolTones = { body: '#3f4a3e', ground: EARTH.base, mud: '#40331f', wet: '#75694a', stone: EARTH.stone, growth: GRASS.blade };

const LEAF: Tones = { dark: '#4b5126', mid: '#666c33', light: '#818643', hi: '#9da055' };
const LEAF_SHADE: Tones = { dark: '#363b1b', mid: LEAF.dark, light: LEAF.mid, hi: LEAF.light };
const BARK: Tones = { dark: WOOD.dark, mid: WOOD.mid, light: WOOD.light, hi: WOOD.hi };

/** An old olive, two tiles a side. The generator places none. */
const bigOlive = memoArt(() => {
  const g = makePixelGrid(N * 2, N * 2);
  pixelEllipse(g, 17, 28.5, 12, 3, SHADOW);
  trunk(g, 13, 16, 6, 13, BARK);
  pixelRect(g, 14, 16, 1, 12, BARK.hi);
  canopy(g, { cx: 16, cy: 11, rx: 15, ry: 10, lit: LEAF, shade: LEAF_SHADE },
    [[23, 15, 6, 4], [8, 15, 6, 4], [25, 9, 5, 5], [7, 9, 5.5, 5], [20, 12, 6, 5], [12, 11, 6, 5], [19, 5, 6, 4.5], [12, 5, 5.5, 4.5]]);
  return g;
});

// ---------------------------------------------------------------------------
// The tower
// ---------------------------------------------------------------------------

/** How many towers differ from each other: what stands on the roof, and which marks the siege left. */
export const TOWER_LOOKS_A = 6;

/** Middle column of the 32-wide tower, between columns 15 and 16. */
const MID = 15.5;

/** The tone of the drum's stone at a column: lit left of the middle, darkest at the right edge. */
function drumTone(x: number): string {
  const d = (x - MID) / 11;
  if (d < -0.85) return STONE.mid;
  if (d < -0.6) return STONE.light;
  if (d < -0.4) return STONE.hi;
  if (d < 0) return STONE.light;
  if (d < 0.45) return STONE.mid;
  return d < 0.8 ? STONE.dark : STONE.deep;
}

/** Rows a course sags at a column, so the drum reads as round. */
const sag = (x: number): number => Math.round(2.4 * (1 - ((x - MID) / 11) ** 2));

/** The round shaft: curved courses, a few joints, a dark foot. */
function drum(g: PixelGrid): void {
  for (let x = 5; x <= 26; x++) {
    pixelRect(g, x, 13, 1, 14 + sag(x), drumTone(x));
    for (const y of [19, 24]) setPixel(g, x, y + sag(x) - 1, x < 21 ? STONE.joint : STONE.deep);
    setPixel(g, x, 26 + sag(x), STONE.deep);
  }
  for (const [x, y] of [[19, 22], [23, 21], [21, 17], [11, 26]] as const) pixelRect(g, x, y, 1, 2, STONE.deep);
}

/** The open platform and its ring of merlons, overhanging the shaft on corbels. */
function crown(g: PixelGrid, broken: number): void {
  for (let x = 3; x <= 28; x++) {
    const low = 13 + Math.round(2 * (1 - ((x - MID) / 13) ** 2));
    pixelRect(g, x, 8, 1, low - 8, drumTone(MID + (x - MID) * 0.85));
    setPixel(g, x, low, '#4a3e29');
  }
  pixelEllipse(g, 16, 8, 14, 7, STONE.mid);
  pixelEllipse(g, 16, 8, 11.5, 5.2, WOOD.dark);
  pixelEllipse(g, 16.6, 9.2, 10.6, 4.6, WOOD.mid);
  for (let x = 5; x < 28; x++) if (g[8]?.[x] === WOOD.mid) setPixel(g, x, 8, WOOD.dark);
  [[5, 2], [11, 0], [18, 0], [24, 2]].forEach(([x, y]) => block(g, x!, y!, 3, 3, STONE.light, STONE.hi, STONE.dark));
  [[2, 6], [8, 9], [14, 10], [20, 9], [26, 6]].forEach(([x, y], i) => {
    if (i === broken) stump(g, x!, y! - 1, 4);
    else merlon(g, x!, y!, 4, 2);
  });
}

/** What the garrison hangs on the front: a long banner on the lit side, two short pennants, a shield over the door. */
const TOWER_CLOTH: readonly PixelGrid[] = [
  ['cccccc........', 'RrrrrR........', 'Rrjrrq........', 'Rjjjrq........', 'Rrjjrq........', 'Rrrjrq........', 'Rrrrrq........', 'Rr..rq........', 'R....q........'],
  ['cccc......cccc', 'RrrR......rrrq', 'RrrR......rrrq', 'Rrrq......rrrq', '.Rq........rq.', '.R..........q.'],
  ['....cccccc....', '....RrrrrR....', '....RrIIrq....', '....RIiiIq....', '....qrIIrq....', '.....qrrq.....'],
].map((rows) => sketch(rows, INK));

/** The column each piece of TOWER_CLOTH starts at. */
const TOWER_CLOTH_AT = [6, 9, 9] as const;

/** The door, two arrow slits and the cloth hung round them. */
function towerFront(g: PixelGrid, look: number): void {
  stamp(g, sketch(['.cccc.', 'cBbBbc', 'cBbBbc', 'cBbBbc', 'cBbIbc', 'cBbBbc', 'cBbBbc'], { ...INK, c: '#33261a' }), 13, 22, SHADOW);
  pixelRect(g, 12, 29, 8, 1, STONE.light);
  for (const x of [12, 20]) pixelRect(g, x, 17, 1, 4, '#2b2418');
  stamp(g, TOWER_CLOTH[look % TOWER_CLOTH.length]!, TOWER_CLOTH_AT[look % TOWER_CLOTH.length]!, 16, SHADOW);
}

/** What the garrison keeps on the roof: a ballista aimed east, a fire basket, stones by a barrel of arrows. */
const ROOF_GEAR: readonly PixelGrid[] = [
  ['....AA....', '......A...', 'fBBBBBAIII', '..cc..A...', '....AA....'],
  ['...Y.....', '..YO.....', '.jOOj....', '.ijjj....', '..jj.....'],
  ['f.f......', 'BBB.hh...', 'BBbhllm..', 'bbbllmmd.', 'cccdddd..'],
].map((rows) => sketch(rows, { ...INK, O: '#d98a3a', Y: '#e8b454' }));

/** The flag on its pole, flying downwind. */
const FLAG = sketch(['c.......', 'cRRr....', 'crRRrrq.', 'crrrRrrq', 'cq.rrrq.', 'c....q..', 'c.......', 'c.......', 'c.......'], INK);

/** What the siege left on a shaft: nothing, ivy up its shaded side, or a hole boarded over. */
const SHAFT_MARKS: readonly PixelGrid[] = [
  ['.'],
  ['..o..', '.oOo.', '.oOo.', '..oD.', '.oOD.', '.oOo.', 'oOoD.', '.oD..'],
  ['ccccc', 'ABABc', 'ABABc', 'ABABc', 'ccccc'],
].map((rows) => sketch(rows, INK));

/** One whole tower: shadow, shaft, crown, front, then what tells it from the next one. */
export const TOWER_A = memoArt((look) => {
  const g = makePixelGrid(N * 2, N * 2);
  pixelEllipse(g, 19, 28, 12.5, 3.4, SHADOW);
  drum(g);
  crown(g, look % 3 === 0 ? 3 : look % 3 === 1 ? 1 : -1);
  stamp(g, ROOF_GEAR[look % ROOF_GEAR.length]!, 8, 5, SHADOW);
  stamp(g, FLAG, 20, 0, SHADOW);
  towerFront(g, look);
  stamp(g, SHAFT_MARKS[look % 2 === 0 ? 0 : 1 + (look >> 2)]!, 21, 18, SHADOW);
  return g;
});

// ---------------------------------------------------------------------------
// The table
// ---------------------------------------------------------------------------

const { standing, walked } = groundedArt({ bed, open: openGround, plain: EARTH.base });

const TILES: TilePainters = {
  [TILE.EMPTY]: walked,
  [TILE.MEADOW]: walked,
  [TILE.PATH]: walked,
  [TILE.FLOWERS]: standing((grid, { seed }) => litter(grid, seed)),
  [TILE.TALL_GRASS]: standing((grid, { seed }) => stalks(grid, seed, WHEAT)),
  [TILE.ROCK]: (grid, site) => {
    if (isRampart(site.at)) rampart(grid, site);
    else standing((g, { seed }) => stamp(g, RUBBLE_A[pick(seed, 12, RUBBLE_A.length)]!, 0, 1, EARTH.shadow))(grid, site);
  },
  [TILE.TREE]: standing((grid, { seed }) => stamp(grid, COVER_A[pick(seed, 14, COVER_A.length)]!, 0, 0, EARTH.shadow)),
  [TILE.HUT]: standing((grid, site) => stampQuarter(grid, TOWER_A(towerLook(site, TOWER_LOOKS_A)), site.at, TILE.HUT, EARTH.shadow)),
  [TILE.OAK]: standing((grid, site) => stampQuarter(grid, bigOlive(0), site.at, TILE.OAK, EARTH.shadow)),
  [TILE.ASH]: ash,
  [TILE.SAPLING]: sapling,
  [TILE.WATER]: (grid, { seed, at }) => paintPool(grid, seed, at, POOL),
};

/** The flicker over cover is a warm glint on its lit side. */
const LIVE: AnimatedPalette = {
  waterBase: [POOL.body, '#46513f'],
  waterRipple: ['#5b6650', '#353f34'],
  treeFlicker: (a) => `rgba(190,170,100,${a.toFixed(2)})`,
};

/** The limestone keep. */
export const BASTION_LOOK_A: TileTheme = {
  tiles: TILES,
  tops: { [TILE.TALL_GRASS]: (grid, { seed }) => stalksFront(grid, seed, WHEAT) },
  live: LIVE,
};
