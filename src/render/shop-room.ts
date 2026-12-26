/**
 * The still parts of the stall: the wall, the floor, the shelves, the awning
 * and the counter, painted once into one canvas, and the lamplight over them.
 */

import { GOLD, tonesOf, type Form } from './lit-form';
import { mixHex } from './pixel-grid';
import { spriteCanvas } from './pixel-sprite';
import { ball, block, drawnForm, frontOf, placed } from './shop-items';
import { BOARDS, CASE, CELL, COUNTER_Y, FRONT, KEEPER, LAMP, STALL_H, STALL_W, FEET, type Rect } from './shop-layout';
import { fillRuns, stamps } from './stamps';
import { hash01, latticeSeed } from './tile-kit';

type Ctx = CanvasRenderingContext2D;

/** Fills a rectangle given in cells. */
export function fill(g: Ctx, x: number, y: number, w: number, h: number, colour: string): void {
  g.fillStyle = colour;
  g.fillRect(x, y, w, h);
}

/** Fills a stepped disc of radius `r`, two cells a step. */
export function disc(g: Ctx, x: number, y: number, r: number, colour: string): void {
  g.fillStyle = colour;
  for (let dy = -r; dy < r; dy += 2) {
    const half = Math.floor(Math.sqrt(Math.max(0, r * r - (dy + 1) ** 2)) / 2) * 2;
    if (half > 0) g.fillRect(x - half, y + dy, half * 2, 2);
  }
}

const INK = '#0E080C';
const LIT_WOOD = '#A98062', MID_WOOD = '#7C5642', DARK_WOOD = '#52362E', DEEP_WOOD = '#1E1216';

// ── Wall and floor ───────────────────────────────────────────────────────────

/** What a wall of planks is made of: the height of a plank, its colour, and a seed that sets one wall apart. */
interface Planks { readonly tall: number; readonly base: string; readonly seed: number }

/** A wall of planks, each a little different, a dark line and a lit edge between them. */
function paintPlanks(g: Ctx, r: Rect, { tall, base, seed }: Planks): void {
  for (let row = 0; row * tall < r.h; row++) {
    const y = r.y + row * tall, h = Math.min(tall, r.h - row * tall), offset = (row * 37) % 14;
    for (let x = -offset; x < r.w; x += 14) {
      const n = hash01(latticeSeed(Math.round((x + row * 37) / 14), row + seed), 3);
      const from = Math.max(0, x), to = Math.min(r.w, x + 14);
      fill(g, r.x + from, y, to - from, h, mixHex(base, n > 0.66 ? '#120A12' : '#7A5A50', 0.06 + n * 0.1));
    }
    fill(g, r.x, y, r.w, 1, mixHex(base, '#0A0608', 0.6));
    fill(g, r.x, y + 1, r.w, 1, mixHex(base, '#C8A890', 0.12));
  }
}

const FLOOR_Y = 216;

/** A floor of cut stones. */
function paintFloor(g: Ctx): void {
  fill(g, 0, FLOOR_Y, STALL_W, STALL_H - FLOOR_Y, '#0E0B14');
  for (let row = 0; FLOOR_Y + row * 10 < STALL_H; row++)
    for (let x = -28 + (row % 2) * 14; x < STALL_W; x += 28) {
      const n = hash01(latticeSeed(x, row), 7), y = FLOOR_Y + row * 10;
      fill(g, x, y, 27, 9, mixHex('#2C2838', '#464054', n * 0.6));
      fill(g, x, y, 27, 2, mixHex('#464054', '#6C647E', n * 0.5));
    }
}

// ── The stall ────────────────────────────────────────────────────────────────

/** A shelf board and the shadow under it. */
function paintBoard(g: Ctx, y: number): void {
  fill(g, CASE.x, y, CASE.w, 2, LIT_WOOD);
  fill(g, CASE.x, y + 2, CASE.w, 4, DARK_WOOD);
  fill(g, CASE.x, y + 6, CASE.w, 2, DEEP_WOOD);
  fill(g, CASE.x + 4, y + 8, CASE.w - 8, 3, '#0C070E');
}

