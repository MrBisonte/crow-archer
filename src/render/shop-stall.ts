/**
 * The upgrade shop as a merchant's stall.
 *
 * {@link paintStall} draws one frame and {@link stallTargetAt} says what is
 * under the pointer. Both read `shop-layout.ts`, so a click lands on what is
 * seen. The room, the light and every picture are cached canvases, so a frame
 * is a few dozen `drawImage` calls, the hero, and the words.
 */

import type { CharacterKind } from '../net/protocol';
import type { ShopRow, ShopTarget, ShopView } from '../ui/shop-view';
import { drawCharacter, heroBox } from './characters';
import { GOLD, WOOD, tonesOf, type Form, type Tones } from './lit-form';
import { memoBy } from './paint-kit';
import type { PixelGrid } from './pixel-grid';
import { spriteCanvas } from './pixel-sprite';
import { NO_ATTACK, UNHURT } from './pose';
import { artOf, block, drawnForm, footOf, frontOf, itemCanvas, placed, rimOf, ITEM_SIDE } from './shop-items';
import { keeperPose, paintFlame, paintKeeper } from './shop-keeper';
import {
  BACK_SIGN, BANNER, BUBBLE, CARD, CELL, CHEST, FEET, HERO_SCALE, KEEPER, MAT, NEXT_HERO, PREV_HERO, SIGN, SLOT_BOARD, STALL_H, STALL_W, TALENTS_SIGN,
  middle, slotRect, tagRect, targetAt, type Rect,
} from './shop-layout';
import { CANDLE, disc, fill, flickerAt, lightCanvas, paintCoins, paintSkull, roomCanvas } from './shop-room';
import { LINE_LETTERS, speech, wrapWords } from './shop-words';

type Ctx = CanvasRenderingContext2D;

const PAPER = '#D8CAA8', PAPER_LIT = '#EFE6CC', PAPER_DARK = '#A8967A', PALE = '#BEAE8C';
const EDGE = '#1C1016', PLANK = '#4E3230', PLANK_LIT = '#7E5A4C';
const INK = '#3A1410', SOFT_INK = '#5A3A20', GREEN_INK = '#1E5A24', PRICE_INK = '#7A3E08', RED_INK = '#A01828';
const GOLD_WORD = '#FFE27A';

// ── Words ────────────────────────────────────────────────────────────────────

/** The smallest words on the screen, in canvas pixels: about 21 on a laptop. */
export const SMALLEST_WORDS = 32;

/** The width of `letters` letters in cells. Courier's letters are all 0.6 of the size wide. */
const wordsWidth = (letters: number, size: number): number => (letters * size * 0.6) / CELL;

