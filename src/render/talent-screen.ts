/**
 * Draws the talent screen, and says what a click on it means.
 *
 *     hero   | tier I    [ ][ ]  | LAST STAND
 *     card   | tier II   [ ][ ]  |  o  survive
 *     of the | tier III    [ ]   |  o  safe
 *     picked | the rite          |  o  surge
 *     talent |                   |  o  everything back
 *
 * Every place is in {@link talentLayout}, which the drawing and
 * {@link talentTargetAt} both read. Positions are in cells of four canvas
 * pixels, the size a hero's own pixels have on this screen.
 */

import type { TalentNode, TalentTarget, TalentView } from '../ui/talent-view';
import { drawCharacter, heroBox } from './characters';
import { HERO_SCALE, STALL_H, STALL_W } from './shop-layout';
import { flickerAt, litWallCanvas } from './shop-room';
import { PARCHMENT, WOODEN, type Board } from './shop-stall';
import { paintTalentSigil } from './talent-sigil-paint';

/** How many cells wide the screen is, whatever the canvas measures. */
const COLS = STALL_W;

/** A box on the screen, in cells. */
export interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** Where everything that answers a click sits. */
export interface TalentLayout {
  /** One box per node of the view, in its order. */
  readonly nodes: readonly Box[];
  readonly heroBack: Box;
  readonly heroNext: Box;
  readonly upgrades: Box;
  readonly reset: Box;
  readonly back: Box;
}

const CARD = { w: 94, h: 45 };
const TREE = { x: 124, right: 318, top: 52, pitch: 58 };
const PATH = { x: 330, w: 104, top: 52, pitch: 45, h: 37 };
const RITE: Box = { x: TREE.x, y: 226, w: TREE.right - TREE.x, h: 24 };
const PLATE: Box = { x: 8, y: 8, w: 108, h: 34 };
const NOTE: Box = { x: 8, y: 52, w: 108, h: 106 };

/** Where each part of the screen sits. */
export function talentLayout(nodes: readonly Pick<TalentNode, 'place'>[]): TalentLayout {
  return {
    nodes: nodes.map((node, i) => {
      const row = nodes.filter((n) => n.place === node.place);
      const at = nodes.slice(0, i).filter((n) => n.place === node.place).length;
      if (node.place === 'stand') return { x: PATH.x, y: PATH.top + at * PATH.pitch, w: PATH.w, h: PATH.h };
      const span = row.length * CARD.w + (row.length - 1) * 6;
      return {
        x: (TREE.x + TREE.right - span) / 2 + at * (CARD.w + 6),
        y: TREE.top + (node.place - 1) * TREE.pitch, ...CARD,
      };
    }),
    heroBack: { x: PLATE.x, y: PLATE.y, w: 22, h: 20 },
    heroNext: { x: PLATE.x + PLATE.w - 22, y: PLATE.y, w: 22, h: 20 },
    upgrades: { x: TREE.x, y: 8, w: 94, h: 18 },
    reset: { x: 8, y: 252, w: 108, h: 16 },
    back: { x: PATH.x, y: 252, w: PATH.w, h: 16 },
  };
}

/** What a click at (`x`, `y`) on a canvas `canvasW` wide means, or null. */
export function talentTargetAt(x: number, y: number, canvasW: number, view: TalentView): TalentTarget | null {
  const cell = canvasW / COLS, u = x / cell, v = y / cell;
  const hit = (b: Box): boolean => u >= b.x && u < b.x + b.w && v >= b.y && v < b.y + b.h;
  const at = talentLayout(view.nodes);
  const index = at.nodes.findIndex(hit);
  if (index >= 0) return { kind: 'node', index };
  if (hit(at.back)) return { kind: 'back' };
  if (view.visit === 'ceremony') return null;
  if (hit(at.heroBack)) return { kind: 'hero', step: -1 };
  if (hit(at.heroNext)) return { kind: 'hero', step: 1 };
  if (hit(at.reset)) return { kind: 'reset' };
  return hit(at.upgrades) ? { kind: 'upgrades' } : null;
}

/** The colour and the words of a talent that are not part of its rules. */
export interface TalentLook { readonly color: string; readonly hook: string }

