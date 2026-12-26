/**
 * The knight's two skills in cells: Whirlwind's blade vortex, and Charge's
 * wind-up and dash.
 *
 * ## World coordinates, not the body's mirrored frame
 *
 * These take `x`/`y` in the frame everything else is drawn in, `player.x` and
 * `player.y + CONFIG.hudHeight`. **Call them outside the body's
 * `scale(facing, 1)`**: mirrored, a vortex reverses its spin when he turns, and
 * a wedge needs its angle bent through `mirrorAngle()` first.
 *
 * ## Reach is the sim's to state
 *
 * Nothing below states a radius or an arc. `damageEnemiesInRadius` and
 * `inKnightArc` decide what gets hit, and every distance here is a share of the
 * `radius` and `arc` the pose carries. The outer edge of each mark lands on it.
 */

import { arcPoints, blocks, linePoints, type Pt } from './cell-plot';
import type { KnightKind } from './character-grids';
import { clamp01 } from './stamps';

const TAU = Math.PI * 2;


/** Fractional part, for the sawtooth lives the dust motes run on. */
function frac1(v: number): number {
  return v - Math.floor(v);
}

/**
 * Golden-ratio stagger for the per-mote seeds.
 *
 * Motes seeded by `i / count` come out in a marching row; stepping by the
 * golden ratio and taking the fractional part spreads any count of them
 * evenly with no two ever landing on the same phase.
 */
const SEED_STEP = 0.6180339887;

// ── The commitment read ─────────────────────────────────────────────────────

/** One step of the yellow, orange, red ramp a held charge climbs. */
interface CommitBand { readonly colour: string; readonly deep: string }

const COMMIT_BANDS = [
  { colour: '#FFCC00', deep: '#A87400' },
  { colour: '#FF8800', deep: '#A84400' },
  { colour: '#FF3020', deep: '#9A1410' },
] as const satisfies readonly CommitBand[];

function commitBand(frac: number): CommitBand {
  return frac >= 0.85 ? COMMIT_BANDS[2] : frac > 0.5 ? COMMIT_BANDS[1] : COMMIT_BANDS[0];
}

/** What colour a charge held for `frac` of the maximum reads as: the wind-up, the dash and the bar agree on it. */
export function chargeCommitColour(frac: number): string {
  return commitBand(frac).colour;
}

// ── Whirlwind ───────────────────────────────────────────────────────────────

/**
 * One spinning frame of Whirlwind.
 *
 * Three separate clocks, because the effect has three separate rhythms and
 * deriving any of them from another would mean this file holding a copy of a
 * `CONFIG` number. Each is one expression at the call site:
 *
 * ```js
 * paintWhirlwind(ctx, {
 *   x: player.x, y: player.y + CONFIG.hudHeight,
 *   radius: CONFIG.knightWhirlwindRadius,
 *   age:  1 - knightWhirlwindTimer / CONFIG.knightWhirlwindDuration,
 *   tick: 1 - knightWhirlwindTick  / CONFIG.knightWhirlwindTickRate,
 *   t: loopT,
 *   kind: inv.knightFireSwordTimer > 0 ? 'fireSword' : 'normal',
 * });
 * ```
 */
export interface WhirlwindPose {
  /** Centre, in the frame the rest of the world is drawn in. */
  readonly x: number;
  /** As `x`. Remember `CONFIG.hudHeight`. */
  readonly y: number;
  /** The circle `damageEnemiesInRadius` is actually using, in pixels. */
  readonly radius: number;
  /** 0 at the cast, 1 as it ends. Drives nothing but the fade in and out. */
  readonly age: number;
  /**
   * 0 the instant damage lands, climbing to 1 just before the next tick.
   *
   * This is the whole point of the effect: the spin bites every
   * `knightWhirlwindTickRate` seconds, and until now nothing on screen said
   * when. Feed it the sim's own countdown and the pulse cannot drift from the
   * damage — including on the boss, whose whirlwind ticks to a different clock.
   */
  readonly tick: number;
  /** Wall clock in seconds (`loopT`). Spin and dust run on real time, so a
   * retuned duration changes how long he spins, not how fast. */
  readonly t: number;
  /** Which knight is spinning. The fire sword recolours the whole body, and a
   * steel-blue vortex on an orange knight reads as someone else's effect. */
  readonly kind: KnightKind;
}

