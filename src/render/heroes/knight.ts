/**
 * The knight, in profile facing +x, in every pose, in two looks and two kinds.
 *
 * 42x50 cells, 1.4x the 30x36 he shipped at. The feet stand on the same ground
 * point as before: the soles are on row 48, twelve rows under the origin row,
 * as row 34 was under row 22. The knight always stood four rows lower than the
 * other heroes, and he still does. The hitbox is unchanged.
 *
 * The two looks differ in design, not only in colour:
 *
 * - **A, the polished knight.** Bright steel plate, a flat-topped great helm
 *   with a brass cross on its face and a horsehair plume, a laminated plate
 *   skirt, and a heater shield. The team trim is the plume and the chevron on
 *   the shield.
 * - **B, the black knight.** Blackened plate edged in bronze, a pointed
 *   bascinet with a snouted visor over a mail cape, an oxblood tabard over the
 *   cuirass, and a tall kite shield. The team trim is the cross on the tabard
 *   and the cross on the shield.
 *
 * Each look comes in two kinds: `normal`, and `fireSword`, the armour heated
 * while the fire sword burns. Kind changes the metal's colours only.
 *
 * Plate is shaded, not painted tone by tone: each plate is a run of row spans,
 * and each cell takes its tone from the surface normal of a cylinder or a dome
 * under a light from the upper left (`toneAt`). Every plate on the body is lit
 * by the same rule, so the spec line, the core shadow and the reflected light
 * at the rim sit where they belong whatever the pose does to the plate.
 *
 * Plate legs keep the playbook's read: a cuisse, a knee cop, a greave and a
 * sabaton, and the knee is the widest part of the leg. The far leg, the far
 * arm and the far shoulder are a tone darker than the near side, so the two
 * sides never fuse into one slab.
 *
 * The spear arm and the weapon are not baked: they turn to the aim and extend
 * through a thrust. `src/render/knight-weapon.ts` paints them from the rig
 * that `KNIGHT_ARTS[kind].rig` gives for each pose.
 */

import { makePixelGrid, setPixel, selectiveOutline, type PixelGrid } from '../pixel-grid';
import type { Pose, WalkFrame, IdleFrame, AttackFrame, DeathFrame } from '../pose';
import { memoGrids, type HeroArt } from './hero-art';
import { LOOKS, lookFor, type Look } from './looks';

export const KNIGHT_SPRITE = { w: 42, h: 50 } as const;

/** The grid row on the body's origin. The soles stand on row 48, twelve below it. */
export const KNIGHT_ORIGIN_ROW = 36;

/** The row the soles stand on. */
const GROUND = 48;

/** The two palettes a knight is drawn in: his own steel, and steel heated by the fire sword. */
export const KNIGHT_KINDS = ['normal', 'fireSword'] as const;
export type KnightKind = (typeof KNIGHT_KINDS)[number];

// ── Palettes ───────────────────────────────────────────────────────────────
//
// Metal is five letters, darkest first: `B b a A W` for the near side. The
// shading below picks among them by surface normal. `*`, `#` and `+` are the
// team trim, its shade and its light, filled in per call.

type Palette = Readonly<Record<string, string>>;

/** Metal ramps, darkest to the spec. */
const STEEL: Record<Look, Record<KnightKind, readonly string[]>> = {
  a: {
    normal: ['#2C3346', '#4E5A72', '#7C8AA4', '#B4C0D4', '#EEF4FF'],
    fireSword: ['#4A1C0E', '#7E3418', '#B85A26', '#E8923E', '#FFE2A0'],
  },
  b: {
    normal: ['#15171E', '#262A34', '#3C424F', '#5C6474', '#A2AABA'],
    fireSword: ['#22100C', '#3E1A10', '#6A2A14', '#A4421C', '#F28A3A'],
  },
};

const COMMON = {
  // Eye slit and its glint.
  x: '#08090E', e: '#F2F6FF',
  // Leather straps and the belt.
  l: '#6A4426', L: '#3E2614',
};

const PALETTES: Record<Look, Palette> = {
  a: {
    ...COMMON,
    // Brass: the face cross, the crest holder, the rivets.
    g: '#F0CC62', G: '#B88A2E', h: '#6E4E16',
    // The shield's field: argent enamel, three tones.
    v: '#F2EEE2', V: '#C8C2B0', u: '#8E8878',
  },
  b: {
    ...COMMON,
    // Bronze edging.
    g: '#D9A55A', G: '#9A6A2A', h: '#5A3A14',
    // Mail, two tones and the gaps between rings.
    m: '#8A909C', M: '#5A606C', n: '#30343C',
    // The tabard: oxblood wool.
    c: '#9A3030', C: '#6E1E22', k: '#461218',
    // The shield's field: black leather over wood.
    v: '#3A3036', V: '#2A2228', u: '#1C161A',
  },
};

/** The trim, a shade of it and a light of it, so a plume or a cross can turn. */
function withTrim(pal: Palette, trim: string): Palette {
  return { ...pal, '*': trim, '#': mixHex(trim, '#000000', 0.42), '+': mixHex(trim, '#FFFFFF', 0.45) };
}

/** A `#rrggbb` colour moved `t` of the way to another. */
function mixHex(a: string, b: string, t: number): string {
  let out = '#';
  for (let i = 1; i < 7; i += 2) {
    const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16);
    out += Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  }
  return out;
}

/** What one build paints with: the look's palette with the trim, and the metal ramp for the kind. */
interface Ink {
  readonly pal: Palette;
  /** Metal, darkest to the spec. */
  readonly steel: readonly string[];
  /** Where the light comes from, in the frame the plates are painted in. */
  readonly light: Light;
}

// ── Shading ──────────────────────────────────────────────────────────────────

/** A point in grid cells. */
interface Cell { readonly x: number; readonly y: number }

/** One row of a plate: its row and its first and last filled column. */
interface Span { readonly y: number; readonly l: number; readonly r: number }

/** How a plate curves, which decides how the light falls across it. */
type Surface =
  /** Round across, straight down: a greave, a vambrace. */
  | 'cylinder'
  /** Round both ways: a helm, a knee cop, a pauldron, a breastplate. */
  | 'dome';

/** Which side of the body a plate is on. The far side is a tone darker and never takes the spec. */
type Side = 'near' | 'far';

