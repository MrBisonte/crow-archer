/**
 * Player character art: archer, wizard, knight.
 *
 * The single-player game drew one body straight out of module globals — the
 * `player` object, the inventory, and a dozen cooldown timers were all in
 * scope, so the art reached for whatever it wanted. Multiplayer draws up to
 * four bodies in one frame and none of them is "the" player, so every value
 * the art reads arrives as a parameter and this module keeps no mutable state.
 *
 * What is drawn is the body and the weapon in its hands, nothing else. The
 * rings, bars and aim lines the legacy art carried were local-player HUD in a
 * costume: they say what *you* may do next, which means nothing painted on
 * somebody else. Those stay with the HUD.
 */

import {
  SPEAR_REACH as SIM_SPEAR_REACH,
  SPEAR_THRUST as SIM_SPEAR_THRUST,
} from '../sim/weapons';
import { TEAM_COLOURS } from './palette';
import { mixHex } from './pixel-grid';
import type { CharacterKind } from '../net/protocol';
import { paintArcherBow } from './archer-bow';
import { selectPose, DEATH_FRAMES, DEATH_FRAME_SECS, type Attack, type Hurt, type Motion, type Pose as BodyPose } from './pose';
import { ARCHER_ART } from './heroes/archer';
import { RANGER_ART } from './heroes/ranger';
import { paintRangerCrossbow } from './ranger-crossbow';
import { SAPPER_ART } from './heroes/sapper';
import { paintSapperCharge } from './sapper-charge';
import { WIZARD_ART } from './heroes/wizard';
import { KNIGHT_ARTS } from './heroes/knight';
import { paintKnightWeapon } from './knight-weapon';
import { heroCanvas, type HeroArt } from './heroes/hero-art';
import { paintedBox, type BodyBox } from './body-box';
import { memoBy } from './paint-kit';
import { TRUE_COLOURS, type Tint } from './posed-canvas';
import { paintWizardStaff } from './wizard-staff';
import {
  SPRITE_ORIGIN_ROW,
} from './character-grids';

/** Everything needed to draw one character. All positions are world pixels. */
export interface CharacterVisual {
  x: number;
  y: number;
  character: CharacterKind;
  /** 1 faces right, -1 faces left. */
  facing: 1 | -1;
  /** Absolute world-space aim angle in radians. */
  aimAngle: number;
  /** Accumulates while moving; drives the walk animation. */
  walkPhase: number;
  /** 0 or 1. Tints the two sides apart. */
  team: 0 | 1;
  /** True while the shield is up. Draws the amber halo. */
  shielded: boolean;
  /** True while down and waiting to respawn. Draw a faded/collapsed body. */
  dead: boolean;
  /** 0 while not swinging, else 0..1 through a melee swing. Knight only. */
  swingProgress: number;
  /** Seconds of hit flash remaining, 0 when not flashing. */
  hitFlash: number;
  /** Whether the body moved this frame. Picks a walk over an idle. */
  motion: Motion;
  /** How long ago the body was last hit, for the recoil pose. */
  hurt: Hurt;
  /** Where the body is in its attack, for the draw and release poses. */
  attack: Attack;
  /** Seconds since the body went down; `Infinity` when it was already down when first seen. */
  downSecs: number;
}

/**
 * Draws one character. `loopT` is the wall clock in seconds, used for idle
 * shimmer. `hudHeight` is added to y, because the arena is drawn below the HUD.
 *
 * One save/restore pair wraps everything, which is what guarantees the caller
 * gets its context back untouched — alpha, shadow, line width and transform
 * included. Nothing inside may leave that pair unbalanced.
 */