/** The three tones of a blade trail: the edge that catches the light, the trail behind it, and its tail. */
interface BladePalette { readonly edge: string; readonly body: string; readonly glow: string }

/** Steel in his plate's own light over the crest blue, and the fire sword's orange. */
const BLADE: Readonly<Record<KnightKind, BladePalette>> = {
  normal: { edge: '#EAF1FF', body: '#C4CEE2', glow: '#3A5CC8' },
  fireSword: { edge: '#FFE0AC', body: '#FF7A1F', glow: '#FF5500' },
};

/** Where one trail rides and how much arc it drags. */
interface BladeTrail {
  /** Radius, as a fraction of the pose's own reach. */
  readonly rFrac: number;
  /** Which way its leading edge points at spin zero, radians. */
  readonly lead: number;
  /** How far behind that its tail reaches, radians. */
  readonly sweep: number;
}

/**
 * Three trails, a third of a turn apart so the vortex never shows a bare side.
 *
 * They ride *inside* the reach, not on it. The circle at `radius` is drawn
 * separately and left clean, because that circle is a promise — it is the one
 * `damageEnemiesInRadius` uses — and a 3.6px-wide trail centred on it would
 * put lit pixels a couple of pixels past a reach the sim does not have.
 *
 * Inner trails get a longer angular tail on purpose. Arc length is `r * theta`,
 * so equal angles make the inner ones look stubby; these three come out within
 * a few pixels of the same *length*, which is what the eye compares.
 */
const TRAILS: readonly BladeTrail[] = [
  { rFrac: 0.92, lead: 0, sweep: 1.75 },
  { rFrac: 0.68, lead: TAU / 3, sweep: 2.35 },
  { rFrac: 0.44, lead: (TAU * 2) / 3, sweep: 3.3 },
];

/**
 * How far a tail falls inward over its length, as a fraction of its radius.
 *
 * The first render of this drew each trail as a true arc, and three arcs at
 * three fixed radii is three concentric rings: it read as a dial, not as a
 * weapon. Letting each tail drop inward behind its leading edge makes them
 * spiral and cross, which is the difference between "circles" and "vortex".
 * The trails still start on their own radius, so the spacing that keeps the
 * outermost clear of the reach circle is unaffected.
 */
const TRAIL_SPIRAL = 0.22;

/** One stretch of a trail, as shares of its length from the leading edge back. */
interface TrailBand { readonly from: number; readonly to: number; readonly w: number; readonly tone: keyof BladePalette; readonly alpha: number }

/** Thick and bright at the blade, thin and blue at the tail. The first is the light it throws round itself. */
const TRAIL_BANDS: readonly TrailBand[] = [
  { from: 0, to: 0.7, w: 8, tone: 'glow', alpha: 0.3 },
  { from: 0.55, to: 1, w: 2, tone: 'glow', alpha: 0.75 },
  { from: 0.12, to: 0.6, w: 3, tone: 'body', alpha: 0.95 },
  { from: 0, to: 0.18, w: 5, tone: 'edge', alpha: 1 },
];

/** The points of a trail between two shares of its length, `spin` radians round. */
function trailPoints(trail: BladeTrail, radius: number, spin: number, from: number, to: number): Pt[] {
  const r = radius * trail.rFrac;
  const n = Math.max(1, Math.ceil((r * trail.sweep * (to - from)) / 1.5));
  return Array.from({ length: n + 1 }, (_, i) => {
    const f = from + ((to - from) * i) / n;
    const a = spin + trail.lead - trail.sweep * f, rr = r * (1 - TRAIL_SPIRAL * f);
    return { x: Math.cos(a) * rr, y: Math.sin(a) * rr };
  });
}

/** The three trails, `spin` radians round. */
function paintTrails(ctx: CanvasRenderingContext2D, p: WhirlwindPose, spin: number, alpha: number): void {
  for (const band of TRAIL_BANDS) {
    ctx.globalAlpha = clamp01(alpha * band.alpha);
    blocks(ctx, TRAILS.flatMap((trail) => trailPoints(trail, p.radius, spin, band.from, band.to)), band.w, BLADE[p.kind][band.tone]);
  }
}