/** A light direction, normalised. */
interface Light { readonly x: number; readonly y: number; readonly z: number }

function lightFrom(x: number, y: number, z: number): Light {
  const n = Math.hypot(x, y, z);
  return { x: x / n, y: y / n, z: z / n };
}

/** The light, from the upper left and toward the viewer. */
const LIGHT = lightFrom(-0.55, -0.5, 0.67);

/**
 * The same light for a body painted standing and then laid on its back. The
 * quarter turn that lays him down carries the light round with it, so the
 * standing body is lit from the upper right to come out lit from the upper left.
 */
const LIGHT_LAID = lightFrom(0.5, -0.55, 0.67);

/**
 * The metal tone at a point on a plate, 0 (darkest) to 4 (spec).
 *
 * `u` runs 0 to 1 across the plate and `v` 0 to 1 down it. Polished metal is
 * banded rather than smooth: a narrow spec line, broad mid tones, a core
 * shadow, and reflected light at the far rim so the edge does not die into the
 * outline.
 */
function toneAt(u: number, v: number, surface: Surface, light: Light): number {
  const nx = Math.max(-0.97, Math.min(0.97, u * 2 - 1));
  const ny = surface === 'dome' ? Math.max(-0.9, Math.min(0.9, (v * 2 - 1) * 0.85)) : 0;
  const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
  const d = nx * light.x + ny * light.y + nz * light.z;
  const tone = d > 0.9 ? 4 : d > 0.62 ? 3 : d > 0.3 ? 2 : d > -0.05 ? 1 : 0;
  // Reflected light: the rim facing away picks up the ground's bounce.
  return tone === 0 && nx * light.x > 0.4 ? 1 : tone;
}

/** Paints a plate from its spans, every cell shaded by `toneAt`. */
function plate(g: PixelGrid, spans: readonly Span[], surface: Surface, side: Side, ink: Ink): void {
  if (spans.length === 0) return;
  const top = spans[0]!.y, bottom = spans[spans.length - 1]!.y;
  for (const s of spans) {
    const v = bottom === top ? 0.5 : (s.y - top) / (bottom - top);
    for (let x = s.l; x <= s.r; x++) {
      const u = (x - s.l + 0.5) / (s.r - s.l + 1);
      let t = toneAt(u, v, surface, ink.light);
      if (side === 'far') t = Math.max(0, Math.min(2, t - 1));
      setPixel(g, x, s.y, ink.steel[t]!);
    }
  }
}

/** Spans for a run of rows, each from `l(y)` to `r(y)`. */
function spansOf(y0: number, y1: number, l: (y: number) => number, r: (y: number) => number): Span[] {
  const out: Span[] = [];
  for (let y = y0; y <= y1; y++) out.push({ y, l: Math.round(l(y)), r: Math.round(r(y)) });
  return out;
}

/** Spans for a limb segment `w` cells wide from `a` to `b`, row by row. */
function limbSpans(a: Cell, b: Cell, w: number): Span[] {
  const out: Span[] = [];
  const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  for (let y = y0; y <= y1; y++) {
    const t = y1 === y0 ? 0.5 : (y - a.y) / (b.y - a.y);
    const c = a.x + (b.x - a.x) * t;
    const l = Math.round(c - w / 2);
    out.push({ y, l, r: l + w - 1 });
  }
  return out;
}

/** An ellipse as spans: a knee cop, a pauldron, a helm's skull. */
function ellipseSpans(cx: number, cy: number, rx: number, ry: number): Span[] {
  const out: Span[] = [];
  for (let y = Math.ceil(cy - ry); y <= Math.floor(cy + ry); y++) {
    const k = 1 - ((y - cy) / ry) ** 2;
    if (k < 0) continue;
    const half = rx * Math.sqrt(k);
    out.push({ y, l: Math.round(cx - half), r: Math.round(cx + half) - 1 });
  }
  return out;
}

/** Stamps letter rows into the grid. `.` is transparent; any other letter must be in the palette. */
function stamp(g: PixelGrid, rows: readonly string[], x: number, y: number, pal: Palette): void {
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const ch = row[dx]!;
      if (ch === '.') continue;
      const c = pal[ch];
      if (!c) throw new Error(`knight palette has no colour for '${ch}'`);
      setPixel(g, x + dx, y + dy, c);
    }
  });
}

/** A rectangle of one colour. */
function rect(g: PixelGrid, x: number, y: number, w: number, h: number, c: string): void {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) setPixel(g, xx, yy, c);
}

// ── The figure: where everything is in a pose ─────────────────────────────────

/** One leg: the hip it hangs from, the ankle, and how far the knee comes forward. */
interface Leg { readonly hip: Cell; readonly ankle: Cell; readonly knee: number }

/** Where the shield is held. */
type Guard =
  /** Carried at the side, in front of the belly. */
  | 'carry'
  /** Up before the chest, braced for a charge. */
  | 'brace'
  /** Up over the face, for a blow taken. */
  | 'cover'
  /** Swung out low and back, the body opened by a lunge. */
  | 'open'
  /** Hanging off a slack arm, falling. */
  | 'slack';

/** Everything that moves between poses, as numbers. The painters read only this. */
interface Figure {
  /** Rows the whole upper body sits lower than standing. */
  readonly drop: number;
  /** Columns the shoulders sit forward of the hips; negative leans back. */
  readonly lean: number;
  /** Rows the chest rises on a breath. */
  readonly breath: number;
  readonly back: Leg;
  readonly front: Leg;
  readonly guard: Guard;
  /** Rows the shield lags behind the body's bob. */
  readonly shieldLag: number;
  /** Columns the plume or the tabard hem trails behind its rest. */
  readonly sway: number;
  /** Rows the plume lifts: up when he drops fast, down when he rises. */
  readonly lift: number;
  /** The eye in the slit: open, or the glint gone (a blink, a wince, a death). */
  readonly eye: 'open' | 'shut';
  /** Columns and rows the helm sits off its rest: a duck, a slump. */
  readonly head: Cell;
  /** The spear elbow, from where it hangs at rest. */
  readonly elbow: Cell;
}

