/**
 * The bastion's tile art: a timber fort in the thaw.
 *
 * A siege at the end of winter, held from wood instead of stone. The
 * barriers are palisades of sharpened logs with a boarded walk between them,
 * the towers are timber lofts on fieldstone feet under steep shingle roofs, and
 * the ground is wet mud: old snow in broad dirty patches, thin puddles, and a
 * road of logs laid over the worst of it. Snow is brightest on roofs and on the
 * tips of the logs, so what is solid still carries the strongest contrast; on
 * the ground it is grey, trodden and below the tone of any body.
 */

import { TILE } from '../sim/tilemap';
import { makePixelGrid, pixelEllipse, pixelRect, setPixel, type PixelGrid } from './pixel-grid';
import {
  furrows, groundedArt, inReach, isRampart, mapNoise, memoArt, raggedPatch, rampartGear, rampartSides, readable, scatterMarks, SHADOW,
  sketch, sootOver, stainedGround, stalks, stalksFront, stamp, stampQuarter, towerLook, wander, type CellField, type MarkPainter, 
  type RampartSides,
} from './bastion-parts';
import {
  hash01, latticeSeed, line, paintPool, pick, TILE_GRID, trunk, type AnimatedPalette, type PoolTones, type TilePainters, 
  type TileSite, type TileTheme, type Tones,
} from './tile-kit';

/** Art pixels per tile side. */
const N = TILE_GRID;

const MUD = {
  base: '#423a30', dark: '#393229', light: '#4b4236', rut: '#2e2820', rutLit: '#564c3f',
  print: '#322b22', stone: '#6d6c66', stoneHi: '#85857e', shadow: '#231e17',
} as const;

/** Standing water a finger deep: dull, close to the mud in tone, so nobody takes it for a pool that stops them. */
const PUDDLE = { body: '#434b4e', glint: '#596468', rim: '#352f27' } as const;

/** Old snow on the ground: grey and trodden, well under the tone of a skeleton or a linen coat. */
const SLUSH = { base: '#596165', mottle: '#656e73', trodden: '#50565a', shade: '#444a4e', print: '#4a4b49', lit: '#7f8a90' } as const;

/** Fresh snow, on what stands above the ground only. */
const SNOW = { hi: '#e2e9ec', mid: '#b9c6cd', dark: '#8b9ba6' } as const;

const LOG = { hi: '#a89072', light: '#87704f', mid: '#665239', dark: '#443524', deep: '#2a2017' } as const;
const FIELDSTONE = { hi: '#8f938c', light: '#747871', mid: '#5b5f59', dark: '#434641', deep: '#2f312d' } as const;
const SHINGLE = { hi: '#6d7a85', light: '#566370', mid: '#455059', dark: '#333c45', deep: '#242a31' } as const;
const CLOTH = { hi: '#d0a03c', mid: '#a67a28', dark: '#6f4f1b' } as const;
const IRON = { light: '#8c9094', mid: '#5f6367', dark: '#33363a' } as const;
const SEDGE = { back: '#4b4636', body: '#6b6449', lit: '#8a8261', head: '#a9a489' } as const;
const SOOT = { soot: '#24201c', deep: '#191613', ash: '#5b5a57' } as const;

/** The letters the sketches below are written in. */
const INK: Readonly<Record<string, string>> = {
  S: SNOW.hi, s: SNOW.mid, z: SNOW.dark,
  A: LOG.hi, B: LOG.light, b: LOG.mid, c: LOG.dark, k: LOG.deep,
  h: FIELDSTONE.hi, l: FIELDSTONE.light, m: FIELDSTONE.mid, d: FIELDSTONE.dark, e: FIELDSTONE.deep,
  R: CLOTH.hi, r: CLOTH.mid, q: CLOTH.dark,
  I: IRON.light, i: IRON.mid, j: IRON.dark,
  C: '#b0a68c', v: '#8c8268', w: '#655d49', f: '#a9a79c',
};

// ---------------------------------------------------------------------------
// Ground
// ---------------------------------------------------------------------------

type TileArt = (grid: PixelGrid, site: TileSite) => void;

const isSnow = (t: number | undefined): boolean => t === TILE.MEADOW;
const isRoad = (t: number | undefined): boolean => t === TILE.PATH;

/** The lenses of water that make up one puddle, as [x, y, width]; each is three or four rows deep. */
const PUDDLES: readonly (readonly (readonly [number, number, number])[])[] = [
  [[1, 0, 13], [0, 3, 9]],
  [[0, 1, 9], [5, 0, 11], [8, 4, 6]],
  [[0, 0, 8]],
  [[3, 0, 9], [0, 2, 15], [6, 5, 8]],
  [[0, 0, 6], [8, 3, 7]],
];

/**
 * One puddle: flat lenses of dull water run together, dark along the far lip,
 * a streak of sky on each. Always several times wider than it is deep; a
 * rounder one reads as a boulder, or as a pool that would stop a walker.
 */
