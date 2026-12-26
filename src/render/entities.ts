/**
 * Arena entity art: shots, pickups and crows.
 *
 * Ported from the single-player renderer so both modes read as one game. Every
 * function here is a pure draw: it takes a position, a clock, and nothing else.
 * Nothing is remembered between frames, because the multiplayer client paints
 * interpolated snapshots — the entity drawn last frame may be gone this frame,
 * and any per-entity render state kept here would outlive its entity.
 */

import { TEAM_COLOURS } from './palette';
import { glowDotStamp } from './stamps';
import { Motion, UNHURT, type Life } from './pose';
import { CROW_ART, CRUISE, birdCanvas, crowFallAlpha, crowFallPose, crowPose } from './foes/crows';
import { TRUE_COLOURS } from './posed-canvas';
import { TICK_HZ } from '../sim/tick';
import { DYNAMITE_BLAST_RADIUS, DYNAMITE_FUSE_TICKS, SATCHEL_ARM_FUSE_TICKS, type ShotFlavour } from '../sim/weapons';
import { paintBomb } from './bomb-art';
import { paintFlight } from './flight-art';
import { paintPickup, type PickupKind } from './pickup-art';
import { paintShockRound } from './shock-round';

const TAU = Math.PI * 2;

/**
 * Which projectile this is. Drives the art, not the physics. The union's one
 * home is `src/sim/weapons.ts`: a copy here once let the sim gain `'shock'`
 * while this table stayed exhaustive over the copy
 * (`a-second-copy-of-a-union-hides-a-missing-painter`).
 */
export type { ShotFlavour };

export interface ShotVisual {
  x: number;
  y: number;
  /** Direction of travel in radians. */
  angle: number;
  flavour: ShotFlavour;
  /** 0 or 1. The firing side, so an incoming shot is readable. */
  team: 0 | 1;
  /**
   * 0..1, counting up to something about to go off. A burning fuse for
   * dynamite; an armed satchel's countdown to its own detonation, exactly
   * zero while it is still unarmed. Ignored by other flavours.
   */
  fuse: number;
}

export type { PickupKind };

export interface PickupVisual {
  x: number;
  y: number;
  kind: PickupKind;
}

export interface CrowVisual {
  x: number;
  y: number;
  /** Drives the wing flap. */
  wingPhase: number;
  /** Flying, or shot and falling for this many seconds. */
  life: Life;
}

/**
 * Firing-side colours, the same two the arena already paints bodies with, so a
 * shot in the air belongs to a player you can see rather than to a palette.
 */
/** One home for the two side colours, shared with the character art and the HUD. */
const TEAM_TINT: Readonly<Record<0 | 1, string>> = { 0: TEAM_COLOURS[0], 1: TEAM_COLOURS[1] };

/**
 * How long each countdown runs, in seconds. A ShotVisual carries only a
 * normalised fuse, so the length comes from the sim's own figure. A copy kept
 * here counted the satchel down from 5 against a 3 s fuse.
 */
const DYNAMITE_FUSE_SECONDS = DYNAMITE_FUSE_TICKS / TICK_HZ;
const SATCHEL_FUSE_SECONDS = SATCHEL_ARM_FUSE_TICKS / TICK_HZ;

/**
 * A stable phase offset made from world position. Without one, every pickup on
 * screen pulses on the same frame, which reads as chrome rather than as objects
 * sitting in the world. Position is the only per-entity value a snapshot gives
 * us, so it is what the offset is made from.
 */
function phaseAt(x: number, y: number): number {
  return (x * 0.11 + y * 0.07) % TAU;
}

/** Draws at the shot's origin, with the context already translated there. */
type ShotPainter = (ctx: CanvasRenderingContext2D, v: ShotVisual, loopT: number) => void;

/** A new flavour is a new painter here, never another arm inside a draw loop. */
const SHOT_PAINTERS: Readonly<Record<ShotFlavour, ShotPainter>> = {
  arrow: paintArrow,
  bolt: paintBolt,
  dynamite: paintDynamite,
  satchel: paintSatchel,
  shock: paintShockRound,
};

/**
 * Draws one projectile. `hudHeight` is added to y because the arena starts
 * below the HUD, and snapshots carry arena coordinates.
 *
 * The painters set shadow, alpha, line dash, font and transform freely: all of
 * it is canvas drawing state, so the single restore here puts every one of them
 * back and the caller can draw next without clearing anything.
 */
