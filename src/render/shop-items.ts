/**
 * The things for sale, as pixel art lit by their shape.
 *
 * A row of the shop is a rule and not a picture: an archer's and a ranger's
 * `tools` are one rule, and one is a keg and the other a satchel. So a picture
 * is chosen by the row and the hero, in {@link artOf}, and nowhere else.
 *
 * What the player has bought shows as a rim of metal round the picture.
 */

import type { CharacterKind } from '../net/protocol';
import type { ShopRowId } from '../ui/shop-view';
import { bodyGrid } from './bomb-art';
import { CHAR, GOLD, ICE, LEATHER, PAPER, RED, STEEL, WOOD, bar, litShape, slab, tonesOf, type Form, type Skin, type Tones } from './lit-form';
import { memoBy } from './paint-kit';
import { itemGrid as pickupGrid } from './pickup-art';
import { makePixelGrid, pixelOutline, selectiveOutline, setPixel, type PixelGrid } from './pixel-grid';
import { spriteCanvas } from './pixel-sprite';
import { rasteriseSolid } from './stamps';

/** The side of an item's frame in cells: the picture, and room for its rim. */
export const ITEM_SIDE = 44;

const INK = '#07080E';
const VIOLET = tonesOf('#7A4BC8'), BLOOD = tonesOf('#C82C3C'), STORM = tonesOf('#2C4CA8'), GLASS = tonesOf('#8FB8C8');
const STRAW = tonesOf('#D8A640'), LEAF = tonesOf('#3F9A44'), IRON = tonesOf('#2A2438');

// ── Building blocks ──────────────────────────────────────────────────────────

/** What a part looks like beyond its height and tones. */
type Finish = Pick<Skin, 'polish' | 'fixed'>;
const MATT: Finish = {};
const GLOSS: Finish = { polish: 'gloss' };

/** The first of `forms` that has something at a point, so the first one is in front. */
export const frontOf = (...forms: readonly Form[]): Form => (u, v) => {
  for (const f of forms) { const s = f(u, v); if (s) return s; }
  return null;
};

/** A form moved to (x, y) and turned by `a` radians. */
export const placed = (f: Form, x: number, y: number, a = 0): Form => {
  const c = Math.cos(a), s = Math.sin(a);
  return (u, v) => f((u - x) * c + (v - y) * s, (v - y) * c - (u - x) * s);
};

/** A ball of radius `r`. */
export const ball = (r: number, tones: Tones, finish: Finish = MATT): Form => (u, v) => {
  const d = Math.hypot(u, v);
  return d >= r ? null : { height: bar(d, r), tones, ...finish };
};

/** A block with round corners, `hu` by `hv` from its middle, `rise` high. */
export const block = (hu: number, hv: number, r: number, rise: number, tones: Tones, finish: Finish = MATT): Form => (u, v) => {
  const height = slab(u, v, hu, hv, r, rise);
  return height === null ? null : { height, tones, ...finish };
};

/** A round pole along `u`. */
const pole = (len: number, r: number, tones: Tones): Form => (u, v) =>
  Math.abs(u) > len || Math.abs(v) >= r ? null : { height: bar(v, r) + 1, tones };

/** A form turned to `angle`, rasterised in a square of `side` cells and outlined. */
export function drawnForm(form: Form, side: number, angle = 0): PixelGrid {
  const at = rasteriseSolid(side, angle, litShape(form, angle));
  return selectiveOutline(Array.from({ length: side }, (_, y) => Array.from({ length: side }, (__, x) => at(x, y))), INK);
}

// ── What every hero can buy ──────────────────────────────────────────────────

const heart: Form = (u, v) => {
  const x = Math.abs(u) / 4.6, y = -(v - 4.6) / 4.6;
  return (x * x + y * y - 1) ** 3 - x * x * y ** 3 <= 0 ? { height: 9, tones: PAPER, fixed: 4 } : null;
};

const lightning: Form = (u, v) => {
  const y = v - 4, mid = y < 0 ? 0.8 - (y + 6) * 0.7 + 2.4 : 2.8 - y * 0.7;
  return Math.abs(y) < 6.6 && Math.abs(u - mid + 1.4) < 1.8 ? { height: 9, tones: GOLD, fixed: 4 } : null;
};

