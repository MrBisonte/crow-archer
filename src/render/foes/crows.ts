/**
 * The crows and the crow king, in profile facing +x, in every pose and in two looks.
 *
 * Three birds from one set of parts (`./bird-paint.ts`):
 *
 * - **The black crow**, the ordinary one. 28x22 cells, 1.4x the 20x16 it
 *   shipped at, on the same origin: the body's centre sits on the world point.
 * - **The white crow**, the fast and dangerous one. Same frame, a different
 *   bird at a glance: pale where the black crow is dark, longer swept wings,
 *   a crest and two tail streamers, a red beak and a red eye.
 * - **The crow king**, the boss. 90x62 cells, 1.4x the 64x44 he shipped at,
 *   with a crown, and a wing-spread screech as his attack.
 *
 * The two looks differ in design, not only in colour:
 *
 * - **A, glossy ravens.** Blue-black plumage with a sheen ramp that turns
 *   blue and violet where the light catches it, a wedge tail, a full and
 *   unbroken wing. The white crow is pearl; the king wears a gold crown and a
 *   shaggy hackle ruff.
 * - **B, carrion crows.** Ragged brown-black birds with torn and broken
 *   flight feathers, a notched tail, scruffy edges and a bare pale face round
 *   a bone beak. The white crow is ash with soot-dark wingtips; the king
 *   wears a crown of bone tines and a tattered crimson mantle.
 *
 * `?looks=crow:b` switches all three, so the king always follows his flock.
 *
 * A bird takes the hero pose contract (`../pose.ts`) as it is: the flap is the
 * walk cycle, the hover is the idle, the dive or the screech is the attack.
 * `crowPose` and `kingPose` turn what each runtime knows into a `Pose`.
 */

import { makePixelGrid, setPixel, type PixelGrid } from '../pixel-grid';
import {
  ALIVE, ALL_POSES, DEATH_FRAMES, DEATH_FRAME_SECS, HIT_POSE_SECS, IDLE_FRAMES, IDLE_FRAME_SECS, Motion, NO_ATTACK,
  WALK_FRAMES,
  poseKey, release, selectPose, windup,
  type AttackFrame, type DeathFrame, type Hurt, type IdleFrame, type Life, type Pose, type WalkFrame,
} from '../pose';
import type { Look } from '../heroes/looks';
import { CROW_WINGS, type WingPosition } from './crow-wings';
import {
  despeckle, fillPoly, paintWing, place, rimOutline, shadedEllipse, stroke, turn,
  type Edge3, type Frame, type Pt, type Ramp, type Rim, type WingBuild, type WingInk, type WingPose,
} from './bird-paint';

// ── Kinds and frames ─────────────────────────────────────────────────────────

/** The two crows. `white` is the fast one, and also the colour the entrance blinks every crow. */
export const CROW_KINDS = ['normal', 'white'] as const;
export type CrowKind = (typeof CROW_KINDS)[number];

/** The look name both runtimes ask `lookFor` with. One switch for the flock and its king. */
export const CROW_LOOK_NAME = 'crow';

export const CROW_SPRITE = { w: 32, h: 30 } as const;
/** The grid row on the crow's world point: its body's centre. */
export const CROW_ORIGIN_ROW = 17;
/** The row a downed crow lies on: just under its shadow, which sits 6 px below the origin. */
export const CROW_GROUND_ROW = CROW_ORIGIN_ROW + 7;

export const KING_SPRITE = { w: 90, h: 80 } as const;
/** The grid row on the king's world point. */
export const KING_ORIGIN_ROW = 48;
/** The row the downed king lies on, just under his shadow at 22 px below the origin. */
export const KING_GROUND_ROW = KING_ORIGIN_ROW + 24;

/** A drawable bird: its frame, the row on its origin, and its grids. */
export interface BirdArt<K extends string> {
  readonly name: string;
  readonly sprite: { readonly w: number; readonly h: number };
  readonly originRow: number;
  /** The bird in `pose`. Memoized: the same arguments return the same grid. */
  grid(kind: K, pose: Pose, look: Look): PixelGrid;
  /** Where the bird's eye is in `pose`, in pixels from the origin, facing +x; null when shut. */
  eye(kind: K, pose: Pose, look: Look): Pt | null;
}

// ── Palettes ─────────────────────────────────────────────────────────────────

/** Everything a bird is painted in. */
interface Ink {
  readonly body: Ramp;
  readonly wing: WingInk;
  readonly farWing: WingInk;
  readonly tail: Edge3;
  readonly tailAlt: Edge3;
  readonly beak: Edge3;
  readonly mouth: string;
  /** Bare skin round the beak, for the carrion birds. */
  readonly face: Ramp | null;
  readonly eye: { readonly pupil: string; readonly iris: string };
  readonly legs: Edge3;
  readonly rim: Rim;
  /** Crown metal or bone, for the king. */
  readonly crown: Ramp;
  readonly jewel: Edge3;
  /** The king's mantle. */
  readonly cloth: Ramp;
}

const ramp = (hi: string, lit: string, mid: string, shade: string, deep: string): Ramp => ({ hi, lit, mid, shade, deep });
const edge = (lit: string, body: string, dark: string): Edge3 => ({ lit, body, dark });

/** One step darker, for the far side of a body. */
const darker = (r: Ramp): Ramp => ({ hi: r.lit, lit: r.mid, mid: r.shade, shade: r.deep, deep: r.deep });

function wingInk(r: Ramp, primaryLit: string, tip: string | null = null): WingInk {
  return {
    coverts: r,
    feather: edge(r.lit, r.mid, r.deep),
    featherAlt: edge(r.mid, r.shade, r.deep),
    primary: edge(primaryLit, r.shade, r.deep),
    tip,
  };
}

function farInk(r: Ramp, tip: string | null = null): WingInk {
  const d = darker(r);
  return { coverts: d, feather: edge(d.mid, d.shade, d.deep), featherAlt: edge(d.mid, d.deep, d.deep), primary: edge(d.mid, d.deep, d.deep), tip };
}

const GOLD = ramp('#FFF2A8', '#F2C443', '#C48A1E', '#8A5410', '#4E2C08');
const BONE = ramp('#F6EED8', '#D8CCAA', '#AA9C7C', '#766A52', '#4A4234');
const RUBY = edge('#FF8A7A', '#E0202A', '#7A0A12');
const CRIMSON = ramp('#E25A44', '#C0362C', '#8E2020', '#5E1414', '#360A0A');
const NO_CLOTH = ramp('#000000', '#000000', '#000000', '#000000', '#000000');

/** Glossy raven black: the lit tones turn blue, then violet at the very top. */
const RAVEN = ramp('#9AB6EC', '#4A5C96', '#262C48', '#151827', '#0A0B13');
const RAVEN_KING = ramp('#C8B0F4', '#6E5AAE', '#302650', '#1A1530', '#0C0A18');
const PEARL = ramp('#FFFFFF', '#EEF0F8', '#CDD3E4', '#A0A8C2', '#6E7694');
const CARRION = ramp('#B49C7A', '#78644C', '#43372C', '#29211B', '#16110E');
const ASH = ramp('#F6F2EA', '#D9D2C4', '#B2A898', '#857C6E', '#5A5248');

const REDBEAK = edge('#FF7A64', '#DC2A26', '#86100E');