export function drawCharacter(
  ctx: CanvasRenderingContext2D,
  v: CharacterVisual,
  loopT: number,
  hudHeight: number,
): void {
  const look = SILHOUETTES[v.character];
  const posed = POSED.has(v.character);
  ctx.save();
  // Whole pixels: a posed body and its weapon are plotted on one cell lattice,
  // and a fractional origin would blur every cell edge of the weapon.
  ctx.translate(Math.round(v.x), Math.round(v.y + hudHeight));
  ctx.scale(v.facing, 1);
  // A downed body fades as a whole, shadow included, so it reads as scenery
  // rather than as a player who is about to act. A posed hero falls first, in
  // its own colours, and fades once it lies still.
  if (v.dead && (!posed || fallen(v))) ctx.globalAlpha = DOWN_ALPHA;
  paintContactShadow(ctx, look);
  ctx.save();
  PAINTERS[v.character](ctx, poseOf(v, loopT));
  ctx.restore();
  // The halo goes on last so it reads as a shell around the body, not a ring
  // the body is standing in.
  if (v.shielded) paintShieldHalo(ctx, loopT, look);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Shared values
// ---------------------------------------------------------------------------

/**
 * Team trim colours, indexed by team. Far apart in hue and both bright, since
 * the only thing anyone has time to read across an arena is which side a
 * silhouette belongs to. They tint trim, never a whole body: three characters
 * that look alike would cost more than two teams that look apart.
 */
/** One home for the two side colours, shared with the entity art and the HUD. */
const TEAM_TRIM = TEAM_COLOURS;

/** How much white a body takes on during a hit-flash frame. */
const FLASH_WASH = 0.7;

/** How far a downed body washes toward corpse grey. */
const DOWN_WASH = 0.75;

/** Alpha of a downed body. Visible enough to find, dim enough to ignore. */
const DOWN_ALPHA = 0.42;

const WHITE = '#FFFFFF';

const CORPSE_GREY = '#5A5A64';

/**
 * The knight's spear as the simulation understands it: `SwingSpec.reach` and
 * `SwingSpec.thrust` for the spear in src/sim/weapons.ts. The art has to agree
 * with the numbers that decide hits, or the game lies about who was in range.
 */
const SPEAR_REACH = SIM_SPEAR_REACH;
const SPEAR_THRUST = SIM_SPEAR_THRUST;


/**
 * Per-character geometry the shared parts need. Bodies differ in size, so a
 * halo sized for the archer would sit inside the knight's breastplate, and one
 * contact shadow would be too small under one of them.
 */
interface Silhouette {
  shadowY: number;
  shadowRX: number;
  shadowRY: number;
  haloY: number;
  haloR: number;
}

const SILHOUETTES: Record<CharacterKind, Silhouette> = {
  // 1.4x taller since the pose rebuild, on the same feet: the halo centres on
  // the taller body and grows with it, the shadow does not move.
  archer: { shadowY: 9, shadowRX: 10, shadowRY: 2.5, haloY: -12, haloR: 24 },
  wizard: { shadowY: 9, shadowRX: 11, shadowRY: 2.5, haloY: -12, haloR: 24 },
  knight: { shadowY: 14, shadowRX: 13, shadowRY: 4, haloY: -12, haloR: 30 },
  // Posed at the archer's height on the same feet, so the halo matches his;
  // the shadow stays a column narrower under the lighter build.
  ranger: { shadowY: 9, shadowRX: 9, shadowRY: 2.5, haloY: -12, haloR: 24 },
  // Broader than the archer: the sapper is built heavy but is not wearing
  // plate. 1.4x taller since the pose rebuild, so the halo rises and grows
  // with him as the archer's did; the shadow does not move.
  sapper: { shadowY: 10, shadowRX: 11, shadowRY: 3, haloY: -12, haloR: 24 },
};

/**
 * What a painter is given. Built once per body so that no part recomputes it,
 * and so the parts stay pure functions of a pose rather than of a network
 * snapshot they would each have to interpret.
 */
interface Pose {
  /**
   * Aim angle in the mirrored local frame. Every sprite is authored facing
   * right and mirrored by a negative scale, so the art must not use the world
   * angle: at facing -1 the canvas has already flipped underneath it.
   */
  readonly aim: number;
  readonly walk: number;
  /** Wall clock in seconds. Idle shimmer only — nothing gameplay reads this. */
  readonly t: number;
  /** This side's trim colour. */
  readonly trim: string;
  /** 0..1 wash toward white, from the hit flash. */
  readonly white: number;
  /** 0..1 wash toward corpse grey, from being down. */
  readonly grey: number;
  /** 0..1 through a melee swing. A pose, not a weapon state: the body leans. */
  readonly swing: number;
  /** The pose the hero is drawn in. */
  readonly body: BodyPose;
  /** The body's own colours, or the flat colour of a flash or a corpse. */
  readonly tint: Tint;
  /** Where the bow is in its draw, 0..1, for the archer. */
  readonly draw: number;
}

/**
 * Heroes drawn through the pose contract (`./pose.ts`), by their art. All five
 * heroes have a row.
 */
const POSED_ART: Partial<Record<CharacterKind, HeroArt<unknown>>> = { archer: ARCHER_ART, ranger: RANGER_ART, sapper: SAPPER_ART, wizard: WIZARD_ART, knight: KNIGHT_ARTS.normal };
const POSED: ReadonlySet<CharacterKind> = new Set(Object.keys(POSED_ART) as CharacterKind[]);

/**
 * Rows a hero stands taller than the old three-frame sprite box
 * (`SPRITE_ORIGIN_ROW`), for anything drawn over the head: a posed hero is
 * 1.4x taller on the same feet.
 */
export function headroom(character: CharacterKind): number {
  const art = POSED_ART[character];
  return art ? art.originRow - SPRITE_ORIGIN_ROW : 0;
}

/** The hero's painted box standing, for anything laid over the whole body. */
export const heroBox: (character: CharacterKind) => BodyBox = memoBy(
  (character: CharacterKind) => character,
  (character) => {
    const art = POSED_ART[character];
    return art ? paintedBox(art.grid({ kind: 'idle', frame: 0 }, WHITE), art.originRow) : { cy: 0, rx: 0, ry: 0 };
  },
);

/** The pose a shot leaves in. */
const RELEASE_POSE: BodyPose = { kind: 'attack', frame: 3 };

/** Pixels above the origin a hero's weapon turns about as it fires, from the rig each is drawn with. */
const WEAPON_HEIGHT: Record<CharacterKind, number> = {
  archer: -(ARCHER_ART.rig(RELEASE_POSE).bowShoulder?.y ?? 0),
  // The staff turns about the elbow, not the shoulder.
  wizard: -(WIZARD_ART.rig(RELEASE_POSE).elbow?.y ?? 0),
  knight: knightHandHeight(),
  ranger: -RANGER_ART.rig(RELEASE_POSE).shoulder.y,
  sapper: sapperHandHeight(),
};

/** How far above a hero's origin its weapon is held as it fires, for drawing a shot leaving it. */
export function weaponHeight(character: CharacterKind): number {
  return WEAPON_HEIGHT[character];
}

/** The knight's javelin leaves his spear hand, which the forearm swings about the elbow. */
function knightHandHeight(): number {
  const { hand } = KNIGHT_ARTS.normal.rig(RELEASE_POSE);
  return hand.kind === 'arm' ? -hand.elbow.y : 0;
}

/** The sapper's charge leaves from where he holds it out; his release pose has already let go. */
function sapperHandHeight(): number {
  const { hold } = SAPPER_ART.rig({ kind: 'idle', frame: 0 });
  return hold.kind === 'aimed' ? -hold.elbow.y : 0;
}

/** Seconds a fall takes, after which a posed hero lies still and fades. */
const FALL_SECS = DEATH_FRAMES * DEATH_FRAME_SECS;

/** Whether a downed body has finished falling. */
const fallen = (v: CharacterVisual): boolean => v.downSecs >= FALL_SECS;

/**
 * The pose `drawCharacter` draws this body in. Exported so a caller that paints
 * over the body (the archer's power draw) places it on the same pose.
 */
export function bodyPoseOf(v: CharacterVisual, loopT: number): BodyPose {
  return selectPose({
    life: v.dead ? { kind: 'down', secsDown: v.downSecs } : { kind: 'alive' },
    hurt: v.hurt,
    attack: v.attack,
    motion: v.motion,
    walkPhase: v.walkPhase,
    clock: loopT,
  });
}

function poseOf(v: CharacterVisual, loopT: number): Pose {
  // Blink at 10 Hz rather than holding the flash: a solid white body for a
  // fifth of a second reads as a graphical fault, a blinking one reads as pain.
  const flashing = v.hitFlash > 0 && Math.floor(v.hitFlash * 20) % 2 === 0;
  // The weapon greys with the body: both only once the fall has ended.
  const corpse = v.dead && fallen(v);
  return {
    aim: v.facing === 1 ? v.aimAngle : Math.PI - v.aimAngle,
    walk: v.walkPhase,
    t: loopT,
    trim: TEAM_TRIM[v.team],
    white: flashing ? FLASH_WASH : 0,
    grey: corpse ? DOWN_WASH : 0,
    swing: Math.max(0, Math.min(v.swingProgress, 1)),
    body: bodyPoseOf(v, loopT),
    tint: flashing ? { kind: 'flat', colour: WHITE }
      : corpse ? { kind: 'flat', colour: CORPSE_GREY }
      : TRUE_COLOURS,
    draw: v.attack.stage === 'windup' ? Math.max(0, Math.min(v.attack.frac, 1)) : 0,
  };
}

/**
 * The colour a body part is painted this frame.
 *
 * Being hit and being down are states of the whole body, so they are one
 * operation applied to every part rather than a second and third palette per
 * character — three characters times three palettes is nine places for a
 * colour to go stale. The untouched case returns the literal, so the common
 * frame parses nothing.
 */
function shade(p: Pose, hex: string): string {
  if (p.white === 0 && p.grey === 0) return hex;
  return mixHex(mixHex(hex, CORPSE_GREY, p.grey), WHITE, p.white);
}

/** One painter per character. A fourth character is a new entry, not a branch. */
const PAINTERS: Record<CharacterKind, (ctx: CanvasRenderingContext2D, p: Pose) => void> = {
  archer: paintArcher,
  wizard: paintWizard,
  knight: paintKnight,
  ranger: paintRanger,
  sapper: paintSapper,
};

// ---------------------------------------------------------------------------
// Shared parts
// ---------------------------------------------------------------------------

/** Without a contact shadow a sprite floats above the ground it stands on. */
function paintContactShadow(ctx: CanvasRenderingContext2D, look: Silhouette): void {
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.ellipse(0, look.shadowY, look.shadowRX, look.shadowRY, 0, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Amber halo, same pulse for all three. The legacy game gave it to the archer
 * and wizard only, which made a shielded knight indistinguishable from one
 * about to die — a gap, so the knight gets one too.
 */
function paintShieldHalo(ctx: CanvasRenderingContext2D, loopT: number, look: Silhouette): void {
  const ph = loopT * 4;
  ctx.shadowColor = '#FFB400';
  ctx.shadowBlur = 14 + 5 * Math.sin(ph);
  ctx.strokeStyle = `rgba(255,180,0,${(0.6 + 0.3 * Math.sin(ph)).toFixed(2)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, look.haloY, look.haloR + Math.sin(ph * 1.3), 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
}

// ---------------------------------------------------------------------------
// Archer
// ---------------------------------------------------------------------------

function paintArcher(ctx: CanvasRenderingContext2D, p: Pose): void {
  // Posed: the body is one of the archer's drawn poses (see heroes/archer.ts),
  // and the bow arm leaves the shoulder that pose puts it at.
  const { canvas, dx, dy } = heroCanvas(ARCHER_ART, p.body, p.trim, p.tint);
  ctx.drawImage(canvas, dx, dy);
  paintArcherBow(ctx, {
    aim: p.aim, draw: p.draw, recoil: 0, trim: p.trim,
    wash: (x) => shade(p, x), rig: ARCHER_ART.rig(p.body),
  });
}

// ---------------------------------------------------------------------------
// Ranger
// ---------------------------------------------------------------------------

/**
 * Posed: the body is one of the ranger's drawn poses (see heroes/ranger.ts),
 * and the crossbow arm leaves the shoulder that pose puts it at. The wire
 * carries nothing about a bolt leaving, so a networked crossbow is always
 * shown loaded.
 */
function paintRanger(ctx: CanvasRenderingContext2D, p: Pose): void {
  const { canvas, dx, dy } = heroCanvas(RANGER_ART, p.body, p.trim, p.tint);
  ctx.drawImage(canvas, dx, dy);
  paintRangerCrossbow(ctx, {
    aim: p.aim, load: 'loaded', trim: p.trim,
    wash: (x) => shade(p, x), rig: RANGER_ART.rig(p.body),
  });
}

// ---------------------------------------------------------------------------
// Sapper
// ---------------------------------------------------------------------------

function paintSapper(ctx: CanvasRenderingContext2D, p: Pose): void {
  // Posed: the body is one of the sapper's drawn poses (see heroes/sapper.ts),
  // and the charge is held from the hand that pose puts it in. No cooldown
  // crosses the wire, so a networked sapper's fuse always burns.
  const { canvas, dx, dy } = heroCanvas(SAPPER_ART, p.body, p.trim, p.tint);
  ctx.drawImage(canvas, dx, dy);
  paintSapperCharge(ctx, {
    aim: p.aim, fuse: 'lit', t: p.t, wash: (x) => shade(p, x), rig: SAPPER_ART.rig(p.body),
  });
}

// ---------------------------------------------------------------------------
// Wizard
// ---------------------------------------------------------------------------

function paintWizard(ctx: CanvasRenderingContext2D, p: Pose): void {
  // Posed: the body is one of the wizard's drawn poses (see heroes/wizard.ts),
  // and the staff arm leaves the shoulder that pose puts it at.
  const { canvas, dx, dy } = heroCanvas(WIZARD_ART, p.body, p.trim, p.tint);
  ctx.drawImage(canvas, dx, dy);
  // No cooldown crosses the wire, so a networked wizard shows no charge ring.
  paintWizardStaff(ctx, {
    aim: p.aim, t: p.t, cooldown: null, wash: (c) => shade(p, c), rig: WIZARD_ART.rig(p.body),
  });
}

// ---------------------------------------------------------------------------
// Knight
// ---------------------------------------------------------------------------

function paintKnight(ctx: CanvasRenderingContext2D, p: Pose): void {
  // Posed: the body is one of the knight's drawn poses (see heroes/knight.ts).
  // The spear is held in the far hand, out from behind the shield, so it goes
  // down before the body. A match has no fire-sword state, so the body is
  // always the normal kind; the team trim is the cross on the tabard and the
  // cross on the shield.
  const art = KNIGHT_ARTS.normal;
  paintKnightWeapon(ctx, {
    aim: p.aim,
    // The reach the tip appears to gain is the same curve the simulation uses
    // to decide the hit, so what looks like a near miss was one.
    push: Math.sin(p.swing * Math.PI) * SPEAR_THRUST,
    weapon: { kind: 'spear', reach: SPEAR_REACH, tip: p.swing >= 0.2 && p.swing < 0.72 ? 'flash' : 'steel' },
    rig: art.rig(p.body),
    wash: (x) => shade(p, x),
  });
  const { canvas, dx, dy } = heroCanvas(art, p.body, p.trim, p.tint);
  ctx.drawImage(canvas, dx, dy);
}