/** Turns per second. Matches the `loopT * 9` rad/s the inline version span at,
 * which is a speed that had already been looked at. */
const SPIN_HZ = 1.45;

/** The second pass runs slower and dimmer, which gives the spin depth. */
const GHOST_RATE = 0.58;
const GHOST_ALPHA = 0.36;

/** How fast it arrives and how slowly it leaves, as fractions of `age`. The
 * tail matches the 0.4 s fade the inline version had; the head is new, and
 * short, because a skill should land rather than dissolve into place. */
const RAMP_IN = 0.045;
const RAMP_OUT = 0.13;

/** Base alpha of the reach circle, and how far a bite lifts it. */
const REACH_ALPHA = 0.28;
const REACH_BITE = 0.4;

/** How much of a tick period the bite ring is visible for. Under 1 so the ring
 * has always cleared before the next bite starts: two live at once and the
 * rhythm stops being countable, which is the only reason it is drawn. */
const TICK_VISIBLE = 0.72;

/** Where the bite ring leaves from, as a fraction of reach, and how bright. */
const TICK_R0 = 0.22;
const TICK_ALPHA = 0.95;

/** How hard a bite flashes the vortex itself. */
const BITE_LIFT = 0.22;

/** Dust flung off the spin. Eight is the point where a ninth stopped being
 * visible against the trails. */
const GRIT_COUNT = 8;
const GRIT_HZ = 1.9;
const GRIT_R0 = 0.3;
const GRIT_R1 = 1.04;
const GRIT_ALPHA = 0.95;

/** Motes lag the blades rather than orbiting with them: they have been let go
 * of, and grit that kept pace would read as attached to the weapon. */
const GRIT_DRAG = 0.42;

/** The mote. Stone off the floor, cool enough not to be mistaken for a spark. */
const GRIT_COLOUR = '#C8D0DE';

/** One mote, `life` from 0 to 1: it leaves big and thins out. */
function paintMote(ctx: CanvasRenderingContext2D, at: Pt, life: number, alpha: number): void {
  ctx.globalAlpha = clamp01(alpha * (1 - life));
  blocks(ctx, [at], life < 0.35 ? 4 : life < 0.7 ? 3 : 2, GRIT_COLOUR);
}

/** Fade in and out, off `age`. Zero outside the spin, and zero on NaN. */
function whirlEnvelope(age: number): number {
  if (!(age >= 0) || age >= 1) return 0;
  return Math.min(1, age / RAMP_IN, (1 - age) / RAMP_OUT);
}

/** The bite, as a spike: 1 the instant damage lands, near nothing by a third
 * of the way to the next one. Cubed rather than linear so it snaps. */
function biteFlash(tick: number): number {
  if (!(tick >= 0) || tick >= 1) return 0;
  const k = 1 - tick;
  return k * k * k;
}

/**
 * Paints one frame of the blade vortex, centred on `p.x`/`p.y`.
 *
 * Saves and restores the context. Call it *outside* the knight's
 * `scale(facing, 1)`: mirrored, the vortex reverses direction whenever he
 * turns around.
 */
export function paintWhirlwind(ctx: CanvasRenderingContext2D, p: WhirlwindPose): void {
  const alpha = whirlEnvelope(p.age);
  if (alpha <= 0) return;

  const pal = BLADE[p.kind];
  const bite = biteFlash(p.tick);

  ctx.save();
  ctx.translate(Math.round(p.x), Math.round(p.y));

  // The reach, the circle the sim tests against. It brightens on the bite.
  ctx.globalAlpha = clamp01(alpha * (REACH_ALPHA + REACH_BITE * bite));
  blocks(ctx, arcPoints(0, 0, p.radius - 1), 2, pal.body);

  const spin = p.t * SPIN_HZ * TAU;
  paintTrails(ctx, p, spin * GHOST_RATE, alpha * GHOST_ALPHA);
  paintTrails(ctx, p, spin, alpha * (1 - BITE_LIFT + BITE_LIFT * bite));

  // The bite. It leaves the middle on the tick and reaches the reach circle
  // before the next one, so the rhythm of the damage can be watched.
  if (p.tick >= 0 && p.tick < TICK_VISIBLE) {
    const k = p.tick / TICK_VISIBLE, fade = (1 - k) * (1 - k);
    ctx.globalAlpha = clamp01(alpha * fade * TICK_ALPHA);
    blocks(ctx, arcPoints(0, 0, (p.radius - 2) * (TICK_R0 + (1 - TICK_R0) * k)), fade > 0.4 ? 3 : 2, pal.edge);
  }

  // Dust, thrown outward and thinning as it goes.
  for (let i = 0; i < GRIT_COUNT; i++) {
    const seed = frac1(i * SEED_STEP), life = frac1(p.t * GRIT_HZ + seed);
    const a = spin * GRIT_DRAG + seed * TAU, rr = p.radius * (GRIT_R0 + (GRIT_R1 - GRIT_R0) * life);
    paintMote(ctx, { x: Math.cos(a) * rr, y: Math.sin(a) * rr }, life, alpha * GRIT_ALPHA);
  }

  ctx.restore();
}