const CROW_INKS: Record<CrowKind, Record<Look, Ink>> = {
  normal: {
    a: {
      body: RAVEN, wing: wingInk(RAVEN, '#7088C0'), farWing: farInk(RAVEN),
      tail: edge('#5A70A8', '#2C3452', '#0C0E18'), tailAlt: edge('#5A70A8', '#181C2E', '#0C0E18'),
      beak: edge('#8C98B4', '#3C4458', '#161A24'), mouth: '#6A1A22', face: null,
      eye: { pupil: '#05060A', iris: '#FFB400' },
      legs: edge('#343C52', '#161A24', '#0A0C10'),
      rim: { lit: '#B4C8EC', dark: '#62749E' },
      crown: GOLD, jewel: RUBY, cloth: NO_CLOTH,
    },
    b: {
      body: CARRION, wing: wingInk(CARRION, '#8C7658'), farWing: farInk(CARRION),
      tail: edge('#78644C', '#43372C', '#16110E'), tailAlt: edge('#78644C', '#29211B', '#16110E'),
      beak: edge('#F0E6CC', '#C4B692', '#7A6C50'), mouth: '#5A1A14',
      face: ramp('#E2D8C8', '#C2B6A4', '#9A8E7E', '#6E6458', '#4A4238'),
      eye: { pupil: '#0A0604', iris: '#FFB400' },
      legs: edge('#8A7A6A', '#5A4C40', '#2A221C'),
      rim: { lit: '#D2BE9C', dark: '#9A8668' },
      crown: BONE, jewel: RUBY, cloth: CRIMSON,
    },
  },
  white: {
    a: {
      body: PEARL, wing: wingInk(PEARL, '#FFFFFF'), farWing: farInk(PEARL),
      tail: edge('#FFFFFF', '#CDD3E4', '#6E7694'), tailAlt: edge('#FFFFFF', '#A0A8C2', '#6E7694'),
      beak: REDBEAK, mouth: '#4A0608', face: null,
      eye: { pupil: '#2A0004', iris: '#FF1F1F' },
      legs: edge('#E07A78', '#B04848', '#6A2224'),
      rim: { lit: '#3A3450', dark: '#1E1A2C' },
      crown: GOLD, jewel: RUBY, cloth: NO_CLOTH,
    },
    b: {
      body: ASH, wing: wingInk(ASH, '#FFFFFF', '#3A322C'), farWing: farInk(ASH, '#2A2420'),
      tail: edge('#F6F2EA', '#B2A898', '#5A5248'), tailAlt: edge('#F6F2EA', '#857C6E', '#5A5248'),
      beak: REDBEAK, mouth: '#4A0608',
      face: ramp('#FFE8E0', '#F0C8C0', '#C89890', '#9A6A64', '#6A4440'),
      eye: { pupil: '#2A0004', iris: '#FF1F1F' },
      legs: edge('#D07A70', '#A04840', '#5A2420'),
      rim: { lit: '#3E362E', dark: '#1E1A16' },
      crown: BONE, jewel: RUBY, cloth: CRIMSON,
    },
  },
};

const KING_INKS: Record<Look, Ink> = {
  a: {
    body: RAVEN_KING, wing: wingInk(RAVEN_KING, '#8A74C8'), farWing: farInk(RAVEN_KING),
    tail: edge('#6E5AAE', '#302650', '#0C0A18'), tailAlt: edge('#6E5AAE', '#1A1530', '#0C0A18'),
    beak: edge('#9890B0', '#3E3852', '#16121E'), mouth: '#8A1420', face: null,
    eye: { pupil: '#0A0204', iris: '#FF1F1F' },
    legs: edge('#5E5670', '#2C2838', '#121018'),
    rim: { lit: '#C0B2E8', dark: '#6A5E92' },
    crown: GOLD, jewel: RUBY, cloth: NO_CLOTH,
  },
  b: {
    body: CARRION, wing: wingInk(CARRION, '#8C7658'), farWing: farInk(CARRION),
    tail: edge('#78644C', '#43372C', '#16110E'), tailAlt: edge('#78644C', '#29211B', '#16110E'),
    beak: edge('#F0E6CC', '#C4B692', '#7A6C50'), mouth: '#6A1A14',
    face: ramp('#E2D8C8', '#C2B6A4', '#9A8E7E', '#6E6458', '#4A4238'),
    eye: { pupil: '#0A0204', iris: '#FF1F1F' },
    legs: edge('#8A7A6A', '#5A4C40', '#2A221C'),
    rim: { lit: '#D2BE9C', dark: '#9A8668' },
    crown: BONE, jewel: RUBY, cloth: CRIMSON,
  },
};

// ── Builds: proportions per bird ─────────────────────────────────────────────

type Species = 'crow' | 'king';

/** A bird's proportions, in cells, in its body frame (x toward the beak, y down). */
interface Build {
  readonly species: Species;
  readonly sprite: { readonly w: number; readonly h: number };
  readonly originRow: number;
  /** The row a fallen bird lies on: the foot of the shadow the game draws under a flying one. */
  readonly ground: number;
  /** Where the body frame's origin sits on the grid, at rest. */
  readonly centre: Pt;
  /** One body unit, in cells. Every figure offset is in units. */
  readonly u: number;
  readonly chest: { readonly c: Pt; readonly rx: number; readonly ry: number };
  readonly rear: { readonly c: Pt; readonly rx: number; readonly ry: number };
  readonly head: { readonly at: Pt; readonly r: number };
  readonly beak: { readonly len: number; readonly depth: number };
  readonly eyeAt: Pt;
  readonly eyeSize: number;
  readonly shoulder: Pt;
  readonly farOffset: Pt;
  readonly wing: WingBuild;
  readonly tail: {
    readonly root: Pt; readonly len: readonly number[]; readonly w: readonly [number, number];
    readonly streamers: number;
  };
  readonly legs: { readonly at: Pt; readonly len: number; readonly w: number };
  readonly crest: number;
  readonly ragged: Ragged;
  readonly regalia: Regalia;
}

/** Whether a bird's plumage is whole or torn. */
type Ragged = 'whole' | 'torn';
/** What a bird wears on its head and shoulders. */
type Regalia = 'none' | 'gold-crown' | 'bone-crown';

const CROW_BASE = {
  sprite: CROW_SPRITE, originRow: CROW_ORIGIN_ROW, ground: CROW_GROUND_ROW, centre: { x: 15.5, y: 17 }, u: 1,
  chest: { c: { x: 0.8, y: 0.2 }, rx: 4.8, ry: 3.9 },
  rear: { c: { x: -3, y: 0.5 }, rx: 3.3, ry: 2.4 },
  head: { at: { x: 5.6, y: -2.3 }, r: 3.1 },
  beak: { len: 4.6, depth: 2.5 },
  eyeAt: { x: 0.9, y: -0.9 }, eyeSize: 2,
  shoulder: { x: 1.2, y: -1.8 }, farOffset: { x: 1.4, y: -0.9 },
  legs: { at: { x: 0.6, y: 2.6 }, len: 2.6, w: 2 },
} as const;

function crowBuild(kind: CrowKind, look: Look): Build {
  const white = kind === 'white';
  const torn: Ragged = look === 'b' ? 'torn' : 'whole';
  const wing: WingBuild = {
    span: white ? 10.5 : 9.5, chord: 4.2, reach: white ? 5 : 4, secondaries: 3, primaries: 4,
    featherW: [3, 2], fan: white ? 0.8 : 1.15,
    torn: torn === 'torn' ? [1] : [], broken: torn === 'torn' ? { 3: 0.7 } : {},
  };
  const tailLen = look === 'a' ? [3.8, 4.6, 5.2, 4.6, 3.8] : [4.4, 3, 5.2, 3.4, 4.4];
  return {
    ...CROW_BASE, species: 'crow', wing,
    tail: { root: { x: -5.2, y: 0.3 }, len: tailLen, w: [3, 2], streamers: 0 },
    crest: white ? 3 : 0, ragged: torn, regalia: 'none',
  };
}