const puddle: MarkPainter = (g, x, y, s) => {
  const lenses = PUDDLES[pick(s, 1, PUDDLES.length)]!;
  for (const [dx, dy, w] of lenses) pixelRect(g, x + dx + 2, y + dy - 1, w - 4, 1, PUDDLE.rim);
  for (const [dx, dy, w] of lenses) {
    pixelRect(g, x + dx + 1, y + dy, w - 2, 3, PUDDLE.body);
    pixelRect(g, x + dx, y + dy + 1, w, 1, PUDDLE.body);
  }
  for (const [dx, dy, w] of lenses) pixelRect(g, x + dx + 2 + pick(s, dx + 2, 3), y + dy + 1, w >> 1, 1, PUDDLE.glint);
};

/** Puddles where the mud lies low, over any tile border. */
const puddles: TileArt = (grid, site) => scatterMarks(grid, site, 50, 0.2, puddle);

/** How deep in old snow a cell is, its edge ragged; above 0.42 is inside. */
const snowDepth = (site: TileSite): CellField => raggedPatch(site, isSnow, 55, 0.5);

/** Where boots have worn the snow through to the mud: above 0.7. */
const wornThrough = (site: TileSite): CellField => mapNoise(site, 7, 56, 1.5);

/** Old snow in broad patches, trodden to three tones, shaded along its lower right rim and holed where the mud shows. */
function snow(grid: PixelGrid, site: TileSite): void {
  const depth = snowDepth(site), worn = wornThrough(site), lump = mapNoise(site, 5, 57, 1.8);
  const lies = (x: number, y: number): boolean => depth(x, y) >= 0.42 && worn(x, y) < 0.74;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (!lies(x, y)) continue;
      const n = lump(x, y), edge = !lies(x + 1, y + 1);
      setPixel(grid, x, y, edge ? SLUSH.shade : n > 0.64 ? SLUSH.mottle : n < 0.34 ? SLUSH.trodden : SLUSH.base);
    }
}

/** Boot holes, grass showing through and a few clean crusts on the snow. */
function snowMarks(grid: PixelGrid, site: TileSite): void {
  const depth = snowDepth(site), worn = wornThrough(site);
  scatterMarks(grid, site, 58, 3.2, (g, x, y, s) => {
    if (!readable(x, y) || depth(x, y) < 0.56 || worn(x, y) > 0.68) return;
    const kind = pick(s, 1, 4);
    if (kind === 0) { pixelRect(g, x, y, 1, 2, SEDGE.back); setPixel(g, x + 1, y - 1, SEDGE.lit); }
    else if (kind === 1) pixelRect(g, x, y, 3, 1, SLUSH.lit);
    else { pixelRect(g, x, y, 2, 2, SLUSH.print); pixelRect(g, x + 4, y + 2, 2, 2, SLUSH.print); }
  });
}

const ROAD = {
  base: '#4d4337', worn: '#574c3f', rim: '#352e25', rut: '#2f2921', wet: '#4d575b', lip: '#62574a', log: '#5d4f3c', logLit: '#6d5e49', gap: '#2e2820',
} as const;

/** Rows of the two ruts within a road tile. */
const RUT_ROWS = [4, 10] as const;

/**
 * The supply road: a sunk track with two ruts, wet in places, and split logs
 * thrown across it where the mud was worst. Only a few logs together and never
 * a whole stretch: a full road of them looks like a fence lying down.
 */
function road(grid: PixelGrid, site: TileSite): void {
  const depth = raggedPatch(site, isRoad, 8, 0.3), worn = mapNoise(site, 7, 9, 2);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = depth(x, y);
      if (d >= 0.52) setPixel(grid, x, y, d < 0.6 ? ROAD.rim : worn(x, y) > 0.6 ? ROAD.worn : ROAD.base);
    }
  if (!isRoad(site.at(0, 0))) return;
  const across = isRoad(site.at(0, -1)) || isRoad(site.at(0, 1)) || !(isRoad(site.at(-1, 0)) || isRoad(site.at(1, 0)));
  /** Paints at `k` along the road and `d` across it, whichever way it runs. */
  const put: RoadBrush = (k, d, w, h, c) => (across ? pixelRect(grid, k, d, w, h, c) : pixelRect(grid, d, k, h, w, c));
  const from = (across ? site.col : site.row) * N, lane = across ? site.row * 2 : site.col * 2 + 1;
  for (const rut of RUT_ROWS)
    for (let k = 0; k < N; k++) {
      const d = rut + Math.round((wander(from + k, 22, lane) - 0.5) * 4);
      put(k, d, 1, 2, wander(from + k, 9, lane + rut) > 0.72 ? ROAD.wet : ROAD.rut);
      put(k, d + 2, 1, 1, ROAD.lip);
    }
  roadLogs(put, from, lane);
}