/** A round flask with a cork, `mark` printed on its glass. */
const flask = (tones: Tones, mark: Form): Form => frontOf(
  mark,
  placed(block(3.4, 2.4, 1.2, 3, WOOD), 0, -13),
  placed(block(4, 1.5, 1.2, 4, GLASS, GLOSS), 0, -10),
  placed(block(2.8, 4, 1.4, 3, GLASS, GLOSS), 0, -7),
  placed(ball(10.8, tones, GLOSS), 0, 4),
);

/** One long feather of the wing on a boot, its root at height `y`. */
const wingFeather = (y: number, len: number): Form => (u, v) => {
  const out = -(u + 3), off = v - y + out * 0.32;
  if (out <= 0 || out >= len || Math.abs(off) >= 2.1 - Math.max(0, out - len + 3) * 0.3) return null;
  return { height: 7 - Math.abs(off), tones: PAPER };
};

const wingedBoot: Form = frontOf(
  wingFeather(-7, 13), wingFeather(-3, 11), wingFeather(1, 8),
  placed(block(5.4, 2, 1.5, 4, GOLD), 1, -11),
  placed(block(4.6, 8, 2.4, 4, LEATHER), 1, -4),
  placed(block(9, 4.4, 3.6, 4, LEATHER), 5, 6),
  placed(block(9.6, 1.7, 1, 2, CHAR), 4.6, 11),
);

/** A golden feather: a white quill, and a vane notched along both edges. */
const plume: Form = (u, v) => {
  if (u < -16 || u > 15) return null;
  const off = v - u * u * 0.012 + 1;
  if (Math.abs(off) < 1.1) return { height: 3, tones: PAPER, fixed: 5 };
  const wide = u < -9 ? 0 : 6.2 * Math.sin(Math.PI * Math.min(1, (u + 10) / 25.5)) ** 0.7;
  if (Math.abs(off) > wide) return null;
  const notch = Math.floor(u + Math.abs(off)) % 5 === 0;
  return { height: 2 - Math.abs(off) * 0.2 - (notch ? 1.2 : 0), tones: GOLD };
};

// ── The knight ───────────────────────────────────────────────────────────────

const spear: Form = frontOf(
  (u, v) => {
    const wide = u < 3 ? 0 : u < 7 ? (u - 3) * 1.35 : (17.5 - u) * 0.54;
    return Math.abs(v) < wide ? { height: 4 - Math.abs(v) * 0.8, tones: STEEL, ...GLOSS } : null;
  },
  placed(block(2, 2.8, 1, 4, GOLD), 2, 0),
  pole(17, 1.7, WOOD),
);

/** A double axe: two blades that widen to a curved edge. */
const doubleAxe: Form = frontOf(
  placed(block(3.4, 2.6, 1, 6, GOLD), 7, 0),
  (u, v) => {
    const a = Math.abs(v), along = Math.abs(u - 7);
    if (a > 12 - along * along * 0.05 || along > 2.4 + (a / 12) ** 1.6 * 7) return null;
    return { height: a > 9.6 - along * along * 0.05 ? 2.6 - (a - 9) * 0.5 : 5.4 - a * 0.22, tones: STEEL, ...GLOSS };
  },
  pole(17, 1.8, WOOD),
);

/** The middle of the war horn: a curve from the mouthpiece, low on the left, up to the bell. */
const hornAt = (k: number): readonly [number, number] => [-15.5 + 25 * k, 3 + 19 * k - 30 * k * k];

/** A war horn: three gold bands on a horn that widens to its bell, and the dark of the bell. */
const warHorn: Form = (u, v) => {
  let best: { readonly k: number; readonly off: number } | null = null;
  for (let i = 0; i <= 40; i++) {
    const [x, y] = hornAt(i / 40), off = Math.hypot(u - x, v - y);
    if (best === null || off < best.off) best = { k: i / 40, off };
  }
  const { k, off } = best!, wide = 1.8 + k * k * 5.8;
  if (off >= wide) return null;
  // Past its end the bell is seen from the front: a gold lip round the dark inside.
  if (k > 0.98) return off > wide - 2.2 ? { height: 6, tones: GOLD, ...GLOSS } : { height: 2, tones: CHAR, fixed: 3 };
  const band = k < 0.1 || Math.abs(k - 0.45) < 0.05 || k > 0.86;
  return { height: bar(off, wide) + (band ? 1 : 0), tones: band ? GOLD : PAPER, ...(band ? GLOSS : MATT) };
};