function kingBuild(look: Look): Build {
  const u = 2.75;
  const torn: Ragged = look === 'b' ? 'torn' : 'whole';
  return {
    species: 'king', sprite: KING_SPRITE, originRow: KING_ORIGIN_ROW, ground: KING_GROUND_ROW, centre: { x: 53, y: 48 }, u,
    chest: { c: { x: 1 * u, y: 0 }, rx: 5.4 * u, ry: 3.7 * u },
    rear: { c: { x: -3.6 * u, y: 0.4 * u }, rx: 3.9 * u, ry: 2.7 * u },
    head: { at: { x: 6.2 * u, y: -2.8 * u }, r: 3.2 * u },
    beak: { len: 4.3 * u, depth: 2.3 * u },
    eyeAt: { x: 0.8 * u, y: -0.9 * u }, eyeSize: 3,
    shoulder: { x: 1.2 * u, y: -1.9 * u }, farOffset: { x: 1.3 * u, y: -0.9 * u },
    wing: {
      span: 8.6 * u, chord: 4.4 * u, reach: 3.6 * u, secondaries: 6, primaries: 7,
      featherW: [4, 3], fan: 0.8,
      torn: torn === 'torn' ? [2, 5] : [], broken: torn === 'torn' ? { 0: 0.75, 4: 0.6 } : {},
    },
    tail: {
      root: { x: -6.2 * u, y: 0.2 * u },
      len: look === 'a' ? [4.6 * u, 5.4 * u, 6 * u, 5.4 * u, 4.6 * u] : [4.8 * u, 3.6 * u, 6 * u, 4 * u, 5.2 * u],
      w: [6, 5], streamers: 0,
    },
    legs: { at: { x: 0.6 * u, y: 2.7 * u }, len: 2.8 * u, w: 4 },
    crest: 0, ragged: torn, regalia: look === 'a' ? 'gold-crown' : 'bone-crown',
  };
}

// ── Figures: where everything is in a pose ───────────────────────────────────

/** How a bird's feet are held. */
type Feet = 'tuck' | 'hang' | 'grip' | 'curl';
/** How an eye looks. */
type Eye = 'open' | 'shut' | 'wince';
/** Loose feathers in the air around the bird. */
type Burst = 'none' | 'hit' | 'death';
/** Where a pose stands: in the air at its offset, or dropped to a height above the ground. */
type Rest = { readonly kind: 'air' } | { readonly kind: 'ground'; readonly above: number };

interface WingAngles { readonly dir: number; readonly reach: number; readonly fold: number; readonly trail: number }

/** Everything that moves between poses, as numbers in body units. The painters read only this. */
interface Figure {
  /** Body offset from rest, in units; +y is down. */
  readonly dx: number;
  readonly dy: number;
  /** Radians, beak down positive. */
  readonly pitch: number;
  readonly up: 1 | -1;
  readonly near: WingAngles;
  readonly far: WingAngles;
  /** Tail angle off straight back (+ down) and how wide it fans, radians. */
  readonly tail: { readonly angle: number; readonly spread: number };
  readonly head: { readonly dx: number; readonly dy: number; readonly tilt: number; readonly gape: number; readonly eye: Eye };
  readonly feet: Feet;
  readonly burst: Burst;
  readonly hackles: 'flat' | 'raised';
  readonly rest: Rest;
}

const deg = (d: number): number => (d * Math.PI) / 180;
const wing = (dir: number, reach: number, fold = 0, trail = 0): WingAngles => ({ dir: deg(dir), reach, fold, trail });
const AIR: Rest = { kind: 'air' };

/**
 * The flap, frame by frame. 0 is the top of the stroke with the wing spread
 * high; 1 and 2 sweep down through the level; 3 is the bottom; 4 and 5 bring
 * the wing up folded at the wrist, the hand trailing, which is how a crow
 * recovers a stroke. The body rises on the downstroke and sinks on the up.
 */
const FLAP: readonly { near: WingAngles; bob: number; tail: number }[] = [
  { near: wing(-98, 1, 0.05), bob: 0.8, tail: 0.06 },
  { near: wing(-138, 0.8, 0), bob: 0.2, tail: 0.02 },
  { near: wing(172, 0.45, 0, 0.05), bob: -0.5, tail: -0.04 },
  { near: wing(112, 0.95, 0.05, 0.1), bob: -0.9, tail: -0.1 },
  { near: wing(150, 0.6, 0.5, 0.15), bob: -0.3, tail: -0.05 },
  { near: wing(-118, 0.65, 0.75), bob: 0.5, tail: 0.04 },
];

/** The far wing: the same beat, turned a little further so its tip shows past the near one. */
const farOf = (w: WingAngles, by = 14): WingAngles => ({ ...w, dir: w.dir - deg(by), reach: w.reach * 0.92 });

const REST_HEAD = { dx: 0, dy: 0, tilt: 0, gape: 0, eye: 'open' as Eye };

function flapFigure(f: WalkFrame): Figure {
  const s = FLAP[f]!;
  return {
    dx: 0, dy: s.bob, pitch: 0.04, up: 1,
    near: s.near, far: farOf(s.near),
    tail: { angle: s.tail, spread: 0.6 },
    head: { ...REST_HEAD, dy: -s.bob * 0.4 },
    feet: 'tuck', burst: 'none', hackles: 'flat', rest: AIR,
  };
}

/**
 * Hovering in place: the body upright, the tail fanned down, the legs hanging,
 * the wings beating short and fast above the back. The head stays level and
 * looks down on the last frame.
 */
const HOVER: readonly WingAngles[] = [wing(-70, 0.95, 0.1), wing(-112, 0.75, 0.2), wing(-160, 0.5, 0.35), wing(-100, 0.8, 0.15)];

function hoverFigure(f: IdleFrame): Figure {
  const near = HOVER[f]!;
  return {
    dx: 0, dy: [0.2, -0.3, -0.5, 0][f]!, pitch: -0.5, up: 1,
    near, far: farOf(near, 18),
    tail: { angle: 0.45, spread: 0.8 },
    head: { dx: 0.3, dy: 0.3, tilt: f === 3 ? 0.75 : 0.45, gape: 0, eye: 'open' },
    feet: 'hang', burst: 'none', hackles: 'flat', rest: AIR,
  };
}

/**
 * The attack. A crow's is a dive: 0 rears back with the wings cocked high,
 * 1 folds them and drops the beak, 2 strikes with the beak wide and the
 * talons thrown forward, 3 brakes with the wings flung forward.
 */
function diveFigure(f: AttackFrame): Figure {
  switch (f) {
    case 0: return {
      dx: -0.6, dy: 0.3, pitch: -0.4, up: 1, near: wing(-112, 1, 0), far: farOf(wing(-112, 1, 0), 22),
      tail: { angle: 0.35, spread: 0.7 }, head: { dx: -0.5, dy: 0.2, tilt: 0.25, gape: 0, eye: 'open' },
      feet: 'tuck', burst: 'none', hackles: 'raised', rest: AIR,
    };
    case 1: return {
      dx: 0.3, dy: 0, pitch: 0.42, up: 1, near: wing(176, 0.55, 0.55, 0.1), far: farOf(wing(176, 0.55, 0.55, 0.1), 8),
      tail: { angle: -0.15, spread: 0.2 }, head: { dx: 0.4, dy: 0, tilt: 0.05, gape: 0.25, eye: 'open' },
      feet: 'tuck', burst: 'none', hackles: 'raised', rest: AIR,
    };
    case 2: return {
      dx: 0.8, dy: 0.3, pitch: 0.28, up: 1, near: wing(-150, 0.95, 0.1), far: farOf(wing(-150, 0.95, 0.1), 16),
      tail: { angle: 0.1, spread: 0.6 }, head: { dx: 0.8, dy: 0, tilt: 0.05, gape: 1, eye: 'open' },
      feet: 'grip', burst: 'none', hackles: 'raised', rest: AIR,
    };
    case 3: return {
      dx: 0.2, dy: 0, pitch: -0.2, up: 1, near: wing(-66, 0.95, 0.15), far: farOf(wing(-66, 0.95, 0.15), 20),
      tail: { angle: 0.35, spread: 0.85 }, head: { dx: 0.2, dy: 0, tilt: 0.2, gape: 0.4, eye: 'open' },
      feet: 'grip', burst: 'none', hackles: 'flat', rest: AIR,
    };
  }
}