/** Paints a rect on the road: along it, across it, and its size both ways. */
type RoadBrush = (k: number, d: number, w: number, h: number, c: string) => void;

/** The logs across the road, four columns apart, in short runs. */
function roadLogs(put: RoadBrush, from: number, lane: number): void {
  for (let k = 0; k < N; k += 4) {
    const s = latticeSeed(from + k, lane);
    if (wander(from + k, 26, lane + 2) < 0.66 || hash01(s, 60) < 0.2) continue;
    const top = 1 + pick(s, 61, 3), len = 10 + pick(s, 62, 4);
    put(k, top, 3, len, ROAD.log);
    put(k, top, 1, len, ROAD.logLit);
    put(k + 3, top, 1, len, ROAD.gap);
    put(k, top + len, 3, 1, ROAD.gap);
  }
}

/** What lies on bare mud: grit, boot prints filled with water, churned clods, a splinter. */
const MUD_MARKS: readonly MarkPainter[] = [
  (g, x, y) => { pixelRect(g, x, y + 1, 3, 1, MUD.shadow); pixelRect(g, x, y, 2, 1, MUD.stone); setPixel(g, x, y, MUD.stoneHi); },
  (g, x, y) => { for (const [dx, dy] of [[0, 0], [4, 3], [8, 0]] as const) { pixelRect(g, x + dx, y + dy, 2, 2, MUD.print); setPixel(g, x + dx + 3, y + dy, MUD.print); } },
  (g, x, y) => { pixelRect(g, x, y, 4, 1, MUD.rut); pixelRect(g, x + 1, y + 1, 3, 1, MUD.rutLit); },
  (g, x, y) => { pixelRect(g, x, y, 3, 1, MUD.rut); pixelRect(g, x + 4, y + 2, 3, 1, MUD.rut); setPixel(g, x + 1, y + 1, MUD.rutLit); },
  (g, x, y) => { pixelRect(g, x, y, 1, 2, SEDGE.body); pixelRect(g, x + 1, y - 1, 1, 3, SEDGE.lit); setPixel(g, x + 2, y + 1, SEDGE.body); },
  (g, x, y) => { pixelRect(g, x, y, 4, 1, LOG.mid); setPixel(g, x, y, LOG.light); },
];

/** The ground itself: mud, puddles, old snow, the log road. What stands on a tile stands on this. */
function bed(grid: PixelGrid, site: TileSite): void {
  stainedGround(grid, site, MUD);
  puddles(grid, site);
  if (inReach(site.at, isSnow)) snow(grid, site);
  if (inReach(site.at, isRoad)) road(grid, site);
}

/** The ground of a tile with nothing standing on it, where the small marks have room. */
function openGround(grid: PixelGrid, site: TileSite): void {
  stainedGround(grid, site, MUD);
  furrows(grid, site, MUD);
  puddles(grid, site);
  scatterMarks(grid, site, 20, 0.8, (g, x, y, s) => MUD_MARKS[pick(s, 30, MUD_MARKS.length)]!(g, x, y, s));
  if (inReach(site.at, isSnow)) { snow(grid, site); snowMarks(grid, site); }
  if (inReach(site.at, isRoad)) road(grid, site);
}

// ---------------------------------------------------------------------------
// What lies on the ground
// ---------------------------------------------------------------------------

/** What the winter's fighting left: arrows, a split shield, a helmet full of snow, a cold campfire, a broken spear, a crate. */
export const LITTER: readonly PixelGrid[] = [
  ['.....f..', '....ff..', '...b....', '..b...f.', '.b...ff.', '.c..b...', '...b....', '...c....'],
  ['.f......', '.ff.....', '...b....', '....b.f.', '....c.f.', '......b.', '......b.', '......c.'],
  ['..bcb...', '.bBcBb..', 'bBBciBb.', 'bBBcBBb.', '.bB.cBb.', '..b..b%.', '...%%%..'],
  ['..iii...', '.iIIii..', '.IIiiij.', '.issszj.', '.ij.jij.', '..%%%%..'],
  ['..l.lm..', '.m.kk.l.', 'l.kjjk.m', 'm.jkkj.d', '.d.kk.m.', '..m.dd..'],
  ['.......I', '......Ij', '.....b..', '...bb...', '........', '.bb.....', 'b.......'],
  ['.BBBBb..', '.bbcbc..', '.BB.Bb..', '.bc.bc.B', '..c%%%b.', '...%%%..'],
].map((rows) => sketch(rows, INK));

/** One piece of litter, and on some tiles a second arrow beside it. */
function litter(grid: PixelGrid, seed: number): void {
  stamp(grid, LITTER[pick(seed, 80, LITTER.length)]!, 1 + pick(seed, 81, 4), 1 + pick(seed, 82, 3), MUD.shadow);
  if (pick(seed, 83, 4) === 0) stamp(grid, LITTER[pick(seed, 86, 2)]!, 7 + pick(seed, 84, 2), 7 + pick(seed, 85, 2), MUD.shadow);
}