// ── The wizard ───────────────────────────────────────────────────────────────

/** A tall crystal cut in three faces, a small one leaning on each side of it. */
const focusCrystal: Form = frontOf(
  (u, v) => {
    const wide = v < -6 ? (v + 15) * 0.78 : v < 6 ? 7 : (14 - v) * 0.87;
    if (v < -15 || v > 14 || Math.abs(u) > wide) return null;
    const face = u < -2.4 ? 3 + u * 0.55 : u > 2.6 ? 3.4 - u * 0.5 : 2.6;
    return { height: face * 1.5, tones: VIOLET, ...GLOSS };
  },
  placed(block(3, 7, 1.4, 4, VIOLET, GLOSS), 9, 7, 0.4),
  placed(block(2.6, 5.5, 1.4, 4, VIOLET, GLOSS), -9, 8, -0.4),
);

const hourglass: Form = frontOf(
  placed(block(10, 2.2, 1, 4, GOLD), 0, -13),
  placed(block(10, 2.2, 1, 4, GOLD), 0, 13),
  placed(block(1.4, 12, 1, 5, GOLD), -8.2, 0),
  placed(block(1.4, 12, 1, 5, GOLD), 8.2, 0),
  (u, v) => {
    const wide = 1.4 + Math.abs(v) * 0.47;
    if (Math.abs(v) > 11 || Math.abs(u) > wide) return null;
    const sand = v < 0 ? v > -6 : v > 5 + Math.abs(u) * 0.5;
    return { height: bar(u, wide + 1), tones: sand || Math.abs(u) < 1 ? VIOLET : ICE, ...GLOSS };
  },
);

const broom: Form = frontOf(
  placed(block(1.8, 3.8, 1, 5, RED), 3, 0),
  (u, v) => {
    const wide = 2.4 + (u - 3) * 0.48;
    if (u < 3 || u > 16.5 || Math.abs(v) >= wide) return null;
    return { height: 3 - (Math.floor(v + 20) % 3 === 0 ? 1.6 : 0), tones: STRAW };
  },
  pole(17, 1.7, WOOD),
);

// ── The sapper ───────────────────────────────────────────────────────────────

/** A small round bomb, a spark on its cord. */
const smallBomb: Form = frontOf(placed(ball(2, GOLD, { fixed: 4 }), 4, -7), ball(6, IRON, GLOSS));

const bombPouch: Form = frontOf(
  placed(block(7, 1.8, 1.2, 9, GOLD), 0, -3),
  (u, v) => {
    const y = v - 5, round = 1 - (u / 11.5) ** 2 - (y / 10) ** 2;
    return round > 0 && v > -3 ? { height: Math.sqrt(round) * 7, tones: LEATHER } : null;
  },
  placed(smallBomb, -5, -7), placed(smallBomb, 5, -8),
);

const bombCrate: Form = frontOf(
  (u, v) => {
    if (Math.abs(u) > 13 || v < -5 || v > 13) return null;
    const edge = Math.abs(u) > 10 || v < -2 || v > 10, brace = Math.abs(u * 0.62 - (v - 4)) < 1.8;
    const gap = Math.floor(v + 20) % 5 === 0;
    return { height: edge ? 5 : brace ? 4 : gap ? 1 : 2.4, tones: WOOD };
  },
  placed(smallBomb, -5, -8), placed(smallBomb, 6, -8),
);

/** One red stick, closed with paper at both ends. */
const stick: Form = frontOf(
  (u, v) => (Math.abs(u) > 9 && Math.abs(u) < 11.4 && Math.abs(v) < 3 ? { height: bar(v, 3.4), tones: PAPER } : null),
  pole(11, 3.4, RED),
);

/** Three sticks in one strap, one cord for all of them, lit. */
const barrage: Form = frontOf(
  placed(ball(2.6, GOLD, { fixed: 5 }), 14, -13),
  (u, v) => (u > 9 && u < 15 && Math.abs(v + 4 + (u - 9) * 1.5) < 2 ? { height: 2, tones: STRAW } : null),
  placed(block(2, 11, 1, 7, LEATHER), -1, 3),
  placed(stick, -1, -4), placed(stick, -1, 3), placed(stick, -1, 10),
);