/** The king's attack is the screech: gather, rise, the full wing-spread scream, and the settle. */
function screechFigure(f: AttackFrame): Figure {
  switch (f) {
    case 0: return {
      dx: -0.4, dy: 0.6, pitch: -0.12, up: 1, near: wing(160, 0.55, 0.55, 0.1), far: farOf(wing(160, 0.55, 0.55, 0.1), 10),
      tail: { angle: 0.2, spread: 0.4 }, head: { dx: -0.6, dy: 0.5, tilt: 0.3, gape: 0, eye: 'open' },
      feet: 'tuck', burst: 'none', hackles: 'raised', rest: AIR,
    };
    case 1: return {
      dx: -0.2, dy: 0.2, pitch: -0.22, up: 1, near: wing(-112, 0.85, 0.3), far: farOf(wing(-112, 0.85, 0.3), 26),
      tail: { angle: 0.3, spread: 0.7 }, head: { dx: -0.2, dy: 0, tilt: -0.05, gape: 0.35, eye: 'open' },
      feet: 'tuck', burst: 'none', hackles: 'raised', rest: AIR,
    };
    case 2: return {
      dx: 0, dy: -0.3, pitch: -0.3, up: 1, near: wing(-64, 1, 0), far: farOf(wing(-64, 1, 0), 58),
      tail: { angle: 0.35, spread: 1 }, head: { dx: 0.4, dy: -0.4, tilt: -0.25, gape: 1, eye: 'open' },
      feet: 'hang', burst: 'none', hackles: 'raised', rest: AIR,
    };
    case 3: return {
      dx: 0, dy: 0, pitch: -0.1, up: 1, near: wing(-96, 0.9, 0.15), far: farOf(wing(-96, 0.9, 0.15), 30),
      tail: { angle: 0.25, spread: 0.7 }, head: { dx: 0.2, dy: 0, tilt: 0.05, gape: 0.45, eye: 'open' },
      feet: 'hang', burst: 'none', hackles: 'flat', rest: AIR,
    };
  }
}

/** The recoil: thrown back and up, wings flung, the eye squeezed shut, feathers knocked loose. */
const HIT_FIGURE: Figure = {
  dx: -0.7, dy: -0.2, pitch: -0.3, up: 1, near: wing(-58, 0.85, 0.35), far: farOf(wing(-58, 0.85, 0.35), 50),
  tail: { angle: 0.4, spread: 0.9 }, head: { dx: -0.4, dy: 0.2, tilt: -0.25, gape: 0.7, eye: 'wince' },
  feet: 'hang', burst: 'hit', hackles: 'raised', rest: AIR,
};

/**
 * The fall. 0 is the blow, wings flung up and feathers bursting; 1 tumbles
 * beak first; 2 is upside down and dropping; 3 lies on its back on the
 * ground with a wing spread under it and its feet curled in the air.
 */
function deathFigure(f: DeathFrame): Figure {
  switch (f) {
    case 0: return {
      dx: -0.6, dy: 0, pitch: -0.4, up: 1, near: wing(-72, 0.9, 0.5), far: farOf(wing(-72, 0.9, 0.5), 46),
      tail: { angle: 0.5, spread: 0.9 }, head: { dx: -0.5, dy: 0.3, tilt: -0.4, gape: 0.6, eye: 'shut' },
      feet: 'hang', burst: 'death', hackles: 'raised', rest: AIR,
    };
    case 1: return {
      dx: 0, dy: 1.4, pitch: 0.55, up: 1, near: wing(-150, 0.8, 0.6, -0.3), far: farOf(wing(-150, 0.8, 0.6, -0.3), 20),
      tail: { angle: -0.3, spread: 0.5 }, head: { dx: 0, dy: 0.3, tilt: 0.6, gape: 0.4, eye: 'shut' },
      feet: 'curl', burst: 'none', hackles: 'flat', rest: AIR,
    };
    case 2: return {
      dx: -0.3, dy: 0, pitch: 0.35, up: -1, near: wing(-120, 0.7, 0.7, 0.2), far: farOf(wing(-120, 0.7, 0.7, 0.2), 20),
      tail: { angle: 0.2, spread: 0.5 }, head: { dx: 0.2, dy: -0.6, tilt: 0.7, gape: 0.4, eye: 'shut' },
      feet: 'curl', burst: 'none', hackles: 'flat', rest: { kind: 'ground', above: 3 },
    };
    case 3: return {
      dx: 0, dy: 0, pitch: 0.12, up: -1, near: wing(150, 1, 0.1, -0.9), far: farOf(wing(150, 1, 0.1, -0.9), 10),
      tail: { angle: -0.15, spread: 0.7 }, head: { dx: 0.4, dy: -0.9, tilt: 0.9, gape: 0.35, eye: 'shut' },
      feet: 'hang', burst: 'none', hackles: 'flat', rest: { kind: 'ground', above: 0 },
    };
  }
}

function figureOf(species: Species, pose: Pose): Figure {
  switch (pose.kind) {
    case 'walk': return flapFigure(pose.frame);
    case 'idle': return hoverFigure(pose.frame);
    case 'attack': return species === 'king' ? screechFigure(pose.frame) : diveFigure(pose.frame);
    case 'hit': return HIT_FIGURE;
    case 'death': return deathFigure(pose.frame);
  }
}

// ── Painting a figure ────────────────────────────────────────────────────────

/** The body frame of a figure on the grid. */
function frameOf(b: Build, fig: Figure): Frame {
  return { at: { x: b.centre.x + fig.dx * b.u, y: b.centre.y + fig.dy * b.u }, pitch: fig.pitch, up: fig.up };
}

/** The head's own frame: the body's, moved to the neck and turned by the head's tilt. */
function headFrame(b: Build, f: Frame, fig: Figure): Frame {
  const at = place(f, { x: b.head.at.x + fig.head.dx * b.u, y: b.head.at.y + fig.head.dy * b.u });
  return { at, pitch: f.pitch + fig.head.tilt * f.up, up: f.up };
}

/**
 * Paints a bird in three passes. The body, tail, head and beak are painted
 * and cleaned of rasterising noise; the wings go on after the clean-up, the
 * far one only into cells the body left empty, so their drawn feathers keep
 * every cell; the eye goes on last.
 */