// ---------------------------------------------------------------------------
// Palisades and loose cover of stone and wicker
// ---------------------------------------------------------------------------

/** Rows from one board of the walk to the next; not a divisor of the tile, so the boards ignore its border. */
const BOARD = 5;

/** The walk along the top of the wall: boards laid across it, a few newer, one sprung here and there, snow in the gaps. */
function boards(grid: PixelGrid, site: TileSite): void {
  const top = site.row * N, drift = mapNoise(site, 4, 90, 3);
  for (let y = 0; y < N; y++) {
    const board = Math.floor((top + y) / BOARD), v = (top + y) % BOARD;
    const tone = WALK.tones[pick(latticeSeed(site.col >> 1, board), 91, WALK.tones.length)]!;
    pixelRect(grid, 0, y, N, 1, v === BOARD - 1 ? WALK.gap : v === 0 ? WALK.lit : tone);
    if (v !== BOARD - 1) for (let x = 0; x < N; x++) if (drift(x, y) > 0.8) setPixel(grid, x, y, v === 0 ? SNOW.mid : SNOW.dark);
  }
}

const WALK = { lit: '#786650', gap: '#483a2d', tones: ['#6d5b43', '#64533c', '#735f45', '#5a4a36'] } as const;

/** The sharpened tip of a log seen from above and in front, five columns wide: snow on some, bare wood on others. */
function logTip(grid: PixelGrid, x: number, y: number, seed: number): void {
  const snowy = pick(seed, 95, 5) < 2;
  pixelRect(grid, x, y + 1, 5, 4, LOG.mid);
  pixelRect(grid, x + 1, y, 2, 1, snowy ? SNOW.hi : LOG.hi);
  pixelRect(grid, x, y + 1, 2, 2, snowy ? SNOW.mid : LOG.hi);
  pixelRect(grid, x + 2, y + 1, 1, 3, LOG.light);
  pixelRect(grid, x + 4, y + 1, 1, 4, LOG.dark);
  setPixel(grid, x, y, LOG.deep);
  pixelRect(grid, x + 3, y, 2, 1, LOG.deep);
}

/** Rows from one log to the next along the side of a wall. */
const TIP_STEP = 4;

/** A row of log tips down the left or right side of the walk, each standing in front of the last. */
function sidePalisade(grid: PixelGrid, site: TileSite, side: 'left' | 'right'): void {
  const x = side === 'left' ? 0 : N - 5;
  pixelRect(grid, x, 0, 5, N, LOG.deep);
  pixelRect(grid, side === 'left' ? 5 : x - 1, 0, side === 'left' ? 2 : 1, N, WALK.gap);
  for (let k = 0; k * TIP_STEP < N; k++) {
    const seed = latticeSeed(site.col * 2 + (side === 'left' ? 0 : 1), site.row * 4 + k);
    if (hash01(seed, 96) < 0.08) pixelRect(grid, x + 1, k * TIP_STEP + 2, 3, 2, LOG.dark);
    else logTip(grid, x, k * TIP_STEP, seed);
  }
}

/** The far side of a wall that runs across: the backs of the logs, tips up, over the walk. */
function farPalisade(grid: PixelGrid, site: TileSite): void {
  uprights(grid, site, 0, 6);
  pixelRect(grid, 0, 6, N, 2, WALK.gap);
}

/** A run of upright logs four columns wide, sharpened at uneven heights, from `top` down `h` rows. */
function uprights(grid: PixelGrid, site: TileSite, top: number, h: number): void {
  pixelRect(grid, 0, top, N, 3, LOG.deep);
  for (let k = 0; k < 4; k++) {
    const s = latticeSeed(site.col * 4 + k, site.row), x = k * 4, y = top + pick(s, 97, 3);
    const body = pick(s, 98, 3) === 0 ? LOG.mid : LOG.light, snowy = pick(s, 99, 5) < 2;
    pixelRect(grid, x, y + 1, 1, h - (y - top) - 1, body === LOG.mid ? LOG.light : LOG.hi);
    pixelRect(grid, x + 1, y + 1, 2, h - (y - top) - 1, body);
    pixelRect(grid, x + 3, y + 1, 1, h - (y - top) - 1, LOG.deep);
    pixelRect(grid, x + 1, y, 1, 1, snowy ? SNOW.hi : LOG.hi);
    if (snowy) pixelRect(grid, x, y + 1, 2, 1, SNOW.mid);
  }
}