/** Hip row, standing. */
const HIP_Y = 31;
const HIP_BACK = 18;
const HIP_FRONT = 23;
/** The ankle row: the sabaton's top, two rows above the sole. */
const ANKLE_Y = GROUND - 2;
/** Where the feet stand at rest in the walk, and how far each throws. */
const STANCE_BACK = 13;
const STANCE_FRONT = 29;
const THROW = 3;
/** Feet in the idle stance. */
const IDLE_BACK = 15;
const IDLE_FRONT = 27;

const STILL_ELBOW: Cell = { x: 0, y: 0 };

/** Contact at 0 and 3, where the body is lowest; the moving foot lifts as it comes through. */
const WALK_SWING = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;
const WALK_LIFT_BACK = [0, 3, 2, 0, 0, 0] as const;
const WALK_LIFT_FRONT = [0, 0, 0, 0, 3, 2] as const;
const WALK_DROP = [1, 0, 0, 1, 0, 0] as const;

function walkFigure(f: WalkFrame): Figure {
  const swing = Math.round(WALK_SWING[f] * THROW);
  const drop = WALK_DROP[f];
  const liftB = WALK_LIFT_BACK[f], liftF = WALK_LIFT_FRONT[f];
  // Everything loose lags the body by a frame: the plume, the hem, the shield.
  const prev = (f + 5) % 6;
  return {
    drop, lean: 0, breath: 0, guard: 'carry', eye: 'open', head: { x: 0, y: 0 },
    back: { hip: { x: HIP_BACK, y: HIP_Y + drop }, ankle: { x: STANCE_BACK - swing, y: ANKLE_Y - liftB }, knee: liftB },
    front: { hip: { x: HIP_FRONT, y: HIP_Y + drop }, ankle: { x: STANCE_FRONT + swing, y: ANKLE_Y - liftF }, knee: liftF },
    shieldLag: WALK_DROP[prev]!,
    sway: Math.round(WALK_SWING[prev]! * 1.5),
    lift: WALK_DROP[prev]! ? -1 : 0,
    // The spear arm swings a little against the front leg.
    elbow: { x: -Math.round(WALK_SWING[f] * 1), y: 0 },
  };
}

function idleFigure(f: IdleFrame): Figure {
  // In, held, out, rest. The chest rises a row on the in-breath, the plume
  // settles a beat behind it, and the glint in the slit goes out on the last.
  const breath = f === 1 || f === 2 ? 1 : 0;
  return {
    drop: 0, lean: 0, breath, guard: 'carry', eye: f === 3 ? 'shut' : 'open', head: { x: 0, y: 0 },
    back: { hip: { x: HIP_BACK, y: HIP_Y }, ankle: { x: IDLE_BACK, y: ANKLE_Y }, knee: 0 },
    front: { hip: { x: HIP_FRONT, y: HIP_Y }, ankle: { x: IDLE_FRONT, y: ANKLE_Y }, knee: 0 },
    shieldLag: f === 2 ? 1 : 0,
    sway: f === 2 || f === 3 ? 1 : 0,
    lift: f === 1 ? 1 : 0,
    elbow: STILL_ELBOW,
  };
}

/**
 * The attack, as the body.
 *
 * 0 gathers: the weight goes back and the spear arm draws in. 1 crouches into
 * the charge with the shield coming up. 2 is the full brace, low behind the
 * shield, the back leg driven out. 3 is the lunge, the strike of a thrust and
 * the whole of a dash: the body thrown over the front knee, the back leg
 * straight behind, the shield swung open and the plume streaming.
 */
function attackFigure(f: AttackFrame): Figure {
  const at = <T>(xs: readonly [T, T, T, T]): T => xs[f];
  const drop = at([1, 2, 3, 2] as const);
  return {
    drop, lean: at([-1, 1, 2, 4] as const), breath: 0, eye: 'open', head: { x: 0, y: 0 },
    guard: at(['carry', 'brace', 'brace', 'open'] as const),
    back: { hip: { x: HIP_BACK, y: HIP_Y + drop }, ankle: { x: at([14, 12, 10, 8] as const), y: ANKLE_Y }, knee: at([1, 0, 0, -1] as const) },
    front: { hip: { x: HIP_FRONT, y: HIP_Y + drop }, ankle: { x: at([28, 30, 31, 32] as const), y: ANKLE_Y }, knee: at([1, 2, 3, 3] as const) },
    shieldLag: 0,
    sway: at([0, 2, 3, 4] as const),
    lift: at([0, 1, 1, 2] as const),
    elbow: at([{ x: -3, y: -1 }, { x: -2, y: 0 }, { x: -1, y: 0 }, { x: 3, y: -1 }] as const),
  };
}

/** The recoil: ducked behind the shield, braced on the back foot, the front foot off the ground. */
const HIT_FIGURE: Figure = {
  drop: 1, lean: -2, breath: 0, guard: 'cover', eye: 'shut', head: { x: -1, y: 1 },
  back: { hip: { x: HIP_BACK, y: HIP_Y + 1 }, ankle: { x: 13, y: ANKLE_Y }, knee: 1 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y + 1 }, ankle: { x: 28, y: ANKLE_Y - 2 }, knee: 2 },
  shieldLag: 0, sway: -2, lift: 2,
  elbow: { x: -2, y: 1 },
};

/** The first death frame: the knees go, the shield arm drops, the helm lolls back. */
const BUCKLE_FIGURE: Figure = {
  drop: 4, lean: -2, breath: 0, guard: 'slack', eye: 'shut', head: { x: -1, y: 1 },
  back: { hip: { x: HIP_BACK, y: HIP_Y + 4 }, ankle: { x: 14, y: ANKLE_Y }, knee: 3 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y + 4 }, ankle: { x: 27, y: ANKLE_Y }, knee: 4 },
  shieldLag: 2, sway: 2, lift: -1,
  elbow: { x: -1, y: 3 },
};

/** Down on one knee, toppling back: the second death frame. */
const KNEEL_FIGURE: Figure = {
  drop: 10, lean: -3, breath: 0, guard: 'slack', eye: 'shut', head: { x: -1, y: 2 },
  back: { hip: { x: HIP_BACK, y: HIP_Y + 10 }, ankle: { x: 11, y: ANKLE_Y }, knee: 7 },
  front: { hip: { x: HIP_FRONT, y: HIP_Y + 10 }, ankle: { x: 30, y: ANKLE_Y }, knee: 6 },
  shieldLag: 4, sway: 3, lift: -2,
  elbow: { x: -2, y: 4 },
};

