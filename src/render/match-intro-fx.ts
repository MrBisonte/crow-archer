/**
 * The start of a match, drawn as one shot: every count draws the bow further,
 * FIGHT is the arrow leaving it, and the crows on the word scatter.
 */

import type { Intro } from '../net/match-intro';
import { bladeLetters, type InkName, type Letter } from './blade-letters';
import { drawCrow } from './entities';
import { ART_PIXEL } from './fit-canvas';
import { ALIVE } from './pose';
import { clamp01 } from './stamps';

/** How far the string is back at the end of each count, 0 to 1. */
const DRAWN: Readonly<Record<'3' | '2' | '1', number>> = { '3': 0.3, '2': 0.65, '1': 1 };

const FIGHT: readonly Letter[] = ['F', 'I', 'G', 'H', 'T', '!'];

/** How dark the arena goes behind the count. Light enough to find your hero. */
const DIM = 0.4;

/** Paints the intro over the middle of a `w` by `h` canvas. Nothing once play has begun. */
export function paintIntro(ctx: CanvasRenderingContext2D, intro: Intro, w: number, h: number): void {
  const { beat, into } = intro;
  if (beat === 'play') return;
  ctx.save();
  dim(ctx, w, h, beat === 'fight' ? DIM * (1 - into) : DIM);
  ctx.translate(Math.round(w / 2), Math.round(h / 2));
  switch (beat) {
    case 'wait': paintWait(ctx); break;
    case '3':
    case '2':
    case '1': paintCount(ctx, beat, into); break;
    case 'fight': paintRelease(ctx, into, w); break;
  }
  ctx.restore();
}

function dim(ctx: CanvasRenderingContext2D, w: number, h: number, alpha: number): void {
  ctx.fillStyle = `rgba(0,0,0,${alpha.toFixed(3)})`;
  ctx.fillRect(0, 0, w, h);
}

function paintCount(ctx: CanvasRenderingContext2D, beat: '3' | '2' | '1', into: number): void {
  const before = beat === '3' ? 0 : beat === '2' ? DRAWN['3'] : DRAWN['2'];
  const pull = before + (DRAWN[beat] - before) * easeOut(clamp01(into / 0.35));
  // A bow held at full draw trembles.
  const shake = beat === '1' && into > 0.35 ? Math.round(Math.sin(into * 80)) * ART_PIXEL : 0;
  ctx.save();
  ctx.translate(0, shake);
  paintBow(ctx, pull);
  paintArrow(ctx, NOCK_X - pull * PULL_PX);
  ctx.restore();
  paintWord(ctx, [beat], 'phosphor', into, 1 - clamp01((into - 0.85) / 0.15));
}

function paintRelease(ctx: CanvasRenderingContext2D, into: number, w: number): void {
  const flown = clamp01(into / 0.3);
  ctx.save();
  ctx.globalAlpha = 1 - clamp01(into / 0.2);
  paintBow(ctx, 0);
  ctx.restore();
  const x = NOCK_X - PULL_PX + flown * w;
  if (flown < 1) {
    paintStreak(ctx, x, flown);
    paintArrow(ctx, x);
  }
  const alpha = 1 - clamp01((into - 0.75) / 0.25);
  paintWord(ctx, FIGHT, 'amber', into, alpha);
  paintCrows(ctx, into, alpha);
}

/** A word landing: a little large, then exactly its own size, cell for cell. */
function paintWord(ctx: CanvasRenderingContext2D, word: readonly Letter[], ink: InkName, into: number, alpha: number): void {
  const art = bladeLetters(word, ink);
  const landed = easeOut(clamp01(into / 0.18));
  const scale = 1 + 0.5 * (1 - landed);
  const w = art.width * scale, h = art.height * scale;
  ctx.save();
  ctx.globalAlpha = landed * alpha;
  ctx.drawImage(art, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
  ctx.restore();
}

/** The bow, in canvas pixels from the middle of the count: a tall D with the count inside it. */
const BOW_H = 140;
const BOW_X = 84;
const BELLY = 40;
/** Where the string rests, and how far a full draw takes it. */
const NOCK_X = -64;
const PULL_PX = 72;
const ARROW_LEN = 236;

/** The archer's own bow and arrow, in the colours he carries them in. */
const BOW = { edge: '#1c1006', stave: '#7A5322', lit: '#B88A48', grip: '#56381C', string: '#CFC3A4', taut: '#F2EAD2' } as const;
const ARROW = { edge: '#1c1006', shaft: '#D8BC88', head: '#C8D0DC', headDark: '#76808e', fletch: '#D23A2A', fletchDark: '#8E1E16' } as const;

function paintBow(ctx: CanvasRenderingContext2D, pull: number): void {
  // The tips come back and in as the string does.
  const tipX = NOCK_X - pull * 16;
  const tipY = BOW_H - pull * 12;
  const nockX = NOCK_X - pull * PULL_PX;
  const colour = pull > DRAWN['2'] ? BOW.taut : BOW.string;
  string(ctx, tipX, -tipY, nockX, colour);
  string(ctx, tipX, tipY, nockX, colour);
  const marks = Array.from({ length: 2 * LIMB_MARKS + 1 }, (_, i) => limbAt(i / LIMB_MARKS - 1, tipX, tipY));
  for (const m of marks) cell(ctx, m.x, m.y, m.thick + 4, BOW.edge);
  for (const m of marks) cell(ctx, m.x, m.y, m.thick, BOW.stave);
  for (const m of marks) cell(ctx, m.x - m.thick / 4, m.y - m.thick / 4, m.thick / 2.5, BOW.lit);
  ctx.fillStyle = BOW.grip;
  ctx.fillRect(BOW_X - 7, -18, 14, 36);
}

/** Marks from the grip to one tip. Enough that they overlap. */
const LIMB_MARKS = 120;

/** A point along the bow, from the top tip at -1 to the bottom one at 1, thinner toward the tips. */
function limbAt(at: number, tipX: number, tipY: number): { x: number; y: number; thick: number } {
  const t = Math.abs(at), u = 1 - t;
  return {
    x: u * u * BOW_X + 2 * u * t * (BOW_X + BELLY) + t * t * tipX,
    y: Math.sign(at) * (2 * u * t * tipY * 0.62 + t * t * tipY),
    thick: 12 - 7 * t,
  };
}

function string(ctx: CanvasRenderingContext2D, tipX: number, tipY: number, nockX: number, colour: string): void {
  const steps = Math.ceil(Math.abs(tipY) / ART_PIXEL);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    cell(ctx, tipX + (nockX - tipX) * t, tipY * (1 - t), ART_PIXEL, colour);
  }
}