/** The wall's front: upright logs lashed to a beam, their feet in the mud and a little snow. */
function frontFace(grid: PixelGrid, site: TileSite, open: RampartSides): void {
  uprights(grid, site, 0, N);
  pixelRect(grid, 0, 7, N, 1, LOG.light);
  pixelRect(grid, 0, 8, N, 1, LOG.dark);
  for (const x of [3, 11]) pixelRect(grid, x, 6, 2, 4, '#8f8468');
  pixelRect(grid, 0, N - 1, N, 1, LOG.deep);
  if (open.right) pixelRect(grid, N - 2, 1, 2, N - 1, LOG.deep);
}

/** What hangs on some of the fronts: a shield, a hide against fire arrows, a loop to shoot through. */
const FACE_GEAR: readonly PixelGrid[] = [
  ['.qrrq.', 'qRRrrq', 'rRiirq', 'rRiirq', 'qrrrqq', '.qqqq.'],
  ['CCCCvv', 'CvCCvw', 'CCCvvw', 'CCvvvw', '.vvw.w', '..w...'],
  ['kkkkkk', 'kjjjjk'],
].map((rows) => sketch(rows, INK));

/** What stands on the walk, on some tiles: a cask, sandbags, a heap of stones, sheaves of arrows, a hole burnt through, a pennant. */
const WALK_GEAR: readonly PixelGrid[] = [
  ['.BBBb.', 'BAAABc', 'iiiiij', 'BABBbc', 'iiiiij', '.cccc%'],
  ['.CCv..', 'CCvvw.', '.CCvCv', 'CCvvCvw', 'vvwwvww'],
  ['..hh..', '.hllm.', 'hlmhlm', 'lmmlmd', '.eeee%'],
  ['f.f.f.', 'b.b.b.', 'bbbbb.', 'BAAAb%', 'bbbbc%'],
  ['..kkk..', '.kjjjk.', 'kjjkjjk', 'kjkkkjk', '.kjjjk.', '..kk...'],
  ['kRR...', 'kRRRr.', 'krRRrq', 'krrq..', 'k.....', 'k.....', 'k%....'],
].map((rows) => sketch(rows, INK));

/** A rampart tile: the walk, whatever stands on it, then a palisade on every open side. */
function rampart(grid: PixelGrid, site: TileSite): void {
  const open = rampartSides(site.at);
  boards(grid, site);
  const gear = open.bottom || open.top ? null : rampartGear(site.seed, WALK_GEAR.length);
  if (gear !== null)
    stamp(grid, WALK_GEAR[gear]!, open.left ? 7 : 3, 3 + pick(site.seed, 96, 6), WALK.gap);
  if (open.left) sidePalisade(grid, site, 'left');
  if (open.right) sidePalisade(grid, site, 'right');
  if (open.top) farPalisade(grid, site);
  if (!open.bottom) return;
  frontFace(grid, site, open);
  const hung = pick(site.seed, 98, 7);
  if (hung < FACE_GEAR.length) stamp(grid, FACE_GEAR[hung]!, 5, 8, LOG.deep);
}

/** Loose rock: wicker gabions full of stone, a wall of sandbags, a cairn under snow, a rock split by frost. */
export const RUBBLE: readonly PixelGrid[] = [
  [
    '................', '...SSs...hhs....', '..hllSs.hlllm...', '.hlmhlmmhlmhlm..', '.CCCCCw.CCCCCw..', '.CvCvCw.CvCvCw..',
    '.CvCvCw.CvCvCw..', '.vvvvvw.vvvvvw..', '.CvCvCw.CvCvCw..', '.CvCvCw.CvCvCw..', '.vvvvvw.vvvvvw..', '.wwwwww%wwwwww%.',
    '..%%%%%%%%%%%%%.',
  ],
  [
    '................', '................', '.....sSSs.......', '....CCCCvw......', '....vvvvww......', '..CCCvwCCCvw....',
    '..vvvwwvvvww....', '.CCCvwCCCvwCCw..', '.vvvwwvvvwwvww..', 'CCCCvwCCCCvwCCvw', 'vvvvwwvvvvwwvvww', '.kkkkkkkkkkkkkk%',
    '..%%%%%%%%%%%%%.',
  ],
  [
    '................', '......SSs.......', '.....SSSss......', '....hlllmmd.....', '....hlllmmd.....', '..SSseeeeSSs....',
    '.hSSssdehSSsmd..', '.hllmmdehllmmd..', '.hllmmdehllmmd..', 'hlleehllmmeemmd.', 'hlldehllmmdemdd.', '.eeeeeeeeeeeee%.',
    '..%%%%%%%%%%%%%.',
  ],
  [
    '................', '...SSs..........', '..SSSss..SSs....', '..hlllm.hllsz...', '.hllllmehllmmd..', '.hlllmmehllmmd..',
    '.hlllmdehlmmmdd.', '.llllmdellmmmdd.', '.llmmmdelmmmddd.', '.lmmmddemmmmdde.', '.mmmddde.mdddde.', '..eeeee%..eeee%.',
    '..%%%%%%%%%%%%%.',
  ],
].map((rows) => sketch(rows, INK));