// ── Painting a standing figure ───────────────────────────────────────────────

/** The upper body's offset in a figure: its lean and its drop. */
const upper = (f: Figure): Cell => ({ x: f.lean, y: f.drop - f.breath });

/**
 * The far shoulder, where the live spear arm leaves the body, standing. The
 * spear is held in the far hand and comes out from behind the shield, so the
 * live arm and the spear are painted under the body grid.
 */
const SHOULDER: Cell = { x: 16, y: 21 };
/** The spear elbow at rest, standing. */
const ELBOW: Cell = { x: 19, y: 28 };

function paintFigure(g: PixelGrid, f: Figure, look: Look, ink: Ink): void {
  const u = upper(f);
  const hx = u.x + f.head.x, hy = u.y + f.head.y;

  // ---- behind the body ----------------------------------------------------
  if (look === 'a') paintPlume(g, hx, hy, f, ink);
  if (look === 'b') paintTabardBack(g, u, f, ink);
  // The far pauldron, a dark cap the live spear arm comes out from under.
  plate(g, ellipseSpans(15.5 + u.x, 21 + u.y, 3.4, 3), 'dome', 'far', ink);
  paintPlateLeg(g, f.back, 'far', ink);

  // ---- body ---------------------------------------------------------------
  paintCuirass(g, u, look, ink);
  paintPlateLeg(g, f.front, 'near', ink);
  paintHips(g, u, f, look, ink);
  paintShieldArm(g, u, f, look, ink);
  paintPauldron(g, u, look, ink);

  // ---- head and shield ----------------------------------------------------
  paintHelm(g, { x: hx, y: hy }, f.eye, look, ink);
  paintShield(g, shieldAt(f, look), look, ink);
}

/**
 * The near arm, from the near shoulder to the shield's grip. Mostly hidden by
 * the shield, it is what keeps the shield on the body when the shield swings
 * up to cover or out on a lunge.
 */
function paintShieldArm(g: PixelGrid, u: Cell, f: Figure, look: Look, ink: Ink): void {
  const s = shieldAt(f, look);
  const sh = { x: 21 + u.x, y: 21 + u.y };
  const grip = { x: s.x + 3, y: s.y + 7 };
  // The elbow forward of the chest, so the arm runs down the front of the
  // body into the shield's straps rather than across the chest.
  const elbow = { x: Math.max(sh.x + 3, Math.min(grip.x - 1, sh.x + 5)), y: Math.max(sh.y + 5, grip.y) };
  plate(g, limbSpans(sh, elbow, 4), 'cylinder', 'near', ink);
  plate(g, limbSpans(elbow, grip, 4), 'cylinder', 'near', ink);
}

/** The shield's top-left in a figure. */
function shieldAt(f: Figure, look: Look): Cell {
  const u = upper(f);
  const base = look === 'a' ? { x: 25, y: 19 } : { x: 26, y: 19 };
  const off: Record<Guard, Cell> = {
    carry: { x: 0, y: 0 },
    brace: { x: 2, y: -3 },
    cover: { x: 1, y: -9 },
    open: { x: -3, y: 4 },
    slack: { x: -2, y: 5 },
  };
  const o = off[f.guard];
  return { x: base.x + u.x + o.x, y: base.y + u.y + o.y + f.shieldLag };
}

// ── Legs ────────────────────────────────────────────────────────────────────

/** The plate leg's widths: the cuisse, the knee cop, the greave. The knee is the widest. */
const CUISSE_W = 5;
const KNEE_W = 6;
const GREAVE_W = 4;

/**
 * One armoured leg: cuisse, knee cop, greave and sabaton, a stack of plates
 * rather than a tapering run, with the knee standing proud of both.
 */
function paintPlateLeg(g: PixelGrid, leg: Leg, side: Side, ink: Ink): void {
  const knee = {
    x: Math.round((leg.hip.x + leg.ankle.x) / 2) + leg.knee,
    y: Math.round(leg.hip.y + (leg.ankle.y - leg.hip.y) * 0.5),
  };
  plate(g, limbSpans(leg.hip, { x: knee.x, y: knee.y - 1 }, CUISSE_W), 'cylinder', side, ink);
  plate(g, limbSpans({ x: knee.x, y: knee.y + 1 }, { x: leg.ankle.x, y: leg.ankle.y - 1 }, GREAVE_W), 'cylinder', side, ink);
  plate(g, ellipseSpans(knee.x + 0.5, knee.y, KNEE_W / 2, 2.2), 'dome', side, ink);
  paintSabaton(g, leg.ankle, side, ink);
}

/** The armoured foot: longer than the greave and pointed, sitting under it as well as ahead of it. */
function paintSabaton(g: PixelGrid, ankle: Cell, side: Side, ink: Ink): void {
  const x = ankle.x - 2;
  plate(g, [
    { y: ankle.y, l: x, r: x + 4 },
    { y: ankle.y + 1, l: x, r: x + 6 },
  ], 'dome', side, ink);
  // The sole, dark, running to the point of the toe.
  rect(g, x, ankle.y + 2, 8, 1, ink.steel[side === 'near' ? 1 : 0]!);
}

// ── Body ────────────────────────────────────────────────────────────────────

/**
 * The breastplate in profile: a back that falls nearly straight and a chest
 * that swells forward and comes back in to the waist. Under look B's tabard
 * only its shoulders and its back show.
 */
function paintCuirass(g: PixelGrid, u: Cell, look: Look, ink: Ink): void {
  const back = [15, 14, 14, 14, 14, 14, 14, 14, 15, 15, 15, 15];
  const front = [23, 25, 26, 27, 27, 27, 26, 26, 25, 25, 24, 24];
  const spans = back.map((l, i) => ({ y: 18 + i + u.y, l: l + u.x, r: front[i]! + u.x }));
  plate(g, spans, 'dome', 'near', ink);
  // Gorget: a collar between helm and chest, so the helm does not sit on the
  // breastplate as one mass.
  plate(g, spansOf(15 + u.y, 17 + u.y, () => 17 + u.x, () => 24 + u.x), 'cylinder', 'near', ink);
  if (look === 'a') {
    // The plackart's edge across the belly, and a rivet line down the front.
    for (let x = 16; x <= 25; x++) setPixel(g, x + u.x, 25 + u.y, ink.steel[1]!);
    return;
  }
  paintTabardFront(g, u, ink);
}