export function drawShot(
  ctx: CanvasRenderingContext2D,
  v: ShotVisual,
  loopT: number,
  hudHeight: number,
): void {
  ctx.save();
  // Whole pixels: between two of them every cell of the art smears.
  ctx.translate(Math.round(v.x), Math.round(v.y) + hudHeight);
  SHOT_PAINTERS[v.flavour](ctx, v, loopT);
  ctx.restore();
}

/** How far above a bomb's middle its flame is hung, so the fire stands on it and not under it. */
const FLAME_LIFT = 12;

/**
 * The fire on a burning shot. Drawn before the shot, so the shot itself stays
 * the readable part and the fire is what makes it unmistakable at a glance. It
 * streams back from what flies, and stands up on what is thrown to lie on the
 * ground, whose heading says nothing once it rests.
 */
export function drawShotFlame(ctx: CanvasRenderingContext2D, v: ShotVisual, loopT: number, hudHeight: number): void {
  const lies = v.flavour === 'dynamite' || v.flavour === 'satchel';
  paintFlight(ctx, v.x, v.y + hudHeight - (lies ? FLAME_LIFT : 0), { flight: 'flame', angle: lies ? Math.PI / 2 : v.angle }, loopT);
}

/** The arrow. Its head is steel for everyone; the feathers are the firing side's colour, so an incoming one can be read. */
function paintArrow(ctx: CanvasRenderingContext2D, v: ShotVisual, loopT: number): void {
  paintFlight(ctx, 0, 0, { flight: 'teamArrow', tint: TEAM_TINT[v.team], angle: v.angle }, loopT);
}

/** The wizard's bolt, all of it in the firing side's colour. */
function paintBolt(ctx: CanvasRenderingContext2D, v: ShotVisual, loopT: number): void {
  paintFlight(ctx, 0, 0, { flight: 'orb', tint: TEAM_TINT[v.team], angle: v.angle }, loopT);
}

/**
 * The stick of TNT. It stays red for both teams: the blast hurts whoever is
 * standing in it, so tinting it as one side's would be a lie about the danger.
 *
 * `angle` is ignored — a thrown stick tumbles, so the spin comes from the clock
 * and a position phase instead of from a stored angle nobody would send.
 */
function paintDynamite(ctx: CanvasRenderingContext2D, v: ShotVisual, loopT: number): void {
  const phase = phaseAt(v.x, v.y);
  ctx.translate(0, Math.round(1.5 * Math.sin(loopT * 4 + phase)));
  paintBlastRing(ctx);
  paintBomb(ctx, 0, 0, { body: 'dynamite', angle: loopT * 1.2 + phase, fuseLeft: 1 - v.fuse }, loopT);
  paintFuseCountdown(ctx, v.fuse, DYNAMITE_FUSE_SECONDS);
}

/** Faint and dashed: the ring has to be judgeable without hiding the fight. */
function paintBlastRing(ctx: CanvasRenderingContext2D): void {
  ctx.globalAlpha = 0.15; ctx.strokeStyle = '#ff6600'; ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.arc(0, 0, DYNAMITE_BLAST_RADIUS, 0, TAU); ctx.stroke();
  ctx.setLineDash([]); ctx.globalAlpha = 1;
}

interface CountdownLook {
  colour: string;
  blur: number;
}

/**
 * How alarmed the number looks. White while the stick is merely lying there,
 * amber as it closes in, bright red for the last half second — red is the loud
 * end of the ramp, so it belongs on the frame where you need to already be
 * running. (The legacy tiers ran the other way and ended on white.)
 */
function countdownLook(secondsLeft: number): CountdownLook {
  if (secondsLeft <= 0.5) return { colour: '#FF1F1F', blur: 16 };
  if (secondsLeft <= 1.0) return { colour: '#FFB400', blur: 6 };
  return { colour: '#FFFFFF', blur: 4 };
}

/**
 * Whole seconds, floored at 1: a visible "0" would claim it already went off.
 * `totalSeconds` is the full fuse this particular countdown counts down from,
 * since dynamite's and the satchel's differ.
 */