/** Draws words centred on a point in cells. */
function say(ctx: Ctx, text: string, x: number, y: number, size: number, colour: string): void {
  ctx.font = `bold ${size}px "Courier New", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(text, x * CELL, y * CELL);
}

/** Fills a rectangle in cells on the full-size canvas. */
const box = (ctx: Ctx, x: number, y: number, w: number, h: number, colour: string): void =>
  fill(ctx, x * CELL, y * CELL, w * CELL, h * CELL, colour);

/** A feather's worth: a diamond `half` cells from its middle to each point. */
function diamond(ctx: Ctx, x: number, y: number, half: number, colour: string): void {
  for (let row = -half; row <= half; row++) {
    const wide = half - Math.abs(row);
    box(ctx, x - wide - 0.5, y + row - 0.5, wide * 2 + 1, 1, colour);
  }
}

/** Words and the diamond after them, centred together. */
function price(ctx: Ctx, text: string, x: number, y: number, size: number, colour: string): void {
  const half = size >= 40 ? 4 : 3, wide = wordsWidth(text.length, size), all = wide + 3 + half * 2;
  say(ctx, text, x - all / 2 + wide / 2, y, size, colour);
  diamond(ctx, x + all / 2 - half, y, half, colour);
}

/** A key of the keyboard, `name` on its cap. */
function keyCap(ctx: Ctx, name: string, x: number, y: number): void {
  const w = keyWidth(name);
  box(ctx, x - w / 2, y - 6, w, 12, EDGE);
  box(ctx, x - w / 2 + 1, y - 5, w - 2, 9, PAPER_LIT);
  box(ctx, x - w / 2 + 1, y + 3, w - 2, 2, PAPER_DARK);
  say(ctx, name, x, y - 0.5, SMALLEST_WORDS, INK);
}

/** The width of a key cap in cells. */
const keyWidth = (name: string): number => Math.ceil(wordsWidth(name.length, SMALLEST_WORDS)) + 6;

/** A key cap and what it does, centred together. */
function keyAndWords(ctx: Ctx, key: string, words: string, x: number, y: number, colour: string): void {
  const cap = keyWidth(key), wide = wordsWidth(words.length, SMALLEST_WORDS), all = cap + 3 + wide;
  keyCap(ctx, key, x - all / 2 + cap / 2, y);
  say(ctx, words, x + all / 2 - wide / 2, y, SMALLEST_WORDS, colour);
}

// ── Panels ───────────────────────────────────────────────────────────────────

/** What a panel is made of: its edge, its face, its lit top and its shaded foot. */
export interface Board { readonly face: string; readonly lit: string; readonly dark: string }
export const WOODEN: Board = { face: PLANK, lit: PLANK_LIT, dark: '#36211F' };
export const PARCHMENT: Board = { face: PAPER, lit: PAPER_LIT, dark: PAPER_DARK };

function panel(ctx: Ctx, r: Rect, { face, lit, dark }: Board): void {
  box(ctx, r.x, r.y, r.w, r.h, EDGE);
  box(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, face);
  box(ctx, r.x + 1, r.y + 1, r.w - 2, 2, lit);
  box(ctx, r.x + 1, r.y + r.h - 3, r.w - 2, 2, dark);
}

/** An arrow that points left (-1) or right (1), its middle at (x, y). */
function arrow(ctx: Ctx, x: number, y: number, way: -1 | 1): void {
  for (let i = 0; i < 6; i++) box(ctx, x + way * (3 - i) - 0.5, y - 0.5 - i, 1, i * 2 + 1, GOLD_WORD);
}

/** The wooden sign with the hero's name between the two arrows. The line under the name is left free for a purse. */
export function paintHeroSign(ctx: Ctx, hero: CharacterKind): void {
  panel(ctx, SIGN, WOODEN);
  for (const [at, way] of [[PREV_HERO, -1], [NEXT_HERO, 1]] as const) arrow(ctx, middle(at).x, middle(at).y, way);
  say(ctx, hero.toUpperCase(), middle(SIGN).x, SIGN.y + 12, 44, GOLD_WORD);
}

/** The hero's sign with the feathers in the purse. */
function paintSign(ctx: Ctx, view: ShopView): void {
  paintHeroSign(ctx, view.hero);
  price(ctx, `${view.feathers} feathers`, middle(SIGN).x, SIGN.y + 27, SMALLEST_WORDS, PAPER_LIT);
}

/** What the player can do about the picked row. */
function callOf(row: ShopRow, feathers: number): { readonly text: string; readonly colour: string } {
  switch (row.state) {
    case 'open': return { text: 'to buy', colour: SOFT_INK };
    case 'tooPoor': return { text: `${(row.cost ?? 0) - feathers} feathers short`, colour: RED_INK };
    case 'maxed': return { text: 'nothing left to buy', colour: SOFT_INK };
  }
}

/** The boxes that fill with each level. */
function paintLevels(ctx: Ctx, row: ShopRow, x: number, y: number): void {
  const left = x - (row.max * 14 - 3) / 2;
  for (let i = 0; i < row.max; i++) {
    box(ctx, left + i * 14, y - 4, 11, 8, INK);
    box(ctx, left + i * 14 + 1, y - 3, 9, 6, i < row.level ? GOLD[3] : PALE);
    if (i < row.level) box(ctx, left + i * 14 + 1, y - 3, 9, 2, GOLD[4]);
  }
}

/** The card of the picked item: its name, what it does, now and next, its levels, its price. */
function paintCard(ctx: Ctx, view: ShopView): void {
  const row = view.rows[view.cursor];
  panel(ctx, CARD, PARCHMENT);
  if (!row) return;
  const { x } = middle(CARD), top = CARD.y;
  say(ctx, row.label, x, top + 12, 40, INK);
  const lines = wrapWords(row.desc.replace(' / ', '\u00a0/\u00a0'), 21);
  lines.forEach((line, i) => say(ctx, line, x, top + 29 + (i - (lines.length - 1) / 2) * 10, SMALLEST_WORDS, SOFT_INK));
  paintFigures(ctx, row, x, top + 50);
  paintLevels(ctx, row, x, top + 66);
  if (row.cost === null) say(ctx, 'FULL', x, top + 83, 44, PRICE_INK);
  else price(ctx, `${row.cost}`, x, top + 83, 44, row.state === 'tooPoor' ? RED_INK : PRICE_INK);
  const call = callOf(row, view.feathers);
  if (row.state === 'open') keyAndWords(ctx, 'ENTER', call.text, x, top + 100, call.colour);
  else say(ctx, call.text, x, top + 100, SMALLEST_WORDS, call.colour);
}

/** The figure now, and the one after the next level with an arrow between them. */
function paintFigures(ctx: Ctx, row: ShopRow, x: number, y: number): void {
  if (row.next === null) return say(ctx, row.now, x, y, 38, GREEN_INK);
  const now = wordsWidth(row.now.length, 38), next = wordsWidth(row.next.length, 38), all = now + 12 + next;
  say(ctx, row.now, x - all / 2 + now / 2, y, 38, SOFT_INK);
  say(ctx, row.next, x + all / 2 - next / 2, y, 38, GREEN_INK);
  for (let i = 0; i < 6; i++) box(ctx, x - all / 2 + now + 3 + i, y - 6 + i, 1, 11 - i * 2, GREEN_INK);
}

/** What the merchant says, in a bubble that points at them. */
function paintBubble(ctx: Ctx, view: ShopView, loopT: number): void {
  const { x, y } = middle(BUBBLE), foot = BUBBLE.y + BUBBLE.h;
  panel(ctx, BUBBLE, { face: PAPER_LIT, lit: '#FFFFFF', dark: PAPER });
  box(ctx, x - 6, foot - 1, 12, 2, EDGE);
  box(ctx, x - 5, foot - 1, 10, 2, PAPER);
  box(ctx, x - 4, foot + 1, 8, 2, EDGE);
  box(ctx, x - 3, foot + 1, 6, 1, PAPER);
  const lines = wrapWords(speech(view, loopT), LINE_LETTERS);
  lines.forEach((line, i) => say(ctx, line, x, y + (i - (lines.length - 1) / 2) * 10.5, SMALLEST_WORDS, INK));
}

/** The two signs that hang from the counter: the way back, and the way to the talents. */
function paintSigns(ctx: Ctx): void {
  for (const r of [BACK_SIGN, TALENTS_SIGN]) {
    for (const x of [r.x + 8, r.x + r.w - 10]) box(ctx, x, r.y - 8, 2, 9, GOLD[2]);
    panel(ctx, r, WOODEN);
  }
  const back = middle(BACK_SIGN), talents = middle(TALENTS_SIGN);
  keyAndWords(ctx, 'B', 'BACK', back.x, back.y, GOLD_WORD);
  say(ctx, 'TALENTS', talents.x + 8, TALENTS_SIGN.y + 10, 40, GOLD_WORD);
  paintStar(ctx, TALENTS_SIGN.x + 12, TALENTS_SIGN.y + 10);
  keyCap(ctx, 'TAB', talents.x, TALENTS_SIGN.y + 24);
}

/** A star with four points. */
function paintStar(ctx: Ctx, x: number, y: number): void {
  for (const [half, across] of [[7, 1], [4, 2], [2, 4], [1, 7]] as const) box(ctx, x - across, y - half, across * 2, half * 2, GOLD[3]);
  box(ctx, x - 2, y - 2, 4, 4, GOLD[5]);
}

// ── The chest ────────────────────────────────────────────────────────────────

const CHEST_SIDE = 44;

/** What a chest is made of. Grey is a chest with nothing to give back. */
interface Make { readonly wood: Tones; readonly metal: Tones }
const FULL_CHEST: Make = { wood: WOOD, metal: GOLD }, EMPTY_CHEST: Make = { wood: tonesOf('#5C5A68'), metal: tonesOf('#8A8898') };

const chestBox = ({ wood, metal }: Make): Form => frontOf(
  placed(block(3, 4, 1, 9, metal, { polish: 'gloss' }), 0, 2),
  ...[-13, 13].map((x) => placed(block(2, 10, 1, 7, metal, { polish: 'gloss' }), x, 7)),
  placed(block(19, 9.5, 2, 5, wood), 0, 8),
);
const shutChest = (make: Make): Form => frontOf(
  chestBox(make),
  ...[-13, 13].map((x) => placed(block(2, 5, 1, 9, make.metal), x, -6)),
  placed(block(19, 6, 4, 6, make.wood), 0, -6),
);
/** What shows in an open chest: feathers' worth of gold. */
const hoard: Form = (u, v) => {
  const top = -5 - 3 * Math.cos(u * 0.16) - (Math.floor(u / 3) % 2 === 0 ? 1 : 0);
  if (Math.abs(u) >= 16 || v <= top || v >= 0) return null;
  return { height: 3 + ((Math.floor(u) + Math.floor(v)) % 3 === 0 ? 1.4 : 0), tones: GOLD, polish: 'gloss' };
};
const openChest: Form = frontOf(chestBox(FULL_CHEST), hoard, placed(block(19, 5, 3, 4, tonesOf('#4E2C14')), 0, -13));

/** The chest for each answer the reset can give: open while the merchant waits for one. */
const chestGrid = memoBy((reset: ShopView['reset']) => reset, (reset: ShopView['reset']): PixelGrid => {
  switch (reset) {
    case 'armed': return drawnForm(openChest, CHEST_SIDE);
    case 'nothingToReset': return drawnForm(shutChest(EMPTY_CHEST), CHEST_SIDE);
    case 'open':
    case 'tooPoor': return drawnForm(shutChest(FULL_CHEST), CHEST_SIDE);
  }
});

function paintChest(g: Ctx, reset: ShopView['reset']): void {
  g.drawImage(spriteCanvas(`stall|chest|${reset}`, chestGrid(reset), CHEST_SIDE, CHEST_SIDE), middle(CHEST).x - CHEST_SIDE / 2, CHEST.y);
}

const RESET_COLOUR: Readonly<Record<ShopView['reset'], string>> = { open: GOLD_WORD, armed: '#FFFFFF', tooPoor: '#FF7A6A', nothingToReset: '#A9A6B8' };

/** The words under the chest. */
function paintResetWords(ctx: Ctx, view: ShopView): void {
  const { x } = middle(CHEST), colour = RESET_COLOUR[view.reset];
  keyAndWords(ctx, 'R', view.reset === 'armed' ? 'SURE?' : 'RESET', x, CHEST.y + 49, colour);
  price(ctx, `${view.resetCost}`, x, CHEST.y + 61, SMALLEST_WORDS, colour);
}

// ── The scene ────────────────────────────────────────────────────────────────

/** The colour of each hero's banner, and its darker fold. */
const BANNER_CLOTH: Readonly<Record<CharacterKind, readonly [string, string]>> = {
  knight: ['#8E3040', '#7A2436'], wizard: ['#6A46A8', '#573790'], sapper: ['#B8602A', '#9C4C1E'],
  archer: ['#3C8040', '#2F6A34'], ranger: ['#2E7C80', '#236669'],
};

function paintBanner(g: Ctx, hero: CharacterKind): void {
  for (let i = 0; i < BANNER.w; i += 2) {
    const h = BANNER.h - 6 + Math.round(3 * Math.sin(i * 0.4)), cloth = BANNER_CLOTH[hero];
    fill(g, BANNER.x + i, BANNER.y, 2, h, cloth[i % 16 < 8 ? 1 : 0]);
    fill(g, BANNER.x + i, BANNER.y + h, 2, 2, GOLD[3]);
  }
}

/** Light behind the picked item, in three steps. */
const GLOW = [[22, 0.16], [17, 0.2], [11, 0.24]] as const;

function paintGlow(g: Ctx, x: number, y: number): void {
  for (const [r, alpha] of GLOW) disc(g, x, y, r, `rgba(255,200,80,${alpha})`);
}

const TAG_FACE: Readonly<Record<ShopRow['state'], readonly [string, string]>> = {
  open: [PAPER, PAPER_LIT], tooPoor: [PALE, PAPER], maxed: [GOLD[3], GOLD[4]],
};

/** How far the picked item is held over its board, in cells. */
const LIFT = 4;

/** One thing on the shelf: its picture, lifted when picked, and its tag with a stud for each level. */
function paintItem(g: Ctx, row: ShopRow, index: number, view: ShopView): void {
  const slot = slotRect(index), tag = tagRect(index), x = slot.x + slot.w / 2, picked = index === view.cursor;
  if (picked) paintGlow(g, x, slot.y + 25);
  const art = artOf(row.id, view.hero), stands = slot.y + SLOT_BOARD - footOf(art);
  g.drawImage(itemCanvas(art, rimOf(row.level, row.max)), x - ITEM_SIDE / 2, stands - (picked ? LIFT : 0));
  const [face, lit] = TAG_FACE[row.state];
  fill(g, tag.x, tag.y, tag.w, tag.h, picked ? GOLD[4] : EDGE);
  fill(g, tag.x + 1, tag.y + 1, tag.w - 2, tag.h - 2, face);
  fill(g, tag.x + 1, tag.y + 1, tag.w - 2, 1, lit);
  for (let i = 0; i < row.max; i++) {
    const sx = Math.round(x - (row.max * 9 - 1) / 2) + i * 9;
    fill(g, sx, tag.y + 11, 8, 5, EDGE);
    fill(g, sx + 1, tag.y + 12, 6, 3, i < row.level ? GOLD[4] : '#8A7452');
  }
}

/** The prices, over the tags. */
function paintPrices(ctx: Ctx, view: ShopView): void {
  view.rows.forEach((row, index) => {
    const tag = tagRect(index), { x } = middle(tag), y = tag.y + 6.5;
    if (row.cost === null) say(ctx, 'FULL', x, y, SMALLEST_WORDS, INK);
    else price(ctx, `${row.cost}`, x, y, SMALLEST_WORDS, row.state === 'tooPoor' ? RED_INK : INK);
  });
}

/**
 * How each hero waits: the way they hold their weapon, and cells to the left of
 * the mat's middle. The knight's spear reaches across the wall, so they
 * stand back and hold it between the card and the chest.
 */
const WAITING: Readonly<Record<CharacterKind, { readonly aim: number; readonly back: number }>> = {
  archer: { aim: -0.25, back: 0 }, ranger: { aim: -0.25, back: 0 }, wizard: { aim: -0.25, back: 0 },
  knight: { aim: -0.5, back: 12 }, sapper: { aim: -0.25, back: 0 },
};

/** The mat the hero stands on. */
function paintMat(g: Ctx): void {
  fill(g, MAT.x, MAT.y, MAT.w, MAT.h, '#5A1C2C');
  fill(g, MAT.x + 2, MAT.y + 2, MAT.w - 4, MAT.h - 4, '#7A2436');
  fill(g, MAT.x, MAT.y, MAT.w, 2, GOLD[3]);
  fill(g, MAT.x, MAT.y + MAT.h - 2, MAT.w, 2, GOLD[2]);
}

/** The hero's own canvas, one pixel a pixel of theirs, and where their feet are on it: room for the knight's spear. */
const HERO_W = 128, HERO_H = 84, HERO_FEET = { x: 48, y: 76 } as const;
const heroCanvas = memoBy(() => 'one', (): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = HERO_W;
  canvas.height = HERO_H;
  return canvas;
});

/**
 * The hero on the mat, feet on its line, {@link HERO_SCALE} times their size.
 * Laid straight on the big canvas, over the scene: half a cell more a pixel
 * has no place on the scene's own lattice.
 */
function paintHero(ctx: Ctx, hero: CharacterKind, loopT: number): void {
  const canvas = heroCanvas(), g = canvas.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, HERO_W, HERO_H);
  const { cy, ry } = heroBox(hero), side = HERO_SCALE * CELL;
  drawCharacter(g, {
    x: HERO_FEET.x, y: HERO_FEET.y - cy - ry, character: hero, facing: 1, aimAngle: WAITING[hero].aim, walkPhase: 0, team: 0, shielded: false,
    dead: false, swingProgress: 0, hitFlash: 0, motion: 'still', hurt: UNHURT, attack: NO_ATTACK, downSecs: 0,
  }, loopT, 0);
  ctx.drawImage(canvas, (FEET.x - WAITING[hero].back) * CELL - HERO_FEET.x * side, FEET.y * CELL - HERO_FEET.y * side, HERO_W * side, HERO_H * side);
}

/** The scene's own canvas, one pixel a cell, painted again every frame. */
let scene: HTMLCanvasElement | null = null;
function sceneCanvas(): HTMLCanvasElement {
  if (scene) return scene;
  scene = document.createElement('canvas');
  scene.width = STALL_W;
  scene.height = STALL_H;
  return scene;
}

/** What burns by itself, over the dark: the flame in her hand and the candle on the skull. */
function paintFires(g: Ctx, loopT: number): void {
  paintFlame(g, KEEPER.x, KEEPER.y, loopT);
  const tall = 5 + flickerAt(loopT + 3);
  disc(g, CANDLE.x, CANDLE.y, 10, 'rgba(76,230,149,0.12)');
  fill(g, CANDLE.x - 2, CANDLE.y - tall + 4, 4, tall, '#1FA86C');
  fill(g, CANDLE.x - 1, CANDLE.y - tall + 5, 2, tall - 1, '#A8FFC8');
}

/** Everything the lamp shines on. */
function paintScene(g: Ctx, view: ShopView, loopT: number): void {
  g.drawImage(roomCanvas(), 0, 0);
  view.rows.forEach((row, index) => paintItem(g, row, index, view));
  paintKeeper(g, KEEPER.x, KEEPER.y, keeperPose(view, loopT));
  paintCoins(g);
  paintSkull(g);
  paintBanner(g, view.hero);
  paintMat(g);
  paintChest(g, view.reset);
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.drawImage(lightCanvas(flickerAt(loopT)), 0, 0);
  g.restore();
  paintFires(g, loopT);
}

/**
 * Draws the whole shop. `loopT` is the wall clock in seconds: the merchant's
 * breath, the lamp and the hero's idle run on it, and `view.moment` is read
 * against it. The context comes back as it was given.
 */
export function paintStall(ctx: Ctx, view: ShopView, loopT: number): void {
  const canvas = sceneCanvas(), g = canvas.getContext('2d');
  if (!g) return;
  paintScene(g, view, loopT);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, 0, 0, STALL_W * CELL, STALL_H * CELL);
  paintHero(ctx, view.hero, loopT);
  paintSign(ctx, view);
  paintCard(ctx, view);
  paintPrices(ctx, view);
  paintBubble(ctx, view, loopT);
  paintSigns(ctx);
  paintResetWords(ctx, view);
  ctx.restore();
}

/** What a click at a canvas pixel hits, null for nothing. */
export function stallTargetAt(x: number, y: number, view: ShopView): ShopTarget | null {
  return targetAt(x / CELL, y / CELL, view.rows.length);
}