function paintBird(b: Build, p: Pose, fig: Figure, ink: Ink): { grid: PixelGrid; eye: Pt | null } {
  const f = frameOf(b, fig);
  const body = makePixelGrid(b.sprite.w, b.sprite.h);
  paintTail(body, b, f, fig, ink);
  if (fig.feet !== 'tuck') paintLeg(body, b, f, fig.feet, ink, 'far');
  shadedEllipse(body, place(f, b.rear.c), b.rear.rx, b.rear.ry, f.pitch, ink.body, -0.15);
  shadedEllipse(body, place(f, b.chest.c), b.chest.rx, b.chest.ry, f.pitch, ink.body, -0.08);
  if (b.ragged === 'torn') paintScruff(body, b, f, ink);
  if (b.regalia === 'bone-crown') paintMantle(body, b, f, fig, ink);
  if (fig.feet !== 'tuck' || b.species === 'king') paintLeg(body, b, f, fig.feet, ink, 'near');
  const h = headFrame(b, f, fig);
  // A crow's hackles are too small to stand up as spikes; only the king's show.
  if (b.species === 'king' && (fig.hackles === 'raised' || b.regalia === 'gold-crown')) paintHackles(body, b, h, ink, fig.hackles);
  shadedEllipse(body, h.at, b.head.r, b.head.r * 0.94, h.pitch, ink.body, 0.04);
  if (b.crest > 0) paintCrest(body, b, h, ink);
  if (ink.face && b.ragged === 'torn') paintFace(body, b, h, ink.face);
  paintBeak(body, b, h, fig.head.gape, ink);
  if (b.regalia !== 'none') paintCrown(body, b, h, fig, ink);
  const g = despeckle(body) as (string | null)[][];

  const far = makePixelGrid(b.sprite.w, b.sprite.h);
  paintWingOf(far, b, f, p, fig, 'far', ink);
  far.forEach((row, y) => row.forEach((c, x) => { if (c && !g[y]![x]) g[y]![x] = c; }));
  paintWingOf(g, b, f, p, fig, 'near', ink);
  if (fig.burst !== 'none') paintBurst(g, b, f, fig.burst, ink);
  return { grid: g, eye: paintEye(g, b, h, fig.head.eye, ink) };
}

/** A wing, near or far: drawn by hand for a crow, laid out feather by feather for the king. */
function paintWingOf(g: PixelGrid, b: Build, f: Frame, p: Pose, fig: Figure, side: 'near' | 'far', ink: Ink): void {
  if (b.species === 'crow') {
    paintCrowWing(g, b, f, crowWingOf(p), side, ink);
    return;
  }
  const w = side === 'near' ? fig.near : fig.far;
  const root = side === 'near' ? b.shoulder : { x: b.shoulder.x + b.farOffset.x, y: b.shoulder.y + b.farOffset.y };
  paintWing(g, f, b.wing, { root, dir: w.dir, reach: w.reach, fold: w.fold, trail: w.trail }, side === 'near' ? ink.wing : ink.farWing);
}

/** The tail: a fan of feathers behind the rump, the middle ones on top. */
function paintTail(g: PixelGrid, b: Build, f: Frame, fig: Figure, ink: Ink): void {
  const root = place(f, b.tail.root);
  const n = b.tail.len.length;
  const order = [...Array(n).keys()].sort((i, j) => Math.abs(j - (n - 1) / 2) - Math.abs(i - (n - 1) / 2));
  for (const i of order) {
    const t = n === 1 ? 0 : i / (n - 1) - 0.5;
    const a = Math.PI + fig.tail.angle + t * fig.tail.spread;
    const len = b.tail.len[i]!;
    // `a` is measured from +x, so cos(a) points back; the y is negated so a
    // positive angle droops the tail.
    const end = place(f, { x: b.tail.root.x + Math.cos(a) * len, y: b.tail.root.y - Math.sin(a) * len });
    stroke(g, root, end, b.tail.w[0], b.tail.w[1], i % 2 === 0 ? ink.tail : ink.tailAlt);
  }
  for (let s = 0; s < b.tail.streamers; s++) {
    const a = Math.PI + fig.tail.angle + (s === 0 ? -0.08 : 0.1);
    const len = Math.max(...b.tail.len) + 4.5 + s;
    const end = place(f, { x: b.tail.root.x + Math.cos(a) * len, y: b.tail.root.y - Math.sin(a) * len });
    stroke(g, root, end, 2, 2, s === 0 ? ink.tail : ink.tailAlt);
  }
}

/** A leg, near or far. Hanging legs dangle with the toes forward; gripping ones reach with the talons open. */
function paintLeg(g: PixelGrid, b: Build, f: Frame, feet: Feet, ink: Ink, side: 'near' | 'far'): void {
  const u = b.u, L = b.legs;
  const off = side === 'far' ? { x: -1.1 * u, y: -0.2 * u } : { x: 0, y: 0 };
  const hip = { x: L.at.x + off.x, y: L.at.y + off.y };
  const t = side === 'far' ? edge(ink.legs.body, ink.legs.dark, ink.legs.dark) : ink.legs;
  const w = L.w;
  const toe = (from: Pt, dir: Pt, len: number): void => {
    stroke(g, place(f, from), place(f, { x: from.x + dir.x * len, y: from.y + dir.y * len }), w, Math.max(2, w - 1), t);
  };
  switch (feet) {
    case 'tuck': {
      // Drawn back along the belly, only the toes showing.
      const ankle = { x: hip.x - 1.6 * u, y: hip.y + 0.7 * u };
      stroke(g, place(f, hip), place(f, ankle), w, w, t);
      return;
    }
    case 'hang': {
      const ankle = { x: hip.x + 0.4 * u, y: hip.y + L.len };
      stroke(g, place(f, hip), place(f, ankle), w, w, t);
      toe(ankle, { x: 1, y: 0.15 }, 1.6 * u);
      toe(ankle, { x: -0.8, y: 0.5 }, 1 * u);
      return;
    }
    case 'grip': {
      const ankle = { x: hip.x + 2.4 * u, y: hip.y + L.len * 0.8 };
      stroke(g, place(f, hip), place(f, ankle), w, w, t);
      toe(ankle, { x: 0.8, y: -0.6 }, 1.5 * u);
      toe(ankle, { x: 1, y: 0.4 }, 1.5 * u);
      toe(ankle, { x: -0.3, y: 1 }, 1.1 * u);
      return;
    }
    case 'curl': {
      const ankle = { x: hip.x + 0.6 * u, y: hip.y + L.len * 0.85 };
      stroke(g, place(f, hip), place(f, ankle), w, w, t);
      toe(ankle, { x: 0.6, y: -0.8 }, 1.1 * u);
      return;
    }
  }
}

/** Torn plumage: tufts standing off the back and the belly. */
function paintScruff(g: PixelGrid, b: Build, f: Frame, ink: Ink): void {
  const u = b.u;
  const tufts: readonly [Pt, Pt, Edge3][] = [
    [{ x: -1.5, y: -3.2 }, { x: -3.4, y: -4.4 }, edge(ink.body.lit, ink.body.mid, ink.body.shade)],
    [{ x: -4.5, y: -2.2 }, { x: -6.6, y: -2.8 }, edge(ink.body.lit, ink.body.mid, ink.body.shade)],
    [{ x: 1.5, y: 3.1 }, { x: 0.2, y: 4.6 }, edge(ink.body.shade, ink.body.shade, ink.body.deep)],
    [{ x: -2.5, y: 2.6 }, { x: -4.2, y: 3.8 }, edge(ink.body.shade, ink.body.shade, ink.body.deep)],
  ];
  for (const [a, c, t] of tufts) {
    stroke(g, place(f, { x: a.x * u, y: a.y * u }), place(f, { x: c.x * u, y: c.y * u }), Math.max(2, Math.round(u)), 2, t);
  }
}

