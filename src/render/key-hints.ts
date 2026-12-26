/**
 * The keys a new player has yet to press, drawn at the hero: the four ways to
 * walk on the four sides of him, then a mouse with its two buttons, then the
 * key of his third ability. A key is lit until it is used, then dark and
 * pressed in.
 */

import type { FirstRunHints, Lesson } from '../sim/first-run-hints';
import type { SoloKeys } from '../ui/hero-hooks';

/** The part of the canvas the arena shows in, under the bar at the top. */
export interface HintView { readonly w: number; readonly top: number; readonly bottom: number }
interface Spot { readonly x: number; readonly y: number }

const LIT = '#39FF14';
const EDGE = '#1a7a08';
const DARK = '#061006';
const SHELL = '#28b30e';
/** What is left of a key once it is used. */
const USED_ALPHA = 0.45;
const FONT = 'bold 24px "Courier New", monospace';

// Multiples of 3: a 1080p screen shows three of these pixels on two of its own.
const CUT = 3;
const CAP = 45;
const LIP = 6;
/** The middle of the body, over the point the hero stands on. */
const BODY_Y = -12;
/** From the middle of the hero to the middle of a walking key. */
const REACH = 57;
const MOUSE_W = 60;
const MOUSE_H = 75;
const GAP = 9;
/** Over his head, and under his feet where there is no room for that. */
const HEAD = -48;
const FEET = 24;

/** The four walking keys: the letter, and the side of the hero it walks to. */
const WALK = [
  { lesson: 'up', letter: 'W', dx: 0, dy: -1 },
  { lesson: 'left', letter: 'A', dx: -1, dy: 0 },
  { lesson: 'down', letter: 'S', dx: 0, dy: 1 },
  { lesson: 'right', letter: 'D', dx: 1, dy: 0 },
] as const satisfies ReadonlyArray<{ lesson: Lesson; letter: string; dx: number; dy: number }>;

/** Paints the step on screen for a hero who stands at `hero`. Nothing once every key is taught. */
export function paintKeyHints(
  ctx: CanvasRenderingContext2D, hints: FirstRunHints, keys: SoloKeys, hero: Spot, view: HintView,
): void {
  const step = hints.step();
  if (step === null) return;
  ctx.save();
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  switch (step) {
    case 'walk': paintWalk(ctx, hints, hero, view); break;
    case 'mouse': {
      const attack = hints.used('attack');
      const special = hints.used('special');
      paintNamed(ctx, hero, view, { w: MOUSE_W, h: MOUSE_H, paint: (at) => paintMouse(ctx, at, attack, special) },
        { text: 'ATTACK', used: attack }, { text: keys.special, used: special });
      break;
    }
    case 'third': {
      const { how, key, name } = keys.third;
      const used = hints.used('third');
      const w = Math.max(CAP, ctx.measureText(key).width + 24);
      paintNamed(ctx, hero, view, { w, h: CAP + LIP, paint: (at) => paintCap(ctx, key, at, w, used) },
        how === 'HOLD' ? { text: how, used } : null, { text: name, used });
      break;
    }
  }
  ctx.restore();
}

/** One key on each side of the hero, each kept whole at the edge of the arena. */
function paintWalk(ctx: CanvasRenderingContext2D, hints: FirstRunHints, hero: Spot, view: HintView): void {
  const half = CAP / 2;
  for (const { lesson, letter, dx, dy } of WALK) {
    const at = {
      x: clamp(Math.round(hero.x) + dx * REACH, half, view.w - half),
      y: clamp(Math.round(hero.y) + BODY_Y + dy * REACH, view.top + half, view.bottom - half - LIP),
    };
    paintCap(ctx, letter, at, CAP, hints.used(lesson), { dx, dy });
  }
}

interface Picture { readonly w: number; readonly h: number; readonly paint: (at: Spot) => void }
interface Name { readonly text: string; readonly used: boolean }

