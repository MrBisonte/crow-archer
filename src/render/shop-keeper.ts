/**
 * The merchant: a crow in a violet hood, who breathes, blinks, watches the
 * picked item, nods at a buy and shakes the head at an empty purse.
 *
 * The body is one drawing. The head is one drawing for each way the eyes can
 * be, moved over the body in whole cells.
 */

import { GOLD, bar, tonesOf, type Form, type Tones } from './lit-form';
import { memoBy } from './paint-kit';
import type { PixelGrid } from './pixel-grid';
import { spriteCanvas } from './pixel-sprite';
import { ball, drawnForm, frontOf, placed } from './shop-items';
import { PER_BOARD } from './shop-layout';
import type { ShopMoment, StallView } from './shop-words';

/** The cloth of the cloak. Its light tones stay violet, so the lit side is cloth and not a pale patch. */
const CLOAK: Tones = ['#150E28', '#22163E', '#36225A', '#4E3178', '#6C4A9A', '#9A7CC4'];
const LINING = tonesOf('#2C1A48'), FACE = tonesOf('#2A2438'), BEAK = tonesOf('#D8A640');

// ── What the merchant does ───────────────────────────────────────────────────

/** Where the eyes look, a step each way: left and up are negative. */
export interface Look { readonly x: -1 | 0 | 1; readonly y: -1 | 0 | 1 }

/** The merchant in one frame. */
export interface KeeperPose {
  readonly lids: 'open' | 'shut';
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

// ── The drawing ──────────────────────────────────────────────────────────────

const HEAD_SIDE = 64, BODY_SIDE = 96;

/** Half the width of the hood at `v`, from its point to where it meets the shoulders. */
const hoodHalf = (v: number): number => (v < -22 || v > 21 ? 0 : v < 0 ? 19.5 * Math.sqrt(1 - (v / 22) ** 2) : 19.5 - v * 0.2);

const hood: Form = (u, v) => {
  const half = hoodHalf(v);
  if (half === 0 || Math.abs(u) >= half) return null;
  const round = Math.sqrt(1 - (u / half) ** 2);
  // The hem round the face stands proud of the cloth behind it.
  const hem = Math.hypot(u / 15.5, (v - 2) / 16) < 1 ? 1.8 : 0;
  return { height: round * 8 + hem + Math.sin(v * 0.42 + Math.abs(u) * 0.2) * 0.35, tones: CLOAK };
};

const shade: Form = (u, v) => {
  const d = Math.hypot(u / 13, (v - 2) / 13.5);
  return d < 1 ? { height: 6 - d * 1.6, tones: d > 0.86 ? LINING : FACE } : null;
};

/** The beak, bent down to its point, a line where it opens. */
const beak: Form = (u, v) => {
  const y = v - 3, mid = -y * 0.16, half = (15 - y) * 0.34;
  if (y < -3 || y > 15 || Math.abs(u - mid) >= half) return null;
  const mouth = Math.abs(y - 5 + Math.abs(u - mid) * 0.5) < 1;
  return { height: 13 - Math.abs(u - mid) * 1.2 - y * 0.2, tones: BEAK, ...(mouth ? { fixed: 1 } : { polish: 'gloss' as const }) };
};

/** One eye at `x`: a gold disc and a dark pupil that looks somewhere, or a shut lid. */
const eye = (x: number, { lids, look }: Pick<KeeperPose, 'lids' | 'look'>): Form => (u, v) => {
  const du = u - x, dv = v + 1.5;
  if (lids === 'shut') return Math.abs(du) < 3.4 && Math.abs(dv - 1) < 1.1 ? { height: 16, tones: GOLD, fixed: 1 } : null;
  if (Math.hypot(du, dv) >= 3.7) return null;
  const pupil = Math.abs(du - look.x * 1.5) < 1.3 && Math.abs(dv - look.y * 1.2) < 1.3;
  return { height: 16, tones: pupil ? FACE : GOLD, fixed: pupil ? 0 : 4 };
};

const headKey = (lids: KeeperPose['lids'], look: Look): string => `keeper|${lids}|${lids === 'shut' ? '' : `${look.x},${look.y}`}`;

/** The hooded head with its eyes one way. */
export const headGrid = memoBy(headKey, (lids: KeeperPose['lids'], look: Look): PixelGrid =>
  drawnForm(frontOf(eye(-7, { lids, look }), eye(6.5, { lids, look }), beak, shade, hood), HEAD_SIDE));

/** The shoulders, from under the hood to the counter. */
const cloak: Form = (u, v) => {
  if (v < -30 || v > 47) return null;
  const half = 15 + 21 * Math.min(1, Math.max(0, (v + 30) / 34)) ** 0.7 + Math.max(0, v) * 0.06;
  if (Math.abs(u) >= half) return null;
  // Folds fall from the clasp and open toward the hem.
  const fold = Math.sin((u / half) * 11 + 0.6) * Math.min(1.5, (v + 30) * 0.045);
  const seam = Math.abs(u) < 1.4 ? -1.6 : 0;
  return { height: Math.sqrt(1 - (u / half) ** 2) * 10 + fold + seam, tones: CLOAK };
};

/** A gold chain across the chest, and the clasp in the middle of it. */
const clasp: Form = frontOf(
  placed(ball(4, GOLD, { polish: 'gloss' }), 0, -14),
  (u, v) => {
    const sag = v + 20 - 5 * (1 - (u / 15) ** 2);
    return Math.abs(u) < 15 && Math.abs(sag) < 1.5 ? { height: 13 + bar(sag, 1.5), tones: GOLD, polish: 'gloss' } : null;
  },
);

/** The body under the head. */
export const bodyGrid = memoBy(() => 'keeper|body', (): PixelGrid => drawnForm(frontOf(clasp, cloak), BODY_SIDE));

/** Draws the merchant behind a counter whose top is at `y`, `x` the middle of them. */
export function paintKeeper(g: CanvasRenderingContext2D, x: number, y: number, pose: KeeperPose): void {
  const body = spriteCanvas('keeper|body', bodyGrid(), BODY_SIDE, BODY_SIDE);
  // Only what stands over the counter: the rest is behind it.
  g.drawImage(body, 0, 0, BODY_SIDE, 76, x - BODY_SIDE / 2, y - 76, BODY_SIDE, 76);
  const head = spriteCanvas(headKey(pose.lids, pose.look), headGrid(pose.lids, pose.look), HEAD_SIDE, HEAD_SIDE);
  g.drawImage(head, x - HEAD_SIDE / 2 + pose.dx, y - 71 - HEAD_SIDE / 2 + pose.dy);
}