/** Raised hackles: the throat and nape feathers stood up in spikes. The king's ruff is always up. */
function paintHackles(g: PixelGrid, b: Build, h: Frame, ink: Ink, state: 'flat' | 'raised'): void {
  const r = b.head.r;
  const k = state === 'raised' ? 1 : 0.7;
  // Each spike leaves the head's rim and points down and back, longest at the throat.
  const spikes: readonly (readonly [number, number])[] = [[150, 0.55], [128, 0.75], [108, 0.85], [90, 0.8], [74, 0.6]];
  const w = 4;
  spikes.forEach(([a, len], i) => {
    const ang = deg(a);
    const from = place(h, { x: Math.cos(ang) * r * 0.7, y: Math.sin(ang) * r * 0.7 });
    const tipAng = ang + deg(22);
    const to = place(h, { x: Math.cos(ang) * r + Math.cos(tipAng) * r * len * k, y: Math.sin(ang) * r + Math.sin(tipAng) * r * len * k });
    stroke(g, from, to, w, 2, i % 2 ? edge(ink.body.lit, ink.body.shade, ink.body.deep) : edge(ink.body.hi, ink.body.mid, ink.body.deep));
  });
}

/** The white crow's crest: three spikes swept back off the crown. */
function paintCrest(g: PixelGrid, b: Build, h: Frame, ink: Ink): void {
  const r = b.head.r;
  for (const [a, len] of [[-110, 3.6], [-135, 4.2], [-158, 3.4]] as const) {
    const ang = deg(a);
    const from = place(h, { x: Math.cos(ang) * r * 0.7, y: Math.sin(ang) * r * 0.7 });
    const to = place(h, { x: Math.cos(ang - 0.35) * (r + len), y: Math.sin(ang - 0.35) * (r + len) });
    stroke(g, from, to, 2, 2, edge(ink.body.hi, ink.body.lit, ink.body.shade));
  }
}

/** The carrion birds' bare face: pale skin round the base of the beak. */
function paintFace(g: PixelGrid, b: Build, h: Frame, face: Ramp): void {
  const r = b.head.r;
  shadedEllipse(g, place(h, { x: r * 0.72, y: r * 0.12 }), r * 0.5, r * 0.55, h.pitch, face, 0.1);
}

/**
 * The beak: an upper mandible with a hooked tip and a lower one that swings
 * open about the gape, with the mouth's dark inside between them.
 */
function paintBeak(g: PixelGrid, b: Build, h: Frame, gape: number, ink: Ink): void {
  const r = b.head.r, L = b.beak.len, D = b.beak.depth;
  const base = r * 0.62;
  const hinge = { x: base, y: D * 0.18 };
  const open = gape * 0.6;
  const rot = (p: Pt): Pt => {
    const c = Math.cos(open), s = Math.sin(open);
    const dx = p.x - hinge.x, dy = p.y - hinge.y;
    return { x: hinge.x + dx * c - dy * s, y: hinge.y + dx * s + dy * c };
  };
  const upper: Pt[] = [
    { x: base, y: -D * 0.62 }, { x: base + L * 0.45, y: -D * 0.45 }, { x: base + L, y: D * 0.05 },
    { x: base + L * 0.92, y: D * 0.42 }, { x: base + L * 0.7, y: D * 0.18 }, hinge,
  ].map((p) => place(h, p));
  const lower: Pt[] = [
    hinge, { x: base + L * 0.8, y: D * 0.28 }, { x: base + L * 0.55, y: D * 0.62 }, { x: base, y: D * 0.62 },
  ].map((p) => place(h, rot(p)));
  if (gape > 0.15) {
    const mouth = [hinge, { x: base + L * 0.7, y: D * 0.18 }, rot({ x: base + L * 0.7, y: D * 0.3 })].map((p) => place(h, p));
    fillPoly(g, mouth, () => ink.mouth);
  }
  fillPoly(g, lower, () => ink.beak.dark);
  const top = place(h, { x: base, y: -D * 0.62 }).y;
  fillPoly(g, upper, (_x, y) => (y + 0.5 - top < D * 0.38 ? ink.beak.lit : ink.beak.body));
}

/** The eye: a dark socket with a lit iris. Returns its cell, or null when shut. */
function paintEye(g: PixelGrid, b: Build, h: Frame, state: Eye, ink: Ink): Pt | null {
  const c = place(h, b.eyeAt);
  const n = b.eyeSize;
  const x0 = Math.round(c.x - n / 2), y0 = Math.round(c.y - n / 2);
  switch (state) {
    case 'open':
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) setPixel(g, x0 + x, y0 + y, ink.eye.pupil);
      setPixel(g, x0 + n - 1, y0, ink.eye.iris);
      if (n > 2) setPixel(g, x0 + n - 2, y0, ink.eye.iris);
      return { x: x0 + n - 1, y: y0 };
    case 'shut':
      for (let x = 0; x < n; x++) setPixel(g, x0 + x, y0 + n - 1, ink.body.deep);
      for (let x = 0; x < n; x++) setPixel(g, x0 + x, y0 + n - 2, ink.body.shade);
      return null;
    case 'wince':
      for (let x = 0; x < n; x++) setPixel(g, x0 + x, y0 + (x % 2), ink.body.deep);
      setPixel(g, x0, y0 + n - 1, ink.body.deep);
      return null;
  }
}

/** The king's crown: gold points with a ruby band, or a ring of bone tines. Rides the head's tilt. */
function paintCrown(g: PixelGrid, b: Build, h: Frame, fig: Figure, ink: Ink): void {
  const r = b.head.r;
  const band = (y: number): Pt[] => [
    { x: -r * 0.75, y: y - r * 0.3 }, { x: r * 0.55, y: y - r * 0.3 }, { x: r * 0.5, y }, { x: -r * 0.7, y },
  ];
  const by = -r * 0.62;
  if (b.regalia === 'gold-crown') {
    const pts = [-0.6, -0.15, 0.3];
    pts.forEach((px, i) => {
      const hgt = r * (i === 1 ? 0.95 : 0.72);
      const tri = [
        { x: px * r - r * 0.26, y: by - r * 0.25 }, { x: px * r + r * 0.26, y: by - r * 0.25 }, { x: px * r - r * 0.04, y: by - r * 0.25 - hgt },
      ].map((p) => place(h, p));
      fillPoly(g, tri, (x) => (x + 0.5 < place(h, { x: px * r - r * 0.04, y: 0 }).x ? ink.crown.lit : ink.crown.mid));
      const tip = place(h, { x: px * r - r * 0.04, y: by - r * 0.25 - hgt });
      paintGem(g, tip, ink.jewel, 2);
    });
    const bandPts = band(by).map((p) => place(h, p));
    const top = Math.min(...bandPts.map((p) => p.y));
    fillPoly(g, bandPts, (_x, y) => (y + 0.5 - top < 1.6 ? ink.crown.hi : y + 0.5 - top < 3 ? ink.crown.lit : ink.crown.shade));
    paintGem(g, place(h, { x: -r * 0.15, y: by - r * 0.15 }), ink.jewel, 3);
    return;
  }
  // Bone tines of uneven height, leaning back, and a red rag knotted round them.
  const tines: readonly [number, number, number][] = [[-0.65, 0.8, -0.4], [-0.25, 1.15, -0.2], [0.15, 0.7, 0.05], [0.45, 0.5, 0.25]];
  for (const [px, hgt, lean] of tines) {
    const from = place(h, { x: px * r, y: by - r * 0.1 });
    const to = place(h, { x: px * r + lean * r, y: by - r * 0.1 - hgt * r });
    stroke(g, from, to, 4, 2, edge(ink.crown.hi, ink.crown.lit, ink.crown.shade));
  }
  const bandPts = band(by).map((p) => place(h, p));
  fillPoly(g, bandPts, () => ink.crown.mid);
  const sway = fig.rest.kind === 'air' ? fig.dy * 0.6 : 0;
  const knot = place(h, { x: -r * 0.75, y: by - r * 0.12 });
  for (const [dx, dy, t] of [[-1.5, 0.5, ink.cloth.lit], [-1.2, 1.1, ink.cloth.mid]] as const) {
    stroke(g, knot, place(h, { x: -r * 0.75 + dx * r, y: by + (dy + sway * 0.2) * r }), 4, 2, edge(ink.cloth.hi, t, ink.cloth.deep));
  }
}