// ── The archer and the ranger ────────────────────────────────────────────────

const pitchfork: Form = frontOf(
  (u, v) => (u > 5 && u < 16.5 && [-5, 0, 5].some((k) => Math.abs(v - k) < 1.4) ? { height: 3, tones: STEEL, ...GLOSS } : null),
  (u, v) => (u >= 3 && u <= 6 && Math.abs(v) < 6.4 ? { height: 3.4, tones: STEEL } : null),
  pole(17, 1.7, WOOD),
);

/** An arrow that stands on its feathers. */
const arrow: Form = frontOf(
  (u, v) => (v > -15.5 && v < -8 && Math.abs(u) < (v + 15.5) * 0.52 ? { height: 4 - Math.abs(u) * 0.5, tones: STEEL, ...GLOSS } : null),
  (u, v) => (v > 7 && v < 14 && Math.abs(u) < 3.2 && Math.abs(u) > 0.8 ? { height: 2, tones: LEAF } : null),
  (u, v) => (Math.abs(u) < 1.3 && Math.abs(v) < 14 ? { height: 3, tones: WOOD } : null),
);

const arrowBundle: Form = frontOf(
  placed(block(8, 2.4, 1, 6, RED), 0, 2),
  arrow, placed(arrow, -6, 0, -0.16), placed(arrow, 6, 0, 0.16),
);

/** The feathered end of an arrow that stands out of the quiver at `x`. */
const fletching = (x: number, up: number, tones: Tones): Form => (u, v) =>
  Math.abs(v + 9 + up) < 5 && Math.abs(u - x) < 2 ? { height: 3 - Math.abs(u - x), tones } : null;

const quiver: Form = frontOf(
  placed(block(6.6, 1.9, 1, 8, GOLD), 0, -4),
  placed(block(6.2, 1.9, 1, 8, GOLD), 0, 11),
  placed(block(5.8, 9.5, 2, 6, LEATHER), 0, 4),
  fletching(-3.8, 0, LEAF), fletching(0, 2, PAPER), fletching(3.8, 0, LEAF),
);

const keg: Form = frontOf(
  placed(ball(2.6, GOLD, { fixed: 5 }), 4, -15.6),
  (u, v) => (v < -9 && v > -17 && Math.abs(u + (v + 10) * 0.6) < 1.4 ? { height: 2, tones: STRAW } : null),
  (u, v) => {
    const y = v - 2, half = 9.5 + 2.2 * (1 - (y / 12) ** 2);
    if (Math.abs(y) > 12 || Math.abs(u) > half) return null;
    const round = Math.sqrt(1 - (u / half) ** 2) * 7;
    if (Math.abs(Math.abs(y) - 6) < 1.5) return { height: round + 1.2, tones: STEEL, ...GLOSS };
    return { height: round - (Math.floor(u + 30) % 5 === 0 ? 1 : 0), tones: WOOD };
  },
);

// ── Which picture ────────────────────────────────────────────────────────────

/** A thing leaning up to the right, the way the pickups lean. */
const LEAN = -Math.PI / 3.4;
const PICTURE_SIDE = 40;

/** Every picture. A satchel, a shield and javelins have a home already and come from it. */
const PICTURES = {
  heartFlask: () => drawnForm(flask(BLOOD, heart), PICTURE_SIDE),
  wingedBoot: () => drawnForm(wingedBoot, PICTURE_SIDE),
  plume: () => drawnForm(plume, PICTURE_SIDE, LEAN),
  shield: () => pickupGrid('shield', 0),
  quiver: () => drawnForm(quiver, PICTURE_SIDE, 0.3),
  arrowBundle: () => drawnForm(arrowBundle, PICTURE_SIDE),
  keg: () => drawnForm(keg, PICTURE_SIDE),
  satchel: () => bodyGrid('satchel-inert', 0, 5),
  pitchfork: () => drawnForm(pitchfork, PICTURE_SIDE, LEAN),
  spear: () => drawnForm(spear, PICTURE_SIDE, LEAN),
  doubleAxe: () => drawnForm(doubleAxe, PICTURE_SIDE, LEAN),
  warHorn: () => drawnForm(warHorn, PICTURE_SIDE),
  javelins: () => pickupGrid('javelins', 0),
  focusCrystal: () => drawnForm(focusCrystal, PICTURE_SIDE),
  stormFlask: () => drawnForm(flask(STORM, lightning), PICTURE_SIDE),
  hourglass: () => drawnForm(hourglass, PICTURE_SIDE),
  broom: () => drawnForm(broom, PICTURE_SIDE, LEAN),
  bombPouch: () => drawnForm(bombPouch, PICTURE_SIDE),
  bombCrate: () => drawnForm(bombCrate, PICTURE_SIDE),
  barrage: () => drawnForm(barrage, PICTURE_SIDE),
} as const satisfies Readonly<Record<string, () => PixelGrid>>;

