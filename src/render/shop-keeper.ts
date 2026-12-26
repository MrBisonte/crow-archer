/**
 * The merchant, a crow lady, and what she does: she breathes, blinks, watches
 * the picked item, nods at a buy and shakes her head at an empty purse.
 *
 * Her body is one drawing. Her head is one drawing for each way the eyes can
 * be, moved over the body in whole cells. The drawings are in
 * `shop-keeper-art.ts`.
 */

import { spriteCanvas } from './pixel-sprite';
import {
  BODY_SIDE, FLAME_AT, FLAME_H, FLAME_W, HEAD_SIDE, bodyGrid, flameCanvas, headGrid, headKey, type Lids, type Look,
} from './shop-keeper-art';
import { PER_BOARD } from './shop-layout';
import { disc } from './shop-room';
import type { ShopMoment, StallView } from './shop-words';

// ── What the merchant does ───────────────────────────────────────────────────

/** The merchant in one frame. */
export interface KeeperPose {
  readonly lids: Lids;
  readonly look: Look;
  /** How far the head is from its place, in cells. */
  readonly dx: number;
  readonly dy: number;
}

const BREATH_SECS = 3, BLINK_EVERY = 4.1, BLINK_SECS = 0.14;
/** How long a nod or a shake of the head takes, and how far it goes in cells. */
const REACT_SECS = 0.4, REACT_CELLS = 3;

/** Where the merchant looks: at the hero when there is a question, at the player in a greeting, else at the picked item. */
function lookOf(view: StallView): Look {
  if (view.reset === 'armed') return { x: -1, y: 1 };
  if (view.moment?.kind === 'arrived') return { x: 0, y: 0 };
  return { x: view.cursor % PER_BOARD === PER_BOARD - 1 ? 0 : -1, y: view.cursor < PER_BOARD ? -1 : 1 };
}

/** The head's way through a nod or a shake, null when there is none now. */
function reaction(moment: ShopMoment, now: number): { readonly dx: number; readonly dy: number } | null {
  const done = (now - moment.at) / REACT_SECS;
  if (done < 0 || done >= 1) return null;
  if (moment.kind === 'bought' || moment.kind === 'reset') return { dx: 0, dy: Math.round(Math.sin(done * Math.PI) * REACT_CELLS) };
  if (moment.kind === 'refused') return { dx: Math.round(Math.sin(done * Math.PI * 4) * REACT_CELLS), dy: 0 };
  return null;
}

/** The merchant at `now` seconds. */
export function keeperPose(view: StallView, now: number): KeeperPose {
  const breath = Math.sin((now / BREATH_SECS) * Math.PI * 2) > 0 ? 1 : 0;
  const moved = view.moment ? reaction(view.moment, now) : null;
  return {
    lids: now % BLINK_EVERY < BLINK_SECS ? 'shut' : 'open',
    look: lookOf(view),
    dx: moved?.dx ?? 0,
    dy: (moved?.dy ?? 0) + breath,
  };
}

// ── Painting ─────────────────────────────────────────────────────────────────

/** How far the head's middle and the body's middle are over the counter, in cells. */
const HEAD_UP = 61, BODY_UP = 24;

/** Draws the merchant behind a counter whose top is at `y`, `x` the middle of her. */
export function paintKeeper(g: CanvasRenderingContext2D, x: number, y: number, pose: KeeperPose): void {
  const body = spriteCanvas('keeper|body', bodyGrid(), BODY_SIDE, BODY_SIDE);
  // Only what stands over the counter: the rest is behind it.
  const seen = BODY_SIDE / 2 + BODY_UP;
  g.drawImage(body, 0, 0, BODY_SIDE, seen, x - BODY_SIDE / 2, y - seen, BODY_SIDE, seen);
  const head = spriteCanvas(headKey(pose.lids, pose.look), headGrid(pose.lids, pose.look), HEAD_SIDE, HEAD_SIDE);
  g.drawImage(head, x - HEAD_SIDE / 2 + pose.dx, y - HEAD_UP - HEAD_SIDE / 2 + pose.dy);
}

/** Draws the cursed flame in her hand and the light it throws, over the dark of the room. */
export function paintFlame(g: CanvasRenderingContext2D, x: number, y: number, now: number): void {
  const fx = x + FLAME_AT.x, fy = y - BODY_UP + FLAME_AT.y;
  for (const [r, alpha] of [[24, 0.07], [17, 0.09], [11, 0.12]] as const) disc(g, fx, fy - 10, r, `rgba(76,230,149,${alpha})`);
  g.drawImage(flameCanvas(now), fx - FLAME_W / 2, fy - FLAME_H + 6);
}