function paintCase(g: Ctx): void {
  fill(g, CASE.x, CASE.y, CASE.w, CASE.h, '#17101A');
  for (let x = CASE.x + 26; x < CASE.x + CASE.w - 8; x += 24) fill(g, x, CASE.y, 2, CASE.h, '#100A13');
  for (const x of [CASE.x, CASE.x + CASE.w - 4]) {
    fill(g, x, CASE.y, 4, CASE.h, DARK_WOOD);
    fill(g, x, CASE.y, 2, CASE.h, MID_WOOD);
  }
  for (const y of BOARDS) paintBoard(g, y);
}

/** The counter: its top, its front, and small piles of coins on it. */
function paintCounter(g: Ctx): void {
  const x = FRONT.x - 2, w = FRONT.w + 2;
  paintPlanks(g, FRONT, { tall: 11, base: '#3E2826', seed: 5 });
  fill(g, x, COUNTER_Y, w, 4, LIT_WOOD);
  fill(g, x, COUNTER_Y + 4, w, 3, MID_WOOD);
  fill(g, x, COUNTER_Y + 7, w, 2, DEEP_WOOD);
  fill(g, x, FRONT.y + FRONT.h - 3, w, 3, INK);
}

/** Where the coins lie on the counter: left edge and height over it. */
const COINS: readonly (readonly [number, number])[] = [[296, 3], [303, 3], [299, 6], [311, 3]];

/** The coins, drawn over the merchant's sleeve. */
export function paintCoins(g: Ctx): void {
  for (const [x, up] of COINS) {
    fill(g, x, COUNTER_Y - up, 7, 3, '#8A4E0C');
    fill(g, x, COUNTER_Y - up, 7, 2, '#F0B830');
    fill(g, x + 1, COUNTER_Y - up, 3, 1, '#FFE27A');
  }
}

const STRIPE = 13;
const PLUM_STRIPE = ['#5E2A66', '#451C4E', '#2E1236'] as const, NIGHT_STRIPE = ['#2C2438', '#211A2C', '#16111E'] as const;
const TRIM = ['#8E6A24', '#5E4416'] as const;

/** How far each strip of the awning's torn edge hangs, in cells. */
const torn = (i: number): number => 2 + Math.floor(hash01(i, 21) * 5) * 2;

/** The awning: dark striped cloth, a tarnished braid, a torn edge, and the shadow it throws. */
function paintAwning(g: Ctx): void {
  fill(g, 118, 34, STALL_W - 118, 3, '#0A060C');
  for (let i = 0; 118 + i * STRIPE < STALL_W; i++) {
    const x = 118 + i * STRIPE, [top, mid, low] = i % 2 === 0 ? PLUM_STRIPE : NIGHT_STRIPE;
    fill(g, x, 0, STRIPE, 14, top);
    fill(g, x, 14, STRIPE, 11, mid);
    fill(g, x, 25, STRIPE, 6, low);
    for (let k = 0; k < 3; k++) fill(g, x + k * 4 + (k > 0 ? 1 : 0), 31, 4, torn(i * 3 + k), low);
  }
  fill(g, 118, 24, STALL_W - 118, 2, TRIM[0]);
  fill(g, 118, 26, STALL_W - 118, 2, TRIM[1]);
}

// ── What a witch keeps ───────────────────────────────────────────────────────