/** Cover on the open field: a bare tree in snow, a stack of logs, a covered wagon, a hedge of stakes. */
export const COVER: readonly PixelGrid[] = [
  [
    '...S......S.....', '...b..S..Sb.....', '.S.bc.b..bc.Ss..', '.bb.bcb.bc.bb...', '..cbbbcbbcbc....', '....cbbbbcc.....',
    '..Ss.cBbc..S....', '..bbbcBbccbb....', '....ccBbcc......', '......Bbc.......', '......Bbc.......', '......Bbc.......',
    '.....ABbc.......', '....SABbbcs.....', '...%%%%%%%%%....', '....%%%%%%%.....',
  ],
  [
    '................', '................', '.....SSSSSSs....', '....AABBBBBBc...', '....Akbbbbbbc...', '..SSSSsSSSSSSs..',
    '..AABBBAABBBBBc.', '..AkbbbAkbbbbbc.', '.SSSSsSSSSsSSSs.', 'AABBBAABBBAABBBc', 'AkbbbAkbbbAkbbbc', '.kkkkkkkkkkkkkk%',
    '..%%%%%%%%%%%%%.',
  ],
  [
    '................', '...SSSSSSSSs....', '..SSCCCCCCsss...', '..CCvCCCvCCCvw..', '.CCCvCCCvCCCvww.', '.CCCvCCCvCCCvww.',
    '.CCCvCCCvCCCvww.', '.vvvwvvvwvvvwww.', 'BAAAAAAAAAAAAAAc', 'bbbbbbbbbbbbbbbc', '..ABccccccABcc..', '.ABkBc%%%ABkBc..',
    '..ABc%%%%%ABc%..', '..%%%%%%%%%%%%..',
  ],
  [
    '................', '..S....S....S...', '..Ab...Ab...Ab..', '...Ab...Ab...Ab.', '...Ab...Ab...Ab.', 'SSSABSSSABSSSABS',
    'BBBBBBBBBBBBBBBB', 'cccccccccccccccc', '..bB...bB...bB..', '.bB...bB...bB...', '.bB%%.bB%%.bB%%.', 'bB%%%bB%%%bB%%%.',
    '..%%%%%%%%%%%%%.',
  ],
].map((rows) => sketch(rows, INK));

/** What is left of a stake that burned. */
const STUB = sketch(['.c..', 'cj..', 'cjc.', 'cjj.'], { c: '#4a4038', j: '#120f0c' });

/** Burnt ground: the snow is gone from it, and some of it holds a charred stub. */
function ash(grid: PixelGrid, site: TileSite): void {
  stainedGround(grid, site, MUD);
  sootOver(grid, site, SOOT);
  if (pick(site.seed, 168, 2) === 0) stamp(grid, STUB, 6, 6, MUD.shadow);
}

/** New growth on burnt ground: a spruce shoot, a third of a tree's height. */
const SHOOT = sketch(['..G..', '.gGg.', '..Gg.', '.GGgg', '..b..', '.%%%.'], { G: '#5d7a56', g: '#3e5740', b: LOG.mid });

function sapling(grid: PixelGrid, site: TileSite): void {
  stainedGround(grid, site, MUD);
  sootOver(grid, site, SOOT);
  stamp(grid, SHOOT, 5 + pick(site.seed, 170, 2), 7, '#120f0c');
}

/** A pool under rotten ice. The generator places none. */
const POOL: PoolTones = { body: '#2c3f4a', mud: '#332b21', wet: '#8b9ba6', stone: MUD.stone, growth: SEDGE.body };

const BARK: Tones = { dark: LOG.deep, mid: LOG.dark, light: LOG.mid, hi: LOG.light };

/** Limbs of the big bare tree as [x0, y0, x1, y1]. */
const LIMBS: readonly (readonly [number, number, number, number])[] = [
  [15, 17, 6, 9], [6, 9, 2, 8], [8, 11, 7, 3], [15, 14, 13, 3], [13, 7, 17, 1], [17, 16, 25, 8], [25, 8, 30, 8], [22, 11, 24, 3], [17, 12, 20, 5],
];

/** A great bare oak with snow along its limbs, two tiles a side. The generator places none. */
const bigTree = memoArt(() => {
  const g = makePixelGrid(N * 2, N * 2);
  pixelEllipse(g, 17, 28.5, 11, 2.8, SHADOW);
  for (const [x0, y0, x1, y1] of LIMBS) {
    line(g, x0, y0 + 1, x1, y1 + 1, LOG.deep);
    line(g, x0, y0, x1, y1, LOG.mid);
    line(g, (x0 + x1) / 2, (y0 + y1) / 2 - 1, x1, y1 - 1, SNOW.mid);
  }
  trunk(g, 13, 13, 6, 16, BARK);
  pixelRect(g, 14, 14, 1, 13, BARK.hi);
  return g;
});

