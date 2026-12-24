/**
 * A guard on foot, composed: the shared body in its pose, dressed and armed by
 * its kind's kit, outlined.
 *
 * ```
 * behind layer ─► far arm ─► far leg ─► near leg ─► torso, skirt ─► head ─► rank ─► front layer ─► outline
 * ```
 */

import { makePixelGrid, selectiveOutline, type PixelGrid } from '../pixel-grid';
import type { Pose } from '../pose';
import type { Look } from '../heroes/looks';
import { FOOT_SPRITE, GROUND, HIP_Y, bodyOf, isLying, upperOf, type Body } from './figure';
import { FOOT_KITS, paintChestCross, sleeveOf, type FootKind, type Kit, type Scene } from './kits';
import { layDown, limb, stamp, type Cell, type Palette } from './paint';
import {
  EYE_SHUT, EYE_WINCE, FAR_SHOULDER, HEAD_AT, NEAR_SHOULDER, TORSO_AT,
  farHose, nearHose, paintBoot, paintHand, paintLeg, paintRankStrap, paintRankStuds, paintSkirt,
} from './parts';

/** The ink every guard's outline darkens toward. */
export const GUARD_INK = '#0C0A10';

/** Where the rank strap's top sits on the torso, standing. */
const RANK_AT: Cell = { x: TORSO_AT.x + 1, y: TORSO_AT.y + 1 };

const add = (a: Cell, x: number, y: number): Cell => ({ x: a.x + x, y: a.y + y });

/** The body above the legs: skirt, torso, head and rank. Used standing and, turned, lying. */
function paintUpper(g: PixelGrid, kit: Kit, look: Look, pal: Palette, body: Body, u: Cell): void {
  paintSkirt(g, pal, { x: TORSO_AT.x + u.x, y: HIP_Y + body.drop }, HIP_Y + body.drop + kit.hem[look], body.sway, kit.stripe[look]);
  stamp(g, kit.torso[look], TORSO_AT.x + u.x, TORSO_AT.y + u.y, pal);
  const head = kit.head[look];
  const hx = HEAD_AT.x + u.x - body.headBack, hy = HEAD_AT.y + u.y;
  stamp(g, head.rows, hx, hy, pal);
  if (body.eye !== 'open') stamp(g, body.eye === 'shut' ? EYE_SHUT : EYE_WINCE, hx + head.eye.x - 1, hy + head.eye.y, pal);
  if (kit.chest === 'cross') paintChestCross(g, u, look);
  paintRankStrap(g, pal, add(RANK_AT, u.x, u.y));
}

function paintStanding(g: PixelGrid, kind: FootKind, look: Look, pal: Palette, pose: Pose, body: Body, rank: number): void {
  const kit = FOOT_KITS[kind];
  const u = upperOf(body);
  const s: Scene = { g, pal, look, pose, body, far: add(FAR_SHOULDER, u.x, u.y), near: add(NEAR_SHOULDER, u.x, u.y) };
  kit.paint(s, 'behind');
  const far = kit.farArm(s);
  limb(g, s.far, far.elbow, far.hand, 3, sleeveOf(pal, look, 'far', kind === 'priest' ? 'robe' : 'kit'));
  paintHand(g, far.hand, pal);
  paintLeg(g, body.back, farHose(pal), pal, 3);
  paintLeg(g, body.front, nearHose(pal), pal, 3);
  paintUpper(g, kit, look, pal, body, u);
  kit.paint(s, 'front');
  paintRankStuds(g, pal, rank, add(RANK_AT, u.x, u.y));
}

/** The standing body the lying frames turn onto its back. */
const REST: Body = {
  drop: 0, lean: 0, breath: 0, eye: 'shut', headBack: 0, sway: 0, armSwing: 0,
  back: { hip: { x: 14, y: HIP_Y }, ankle: { x: 12, y: GROUND - 2 }, knee: 0 },
  front: { hip: { x: 18, y: HIP_Y }, ankle: { x: 20, y: GROUND - 2 }, knee: 0 },
};

/**
 * On its back, head to the left: the upper body built standing in a scratch
 * grid and turned a quarter, the legs drawn bent so the whole of it fits the
 * 32 columns. Falling lies a row off the ground with the weapon in the air;
 * still lies on it with the weapon beside.
 */
function paintLying(g: PixelGrid, kind: FootKind, look: Look, pal: Palette, settled: 'falling' | 'still', rank: number): void {
  const kit = FOOT_KITS[kind];
  const floor = GROUND - (settled === 'falling' ? 1 : 0);
  kit.dropped(g, pal, look, floor, settled === 'falling' ? 'falling' : 'still');
  // Far leg straight along the ground, near leg bent at the knee.
  limb(g, { x: 20, y: floor - 2 }, { x: 25, y: floor - 2 }, { x: 27, y: floor - 2 }, 3, farHose(pal));
  paintBoot(g, 27, floor, 2, pal);
  const knee = settled === 'still' ? { x: 24, y: floor - 6 } : { x: 25, y: floor - 8 };
  limb(g, { x: 20, y: floor - 3 }, knee, { x: 26, y: floor - 3 }, 3, nearHose(pal));
  paintBoot(g, 26, floor - 1, 2, pal);
  const up = makePixelGrid(FOOT_SPRITE.w, FOOT_SPRITE.h);
  paintUpper(up, kit, look, pal, REST, { x: 0, y: 0 });
  paintRankStuds(up, pal, rank, RANK_AT);
  layDown(up, g, { x: 16, y: HIP_Y + 2 }, { x: 22, y: floor - 6 });
  // The near arm thrown up as the body lands; once still it lies at the side, hidden.
  if (settled === 'falling') {
    const sh = { x: 13, y: floor - 7 };
    const hand = { x: 18, y: floor - 12 };
    limb(g, sh, { x: 15, y: floor - 11 }, hand, 3, sleeveOf(pal, look, 'near', kind === 'priest' ? 'robe' : 'kit'));
    paintHand(g, hand, pal);
  }
}

/** One guard on foot, in one pose and look, at one rank, outlined. Not memoized: `../guard-grids.ts` is. */
export function buildFootGuard(kind: FootKind, pose: Pose, look: Look, pal: Palette, rank: number): PixelGrid {
  const g = makePixelGrid(FOOT_SPRITE.w, FOOT_SPRITE.h);
  const body = bodyOf(pose, FOOT_KITS[kind].stance);
  if (isLying(body)) paintLying(g, kind, look, pal, body.settled, rank);
  else paintStanding(g, kind, look, pal, pose, body, rank);
  return selectiveOutline(g, GUARD_INK);
}