/** The arrow, nocked at `x` and pointing right. */
function paintArrow(ctx: CanvasRenderingContext2D, x: number): void {
  const at = snap(x);
  ctx.fillStyle = ARROW.edge;
  ctx.fillRect(at, -4, ARROW_LEN, 8);
  ctx.fillStyle = ARROW.shaft;
  ctx.fillRect(at, -2, ARROW_LEN, 4);
  // Two vanes, swept back: each row out from the shaft starts further back and is shorter.
  for (let row = 0; row < 7; row++) {
    const left = at + 12 - row * 2 * ART_PIXEL, long = 44 - row * 2 * ART_PIXEL;
    const out = 2 + row * ART_PIXEL;
    ctx.fillStyle = row % 3 === 2 ? ARROW.fletchDark : ARROW.fletch;
    ctx.fillRect(left, -out - ART_PIXEL, long, ART_PIXEL);
    ctx.fillStyle = row % 3 === 0 ? ARROW.fletch : ARROW.fletchDark;
    ctx.fillRect(left, out, long, ART_PIXEL);
  }
  for (let i = 0; i < 18; i++) {
    const tall = 18 - i;
    ctx.fillStyle = ARROW.head;
    ctx.fillRect(at + ARROW_LEN + i * ART_PIXEL, -tall, ART_PIXEL, tall);
    ctx.fillStyle = ARROW.headDark;
    ctx.fillRect(at + ARROW_LEN + i * ART_PIXEL, 0, ART_PIXEL, tall);
  }
}

function paintStreak(ctx: CanvasRenderingContext2D, x: number, flown: number): void {
  ctx.save();
  ctx.globalAlpha = 0.7 * (1 - flown);
  ctx.fillStyle = '#d8ffc8';
  ctx.fillRect(snap(x - 420), -2, 420, 4);
  ctx.restore();
}

/** Where each crow leaves the word from and which way, in canvas pixels, and its wing phase. */
const FLOCK = [
  { x: -230, y: -66, dx: -230, dy: -120, wing: 0 },
  { x: -90, y: -72, dx: -90, dy: -190, wing: 1.7 },
  { x: 60, y: -72, dx: 110, dy: -170, wing: 3.1 },
  { x: 190, y: -66, dx: 240, dy: -110, wing: 4.4 },
] as const;

function paintCrows(ctx: CanvasRenderingContext2D, into: number, alpha: number): void {
  for (const c of FLOCK) {
    // They sit a moment, then go.
    const away = clamp01((into - 0.1) / 0.9) ** 1.3;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(snap(c.x + c.dx * away), snap(c.y + c.dy * away));
    // The crow is drawn heading left; the ones leaving right are mirrored.
    ctx.scale(c.dx > 0 ? -ART_PIXEL : ART_PIXEL, ART_PIXEL);
    drawCrow(ctx, { x: 0, y: 0, wingPhase: c.wing + into * 22, life: ALIVE }, into, 0);
    ctx.restore();
  }
}

function paintWait(ctx: CanvasRenderingContext2D): void {
  ctx.font = 'bold 36px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#39FF14';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#39FF14';
  ctx.fillText('WAITING FOR EVERYONE TO LOAD', 0, 0);
}

/** One square mark on the art-pixel grid. */
function cell(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, colour: string): void {
  const s = Math.max(ART_PIXEL, snap(size));
  ctx.fillStyle = colour;
  ctx.fillRect(snap(x - s / 2), snap(y - s / 2), s, s);
}

const snap = (v: number): number => Math.round(v / ART_PIXEL) * ART_PIXEL;
const easeOut = (t: number): number => 1 - (1 - t) ** 3;