// ---------------------------------------------------------------------------
// The tower
// ---------------------------------------------------------------------------

/** How many towers differ from each other: the snow and holes in the roof, and what hangs on the loft. */
export const TOWER_LOOKS = 6;

/** The foot: fieldstones in mortar, spreading toward the ground, darker to the right. */
function stoneFoot(g: PixelGrid): void {
  for (let y = 20; y < 30; y++) {
    const x0 = y > 26 ? 6 : 7, x1 = y > 26 ? 25 : 24;
    pixelRect(g, x0, y, x1 - x0 + 1, 1, FIELDSTONE.dark);
  }
  const stones: readonly (readonly [number, number, number, number])[] = [
    [7, 21, 4, 3], [12, 21, 5, 2], [18, 21, 3, 3], [22, 21, 3, 2], [7, 25, 3, 2], [9, 28, 3, 1],
    [19, 25, 4, 2], [21, 28, 4, 1], [6, 28, 2, 1], [23, 24, 2, 3],
  ];
  for (const [x, y, w, h] of stones) {
    pixelRect(g, x, y, w, h, x < 12 ? FIELDSTONE.light : FIELDSTONE.mid);
    pixelRect(g, x, y, w - 1, 1, x < 12 ? FIELDSTONE.hi : FIELDSTONE.light);
  }
  pixelRect(g, 6, 29, 20, 1, FIELDSTONE.deep);
}

/** The loft: upright planks jutting past the foot on braces, with loops to shoot from. */
function loft(g: PixelGrid): void {
  for (let x = 4; x < 28; x++) {
    const k = (x - 4) % 4, far = x > 20;
    const c = k === 0 ? (far ? LOG.light : LOG.hi) : k === 3 ? LOG.dark : far ? LOG.mid : LOG.light;
    pixelRect(g, x, 11, 1, 9, c);
  }
  pixelRect(g, 3, 19, 26, 1, LOG.light);
  pixelRect(g, 3, 20, 26, 1, LOG.deep);
  for (const x of [4, 5]) pixelRect(g, x, 21, 1, 4 - (x - 4) * 2, LOG.mid);
  for (const x of [26, 27]) pixelRect(g, x, 21, 1, 2 + (x - 26) * 2, LOG.dark);
  for (const x of [8, 14, 21]) { pixelRect(g, x, 14, 3, 3, LOG.deep); pixelRect(g, x, 17, 3, 1, LOG.hi); }
}

/** First and last row of the roof, and the half-width it grows from and to. */
const ROOF = { top: 2, eave: 12, ridge: 5, reach: 14 } as const;

/** The roof: a steep hip of shingles, its left slope lit, its right slope dark, the front in rows. */
function roof(g: PixelGrid): void {
  for (let y = ROOF.top; y <= ROOF.eave; y++) {
    const t = (y - ROOF.top) / (ROOF.eave - ROOF.top), half = Math.round(ROOF.ridge + (ROOF.reach - ROOF.ridge) * t);
    const hip = Math.round(half * (0.35 + 0.25 * t)), row = (y - ROOF.top) % 3;
    pixelRect(g, 16 - half, y, half * 2, 1, row === 2 ? SHINGLE.dark : SHINGLE.mid);
    pixelRect(g, 16 - half, y, half - hip, 1, row === 2 ? SHINGLE.mid : SHINGLE.light);
    pixelRect(g, 16 + hip, y, half - hip, 1, row === 2 ? SHINGLE.deep : SHINGLE.dark);
  }
  pixelRect(g, 11, ROOF.top - 1, 10, 1, SHINGLE.hi);
  pixelRect(g, 2, ROOF.eave + 1, 28, 1, SHINGLE.deep);
}

/** Snow left on the roof, thick on the ridge and the cold left slope, hanging over the eave; `look` moves its lower edge. */
function roofSnow(g: PixelGrid, look: number): void {
  for (let x = 2; x < 30; x++) {
    const ridge = ROOF.top + Math.max(0, Math.abs(x - 15.5) - 5), cold = x < 12 ? 4 : x < 20 ? 1 : 0;
    const low = Math.round(ridge + cold + hash01(latticeSeed(x >> 1, look), 40) * 3);
    for (let y = Math.floor(ridge) - 1; y <= Math.min(low, ROOF.eave); y++)
      if (y < ROOF.top || g[y]?.[x]) setPixel(g, x, y, y === low ? SNOW.dark : x < 12 ? SNOW.hi : SNOW.mid);
  }
  for (const x of [4, 9, 10, 17, 25]) pixelRect(g, x, ROOF.eave + 1, 1, 1 + ((x + look) % 3), SNOW.mid);
}