/** The fauld and tassets, over the tops of both thighs, and the sword belt. */
function paintHips(g: PixelGrid, u: Cell, f: Figure, look: Look, ink: Ink): void {
  if (look === 'b') { paintTabardSkirt(g, u, f, ink); return; }
  // Two lames of fauld under the belt, each lapping the one below it.
  for (let i = 0; i < 2; i++) {
    const y = 30 + u.y + i * 2;
    plate(g, spansOf(y, y + 1, () => 15 + u.x, () => 25 + u.x - i), 'cylinder', 'near', ink);
    for (let x = 15 + u.x; x <= 25 + u.x - i; x++) setPixel(g, x, y + 1, ink.steel[1]!);
  }
  // The near tasset, hung off the fauld over the front thigh and swinging
  // with it: a plate wider at its hem than at its strap.
  const kneeX = Math.round((f.front.hip.x + f.front.ankle.x) / 2) + f.front.knee;
  const lean = (kneeX - 23) / 2;
  plate(g, spansOf(33 + f.drop, 36 + f.drop, (y) => 20 + u.x + lean * (y - 33 - f.drop) / 3 - (y - 33 - f.drop) / 3,
    (y) => 25 + u.x + lean * (y - 33 - f.drop) / 3 + (y - 33 - f.drop) / 3), 'dome', 'near', ink);
  // The sword belt, slung low on the hip, with its brass buckle.
  for (let x = 15 + u.x; x <= 25 + u.x; x++) setPixel(g, x, 29 + u.y, x < 19 + u.x ? ink.pal.L! : ink.pal.l!);
  rect(g, 22 + u.x, 29 + u.y, 2, 1, ink.pal.g!);
}

/** The near pauldron: the biggest plate on the body, and what says which shoulder is nearer. */
function paintPauldron(g: PixelGrid, u: Cell, look: Look, ink: Ink): void {
  const cx = 19.5 + u.x, cy = 20 + u.y;
  if (look === 'b') {
    // Over the tabard, a single cop edged in bronze, so the cross shows under it.
    plate(g, ellipseSpans(cx, cy - 0.5, 5.2, 3.4), 'dome', 'near', ink);
    for (let x = 16 + u.x; x <= 23 + u.x; x++) setPixel(g, x, 22 + u.y, x < 19 + u.x ? ink.pal.g! : ink.pal.G!);
    return;
  }
  // Two lames under the cop, each a little narrower.
  plate(g, spansOf(23 + u.y, 24 + u.y, () => 15 + u.x, () => 23 + u.x), 'cylinder', 'near', ink);
  plate(g, spansOf(25 + u.y, 25 + u.y, () => 16 + u.x, () => 22 + u.x), 'cylinder', 'near', ink);
  plate(g, ellipseSpans(cx, cy, 5.6, 3.8), 'dome', 'near', ink);
  {
    rect(g, 18 + u.x, 21 + u.y, 2, 1, ink.pal.G!);
  }
}

// ── Helms ───────────────────────────────────────────────────────────────────

/** Paints the helm with its top-left offset by `o` from rest. */
function paintHelm(g: PixelGrid, o: Cell, eye: 'open' | 'shut', look: Look, ink: Ink): void {
  if (look === 'a') paintGreatHelm(g, o, eye, ink);
  else paintBascinet(g, o, eye, ink);
}

/**
 * Look A's great helm: a flat-topped barrel, the face forward and flat, the
 * eye slit a third of the way down, a brass cross over the face.
 */
function paintGreatHelm(g: PixelGrid, o: Cell, eye: 'open' | 'shut', ink: Ink): void {
  const X = 16 + o.x, Y = 4 + o.y;
  const back = [3, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1];
  const front = [9, 10, 11, 11, 11, 11, 11, 11, 12, 12, 12, 11, 10];
  plate(g, back.map((l, i) => ({ y: Y + i, l: X + l, r: X + front[i]! })), 'dome', 'near', ink);
  // The eye slit, two rows, across the face to its front edge.
  rect(g, X + 7, Y + 5, 5, 2, ink.pal.x!);
  if (eye === 'open') rect(g, X + 9, Y + 5, 2, 1, ink.pal.e!);
  // The brass cross: a brow band over the slit and a strip down the face.
  rect(g, X + 6, Y + 4, 6, 1, ink.pal.g!);
  rect(g, X + 9, Y + 7, 2, 5, ink.pal.G!);
  setPixel(g, X + 9, Y + 7, ink.pal.g!);
  // Breaths, punched in the cheek plate.
  rect(g, X + 11, Y + 9, 1, 1, ink.pal.x!);
  rect(g, X + 11, Y + 11, 1, 1, ink.pal.x!);
  // The crest holder on the crown.
  rect(g, X + 4, Y - 1, 3, 1, ink.pal.G!);
  rect(g, X + 4, Y - 1, 1, 1, ink.pal.g!);
}

/**
 * Look A's plume: horsehair rising off the crest holder and falling back
 * behind the helm. It lags the body: it lifts when he drops and trails out as
 * he lunges, which is the motion that sells the weight of everything else.
 */
function paintPlume(g: PixelGrid, hx: number, hy: number, f: Figure, ink: Ink): void {
  const base = { x: 22 + hx, y: 3 + hy };
  const crest = { x: 10 + hx - Math.round(f.sway / 2), y: -1 + hy - f.lift };
  const tail = { x: 7 + hx - f.sway, y: 16 + hy - f.lift };
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const t = i / n, m = 1 - t;
    const x = m * m * base.x + 2 * m * t * crest.x + t * t * tail.x;
    const y = m * m * base.y + 2 * m * t * crest.y + t * t * tail.y;
    // Thin at the holder, full where it turns over the back of the helm,
    // thinning to a two-cell tip as it falls.
    const w = Math.max(2, Math.round(6 * Math.sin(Math.PI * (0.12 + 0.88 * t))));
    const cx = Math.round(x), cy = Math.round(y);
    for (let k = 0; k < w; k++) {
      // Lit along its top, shaded under, and combed into strands: a dark
      // streak every few samples so it reads as hair and not as a hose.
      const streak = k > 0 && k < w - 1 && i % 5 === 2;
      const c = k === 0 ? '+' : k >= w - 2 || streak ? '#' : '*';
      setPixel(g, cx, cy + k, ink.pal[c]!);
    }
  }
}