/** A picture over the hero with a name on each side, shifted as one to stay whole. */
function paintNamed(
  ctx: CanvasRenderingContext2D, hero: Spot, view: HintView, picture: Picture, left: Name | null, right: Name,
): void {
  const widthOf = (name: Name | null): number => (name ? ctx.measureText(name.text).width + 18 + GAP : 0);
  const half = picture.w / 2;
  const x = clamp(Math.round(hero.x), half + widthOf(left), view.w - half - widthOf(right));
  const over = Math.round(hero.y) + HEAD - picture.h / 2;
  const y = over - picture.h / 2 >= view.top ? over : Math.round(hero.y) + FEET + picture.h / 2;
  if (left) paintName(ctx, left, x - half - widthOf(left), y);
  picture.paint({ x, y });
  paintName(ctx, right, x + half + GAP, y);
}

function paintName(ctx: CanvasRenderingContext2D, { text, used }: Name, x: number, y: number): void {
  const w = ctx.measureText(text).width + 18;
  ctx.globalAlpha = used ? USED_ALPHA : 1;
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(x, y - 18, w, 36);
  ctx.fillStyle = LIT;
  ctx.fillText(text, x + w / 2, y);
}

/** A key cap `w` wide, with the way it walks drawn under its letter when it has one. */
function paintCap(
  ctx: CanvasRenderingContext2D, text: string, { x, y }: Spot, w: number, used: boolean,
  way?: { readonly dx: number; readonly dy: number },
): void {
  ctx.globalAlpha = used ? USED_ALPHA : 1;
  const left = x - w / 2;
  const top = y - CAP / 2 + (used ? LIP : 0);
  if (!used) {
    ctx.fillStyle = EDGE;
    plate(ctx, left, top + LIP, w, CAP);
  }
  ctx.fillStyle = used ? DARK : LIT;
  plate(ctx, left, top, w, CAP);
  ctx.fillStyle = used ? LIT : DARK;
  const middle = top + CAP / 2;
  if (!way) { ctx.fillText(text, x, middle); return; }
  ctx.fillText(text, x, middle - 9);
  paintArrow(ctx, x, middle + 11, way.dx, way.dy);
}

/** A stepped triangle, point first, three rows of 3 px. */
function paintArrow(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number): void {
  for (let row = 0; row < 3; row++) {
    const wide = 3 + row * 6;
    const back = 4.5 - row * 3;
    if (dy !== 0) ctx.fillRect(x - wide / 2, y + dy * (back - 1.5) - 1.5, wide, 3);
    else ctx.fillRect(x + dx * (back - 1.5) - 1.5, y - wide / 2, 3, wide);
  }
}

/** A mouse from above, each button lit until it is used. */
function paintMouse(ctx: CanvasRenderingContext2D, { x, y }: Spot, attack: boolean, special: boolean): void {
  const left = x - MOUSE_W / 2;
  const top = y - MOUSE_H / 2;
  ctx.globalAlpha = 1;
  ctx.fillStyle = SHELL;
  shell(ctx, left, top, MOUSE_W, MOUSE_H);
  ctx.fillStyle = DARK;
  shell(ctx, left + 3, top + 3, MOUSE_W - 6, MOUSE_H - 6);
  // The wheel, and the seam under the buttons, so a dark button still reads as one.
  ctx.fillStyle = EDGE;
  ctx.fillRect(x - 3, top + 9, 6, 18);
  ctx.fillRect(left + 3, top + 36, MOUSE_W - 6, 3);
  ctx.fillStyle = LIT;
  if (!attack) ctx.fillRect(left + 6, top + 6, 18, 27);
  if (!special) ctx.fillRect(x + 6, top + 6, 18, 27);
}

/** A filled box with its corners cut. */
function plate(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillRect(x + CUT, y, w - CUT * 2, h);
  ctx.fillRect(x, y + CUT, CUT, h - CUT * 2);
  ctx.fillRect(x + w - CUT, y + CUT, CUT, h - CUT * 2);
}

/** A filled box with its corners rounded in two steps. */
function shell(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillRect(x + CUT * 3, y, w - CUT * 6, h);
  ctx.fillRect(x + CUT, y + CUT, w - CUT * 2, h - CUT * 2);
  ctx.fillRect(x, y + CUT * 3, w, h - CUT * 6);
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