// ── Charge wind-up ──────────────────────────────────────────────────────────

/**
 * Everything the wind-up telegraph needs: the wedge the dash will sweep, how
 * hard it is held, and the point the dash ends on. World coordinates, like the
 * dash: `angle` is the live aim and needs no `mirrorAngle`.
 */
export interface ChargeTelegraphPose {
  /** The knight, in the frame everything else is drawn in. */
  readonly x: number;
  readonly y: number;
  /** The heading the dash would take if released now, in radians. */
  readonly angle: number;
  /** Half the wedge's sweep, in radians. `Math.PI` draws a full circle. */
  readonly half: number;
  /** The wedge's reach, in world px: the reach the dash hits with. */
  readonly radius: number;
  /** How far through the longest hold, 0 to 1. Colour, weight and streaks. */
  readonly frac: number;
  /** Where the dash stops, in the same frame as `x`/`y`. */
  readonly endX: number;
  readonly endY: number;
  /** A free-running clock in seconds, for the pulse and the streaks. */
  readonly t: number;
}

/**
 * Paints the wind-up telegraph: the wedge the dash will sweep, and a dashed
 * line to the mark it will end on. Saves and restores the context. Call it
 * *outside* the knight's `scale(facing, 1)`, before the body, so it sits
 * behind him.
 *
 * Moved here out of `game.js` (`drawKnightChargeReach`,
 * `drawKnightChargeTravel`) so the multiplayer view can draw the same promise.
 * The reach is still the sim's: nothing below states a radius or an arc.
 */
export function paintChargeTelegraph(ctx: CanvasRenderingContext2D, p: ChargeTelegraphPose): void {
  ctx.save();
  ctx.translate(Math.round(p.x), Math.round(p.y));
  paintChargeReach(ctx, p);
  paintChargeTravel(ctx, p);
  ctx.restore();
}

/** The point `r` out along `a`. */
const polar = (r: number, a: number): Pt => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });

/** The outline of a wedge at its true reach: its two sides, out from `inner`, and its rim. */
function wedgeOutline(radius: number, angle: number, half: number, inner: number): Pt[] {
  const r = radius - 1;
  const side = (a: number): Pt[] => linePoints(polar(inner, a), polar(r, a));
  return [...side(angle - half), ...arcPoints(0, 0, r, angle - half, angle + half), ...side(angle + half)];
}

/** Keeps `on` points of every `on + off`: a run turned into dashes. */
const dashed = (at: readonly Pt[], on: number, off: number): Pt[] => at.filter((_, i) => i % (on + off) < on);

/**
 * The wedge: a dashed outline at its true reach, filled with streaks
 * converging on the blade. How hard the charge is held shows in colour, alpha,
 * weight and streak count, never in the radius: reach does not grow with the
 * hold, and a wedge that grew with it would promise a range the dash never has.
 */