/** A cut stone: lit top-left, dark bottom-right, `n` cells square. */
function paintGem(g: PixelGrid, c: Pt, t: Edge3, n: number): void {
  const x0 = Math.round(c.x - n / 2), y0 = Math.round(c.y - n / 2);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    setPixel(g, x0 + x, y0 + y, x + y === 0 ? t.lit : x + y >= 2 * (n - 1) ? t.dark : t.body);
  }
}

/** The carrion king's mantle: a tattered crimson rag over the shoulders, its hem torn into tongues. */
function paintMantle(g: PixelGrid, b: Build, f: Frame, fig: Figure, ink: Ink): void {
  const u = b.u;
  const flutter = fig.rest.kind === 'air' ? fig.dy * 0.5 : 0;
  const pts: Pt[] = [
    { x: 4.6, y: -3.3 }, { x: 1.5, y: -3.7 }, { x: -2.5, y: -3.2 }, { x: -5.4, y: -1.4 + flutter },
    { x: -4.6, y: 0.2 + flutter }, { x: -3.6, y: -0.6 + flutter }, { x: -2.6, y: 1.2 + flutter },
    { x: -1.5, y: 0 }, { x: -0.2, y: 1.9 }, { x: 1, y: 0.4 }, { x: 2.3, y: 1.6 }, { x: 3.4, y: 0 }, { x: 5.2, y: 0.6 },
  ].map((p) => place(f, { x: p.x * u, y: p.y * u }));
  const top = Math.min(...pts.map((p) => p.y)), bottom = Math.max(...pts.map((p) => p.y));
  const left = Math.min(...pts.map((p) => p.x)), right = Math.max(...pts.map((p) => p.x));
  fillPoly(g, pts, (x, y) => {
    const ty = (y + 0.5 - top) / (bottom - top), tx = (x + 0.5 - left) / (right - left);
    const i = 0.75 - ty * 0.9 - tx * 0.25 + ((x + y) % 7 === 0 ? -0.2 : 0);
    return i > 0.5 ? ink.cloth.lit : i > 0.15 ? ink.cloth.mid : i > -0.2 ? ink.cloth.shade : ink.cloth.deep;
  });
}

/** Loose feathers in the air: a few on a hit, a cloud on the death blow. */
function paintBurst(g: PixelGrid, b: Build, f: Frame, burst: Burst, ink: Ink): void {
  const u = b.u;
  const spots: readonly [number, number, number][] = burst === 'hit'
    ? [[-9, -6, -30], [-11, 2, 15], [8, -8, 40]]
    : [[-10, -7, -30], [3, -10, 40], [-12, 1, 15], [11, 4, -50], [-4, 8, 70]];
  const t = edge(ink.body.hi, ink.body.mid, ink.body.deep);
  for (const [x, y, a] of spots) {
    const c = { x: f.at.x + x * u, y: f.at.y + y * u * 0.8 };
    const ang = deg(a);
    const half = 1.1 * Math.max(1, u * 0.8);
    stroke(g, { x: c.x - Math.cos(ang) * half, y: c.y - Math.sin(ang) * half }, { x: c.x + Math.cos(ang) * half, y: c.y + Math.sin(ang) * half }, Math.max(2, Math.round(u)), 2, t);
  }
}

/** Which way up a hand-drawn wing is stamped. */
type Stamped = 'upright' | 'inverted';

/** The hand-drawn wing a crow wears in a pose, and which way up. */
function crowWingOf(p: Pose): readonly [WingPosition, Stamped] {
  switch (p.kind) {
    case 'walk': return [(['up', 'upBack', 'level', 'down', 'rising', 'folded'] as const)[p.frame], 'upright'];
    case 'idle': return [(['up', 'upBack', 'rising', 'upBack'] as const)[p.frame], 'upright'];
    case 'attack': return [(['up', 'tucked', 'upBack', 'brake'] as const)[p.frame], 'upright'];
    case 'hit': return ['upBack', 'upright'];
    // Upside down in the fall, the wing streams up off the belly; on the
    // ground it lies spread behind.
    case 'death': return [(['up', 'upBack', 'down', 'level'] as const)[p.frame], p.frame === 2 ? 'inverted' : 'upright'];
  }
}

/**
 * Stamps a hand-drawn crow wing on the shoulder. The far wing is the same
 * drawing a step darker and a cell up and ahead, so its fingers show past the
 * near ones. A wing stamped inverted is mirrored top to bottom about its
 * shoulder. A wing with a tip colour (the ash crow's soot) wears it on the
 * fingers.
 */
function paintCrowWing(g: PixelGrid, b: Build, f: Frame, [at, way]: readonly [WingPosition, Stamped], side: 'near' | 'far', ink: Ink): void {
  const stamp = CROW_WINGS[at];
  const flip = way === 'inverted';
  const rows = flip ? [...stamp.rows].reverse() : stamp.rows;
  const sy = flip ? stamp.rows.length - 1 - stamp.shoulder.y : stamp.shoulder.y;
  const root = place(f, side === 'near' ? b.shoulder : { x: b.shoulder.x + b.farOffset.x, y: b.shoulder.y + b.farOffset.y });
  const r = side === 'near' ? ink.wing.coverts : darker(ink.wing.coverts);
  const lit = side === 'near' ? ink.wing.primary.lit : r.lit;
  const torn = b.ragged === 'torn';
  const colour: Record<string, string | null> = {
    L: r.hi, l: r.lit, c: r.mid, C: r.shade, f: ink.wing.tip ?? lit, F: r.shade, D: r.deep,
    x: torn ? null : r.shade, y: torn ? r.deep : null,
  };
  const x0 = Math.round(root.x) - stamp.shoulder.x, y0 = Math.round(root.y) - sy;
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const ch = row[dx]!;
      if (ch === '.') continue;
      const c = colour[ch];
      if (c === undefined) throw new Error(`crow wing has no colour for '${ch}'`);
      if (c) setPixel(g, x0 + dx, y0 + dy, c);
    }
  });
}

// ── The builder ──────────────────────────────────────────────────────────────

/** Moves every row down by `dy` (up if negative); rows pushed off the grid are lost. */
function shiftRows(g: PixelGrid, dy: number): PixelGrid {
  if (dy === 0) return g;
  const h = g.length, w = g[0]?.length ?? 0;
  const out = makePixelGrid(w, h) as (string | null)[][];
  for (let y = 0; y < h; y++) {
    const src = g[y - dy];
    if (src) out[y] = src.slice();
  }
  return out;
}

const lowestRow = (g: PixelGrid): number => {
  for (let y = g.length - 1; y >= 0; y--) if (g[y]!.some((c) => c !== null)) return y;
  return -1;
};

interface Built { readonly grid: PixelGrid; readonly eye: Pt | null }

function buildBird(b: Build, pose: Pose, ink: Ink): Built {
  const fig = figureOf(b.species, pose);
  const painted = paintBird(b, pose, fig, ink);
  let g = painted.grid;
  let eye = painted.eye;
  if (fig.rest.kind === 'ground') {
    // Dropped so its lowest cell lands `above` body units over the ground row.
    const dy = b.ground - Math.round(fig.rest.above * b.u) - lowestRow(g);
    g = shiftRows(g, dy);
    if (eye) eye = { x: eye.x, y: eye.y + dy };
  }
  return { grid: rimOutline(g, ink.rim), eye };
}