/** Everything the painter needs besides the view. */
export interface TalentPaint {
  readonly view: TalentView;
  readonly lookOf: (id: string) => TalentLook;
  /** What the last press did, or null. */
  readonly note: { readonly text: string; readonly color: string } | null;
  /** The wall clock in seconds, for the hero's breath. */
  readonly secs: number;
}

const INK = '#1C1016', PALE_WORD = '#F6EED2', GOLD = '#FFE27A';
const NIGHT = '#1A1426', SHUT = '#8F8798', PATH_COLOUR = '#FF6A4A';
const ROMAN = ['', 'I', 'II', 'III'];

/** How wide one letter of a talent's name is, in cells. */
const LETTER = 4.3;

/** Paints the whole screen. */
export function paintTalentScreen(ctx: CanvasRenderingContext2D, p: TalentPaint): void {
  const pen = penOf(ctx), at = talentLayout(p.view.nodes);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(litWallCanvas(flickerAt(p.secs)), 0, 0, COLS * pen.cell, STALL_H * pen.cell);
  paintHeroSide(pen, p);
  paintPicked(pen, p);
  paintTabs(pen, p.view, at);
  paintTierLabels(pen);
  paintPathLine(pen, p.view, at);
  p.view.nodes.forEach((node, i) =>
    paintNode(pen, node, at.nodes[i]!, i === p.view.cursor ? 'picked' : 'resting', p.lookOf(node.id)));
  paintRite(pen, p.view);
  paintButtons(pen, p.view, at);
  ctx.restore();
}

interface Pen {
  readonly ctx: CanvasRenderingContext2D;
  /** Canvas pixels in one cell. */
  readonly cell: number;
  readonly fill: (x: number, y: number, w: number, h: number, colour: string) => void;
  readonly write: (text: string, x: number, y: number, size: number, colour: string, align?: CanvasTextAlign) => void;
}

function penOf(ctx: CanvasRenderingContext2D): Pen {
  const cell = ctx.canvas.width / COLS;
  return {
    ctx, cell,
    fill: (x, y, w, h, colour) => {
      ctx.fillStyle = colour;
      ctx.fillRect(Math.round(x * cell), Math.round(y * cell), Math.round(w * cell), Math.round(h * cell));
    },
    write: (text, x, y, size, colour, align = 'center') => {
      ctx.font = `bold ${Math.round(size * cell)}px "Courier New",monospace`;
      ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = colour;
      ctx.fillText(text, x * cell, y * cell);
    },
  };
}

/** A board or a sheet: an outline, a face, a lit top edge and a dark foot. */
function board({ fill }: Pen, b: Box, { face, lit, dark }: Board): void {
  fill(b.x, b.y, b.w, b.h, INK);
  fill(b.x + 1, b.y + 1, b.w - 2, b.h - 2, face);
  fill(b.x + 1, b.y + 1, b.w - 2, 2, lit);
  fill(b.x + 1, b.y + b.h - 3, b.w - 2, 2, dark);
}

const wood = (pen: Pen, b: Box): void => board(pen, b, WOODEN);
const paper = (pen: Pen, b: Box): void => board(pen, b, PARCHMENT);
/** The board of a talent that cannot be taken yet. */
const SHUT_BOARD: Board = { face: '#241C2E', lit: '#3A3048', dark: '#1A1422' };

/** Upright, so the spear stays clear of the talents beside him. */
const SPEAR_UP = -1.2;

/** The line every hero's feet stand on. */
const FEET_Y = 241;

/** The name plate with the purse, and the hero standing under the card. */
function paintHeroSide(pen: Pen, { view, secs }: TalentPaint): void {
  wood(pen, PLATE);
  const mid = PLATE.x + PLATE.w / 2, name = view.hero.toUpperCase();
  pen.write(view.visit === 'ceremony' ? name : `◄ ${name} ►`, mid, PLATE.y + 12, 11, GOLD);
  pen.write(`${view.purse} mastery to spend`, mid, PLATE.y + 25, 7, PALE_WORD);
  const { ctx, cell } = pen, { cy, ry } = heroBox(view.hero);
  ctx.save();
  ctx.translate(Math.round(mid * cell), Math.round(FEET_Y * cell));
  ctx.scale(cell * HERO_SCALE, cell * HERO_SCALE);
  drawCharacter(ctx, {
    x: 0, y: -cy - ry, character: view.hero, facing: 1, aimAngle: view.hero === 'knight' ? SPEAR_UP : -0.25, walkPhase: 0, team: 0,
    shielded: false, dead: false, swingProgress: 0, hitFlash: 0, motion: 'still',
    hurt: { kind: 'unhurt' }, attack: { stage: 'none' }, downSecs: 0,
  }, secs, 0);
  ctx.restore();
}