function paintChargeReach(g: CanvasRenderingContext2D, p: ChargeTelegraphPose): void {
  const band = commitBand(p.frac), pulse = 0.7 + 0.3 * Math.sin(p.t * (p.frac >= 1 ? 18 : 4));
  // The sides start clear of his body.
  const edge = dashed(wedgeOutline(p.radius, p.angle, p.half, 16), 4, 3);
  g.globalAlpha = (0.25 + 0.35 * p.frac) * pulse;
  blocks(g, edge, 4, band.deep);
  g.globalAlpha = (0.4 + 0.5 * p.frac) * pulse;
  blocks(g, edge, 2, band.colour);
  // Streaks converging on the blade: more of them, and livelier, near full.
  const streaks = 3 + Math.round(4 * p.frac);
  for (let i = 0; i < streaks; i++) {
    const a = p.angle - p.half + ((i + 0.5) / streaks) * p.half * 2;
    const inner = p.radius * (0.4 + 0.3 * Math.sin(p.t * (8 + 10 * p.frac) + i * 1.7));
    blocks(g, linePoints(polar(inner, a), polar(p.radius - 1, a)), 2, band.colour);
  }
}

/**
 * Where the wedge is carried to: a dashed line along the heading to the point
 * the dash stops at, with a cross-cornered mark on it. The dash drags the
 * knight the length of this line whatever he does after letting go.
 */
function paintChargeTravel(g: CanvasRenderingContext2D, p: ChargeTelegraphPose): void {
  const colour = chargeCommitColour(p.frac), end = { x: p.endX - p.x, y: p.endY - p.y };
  g.globalAlpha = 0.4 + 0.4 * p.frac;
  blocks(g, dashed(linePoints({ x: 0, y: 0 }, end), 4, 5), 2, colour);
  blocks(g, [-1, 1].flatMap((sx) => [-1, 1].flatMap((sy) => [
    { x: end.x + sx * 6, y: end.y + sy * 4 }, { x: end.x + sx * 4, y: end.y + sy * 6 },
  ])), 2, colour);
}

// ── Charge dash ─────────────────────────────────────────────────────────────

/**
 * One frame of the dash Charge releases into.
 *
 * The windup telegraph is a separate drawing and stays where it is; this is
 * the payoff, and it deliberately reuses the telegraph's vocabulary — the same
 * wedge at the same reach, the same converging streaks, the same
 * yellow-orange-red hold colour — so that what was promised is recognisably
 * what arrives. The difference is that the telegraph is dashed and this is
 * solid: one is a prediction and the other is committed.
 *
 * ```js
 * paintChargeDash(ctx, {
 *   x: player.x, y: player.y + CONFIG.hudHeight,
 *   angle: knightDash.angle,            // world, committed at release
 *   radius: CONFIG.knightChargeRadius,
 *   arc: CONFIG.knightChargeArcRadians, // total sweep, not the half
 *   frac: knightDash.frac,
 *   progress: 1 - knightDash.timer / CONFIG.knightChargeDashDuration,
 *   tick: 1 - knightChargeTick / CONFIG.knightChargeTickRate,
 * });
 * ```
 */
export interface ChargeDashPose {
  /** The knight, in the frame the rest of the world is drawn in. */
  readonly x: number;
  /** As `x`. Remember `CONFIG.hudHeight`. */
  readonly y: number;
  /** World heading, straight from `knightDash.angle`. Not mirrored: this
   * painter runs outside the body's `scale(facing, 1)`. */
  readonly angle: number;
  /** Reach, in pixels. `inKnightArc` tests against this exact number. */
  readonly radius: number;
  /** *Total* sweep in radians, as `CONFIG.knightChargeArcRadians` states it —
   * the half is taken here, so a caller cannot halve it twice. */
  readonly arc: number;
  /** How committed it is: `knightDash.frac`, the hold at the moment of
   * release. Drives colour, weight and glow, and never reach — a wedge that
   * grew with the hold would promise a range the dash does not have. */
  readonly frac: number;
  /** 0 at the release, 1 as the dash ends. Drives only the fade out. */
  readonly progress: number;
  /**
   * 0 the instant the arc lands its hits, 1 just before the next tick.
   *
   * One blade crossing per damage tick. The inline version crossed three times
   * over the dash while the sim ticked seven and a half times, so the swings a
   * player watched had nothing to do with the swings that killed things.
   */
  readonly tick: number;
}

/** Streaks inside the wedge, the wind-up's own read. */
const WEDGE_STREAKS = 5;