/** The window behind the merchant: an arch of night, a large moon, and lead between the panes. */
function paintWindow(g: Ctx): void {
  const { x } = KEEPER, half = 45, spring = 142;
  const arch = (grow: number, colour: string): void => {
    fill(g, x - half - grow, spring, (half + grow) * 2, COUNTER_Y - spring, colour);
    for (let y = spring - half - grow; y < spring; y += 2) {
      const w = Math.floor(Math.sqrt(Math.max(0, (half + grow) ** 2 - (spring - y - 1) ** 2)) / 2) * 2;
      fill(g, x - w, y, w * 2, 2, colour);
    }
  };
  arch(5, '#0E0914');
  arch(3, '#4A3E58');
  arch(1, '#241C30');
  arch(0, '#2E2C5A');
  disc(g, x - 14, spring - 8, 32, '#4A4880');
  disc(g, x - 14, spring - 8, 26, '#8E8CB8');
  disc(g, x - 14, spring - 8, 24, '#C2C0DC');
  for (const [cx, cy, r] of [[-26, -20, 4], [-30, -2, 6], [-22, 8, 4]] as const) disc(g, x + cx, spring + cy, r, '#A4A2C8');
  for (const dx of [-24, 24]) fill(g, x + dx - 1, spring - 37, 2, COUNTER_Y - spring + 37, '#1A1424');
  fill(g, x - half, spring + 14, half * 2, 2, '#1A1424');
}

/** A web in the top corner of a case, two cells thick so it is seen on a small screen. */
function paintWeb(g: Ctx, x: number, y: number, way: -1 | 1): void {
  const thread = '#5A5468';
  for (const [dx, dy] of [[1, 0.35], [0.75, 0.75], [0.35, 1]] as const)
    for (let i = 0; i < 24; i += 1) fill(g, Math.round(x + way * i * dx) - (way < 0 ? 2 : 0), Math.round(y + i * dy), 2, 2, thread);
  for (const r of [10, 18]) for (let a = 0.1; a < 1.5; a += 0.08) {
    const sag = r * (1 - 0.14 * Math.abs(Math.sin(a * 4)));
    fill(g, Math.round(x + way * Math.cos(a) * sag) - (way < 0 ? 2 : 0), Math.round(y + Math.sin(a) * sag), 2, 2, thread);
  }
}

const BONE = tonesOf('#B8AE98'), SOCKET = tonesOf('#1C1420');
/** A small skull with a candle burnt down on top of it. */
const skull: Form = frontOf(
  (u, v) => (Math.hypot(Math.abs(u) - 3.4, v - 1) < 2.3 ? { height: 9, tones: SOCKET, fixed: 0 } : null),
  (u, v) => (Math.abs(u) < 1.1 && v > 3 && v < 6 ? { height: 9, tones: SOCKET, fixed: 0 } : null),
  placed(block(2.6, 4, 1.2, 4, tonesOf('#8E8478')), 0, -11),
  placed(ball(8, BONE), 0, 0),
  placed(block(5, 3.6, 1.5, 6, BONE), 0, 7.4),
);
const SKULL_SIDE = 32;
/** Where the skull stands on the counter, and where its candle burns. */
const SKULL = { x: 332, y: COUNTER_Y - 11 } as const;
export const CANDLE = { x: SKULL.x, y: SKULL.y - 18 } as const;

/** The skull on the counter, drawn over the merchant. */
export function paintSkull(g: Ctx): void {
  g.drawImage(spriteCanvas('stall|skull', drawnForm(skull, SKULL_SIDE), SKULL_SIDE, SKULL_SIDE), SKULL.x - SKULL_SIDE / 2, SKULL.y - SKULL_SIDE / 2);
}

/** The post that carries the awning, in front of the counter's left end. */
function paintPost(g: Ctx): void {
  fill(g, 123, 26, 6, 218, DARK_WOOD);
  fill(g, 123, 26, 2, 218, MID_WOOD);
  fill(g, 129, 26, 2, 218, INK);
}

const FLAME = tonesOf('#FFC23C');
const lantern: Form = frontOf(
  placed(block(2, 2, 1, 5, GOLD), 0, -11),
  placed(block(7, 1.7, 1, 5, GOLD), 0, -8),
  placed(block(7, 1.7, 1, 5, GOLD), 0, 8),
  (u, v) => (Math.abs(v) < 7 && Math.abs(Math.abs(u) - 5.4) < 1.2 ? { height: 5, tones: GOLD } : null),
  (u, v) => {
    const d = Math.hypot(u, v - 1);
    return Math.abs(v) < 7 && Math.abs(u) < 5 ? { height: 1, tones: FLAME, fixed: d < 2.6 ? 5 : d < 4.6 ? 4 : 3 } : null;
  },
);
const LANTERN_SIDE = 36;