/** The card of the picked talent: everything about it, in words. */
function paintPicked(pen: Pen, { view, lookOf, note }: TalentPaint): void {
  const node = view.nodes[view.cursor];
  if (node === undefined) return;
  const look = lookOf(node.id), mid = NOTE.x + NOTE.w / 2;
  paper(pen, NOTE);
  pen.write(node.label, mid, NOTE.y + 12, 8.5, '#3A1410');
  lines(node.desc, 23).forEach((line, i) => pen.write(line, mid, NOTE.y + 26 + i * 9, 6.6, '#5A3A20'));
  lines(look.hook, 25).forEach((line, i) => pen.write(line, mid, NOTE.y + 58 + i * 8, 6, '#8A6A44'));
  pips(pen, node, mid, NOTE.y + 76, '#3A1410', '#CDBB90');
  if (note !== null) {
    lines(note.text, 24).forEach((line, i) => pen.write(line, mid, NOTE.y + 89 + i * 8, 6.4, note.color));
    return;
  }
  pen.write(node.tag, mid, NOTE.y + 89, 8, '#8A4E0C');
  if (node.state === 'open') pen.write('ENTER to take it', mid, NOTE.y + 99, 6, '#5A3A20');
}

/** `text` cut into lines of at most `width` letters, at the spaces. */
export function lines(text: string, width: number): string[] {
  const out: string[] = [''];
  for (const word of text.split(' ')) {
    const line = out[out.length - 1]!;
    if (line !== '' && line.length + 1 + word.length > width) out.push(word);
    else out[out.length - 1] = line === '' ? word : `${line} ${word}`;
  }
  return out;
}

/** A talent's name in its box, beside the picture. */
export function nameLines(label: string, b: Box): string[] {
  return lines(label, Math.floor((b.w - (b.h - 10) - 9) / LETTER));
}

function pips({ fill }: Pen, node: TalentNode, mid: number, y: number, held: string, empty: string): void {
  const left = mid - (node.max * 10 - 2) / 2;
  for (let i = 0; i < node.max; i++) {
    fill(left + i * 10, y - 3, 8, 6, INK);
    fill(left + i * 10 + 1, y - 2, 6, 4, i < node.level ? held : empty);
  }
}

function paintTabs(pen: Pen, view: TalentView, at: TalentLayout): void {
  const here: Box = { ...at.upgrades, x: at.upgrades.x + at.upgrades.w + 6 };
  if (view.visit === 'shop') {
    wood(pen, at.upgrades);
    pen.write('UPGRADES [TAB]', at.upgrades.x + at.upgrades.w / 2, at.upgrades.y + 9, 7.5, PALE_WORD);
    paper(pen, here);
    pen.write('TALENTS', here.x + here.w / 2, here.y + 9, 7.5, '#3A1410');
  } else {
    const title: Box = { ...at.upgrades, w: here.x + here.w - at.upgrades.x };
    paper(pen, title);
    pen.write('SPEND WHAT THE FIGHT PAID', title.x + title.w / 2, title.y + 9, 7.5, '#3A1410');
  }
  pen.write(view.rankLine, (TREE.x + TREE.right) / 2, 34, 7, GOLD);
  const sign: Box = { x: PATH.x, y: 8, w: PATH.w, h: 34 };
  wood(pen, sign);
  pen.write('LAST STAND', sign.x + sign.w / 2, sign.y + 12, 10, '#FF9A7A');
  pen.write('once per stage', sign.x + sign.w / 2, sign.y + 25, 7, PALE_WORD);
}