/**
 * Look B's bascinet: a skull rising to a point at the back, a snouted visor
 * pushed out forward with its slit and breaths, and a mail cape over the neck
 * and shoulders.
 */
function paintBascinet(g: PixelGrid, o: Cell, eye: 'open' | 'shut', ink: Ink): void {
  const X = 15 + o.x, Y = 3 + o.y;
  // Mail first, so the helm's rim closes over its top.
  paintAventail(g, X, Y, ink);
  const back = [5, 4, 3, 2, 1, 1, 0, 0, 0, 0, 1, 2];
  const front = [6, 7, 8, 9, 10, 10, 10, 10, 10, 10, 9, 8];
  plate(g, back.map((l, i) => ({ y: Y + i, l: X + l, r: X + front[i]! })), 'dome', 'near', ink);
  // The visor: a cone pushed forward off the face, its point at the breaths.
  const visor = [
    { y: Y + 6, l: X + 7, r: X + 11 },
    { y: Y + 7, l: X + 7, r: X + 12 },
    { y: Y + 8, l: X + 7, r: X + 13 },
    { y: Y + 9, l: X + 7, r: X + 14 },
    { y: Y + 10, l: X + 7, r: X + 13 },
    { y: Y + 11, l: X + 7, r: X + 11 },
  ];
  plate(g, visor, 'dome', 'near', ink);
  // Eye slit along the top of the snout, and breath holes punched in its side.
  rect(g, X + 8, Y + 7, 5, 1, ink.pal.x!);
  rect(g, X + 9, Y + 8, 3, 1, ink.pal.x!);
  if (eye === 'open') rect(g, X + 10, Y + 7, 2, 1, ink.pal.e!);
  rect(g, X + 11, Y + 10, 1, 1, ink.pal.x!);
  rect(g, X + 13, Y + 9, 1, 1, ink.pal.x!);
  // The visor's pivot, bronze, at the temple.
  rect(g, X + 6, Y + 6, 2, 2, ink.pal.G!);
  setPixel(g, X + 6, Y + 6, ink.pal.g!);
}

/** The mail cape under the bascinet, falling over the gorget onto the shoulders. */
function paintAventail(g: PixelGrid, X: number, Y: number, ink: Ink): void {
  for (let y = Y + 10; y <= Y + 14; y++) {
    const i = y - Y - 10;
    const l = X + 1 - i, r = X + 9 + Math.floor(i / 2);
    for (let x = l; x <= r; x++) {
      // Rows of rings: a lit row over a shadowed one, the lit rows broken into
      // two-cell links so the cape reads as mail and not as a knit.
      const k = (x - l) / Math.max(1, r - l);
      const lit = (y - Y) % 2 === 0;
      const link = (x + y) % 3 !== 0;
      setPixel(g, x, y, lit ? (link ? (k < 0.5 ? ink.pal.m! : ink.pal.M!) : ink.pal.n!) : (k < 0.3 ? ink.pal.M! : ink.pal.n!));
    }
  }
}

// ── Look B's tabard ──────────────────────────────────────────────────────────

/** The tabard over the chest, with the trim cross on it. */
function paintTabardFront(g: PixelGrid, u: Cell, ink: Ink): void {
  const back = [16, 15, 15, 15, 15, 15, 15, 15, 16, 16];
  const front = [23, 25, 26, 26, 26, 26, 25, 25, 24, 24];
  back.forEach((l, i) => {
    const y = 19 + i + u.y;
    for (let x = l + u.x; x <= front[i]! + u.x; x++) {
      const k = (x - l - u.x) / (front[i]! - l);
      setPixel(g, x, y, ink.pal[k < 0.25 ? 'c' : k < 0.8 ? 'C' : 'k']!);
    }
  });
  // The cross, under the pauldron: two cells thick both ways, so it survives
  // any scale, lit on its upper and left faces.
  rect(g, 19 + u.x, 22 + u.y, 2, 7, ink.pal['*']!);
  rect(g, 16 + u.x, 24 + u.y, 8, 2, ink.pal['*']!);
  rect(g, 20 + u.x, 22 + u.y, 1, 7, ink.pal['#']!);
  rect(g, 16 + u.x, 25 + u.y, 8, 1, ink.pal['#']!);
  rect(g, 19 + u.x, 22 + u.y, 1, 2, ink.pal['+']!);
  rect(g, 16 + u.x, 24 + u.y, 3, 1, ink.pal['+']!);
  rect(g, 20 + u.x, 24 + u.y, 1, 1, ink.pal['*']!);
}

/** The tabard's skirt over the hips: the belt, and the front flap swinging with the near thigh. */
function paintTabardSkirt(g: PixelGrid, u: Cell, f: Figure, ink: Ink): void {
  for (let x = 15 + u.x; x <= 25 + u.x; x++) {
    setPixel(g, x, 29 + u.y, x < 19 + u.x ? ink.pal.L! : ink.pal.l!);
    setPixel(g, x, 30 + u.y, ink.pal.L!);
  }
  rect(g, 22 + u.x, 29 + u.y, 2, 2, ink.pal.g!);
  setPixel(g, 23 + u.x, 30 + u.y, ink.pal.G!);
  // The front flap: pinned at the belt, its hem carried forward by the near
  // knee and back by half the sway, with the trim along the hem.
  const top = 31 + u.y, hem = 38 + f.drop;
  const knee = Math.round((f.front.hip.x + f.front.ankle.x) / 2) + f.front.knee - KNEE_REST;
  for (let y = top; y <= hem; y++) {
    const t = (y - top) / Math.max(1, hem - top);
    const l = Math.round(18 + u.x + knee * t * 0.5 - f.sway * t * 0.5);
    const r = Math.round(25 + u.x + knee * t);
    for (let x = l; x <= r; x++) {
      const k = (x - l) / Math.max(1, r - l);
      const band = y >= hem - 1;
      setPixel(g, x, y, ink.pal[band ? (y === hem ? '#' : '*') : k < 0.3 ? 'c' : k < 0.8 ? 'C' : 'k']!);
    }
    // A fold, carried by the sway so it travels with the cloth.
    if (y < hem - 1) setPixel(g, Math.round(l + (r - l) * 0.55), y, ink.pal.k!);
  }
}