/** The door between the stones, a lit lantern beside it, a plank step. */
const DOOR = sketch(
  ['.kkkk...', 'kBbBbk..', 'kBbBbkj.', 'kBbBbkY.', 'kBbIbkj.', 'kBbBbk..', 'kBbBbk..', 'AAAAAA..'], { ...INK, Y: '#f0b84a' });

/** What hangs on the loft or stands by the foot: a long banner, hides nailed up against fire, a ladder. */
const LOFT_GEAR: readonly PixelGrid[] = [
  ['kkkkkk', 'RrrrrR', 'RrkrrR', 'RkkkrR', 'RrkkrR', 'RrrkrR', 'Rrrrrq', 'Rr..rq', 'R....q'],
  ['kkkkkkk', 'CCvCCCv', 'CCvCCvv', 'CvvCCvw', 'CC.vCCw', '.v..vw.', '....w..'],
  ['A...A', 'BbbbB', 'A...A', 'BbbbB', 'A...A', 'BbbbB', 'A...A', 'BbbbB', 'A...A', 'B...B'],
].map((rows) => sketch(rows, INK));

/** Where each piece of LOFT_GEAR goes. */
const GEAR_AT: readonly (readonly [number, number])[] = [[21, 14], [5, 13], [7, 19]];

/** A hole burnt in the front of the roof, its rafters showing. */
const ROOF_HOLE = sketch(['..kk...', '.kckck.', 'kckkckk', 'kckkckk', '.kkckk.'], INK);

/** One whole tower: shadow, foot, door, loft, roof, then what tells it from the next one. */
export const TOWER = memoArt((look) => {
  const g = makePixelGrid(N * 2, N * 2);
  pixelEllipse(g, 19, 28, 12, 3.4, SHADOW);
  stoneFoot(g);
  loft(g);
  stamp(g, DOOR, 13, 22, SHADOW);
  roof(g);
  roofSnow(g, look);
  if (look % 3 === 2) stamp(g, ROOF_HOLE, 14, 6, SHADOW);
  const gear = look % LOFT_GEAR.length;
  stamp(g, LOFT_GEAR[gear]!, ...GEAR_AT[gear]!, SHADOW);
  return g;
});

// ---------------------------------------------------------------------------
// The table
// ---------------------------------------------------------------------------

const { standing, walked } = groundedArt({ bed, open: openGround, plain: MUD.base });

const TILES: TilePainters = {
  [TILE.EMPTY]: walked,
  [TILE.MEADOW]: walked,
  [TILE.PATH]: walked,
  [TILE.FLOWERS]: standing((grid, { seed }) => litter(grid, seed)),
  [TILE.TALL_GRASS]: standing((grid, { seed }) => stalks(grid, seed, SEDGE)),
  [TILE.ROCK]: (grid, site) => {
    if (isRampart(site.at)) rampart(grid, site);
    else standing((g, { seed }) => stamp(g, RUBBLE[pick(seed, 12, RUBBLE.length)]!, 0, 1, MUD.shadow))(grid, site);
  },
  [TILE.TREE]: standing((grid, { seed }) => stamp(grid, COVER[pick(seed, 14, COVER.length)]!, 0, 0, MUD.shadow)),
  [TILE.HUT]: standing((grid, site) => stampQuarter(grid, TOWER(towerLook(site, TOWER_LOOKS)), site.at, TILE.HUT, MUD.shadow)),
  [TILE.OAK]: standing((grid, site) => stampQuarter(grid, bigTree(0), site.at, TILE.OAK, MUD.shadow)),
  [TILE.ASH]: ash,
  [TILE.SAPLING]: sapling,
  [TILE.WATER]: (grid, site) => paintPool(grid, site.seed, site.at, POOL, (g) => pixelRect(g, 0, 0, N, N, MUD.base)),
};

/** The flicker over cover is cold light on snow. */
const LIVE: AnimatedPalette = {
  waterBase: [POOL.body, '#33485a'],
  waterRipple: ['#4d6473', '#22323b'],
  treeFlicker: (a) => `rgba(200,215,225,${a.toFixed(2)})`,
};

/** The timber fort in the thaw. */
export const BASTION_THEME: TileTheme = {
  tiles: TILES,
  tops: { [TILE.TALL_GRASS]: (grid, { seed }) => stalksFront(grid, seed, SEDGE) },
  live: LIVE,
};

/** Art pixels per tile side. */
export const BASTION_TILE_GRID = TILE_GRID;

/** Columns the numbered tiles of `paintBastionGround` are laid out in. */
const FIELD_COLS = 40;

/**
 * Open ground number `n` of a field with nothing else on it. The guards are
 * drawn to stand clear of this floor, and guard-grids.test.ts measures it here.
 */
export function paintBastionGround(grid: PixelGrid, n: number): void {
  const row = Math.floor(n / FIELD_COLS), col = n % FIELD_COLS;
  BASTION_THEME.tiles[TILE.EMPTY]?.(grid, { seed: n, row, col, at: () => TILE.EMPTY });
}