/** How far behind him the smear reaches. Body-sized: it is the knight travelling, not the weapon reaching. */
const SMEAR_BACK = 62;

/** One streak of the smear: how far across the heading, how thick, how solid, and its share of the length. */
interface SmearStreak { readonly across: number; readonly w: number; readonly a: number; readonly len: number }

/** Uneven on purpose: five identical bars are a barcode. */
const SMEAR_STREAKS: readonly SmearStreak[] = [
  { across: -11, w: 2, a: 0.5, len: 0.62 },
  { across: -6, w: 3, a: 0.85, len: 0.94 },
  { across: -1, w: 4, a: 1, len: 0.82 },
  { across: 4, w: 3, a: 0.8, len: 1 },
  { across: 9, w: 2, a: 0.5, len: 0.7 },
];

/** The plate in motion, from his back to the end of the streak: colour, and the share of the length it runs to. */
const SMEAR_TONES = [
  { colour: '#C4CEE2', to: 0.28, a: 1 },
  { colour: '#6A7690', to: 0.6, a: 0.8 },
  { colour: '#3A4258', to: 1, a: 0.55 },
] as const;

/** The streaks he leaves behind him along `angle`. */
function paintSmear(ctx: CanvasRenderingContext2D, angle: number, alpha: number): void {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  for (const s of SMEAR_STREAKS) {
    const at = (back: number): Pt => ({ x: -ca * back - sa * s.across, y: -sa * back + ca * s.across });
    let from = 0;
    for (const tone of SMEAR_TONES) {
      ctx.globalAlpha = clamp01(alpha * s.a * tone.a);
      blocks(ctx, linePoints(at(from * s.len * SMEAR_BACK), at(tone.to * s.len * SMEAR_BACK)), s.w, tone.colour);
      from = tone.to;
    }
  }
}

/** No fade in — he is already at full speed when the key comes up — and a
 * short one out, so the wedge does not simply vanish off the last enemy. */
const DASH_RAMP_OUT = 0.18;

/** How solid the smear behind him gets. */
const SMEAR_ALPHA = 0.72;

/**
 * How much of the arc the slash smears over, as a fraction of the whole.
 *
 * The blade crosses the wedge once per 0.2 s damage tick, which is 5 Hz — far
 * too fast for an eye to resolve an instant. Drawing the instant is what the
 * inline version did, and a straight radial bar at that speed is a laser: the
 * first render of this came back with a lightsaber in it. What an eye actually
 * gets at 5 Hz is the smear, so the smear is what is drawn.
 */
const SLASH_SPAN = 0.6;

/** How deep the crescent bites in from the rim at its thickest, as a fraction
 * of reach. It tapers to nothing at the tail, which is what points it. */
const SLASH_DEPTH = 0.24;

/** The lit edge on the near side of the slash. Without it the crescent is a
 * flat band of whatever the commitment band is. */
const BLADE_CORE = '#FFF3C4';

/** Grit kicked off the boots. Fewer than the whirlwind's: this lasts 1.5 s and
 * has a smear behind it already. */
const DASH_GRIT_COUNT = 7;
const DASH_GRIT_HZ = 5.5;
const DASH_GRIT_NEAR = 5;
const DASH_GRIT_REACH = 34;
const DASH_GRIT_SPREAD = 9;
const DASH_GRIT_ALPHA = 0.85;

/**
 * How far below the origin the grit is thrown from.
 *
 * The sprite's origin is the ground between his feet and the body runs up from
 * there, so grit at 0 comes off his shins. `drawKnight` puts the ground shadow
 * at y 14; this sits just inside it, which is where boots meet floor.
 */
const DASH_GRIT_FOOT_Y = 10;

/** Fade off `progress`. Zero outside the dash, and zero on NaN. */
function dashEnvelope(progress: number): number {
  if (!(progress >= 0) || progress > 1) return 0;
  return Math.min(1, (1 - progress) / DASH_RAMP_OUT);
}

/**
 * Paints one frame of the dash: smear, grit, wedge, blade.
 *
 * Saves and restores the context. Call it *outside* the knight's
 * `scale(facing, 1)` — `p.angle` is a world angle and needs no `mirrorAngle`.
 */