/** The tabard's back flap, behind the far leg, on the full sway. */
function paintTabardBack(g: PixelGrid, u: Cell, f: Figure, ink: Ink): void {
  const top = 30 + u.y, hem = 38 + f.drop;
  for (let y = top; y <= hem; y++) {
    const t = (y - top) / Math.max(1, hem - top);
    const l = Math.round(14 + u.x - (1 + f.sway) * t);
    const r = 20 + u.x;
    for (let x = l; x <= r; x++) setPixel(g, x, y, ink.pal[y === hem ? '#' : x === l ? 'C' : 'k']!);
  }
}

/** Where the near knee sits standing at ease; the tabard's flap hangs straight from there. */
const KNEE_REST = 25;

// ── Shields ─────────────────────────────────────────────────────────────────

function paintShield(g: PixelGrid, at: Cell, look: Look, ink: Ink): void {
  if (look === 'a') paintHeater(g, at, ink);
  else paintKite(g, at, ink);
}

/**
 * Look A's heater shield, turned a little toward the viewer: a thick steel rim
 * down its near edge, an argent field, and a chevron in the team trim.
 */
function paintHeater(g: PixelGrid, at: Cell, ink: Ink): void {
  const rows = [
    '.ssssssss.',
    'sSvvvvvvVs',
    'sSvvvvvvVs',
    'sSvvv+*vVs',
    'sSvv+**#Vs',
    'sSv+*##*#s',
    'sS+*#vV**s',
    'sS*#vvVV#s',
    'sS#vvvVVus',
    '.sSvvvVVs.',
    '.sSvvVVus.',
    '..sSvVus..',
    '..sSVus...',
    '...sSs....',
  ];
  // The chevron's left arm, mirrored in by hand so its point sits off centre,
  // the way a shield turned three-quarters shows it.
  const pal = { ...ink.pal, s: ink.steel[1]!, S: ink.steel[3]! };
  stamp(g, rows, at.x, at.y, pal);
  // The near rim catches the spec at its top corner.
  setPixel(g, at.x + 1, at.y + 1, ink.steel[4]!);
  setPixel(g, at.x + 1, at.y + 2, ink.steel[4]!);
}

/**
 * Look B's kite shield: tall, rounded at the top and coming to a point, black
 * leather in a bronze rim, a cross in the team trim.
 */
function paintKite(g: PixelGrid, at: Cell, ink: Ink): void {
  const rows = [
    '..gggg...',
    '.gvvvvG..',
    'gvvvvvvG.',
    'gvv**vvVG',
    'gvv*#vVVG',
    'g******#G',
    'g*#####VG',
    'gvv*#vVVG',
    'gvv*#vVuG',
    '.gv*#VVG.',
    '.gv*#VuG.',
    '.gv*#VuG.',
    '..gv#uG..',
    '..gvVuG..',
    '...gVG...',
    '...gG....',
  ];
  stamp(g, rows, at.x, at.y, ink.pal);
}

// ── Lying down ───────────────────────────────────────────────────────────────

/**
 * The last two death frames: the standing upper body turned onto its back,
 * the knees drawn up so the whole of him fits the 42 columns. The third frame
 * lies a row off the ground, still settling; the fourth lies on it, the shield
 * fallen flat beside him.
 */
function paintLying(g: PixelGrid, look: Look, ink: Ink, settled: boolean): void {
  const floor = GROUND - (settled ? 0 : 1);

  // The far leg out along the ground, the near one bent at the knee.
  plate(g, [{ y: floor - 3, l: 26, r: 38 }, { y: floor - 2, l: 26, r: 38 }, { y: floor - 1, l: 27, r: 38 }], 'cylinder', 'far', ink);
  plate(g, [{ y: floor - 5, l: 38, r: 39 }, { y: floor - 4, l: 37, r: 40 }, { y: floor - 3, l: 37, r: 40 }, { y: floor - 2, l: 37, r: 40 }, { y: floor - 1, l: 37, r: 39 }], 'dome', 'far', ink);
  const knee = settled ? { x: 33, y: floor - 10 } : { x: 32, y: floor - 12 };
  plate(g, limbSpans({ x: 28, y: floor - 4 }, { x: knee.x, y: knee.y + 1 }, CUISSE_W), 'cylinder', 'near', ink);
  plate(g, limbSpans({ x: knee.x + 1, y: knee.y + 1 }, { x: 37, y: floor - 3 }, GREAVE_W), 'cylinder', 'near', ink);
  plate(g, ellipseSpans(knee.x + 0.5, knee.y, KNEE_W / 2, 2.2), 'dome', 'near', ink);
  paintSabaton(g, { x: 37, y: floor - 2 }, 'near', ink);

  // The upper body, built standing in a scratch grid, then turned a quarter
  // left: the head goes to the left and the chest faces up.
  const up = makePixelGrid(KNIGHT_SPRITE.w, KNIGHT_SPRITE.h);
  const laid: Ink = { ...ink, light: LIGHT_LAID };
  const still: Figure = idleFigure(3);
  if (look === 'b') paintTabardBack(up, { x: 0, y: 0 }, still, laid);
  paintCuirass(up, { x: 0, y: 0 }, look, laid);
  paintHips(up, { x: 0, y: 0 }, still, look, laid);
  paintPauldron(up, { x: 0, y: 0 }, look, laid);
  paintHelm(up, { x: 0, y: 0 }, 'shut', look, laid);
  const X0 = 14, Y0 = 3;
  for (let y = Y0; y <= 32; y++) {
    for (let x = 0; x < KNIGHT_SPRITE.w; x++) {
      const c = up[y]?.[x];
      if (c) setPixel(g, y - Y0 + 1, floor - 1 - (x - X0), c);
    }
  }

  // Look A's plume, spilled on the ground behind the helm.
  if (look === 'a') {
    rect(g, 0, floor - 2, 4, 1, ink.pal['+']!);
    rect(g, 0, floor - 1, 5, 1, ink.pal['*']!);
    rect(g, 0, floor, 6, 1, ink.pal['#']!);
  }

  // The shield, fallen flat on the ground beside him, seen edge-on.
  if (look === 'a') {
    plate(g, [{ y: floor - 1, l: 15, r: 27 }, { y: floor, l: 14, r: 28 }], 'cylinder', 'near', ink);
    rect(g, 19, floor - 1, 5, 1, ink.pal['*']!);
  } else {
    rect(g, 13, floor - 1, 16, 1, ink.pal.g!);
    rect(g, 13, floor, 17, 1, ink.pal.G!);
    rect(g, 19, floor - 1, 4, 1, ink.pal['*']!);
  }
}

