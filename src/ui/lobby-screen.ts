/**
 * Draws the multiplayer screens, and says where each row is.
 *
 * `placeRows` is read by the drawing and by the clicks, so what is painted and
 * what answers the mouse cannot drift apart.
 */

import { MAX_PLAYERS, teamFor, type PlayerSlot, type RoomView } from '../net/protocol';
import { drawCharacter } from '../render/characters';
import { teamColour } from '../render/palette';
import { seatName, type MenuRow, type RowId, type Step, type Tone } from './lobby-menu';

const BRIGHT = '#39FF14';
const BORDER = '#1a7a08';
/** 10:1 on black: the type is thin once the canvas is scaled down to a window. */
const QUIET = '#9dbb98';
const AMBER = '#FFB400';
const RED = '#ff5a5a';

const TONE: Record<Tone, string> = { good: BRIGHT, waiting: AMBER, wrong: RED };

/** The smallest type on these screens. A 1080p window shows the canvas at half size. */
const SMALL = 28;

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
  hero: { y: 594, h: 96 },
  mode: { y: 700, h: 56 },
  map: { y: 766, h: 56 },
  win: { y: 832, h: 56 },
  ready: { y: 900, h: 76 },
};
const ROW_W = 1240;
/** Where a row's value starts, right of its label: the middle of its left arrow. */
export const VALUE_X = 270;
/** How far either side of the left arrow still counts as it. */
const ARROW_REACH = 40;

export function placeRows(rows: readonly MenuRow[], canvasW: number): PlacedRow[] {
  return rows.map((row) => ({ row, rect: { x: (canvasW - ROW_W) / 2, w: ROW_W, ...ROW_BOX[row.id] } }));
}

/** The row at a point, or null. */
export function rowAt(placed: readonly PlacedRow[], x: number, y: number): PlacedRow | null {
  return placed.find(({ rect: r }) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) ?? null;
}

/** Which way a click on a changing row steps: back on its left arrow, on anywhere else. */
export function stepAt(rect: Rect, x: number): Step {
  return Math.abs(x - (rect.x + VALUE_X)) <= ARROW_REACH ? -1 : 1;
}

const valueCentre = (rect: Rect): number => rect.x + (VALUE_X + rect.w) / 2;

/** Clears to black and writes the title and the key line, which every screen has. */
export function paintFrame(s: Screen, title: string, keys: string, tone: Tone = 'good'): void {
  s.ctx.fillStyle = '#000';
  s.ctx.fillRect(0, 0, s.w, s.h);
  s.ctx.textBaseline = 'middle';
  write(s.ctx, title, s.w / 2, 56, 56, TONE[tone]);
  write(s.ctx, keys, s.w / 2, s.h - 32, SMALL, QUIET);
}

/** One line of what is happening, or of what went wrong. */
export function paintNotice(s: Screen, text: string, y: number, tone: Tone): void {
  write(s.ctx, text, s.w / 2, y, 32, TONE[tone]);
}

export function paintRows(s: Screen, placed: readonly PlacedRow[], focus: RowId): void {
  for (const { row, rect } of placed) {
    const look = LOOKS[row.use === 'main' ? 'main' : 'plain'][row.id === focus ? 'chosen' : 'resting'];
    if (row.use !== 'locked') paintBox(s.ctx, rect, look);
    if (row.use === 'press' || row.use === 'main') paintPressRow(s.ctx, row, rect, look);
    else paintValueRow(s.ctx, row, rect, look);
  }
}

interface Look {
  readonly fill: string;
  readonly edge: string;
  readonly line: number;
  readonly ink: string;
}

/** The main row is filled in, so it stands out before the focus is on it. */
const LOOKS: Record<'plain' | 'main', Record<'chosen' | 'resting', Look>> = {
  plain: {
    chosen: { fill: 'rgba(57,255,20,0.16)', edge: BRIGHT, line: 4, ink: BRIGHT },
    resting: { fill: 'rgba(57,255,20,0.03)', edge: BORDER, line: 2, ink: QUIET },
  },
  main: {
    chosen: { fill: BRIGHT, edge: '#ffffff', line: 6, ink: '#000' },
    resting: { fill: '#23a80d', edge: '#23a80d', line: 2, ink: '#000' },
  },
};

function paintBox(ctx: CanvasRenderingContext2D, r: Rect, look: Look): void {
  ctx.fillStyle = look.fill;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = look.edge;
  ctx.lineWidth = look.line;
  ctx.strokeRect(r.x, r.y, r.w, r.h);
}

function paintPressRow(ctx: CanvasRenderingContext2D, row: MenuRow, r: Rect, look: Look): void {
  const mid = r.y + r.h / 2;
  write(ctx, row.label, r.x + r.w / 2, row.value ? mid - 18 : mid, 36, look.ink);
  if (row.value) write(ctx, row.value, r.x + r.w / 2, mid + 26, SMALL, QUIET);
}

function paintValueRow(ctx: CanvasRenderingContext2D, row: MenuRow, r: Rect, look: Look): void {
  const mid = row.note ? r.y + 30 : r.y + r.h / 2;
  if (row.note) write(ctx, row.note, r.x + r.w / 2, r.y + r.h - 24, SMALL, QUIET);
  write(ctx, row.label, r.x + 24, mid, 32, QUIET, 'left');
  write(ctx, row.value, valueCentre(r), mid, 32, look.ink);
  if (row.use === 'locked') {
    write(ctx, 'HOST PICKS', r.x + r.w - 24, mid, SMALL, QUIET, 'right');
    return;
  }
  paintArrow(ctx, r.x + VALUE_X, mid, -1, look.ink);
  paintArrow(ctx, r.x + r.w - 30, mid, 1, look.ink);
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
    if (slot) paintSeat(s.ctx, rect, slot, room, you, secs);
    else paintOpenSeat(s.ctx, rect, teamColour(teamFor(id, room.mode)));
  });
  if (versus) write(s.ctx, 'VS', s.w / 2, CARD.y + CARD.h / 2, 40, QUIET);
}

function paintSeat(
  ctx: CanvasRenderingContext2D, r: Rect, slot: PlayerSlot, room: RoomView, you: number | null, secs: number,
): void {
  const colour = teamColour(slot.team);
  // Amber, because a bright green frame is what the focused row wears.
  ctx.strokeStyle = slot.id === you ? AMBER : colour;
  ctx.lineWidth = slot.id === you ? 4 : 2;
  ctx.strokeRect(r.x, r.y, r.w, r.h);
  const mid = r.x + r.w / 2;
  if (slot.id === you) write(ctx, 'YOU', r.x + 16, r.y + 24, SMALL, AMBER, 'left');
  if (slot.id === room.host) write(ctx, 'HOST', r.x + r.w - 16, r.y + 24, SMALL, QUIET, 'right');
  write(ctx, seatName(slot), mid, r.y + 62, 32, colour);
  paintHero(ctx, slot, mid, r.y + 190, secs);
  write(ctx, slot.character.toUpperCase(), mid, r.y + 266, SMALL, QUIET);
  write(ctx, slot.ready ? 'READY' : 'CHOOSING', mid, r.y + 302, 30, slot.ready ? BRIGHT : QUIET);
}

function paintOpenSeat(ctx: CanvasRenderingContext2D, r: Rect, colour: string): void {
  ctx.save();
  ctx.globalAlpha = 0.4;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 12]);
  ctx.strokeRect(r.x, r.y, r.w, r.h);
  ctx.restore();
  write(ctx, 'OPEN SEAT', r.x + r.w / 2, r.y + r.h / 2, SMALL, QUIET);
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