export function paintChargeDash(ctx: CanvasRenderingContext2D, p: ChargeDashPose): void {
  const alpha = dashEnvelope(p.progress);
  if (alpha <= 0) return;

  const band = commitBand(p.frac);
  const half = p.arc / 2;

  ctx.save();
  ctx.translate(Math.round(p.x), Math.round(p.y));

  // Behind is under.
  paintSmear(ctx, p.angle, alpha * SMEAR_ALPHA);
  paintDashGrit(ctx, p, alpha);
  paintDashWedge(ctx, p, band, half, alpha * (0.5 + 0.35 * p.frac));
  paintDashBlade(ctx, p, band, half, alpha);

  ctx.restore();
}

/** The wedge the wind-up promised, now solid: its rim, its sides, and streaks running out to the rim. */
function paintDashWedge(ctx: CanvasRenderingContext2D, p: ChargeDashPose, band: CommitBand, half: number, alpha: number): void {
  const streaks = Array.from({ length: WEDGE_STREAKS }, (_, i) => {
    const a = p.angle - half + ((i + 0.5) / WEDGE_STREAKS) * half * 2;
    // Alternating where they start, so they read as a spray and not as a comb.
    return linePoints(polar(p.radius * (i % 2 === 0 ? 0.5 : 0.66), a), polar(p.radius * 0.95, a));
  }).flat();
  ctx.globalAlpha = clamp01(alpha * 0.45);
  blocks(ctx, streaks, 2, band.colour);
  blocks(ctx, wedgeOutline(p.radius, p.angle, half, p.radius * 0.24), 2, band.deep);
  ctx.globalAlpha = clamp01(alpha);
  blocks(ctx, arcPoints(0, 0, p.radius - 2, p.angle - half, p.angle + half), p.frac > 0.5 ? 4 : 3, band.colour);
}

/**
 * The slash: one crescent crossing the wedge per damage tick, thickest at the
 * blade and tapering back down the arc it has already crossed. Its tail is
 * held to the wedge's own edge, so no part of the swing appears outside the
 * shape `inKnightArc` tests.
 */
function paintDashBlade(ctx: CanvasRenderingContext2D, p: ChargeDashPose, band: CommitBand, half: number, alpha: number): void {
  const sweep = p.tick >= 0 && p.tick <= 1 ? p.tick : 0;
  // Where the steel is right now, and where this tick's crossing began.
  const lead = -half + sweep * half * 2, tail = Math.max(-half, lead - half * 2 * SLASH_SPAN);
  if (tail >= lead) return;

  const depth = p.radius * SLASH_DEPTH, crescent: Pt[] = [];
  for (let d = 1; d < depth; d += 2) {
    // The deeper a run is, the sooner it leaves the crescent's inner edge.
    const reach = 1 - (d / depth) ** (1 / 1.4);
    crescent.push(...arcPoints(0, 0, p.radius - d, p.angle + lead, p.angle + lead + (tail - lead) * reach));
  }
  ctx.globalAlpha = clamp01(alpha * (0.5 + 0.27 * p.frac));
  blocks(ctx, crescent, 2, band.colour);

  // The steel itself, at the one angle the blade is at.
  ctx.globalAlpha = clamp01(alpha * 0.9);
  blocks(ctx, linePoints(polar(p.radius - depth, p.angle + lead), polar(p.radius - 1, p.angle + lead)), 3, BLADE_CORE);
}

/** Dust off the boots, trailing behind the heading. The drop to boot height is down the screen, whichever way he runs. */
function paintDashGrit(ctx: CanvasRenderingContext2D, p: ChargeDashPose, alpha: number): void {
  const ca = Math.cos(p.angle), sa = Math.sin(p.angle);
  for (let i = 0; i < DASH_GRIT_COUNT; i++) {
    const seed = frac1(i * SEED_STEP), life = frac1(p.progress * DASH_GRIT_HZ + seed);
    const back = DASH_GRIT_NEAR + life * DASH_GRIT_REACH;
    const side = (seed * 2 - 1) * DASH_GRIT_SPREAD * (0.35 + life);
    paintMote(ctx, { x: -ca * back - sa * side, y: -sa * back + ca * side + DASH_GRIT_FOOT_Y }, life, alpha * DASH_GRIT_ALPHA);
  }
}
