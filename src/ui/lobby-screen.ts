/**
 * Draws the multiplayer screens, and says where each row is.
 *
 * `placeRows` is read by the drawing and by the clicks, so what is painted and
 * what answers the mouse cannot drift apart.
 */

import { MAX_PLAYERS, teamFor, type PlayerSlot, type RoomView } from '../net/protocol';
import { drawCharacter } from '../render/characters';
import { teamColour } from '../render/palette';
import { seatName, type MenuRow, type RowId, type Step } from './lobby-menu';

const BRIGHT = '#39FF14';
const BORDER = '#1a7a08';
/** 10:1 on black: the type is thin once the canvas is scaled down to a window. */
const QUIET = '#9dbb98';
const AMBER = '#FFB400';
const RED = '#ff5a5a';

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface PlacedRow {
  readonly row: MenuRow;
  readonly rect: Rect;
}

/** Everything the painters need that is not the room itself. */
export interface Screen {
  readonly ctx: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;
}

/** Top and height of each row, in canvas pixels. Every row is centred. */
const ROW_BOX: Record<RowId, { readonly y: number; readonly h: number }> = {
  host: { y: 400, h: 110 },
  join: { y: 540, h: 110 },
  invite: { y: 176, h: 58 },
  hero: { y: 610, h: 58 },
  mode: { y: 680, h: 58 },
  map: { y: 750, h: 58 },
  win: { y: 820, h: 58 },
  ready: { y: 900, h: 76 },
};
const ROW_W = 980;
/** Where a row's value starts, right of its label. */
const VALUE_X = 250;

export function placeRows(rows: readonly MenuRow[], canvasW: number): PlacedRow[] {
  return rows.map((row) => ({ row, rect: { x: (canvasW - ROW_W) / 2, w: ROW_W, ...ROW_BOX[row.id] } }));
}

/** The row at a point, or null. */
export function rowAt(placed: readonly PlacedRow[], x: number, y: number): PlacedRow | null {
  return placed.find(({ rect: r }) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) ?? null;
}

/** Which way a click on a changing row steps: the side of the value it lands on. */
export function stepAt(rect: Rect, x: number): Step {
  return x < valueCentre(rect) ? -1 : 1;
}

const valueCentre = (rect: Rect): number => rect.x + (VALUE_X + rect.w) / 2;

/** Clears to black and writes the title and the key line, which every screen has. */
export function paintFrame(s: Screen, title: string, keys: string): void {
  s.ctx.fillStyle = '#000';
  s.ctx.fillRect(0, 0, s.w, s.h);
  s.ctx.textBaseline = 'middle';
  write(s.ctx, title, s.w / 2, 56, 40, BRIGHT);
  write(s.ctx, keys, s.w / 2, s.h - 32, 24, QUIET);
}

/** One line of what is happening, or of what went wrong. Smaller when long names would run it off the canvas. */
export function paintNotice(s: Screen, text: string, y: number, tone: 'waiting' | 'wrong'): void {
  write(s.ctx, text, s.w / 2, y, Math.min(32, s.w * 1.6 / text.length), tone === 'wrong' ? RED : AMBER);
}

export function paintRows(s: Screen, placed: readonly PlacedRow[], focus: RowId): void {
  for (const { row, rect } of placed) {
    const chosen = row.id === focus;
    if (row.use !== 'locked') paintBox(s.ctx, rect, chosen);
    if (row.use === 'press') paintPressRow(s.ctx, row, rect, chosen);
    else paintValueRow(s.ctx, row, rect, chosen);
  }
}

function paintBox(ctx: CanvasRenderingContext2D, r: Rect, chosen: boolean): void {
  ctx.fillStyle = chosen ? 'rgba(57,255,20,0.16)' : 'rgba(57,255,20,0.03)';
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = chosen ? BRIGHT : BORDER;
  ctx.lineWidth = chosen ? 4 : 2;
  ctx.strokeRect(r.x, r.y, r.w, r.h);
}

function paintPressRow(ctx: CanvasRenderingContext2D, row: MenuRow, r: Rect, chosen: boolean): void {
  const colour = chosen ? BRIGHT : QUIET;
  const mid = r.y + r.h / 2;
  write(ctx, row.label, r.x + r.w / 2, row.value ? mid - 18 : mid, 34, colour);
  if (row.value) write(ctx, row.value, r.x + r.w / 2, mid + 26, 24, QUIET);
}

function paintValueRow(ctx: CanvasRenderingContext2D, row: MenuRow, r: Rect, chosen: boolean): void {
  const mid = r.y + r.h / 2;
  const colour = chosen ? BRIGHT : QUIET;
  write(ctx, row.label, r.x + 24, mid, 28, QUIET, 'left');
  write(ctx, row.value, valueCentre(r), mid, 28, colour);
  if (row.use === 'locked') {
    write(ctx, 'HOST PICKS', r.x + r.w - 24, mid, 20, QUIET, 'right');
    return;
  }
  paintArrow(ctx, r.x + VALUE_X, mid, -1, colour);
  paintArrow(ctx, r.x + r.w - 30, mid, 1, colour);
}