// ── The builder ──────────────────────────────────────────────────────────────

type Drawing = { readonly kind: 'standing'; readonly figure: Figure } | { readonly kind: 'lying'; readonly settled: boolean };

function drawingOf(pose: Pose): Drawing {
  switch (pose.kind) {
    case 'walk': return { kind: 'standing', figure: walkFigure(pose.frame) };
    case 'idle': return { kind: 'standing', figure: idleFigure(pose.frame) };
    case 'attack': return { kind: 'standing', figure: attackFigure(pose.frame) };
    case 'hit': return { kind: 'standing', figure: HIT_FIGURE };
    case 'death': return deathDrawing(pose.frame);
  }
}

function deathDrawing(f: DeathFrame): Drawing {
  switch (f) {
    case 0: return { kind: 'standing', figure: BUCKLE_FIGURE };
    case 1: return { kind: 'standing', figure: KNEEL_FIGURE };
    case 2: return { kind: 'lying', settled: false };
    case 3: return { kind: 'lying', settled: true };
  }
}

/** The outline's ink: near black, a touch of blue, so it reads as shadow on steel. */
const OUTLINE = '#07080E';

function inkFor(look: Look, kind: KnightKind, trim: string): Ink {
  return { pal: withTrim(PALETTES[look], trim), steel: STEEL[look][kind], light: LIGHT };
}

function builderFor(kind: KnightKind): (pose: Pose, trim: string, look: Look) => PixelGrid {
  return (pose, trim, look) => {
    const ink = inkFor(look, kind, trim);
    const g = makePixelGrid(KNIGHT_SPRITE.w, KNIGHT_SPRITE.h);
    const d = drawingOf(pose);
    if (d.kind === 'lying') paintLying(g, look, ink, d.settled);
    else paintFigure(g, d.figure, look, ink);
    return selectiveOutline(g, OUTLINE);
  };
}

// ── The rig ──────────────────────────────────────────────────────────────────

/** A point in pixels from the body's origin, facing +x. */
export interface RigPoint { readonly x: number; readonly y: number }

/** Where the spear hand is in a pose. */
export type KnightHand =
  /** On the live arm: shoulder and elbow given, the forearm runs along the aim from the elbow. */
  | { readonly kind: 'arm'; readonly shoulder: RigPoint; readonly elbow: RigPoint }
  /** Let go: the weapon lies at `at`, along `angle`, and no arm is drawn. */
  | { readonly kind: 'dropped'; readonly at: RigPoint; readonly angle: number };

/** What the live arm and weapon need from the body in a pose. */
export interface KnightRig {
  readonly hand: KnightHand;
  /**
   * The local angle the weapon hangs at in place of the aim, or `null` to
   * follow the aim. A falling knight's spear droops; it does not keep tracking.
   */
  readonly aim: number | null;
  /** The arm's plate, darkest to the spec, so the live arm matches the baked body. */
  readonly steel: readonly string[];
  /** The gauntlet's knuckle highlight. */
  readonly brass: string;
  /** Where the chest is, for a guard or a ring drawn round the body. */
  readonly chest: RigPoint;
}

/** The angle the spear sags to through the first two death frames. */
const DROOP: readonly number[] = [0.7, 1.2];

function rigFor(kind: KnightKind): (pose: Pose, look: Look) => KnightRig {
  return (pose, look) => {
    const steel = STEEL[look][kind];
    const brass = PALETTES[look].g!;
    const o = (c: Cell): RigPoint => ({ x: c.x - KNIGHT_SPRITE.w / 2, y: c.y - KNIGHT_ORIGIN_ROW });
    const d = drawingOf(pose);
    if (d.kind === 'lying') {
      return {
        steel, brass, aim: null, chest: o({ x: 21, y: GROUND - 6 }),
        hand: { kind: 'dropped', at: o({ x: 24, y: GROUND - (d.settled ? 1 : 3) }), angle: d.settled ? 0 : -0.12 },
      };
    }
    const f = d.figure;
    const u = upper(f);
    return {
      steel, brass,
      aim: pose.kind === 'death' ? DROOP[pose.frame] ?? null : null,
      chest: o({ x: 21 + u.x, y: 23 + u.y }),
      hand: {
        kind: 'arm',
        shoulder: o({ x: SHOULDER.x + u.x, y: SHOULDER.y + u.y }),
        elbow: o({ x: ELBOW.x + u.x + f.elbow.x, y: ELBOW.y + u.y + f.elbow.y }),
      },
    };
  };
}

/**
 * TEMPORARY, until the heroes branch merges: `HeroArt` no longer carries a
 * look, so this hero binds the page's look and stays open to a test that names one.
 */
type KnightArt = HeroArt<KnightRig> & { grid(pose: Pose, trim: string, look?: Look): PixelGrid; rig(pose: Pose, look?: Look): KnightRig };

function artFor(kind: KnightKind): KnightArt {
  const build = builderFor(kind);
  const grids = Object.fromEntries(LOOKS.map((l) => [l, memoGrids((pose: Pose, trim: string) => build(pose, trim, l))])) as Record<Look, (pose: Pose, trim: string) => PixelGrid>;
  const rig = rigFor(kind);
  return {
    name: kind === 'normal' ? 'knight' : `knight-${kind}`,
    sprite: KNIGHT_SPRITE,
    originRow: KNIGHT_ORIGIN_ROW,
    grid: (pose: Pose, trim: string, look: Look = lookFor('knight')) => grids[look](pose, trim),
    rig: (pose: Pose, look: Look = lookFor('knight')) => rig(pose, look),
  };
}

/** The knight as a posed hero, one per kind: each kind is its own cache. */
export const KNIGHT_ARTS: Readonly<Record<KnightKind, KnightArt>> = {
  normal: artFor('normal'),
  fireSword: artFor('fireSword'),
};