function paintTierLabels(pen: Pen): void {
  for (const tier of [1, 2, 3] as const) {
    pen.write(`TIER ${ROMAN[tier]}`, (TREE.x + TREE.right) / 2, TREE.top + (tier - 1) * TREE.pitch - 6, 6, '#C8A27A');
  }
}

/** The line that joins the layers, lit as far as the path has been bought. */
function paintPathLine({ fill }: Pen, view: TalentView, at: TalentLayout): void {
  const path = view.nodes.flatMap((node, i) => (node.place === 'stand' ? [{ node, box: at.nodes[i]! }] : []));
  path.slice(1).forEach(({ node, box }, i) => {
    const from = path[i]!.box, top = from.y + from.h, x = from.x + 18;
    fill(x - 2, top, 6, box.y - top, INK);
    fill(x - 1, top, 4, box.y - top, node.state === 'locked' ? '#5A4650' : PATH_COLOUR);
  });
}

function paintNode(pen: Pen, node: TalentNode, b: Box, pick: 'picked' | 'resting', look: TalentLook): void {
  const shut = node.state === 'locked';
  const colour = shut ? SHUT : node.place === 'stand' ? PATH_COLOUR : look.color;
  if (pick === 'picked') pen.fill(b.x - 2, b.y - 2, b.w + 4, b.h + 4, GOLD);
  board(pen, b, shut ? SHUT_BOARD : WOODEN);
  const side = b.h - 10;
  pen.fill(b.x + 4, b.y + 5, side, side, INK);
  pen.fill(b.x + 5, b.y + 6, side - 2, side - 2, NIGHT);
  paintTalentSigil(pen.ctx, node.id, {
    x: (b.x + 4 + side / 2) * pen.cell, y: (b.y + 5 + side / 2) * pen.cell,
    size: Math.round((side - 6) * pen.cell), color: colour, glow: 0,
  });
  const mid = b.x + side + 5 + (b.w - side - 7) / 2;
  const name = nameLines(node.label, b);
  name.forEach((line, i) => pen.write(line, mid, b.y + (name.length === 1 ? 12 : 9) + i * 8, 7, shut ? '#C8C0CE' : PALE_WORD));
  pips(pen, node, mid, b.y + b.h - 17, node.state === 'maxed' ? GOLD : colour, '#1E1218');
  const tag = lines(node.tag, 12);
  pen.write(tag.length === 1 ? node.tag : 'LOCKED', mid, b.y + b.h - 8, 5.8,
    node.state === 'open' ? '#9CF08A' : node.state === 'maxed' ? GOLD : '#E8A070');
}

function paintRite(pen: Pen, view: TalentView): void {
  wood(pen, RITE);
  const mid = RITE.x + RITE.w / 2, earned = view.rite === 'earned';
  pen.write(earned ? 'THE RITE: choose one in the next stage' : 'THE RITE: earned at rank III, never bought',
    mid, RITE.y + 8, 6.2, PALE_WORD);
  pen.write(view.rites.join(' · '), mid, RITE.y + 17, 6.2, earned ? GOLD : '#D8B890');
}

const RESET_TEXT: Record<TalentView['reset'], (cost: number) => string> = {
  open: (cost) => `[R] RESET: ${cost} mastery`,
  armed: () => '[R] AGAIN TO RESET',
  tooPoor: (cost) => `RESET: ${cost} mastery`,
  nothingToReset: () => 'NOTHING TO RESET',
};

function paintButtons(pen: Pen, view: TalentView, at: TalentLayout): void {
  const button = (b: Box, text: string, colour: string): void => {
    wood(pen, b);
    pen.write(text, b.x + b.w / 2, b.y + b.h / 2, 7, colour);
  };
  button(at.back, view.visit === 'ceremony' ? '[B] DONE' : '[B] BACK', PALE_WORD);
  const keys = view.visit === 'ceremony' ? '▲ ▼ pick   ENTER take' : '▲ ▼ pick   ENTER take   ◄ ► hero';
  pen.write(keys, (TREE.x + TREE.right) / 2, at.back.y + 8, 7, '#C8A27A');
  if (view.visit === 'ceremony') return;
  button(at.reset, RESET_TEXT[view.reset](view.resetCost),
    view.reset === 'armed' ? '#FF9A7A' : view.reset === 'open' ? GOLD : '#B89A78');
}