/** Memoizes a bird's built poses, keyed by everything that varies. */
function memoBirds<K extends string>(build: (kind: K, pose: Pose, look: Look) => Built): (kind: K, pose: Pose, look: Look) => Built {
  const cache = new Map<string, Built>();
  return (kind, pose, look) => {
    const key = `${kind}|${look}|${poseKey(pose)}`;
    let got = cache.get(key);
    if (!got) {
      got = build(kind, pose, look);
      cache.set(key, got);
    }
    return got;
  };
}

const crowBuilt = memoBirds<CrowKind>((kind, pose, look) => buildBird(crowBuild(kind, look), pose, CROW_INKS[kind][look]));
const kingBuilt = memoBirds<'crowking'>((_kind, pose, look) => buildBird(kingBuild(look), pose, KING_INKS[look]));

/** A grid cell as pixels from the origin, facing +x. */
const fromOrigin = (sprite: { readonly w: number }, originRow: number, c: Pt | null): Pt | null =>
  c ? { x: c.x + 0.5 - sprite.w / 2, y: c.y + 0.5 - originRow } : null;

/** The black and the white crow. */
export const CROW_ART: BirdArt<CrowKind> = {
  name: 'crow',
  sprite: CROW_SPRITE,
  originRow: CROW_ORIGIN_ROW,
  grid: (kind, pose, look) => crowBuilt(kind, pose, look).grid,
  eye: (kind, pose, look) => fromOrigin(CROW_SPRITE, CROW_ORIGIN_ROW, crowBuilt(kind, pose, look).eye),
};

/** The crow king. One kind. */
export const KING_ART: BirdArt<'crowking'> = {
  name: 'crowking',
  sprite: KING_SPRITE,
  originRow: KING_ORIGIN_ROW,
  grid: (kind, pose, look) => kingBuilt(kind, pose, look).grid,
  eye: (kind, pose, look) => fromOrigin(KING_SPRITE, KING_ORIGIN_ROW, kingBuilt(kind, pose, look).eye),
};

// ── Picking a pose ───────────────────────────────────────────────────────────

/** Pixels out from its target at which an aggro crow starts its dive. */
export const DIVE_RANGE_PX = 72;
/** The contact range a crow pecks at (`updateCrows`: `dist < 14`). */
export const PECK_RANGE_PX = 14;

/**
 * Where a crow is in its attack: cruising, closing on its target (and how
 * far into the dive), or just after a peck landed.
 */
export type Dive =
  | { readonly kind: 'cruise' }
  | { readonly kind: 'closing'; readonly distPx: number }
  | { readonly kind: 'pecked'; readonly secsAgo: number };

/** What a runtime knows about one crow. */
export interface CrowState {
  readonly hurt: Hurt;
  readonly dive: Dive;
  /** MOVING in flight; STILL when something holds it in the air (a net). */
  readonly motion: Motion;
  /** The crow's flap phase, radians, 2π a wingbeat. */
  readonly wingPhase: number;
  /** Seconds on a steady clock, for the hover. */
  readonly clock: number;
}

/** A crow's pose. A hit beats a dive, a dive beats flight, as for a hero. */
export function crowPose(s: CrowState): Pose {
  const attack = s.dive.kind === 'cruise' ? NO_ATTACK
    : s.dive.kind === 'pecked' ? release(s.dive.secsAgo)
    : s.dive.distPx >= DIVE_RANGE_PX ? NO_ATTACK
    : windup(Math.max(0, Math.min(0.999, 1 - (s.dive.distPx - PECK_RANGE_PX) / (DIVE_RANGE_PX - PECK_RANGE_PX))));
  return selectPose({ life: ALIVE, hurt: s.hurt, attack, motion: s.motion, walkPhase: s.wingPhase, clock: s.clock });
}

/** Seconds a shot crow takes to fall, lie still and fade. */
export const CROW_FALL_SECS = 1.3;
/** Seconds of that the body takes to fade, at the end. */
export const CROW_FADE_SECS = 0.35;

/** The pose of a crow `secsDown` after it was killed. */
export function crowFallPose(secsDown: number): Pose {
  return { kind: 'death', frame: Math.min(DEATH_FRAMES - 1, Math.max(0, Math.floor(secsDown / DEATH_FRAME_SECS))) as DeathFrame };
}

/** How opaque a fallen crow is `secsDown` after it was killed: whole, then fading out. */
export function crowFallAlpha(secsDown: number): number {
  return Math.max(0, Math.min(1, (CROW_FALL_SECS - secsDown) / CROW_FADE_SECS));
}

/**
 * What the crow king is doing, as far as his body shows it: flying, dazed,
 * gathering for a screech (and how far into the gather), or screeching.
 */
export type KingAct =
  | { readonly kind: 'fly' }
  | { readonly kind: 'dazed' }
  | { readonly kind: 'gather'; readonly frac: number }
  | { readonly kind: 'screech'; readonly frac: number };

/** Seconds before a screech that the king starts gathering for it. */
export const KING_GATHER_SECS = 0.5;
/** Seconds each frame of the king's fall is held: slower than a crow's, he is heavier. */
export const KING_DEATH_FRAME_SECS = 0.2;

export interface KingState {
  readonly life: Life;
  readonly hurt: Hurt;
  readonly act: KingAct;
  readonly wingPhase: number;
  readonly clock: number;
}

/**
 * The king's pose. Unlike a hero's, a screech beats a hit: it is the tell the
 * player reads to step out of range, and an arrow landing on him must not
 * hide it.
 */
export function kingPose(s: KingState): Pose {
  if (s.life.kind === 'down') {
    return { kind: 'death', frame: Math.min(DEATH_FRAMES - 1, Math.floor(Math.max(0, s.life.secsDown) / KING_DEATH_FRAME_SECS)) as DeathFrame };
  }
  switch (s.act.kind) {
    case 'gather': return { kind: 'attack', frame: s.act.frac < 0.5 ? 0 : 1 };
    case 'screech': return { kind: 'attack', frame: s.act.frac < 0.7 ? 2 : 3 };
    case 'dazed':
    case 'fly':
      break;
  }
  // A blow older than the recoil falls through, so a dazed king hovers again.
  if (s.hurt.kind === 'struck' && s.hurt.secsAgo < HIT_POSE_SECS) return { kind: 'hit' };
  if (s.act.kind === 'dazed') {
    return { kind: 'idle', frame: (Math.floor(Math.max(0, s.clock) / IDLE_FRAME_SECS) % IDLE_FRAMES) as IdleFrame };
  }
  const cycle = ((s.wingPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return { kind: 'walk', frame: Math.min(WALK_FRAMES - 1, Math.floor(cycle / ((Math.PI * 2) / WALK_FRAMES))) as WalkFrame };
}

// ── Constructors, for the JavaScript runtime ─────────────────────────────────
//
// `game.js` is JavaScript, where a literal `{ kind: 'closing' }` widens to a
// string and no longer matches the union. These keep it exact.

export const CRUISE: Dive = { kind: 'cruise' };
export const closing = (distPx: number): Dive => ({ kind: 'closing', distPx });
export const pecked = (secsAgo: number): Dive => ({ kind: 'pecked', secsAgo });
export const FLY: KingAct = { kind: 'fly' };
export const DAZED: KingAct = { kind: 'dazed' };
export const gather = (frac: number): KingAct => ({ kind: 'gather', frac });
export const screech = (frac: number): KingAct => ({ kind: 'screech', frac });

/** Every pose by its key, for a caller that names poses by key (the sprite-grid registry). */
export const POSE_BY_KEY: ReadonlyMap<string, Pose> = new Map(ALL_POSES.map((p) => [poseKey(p), p]));