function paintFuseCountdown(ctx: CanvasRenderingContext2D, fuse: number, totalSeconds: number): void {
  const left = Math.max(0, 1 - fuse) * totalSeconds;
  const look = countdownLook(left);
  ctx.shadowColor = look.colour; ctx.shadowBlur = look.blur;
  ctx.fillStyle = look.colour; ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.fillText(String(Math.max(1, Math.ceil(left))), 0, -12);
  ctx.shadowBlur = 0;
}

/**
 * The satchel charge: an inert bag until armed, then the same kind of
 * countdown as dynamite, because from that moment it is the same kind of
 * threat.
 *
 * Unarmed (`fuse === 0`) it is deliberately dull: no blast ring, no
 * countdown, nothing to suggest it is about to do anything, because it is
 * not, yet. Armed, the bag stands up open with its cord burning, so "live" is
 * readable from the bag alone before anyone is close enough to read the
 * number over it.
 */
function paintSatchel(ctx: CanvasRenderingContext2D, v: ShotVisual, loopT: number): void {
  const phase = phaseAt(v.x, v.y);
  const armed = v.fuse > 0;
  ctx.translate(0, Math.round(0.8 * Math.sin(loopT * 2.5 + phase)));
  if (armed) paintBlastRing(ctx);
  paintBomb(ctx, 0, 0, armed
    ? { body: 'satchel-armed', angle: 0, fuseLeft: 1 - v.fuse }
    : { body: 'satchel-inert', angle: 0, fuseLeft: null }, loopT);
  if (armed) paintFuseCountdown(ctx, v.fuse, SATCHEL_FUSE_SECONDS);
}

/**
 * Draws one pickup. Same HUD offset as `drawShot`. A match's fire burns the
 * same in every hand, so its pickups are drawn for anyone.
 */
export function drawPickup(
  ctx: CanvasRenderingContext2D,
  v: PickupVisual,
  loopT: number,
  hudHeight: number,
): void {
  paintPickup(ctx, v.x, v.y + hudHeight, { kind: v.kind, finder: 'anyone', phase: phaseAt(v.x, v.y) }, loopT);
}

/** The match crow's eye: amber, with a red glint. White and aggro crows are boss-fight state, not ported. */
const CROW_EYE = '#FFB400';
const CROW_GLINT = '#FF1F1F';

/**
 * Draws one crow, posed (see src/render/foes/crows.ts), facing -x because
 * crows cross the arena leftwards. A shot one falls through its death frames
 * onto the ground under where it died, lies there and fades.
 *
 * The only glow on the bird is its eye, and that comes from a pre-baked stamp,
 * so a whole flock draws without a single live shadowBlur pass.
 */
export function drawCrow(
  ctx: CanvasRenderingContext2D,
  v: CrowVisual,
  loopT: number,
  hudHeight: number,
): void {
  ctx.save();
  ctx.translate(v.x, v.y + hudHeight);
  ctx.shadowBlur = 0;
  // A shot crow lies a moment, then fades, the way single player's does.
  if (v.life.kind === 'down') ctx.globalAlpha = crowFallAlpha(v.life.secsDown);
  const flying = v.life.kind === 'alive';
  // The wing phase doubles as the body phase: a bird whose bob is unrelated to
  // its flapping looks like two animations played over one sprite.
  const bobY = flying ? Math.round(0.8 * Math.sin(loopT * 3 + v.wingPhase)) : 0;
  if (flying) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(0, 6, 7, 1.8, 0, 0, TAU); ctx.fill();
  }
  const pose = v.life.kind === 'down'
    ? crowFallPose(v.life.secsDown)
    : crowPose({ hurt: UNHURT, dive: CRUISE, motion: Motion.MOVING, wingPhase: v.wingPhase, clock: loopT });
  ctx.scale(-1, 1);
  const body = birdCanvas(CROW_ART, 'normal', pose, TRUE_COLOURS);
  ctx.drawImage(body.canvas, body.dx, body.dy + bobY);
  const at = CROW_ART.eye('normal', pose);
  if (at) {
    const eye = glowDotStamp(CROW_EYE, 1.2, 3);
    ctx.drawImage(eye, at.x - eye.width / 2, at.y + bobY - eye.height / 2);
    ctx.fillStyle = CROW_GLINT;
    ctx.fillRect(Math.floor(at.x), Math.floor(at.y + bobY), 1, 1);
  }
  ctx.restore();
}