/** A filled triangle. The arrow glyphs are missing from some Windows fonts. */
function paintArrow(ctx: CanvasRenderingContext2D, x: number, y: number, step: Step, colour: string): void {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x + 11 * step, y);
  ctx.lineTo(x - 9 * step, y - 13);
  ctx.lineTo(x - 9 * step, y + 13);
  ctx.fill();
}

/** The room code, spaced so it can be read out. */
export function paintCode(s: Screen, code: string): void {
  write(s.ctx, `ROOM CODE   ${code.split('').join(' ')}`, s.w / 2, 130, 44, BRIGHT);
}

const CARD = { w: 380, h: 330, y: 250, gap: 20 } as const;
/** Extra space between the two teams, for the word between them. */
const TEAM_GAP = 80;

/** The four seats, with team mates side by side. */
export function paintSeats(s: Screen, room: RoomView, you: number | null, secs: number): void {
  const versus = room.mode === 'deathmatch';
  const order = Array.from({ length: MAX_PLAYERS }, (_, id) => id)
    .sort((a, b) => teamFor(a, room.mode) - teamFor(b, room.mode) || a - b);
  const total = MAX_PLAYERS * CARD.w + (MAX_PLAYERS - 1) * CARD.gap + (versus ? TEAM_GAP : 0);
  order.forEach((id, i) => {
    const pastGap = versus && i >= MAX_PLAYERS / 2 ? TEAM_GAP : 0;
    const x = (s.w - total) / 2 + i * (CARD.w + CARD.gap) + pastGap;
    const rect = { x, y: CARD.y, w: CARD.w, h: CARD.h };
    const slot = room.slots.find((o) => o.id === id);
    if (slot) paintSeat(s.ctx, rect, slot, tagsOf(slot, room, you), secs);
    else paintOpenSeat(s.ctx, rect, teamColour(teamFor(id, room.mode)));
  });
  if (versus) write(s.ctx, 'VS', s.w / 2, CARD.y + CARD.h / 2, 40, QUIET);
}

function tagsOf(slot: PlayerSlot, room: RoomView, you: number | null): { you: string; host: string } {
  return { you: slot.id === you ? 'YOU' : '', host: slot.id === room.host ? 'HOST' : '' };
}

function paintSeat(
  ctx: CanvasRenderingContext2D, r: Rect, slot: PlayerSlot, tags: { you: string; host: string }, secs: number,
): void {
  const colour = teamColour(slot.team);
  ctx.strokeStyle = colour;
  ctx.lineWidth = tags.you ? 5 : 2;
  ctx.strokeRect(r.x, r.y, r.w, r.h);
  const mid = r.x + r.w / 2;
  if (tags.you) write(ctx, tags.you, r.x + 16, r.y + 24, 22, AMBER, 'left');
  if (tags.host) write(ctx, tags.host, r.x + r.w - 16, r.y + 24, 22, QUIET, 'right');
  write(ctx, seatName(slot), mid, r.y + 56, 30, colour);
  paintHero(ctx, slot, mid, r.y + 190, secs);
  write(ctx, slot.character.toUpperCase(), mid, r.y + 268, 24, QUIET);
  write(ctx, slot.ready ? 'READY' : 'CHOOSING', mid, r.y + 302, 28, slot.ready ? BRIGHT : QUIET);
}

function paintOpenSeat(ctx: CanvasRenderingContext2D, r: Rect, colour: string): void {
  ctx.save();
  ctx.globalAlpha = 0.4;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 12]);
  ctx.strokeRect(r.x, r.y, r.w, r.h);
  ctx.restore();
  write(ctx, 'OPEN SEAT', r.x + r.w / 2, r.y + r.h / 2, 26, QUIET);
}

const HERO_SCALE = 3;

/** The hero as a match draws it, standing still and three times the size. */
function paintHero(ctx: CanvasRenderingContext2D, slot: PlayerSlot, x: number, y: number, secs: number): void {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(x, y);
  ctx.scale(HERO_SCALE, HERO_SCALE);
  drawCharacter(ctx, {
    x: 0, y: 0, character: slot.character, facing: 1, aimAngle: 0, walkPhase: 0, team: slot.team,
    shielded: false, dead: false, swingProgress: 0, hitFlash: 0, motion: 'still',
    hurt: { kind: 'unhurt' }, attack: { stage: 'none' }, downSecs: 0,
  }, secs, 0);
  ctx.restore();
}

/** Four boxes for the four letters, filled as they are typed. */
export function paintCodeBoxes(s: Screen, typed: string): void {
  const size = 130, gap = 24;
  const left = (s.w - (4 * size + 3 * gap)) / 2;
  for (let i = 0; i < 4; i++) {
    const x = left + i * (size + gap), y = 400;
    s.ctx.strokeStyle = i === typed.length ? BRIGHT : BORDER;
    s.ctx.lineWidth = i === typed.length ? 5 : 2;
    s.ctx.strokeRect(x, y, size, size);
    write(s.ctx, typed[i] ?? '', x + size / 2, y + size / 2 + 4, 72, BRIGHT);
  }
}

function write(
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, colour: string,
  align: CanvasTextAlign = 'center',
): void {
  ctx.font = `bold ${size}px "Courier New", monospace`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}