/** The name of a picture. */
export type ItemArt = keyof typeof PICTURES;

/** Every picture, for tests and sheets. */
export const ITEM_ART = Object.keys(PICTURES) as readonly ItemArt[];

/** The picture of each row, where the hero makes no difference. */
const ROW_ART: Readonly<Record<ShopRowId, ItemArt>> = {
  hp: 'heartFlask', speed: 'wingedBoot', plume: 'plume', ward: 'shield',
  arrows: 'quiver', restore: 'arrowBundle', tools: 'keg', pfRange: 'pitchfork',
  spearRest: 'spear', whirlRest: 'doubleAxe', chargeRest: 'warHorn', javelins: 'javelins',
  focusRest: 'focusCrystal', stormRest: 'stormFlask', blinkRest: 'hourglass',
  pouch: 'bombPouch', crate: 'bombCrate', barrageRest: 'barrage',
};

/** The rows a hero has a picture of their own for. */
const HERO_ART: Partial<Record<CharacterKind, Partial<Record<ShopRowId, ItemArt>>>> = {
  ranger: { tools: 'satchel' },
  wizard: { pfRange: 'broom' },
};

/** The picture of a row as this hero sees it. */
export const artOf = (id: ShopRowId, hero: CharacterKind): ItemArt => HERO_ART[hero]?.[id] ?? ROW_ART[id];

// ── The rim ──────────────────────────────────────────────────────────────────

/** The metal round a picture: none before the first level, gold when nothing is left to buy. */
export type Rim = 'none' | 'bronze' | 'silver' | 'gold';

/** The colour of each metal. */
export const RIM_COLOUR: Readonly<Record<Exclude<Rim, 'none'>, string>> = { bronze: '#C8743A', silver: '#C9D3E2', gold: '#FFD23C' };

/** The rim of a row at `level` of `max`. */
export function rimOf(level: number, max: number): Rim {
  if (level <= 0) return 'none';
  if (level >= max) return 'gold';
  return level === 1 ? 'bronze' : 'silver';
}

const itemKey = (art: ItemArt, rim: Rim): string => `shop|${art}|${rim}`;

/** A picture in its frame, with its rim. */
export const itemGrid = memoBy(itemKey, (art: ItemArt, rim: Rim): PixelGrid => {
  const g = makePixelGrid(ITEM_SIDE, ITEM_SIDE), from = PICTURES[art]();
  const ox = (ITEM_SIDE - from[0]!.length) / 2, oy = (ITEM_SIDE - from.length) / 2;
  from.forEach((row, y) => row.forEach((c, x) => { if (c) setPixel(g, ox + x, oy + y, c); }));
  if (rim === 'none') return g;
  // Two cells, so the metal still reads when the canvas is scaled down.
  return pixelOutline(pixelOutline(g, RIM_COLOUR[rim]), RIM_COLOUR[rim]);
});

/** The row of the frame just under a picture's last cell: where the board is when the thing stands on it. */
export const footOf = memoBy((art: ItemArt) => art, (art: ItemArt): number =>
  itemGrid(art, 'none').reduce((foot, row, y) => (row.some(Boolean) ? y + 1 : foot), 0));

/** The cached canvas of {@link itemGrid}, one pixel a cell. */
export const itemCanvas = (art: ItemArt, rim: Rim): HTMLCanvasElement =>
  spriteCanvas(itemKey(art, rim), itemGrid(art, rim), ITEM_SIDE, ITEM_SIDE);