function paintLantern(g: Ctx): void {
  fill(g, LAMP.x - 1, 34, 2, 10, '#8A4E0C');
  const canvas = spriteCanvas('stall|lantern', drawnForm(lantern, LANTERN_SIDE), LANTERN_SIDE, LANTERN_SIDE);
  g.drawImage(canvas, LAMP.x - LANTERN_SIDE / 2, LAMP.y - LANTERN_SIDE / 2);
}

/** The wall and the floor. */
function paintShell(g: Ctx): void {
  paintPlanks(g, { x: 0, y: 0, w: STALL_W, h: FLOOR_Y }, { tall: 12, base: '#2A1E26', seed: 1 });
  paintFloor(g);
}

/** The room with nobody in it and nothing for sale. */
export const roomCanvas = (): HTMLCanvasElement => stamps.get('stall|room', STALL_W, STALL_H, (g) => {
  paintShell(g);
  paintWindow(g);
  paintCase(g);
  paintWeb(g, CASE.x + 4, CASE.y, 1);
  paintWeb(g, CASE.x + CASE.w - 4, CASE.y, -1);
  paintCounter(g);
  paintAwning(g);
  paintPost(g);
  paintLantern(g);
});

// ── The light ────────────────────────────────────────────────────────────────

/** How bright the lamp burns, from its lowest to its highest. */
export const FLICKERS = [0.95, 1, 1.05] as const;
const FLICKER_HZ = 7;

/** The step of {@link FLICKERS} the lamp is at: mostly the middle one, never in a rhythm. */
export function flickerAt(now: number): number {
  const n = hash01(Math.floor(now * FLICKER_HZ), 11);
  return n < 0.16 ? 0 : n > 0.84 ? 2 : 1;
}

/** Steps of the light, so it falls in bands and not in a smear. */
const BANDS = 12;

/** The colour the room is multiplied by at a cell: warm white at the lamp, violet and dim away from it. */
function lightAt(x: number, y: number, reach: number): string {
  const lamp = Math.hypot((x - LAMP.x) * 0.8, y - LAMP.y) / (300 * reach);
  const hero = Math.hypot(x - FEET.x, (y - FEET.y + 30) * 1.2) / 170 + 0.06;
  const far = Math.min(1, Math.floor(Math.min(lamp, hero) * BANDS) / BANDS), k = 1 - 0.5 * far;
  const c = [k * (1 - far * 0.04), k * (0.95 - far * 0.05), Math.min(1, k * (0.9 + far * 0.42))];
  return `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
}

/** The light over the whole room at one step of the flicker, to be multiplied onto it. */
export const lightCanvas = (flicker: number): HTMLCanvasElement =>
  stamps.get(`stall|light|${flicker}`, STALL_W, STALL_H, (g, w, h) => {
    fillRuns(g, w, h, (x, y) => lightAt(x, y, FLICKERS[flicker] ?? 1));
  });

/** The bare room: wall and floor in a light that stands still, since no lamp hangs there. */
const bareRoomCanvas = (): HTMLCanvasElement => stamps.get('stall|bare', STALL_W, STALL_H, (g) => {
  paintShell(g);
  g.globalCompositeOperation = 'multiply';
  g.drawImage(lightCanvas(FLICKERS.indexOf(1)), 0, 0);
  g.globalCompositeOperation = 'source-over';
});

/** Draws the merchant's room with no stall in it over the whole canvas, for another screen of the same room. */
export function paintShopRoom(ctx: Ctx): void {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bareRoomCanvas(), 0, 0, STALL_W * CELL, STALL_H * CELL);
  ctx.restore();
}
