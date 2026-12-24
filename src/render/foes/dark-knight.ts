/**
 * The dark knight, the castle's second boss, in profile facing +x, in every
 * pose and in two looks.
 *
 * A figure 1.3x as tall as the 40x70 frame he shipped at, three tiles of
 * armour, in a 92x102 box: wide so a two-handed blade has room to swing. His
 * feet stand 24 rows below the origin, as they did: the sole is row 100 and
 * the origin row 76. The hitbox is unchanged; the sprite towers over it.
 *
 * - **A, the black knight.** The hero knight in black iron: full plate with a
 *   violet sheen, a great helm whose visor slit burns purple, a torn purple
 *   plume lying along the helm, a purple tabard and cape, and a greatsword
 *   with a rune burning down its fuller.
 * - **B, the bone warlord.** Rust-red iron and bone: a ram's skull for a helm
 *   with horns curled back, a bear pelt heaped over the shoulders, a blood-red
 *   loincloth, and a notched iron cleaver on a bone hilt. Ember eyes.
 *
 * The weapon is baked: it is held two-handed and swung with the whole body,
 * so its every position is a pose. It rests on his shoulder as he walks,
 * stands planted point down while he breathes, and cleaves on a charge.
 */

import type { PixelGrid } from '../pixel-grid';
import type { Pose, WalkFrame, IdleFrame, AttackFrame, DeathFrame } from '../pose';
import type { Look } from '../heroes/looks';
import {
  partMask, type Mask, shade, fill, far, on, polyOn, add, blank, bossArt, ovalPts, joint,
  type Axis, type BossArt, type Cell, type Drawn, type Tone4,
} from './boss-kit';

/**
 * Cells of margin round the figure: columns each side, rows above. A hood
 * peak, a horn or a body lying flat reaches past the figure's own box, and a
 * part cut by the box edge loses its outline.
 */
const MARGIN: Cell = { x: 4, y: 4 };

export const DARK_KNIGHT_SPRITE = { w: 84 + 2 * MARGIN.x, h: 98 + MARGIN.y } as const;
/** The grid row on the body's origin. The soles stand twenty-four rows below it. */
export const DARK_KNIGHT_ORIGIN_ROW = 72 + MARGIN.y;
const GROUND = 96 + MARGIN.y;
/** The ground in the figure tables, which are written without the margin. */
const FIG_GROUND = 96;

// ── Palettes ────────────────────────────────────────────────────────────────

interface Palette {
  readonly plate: Tone4; readonly plateDeep: string;
  readonly helm: Tone4;
  readonly trim: Tone4;
  readonly cloth: Tone4; readonly clothDeep: string;
  readonly cape: Tone4; readonly capeDeep: string;
  readonly blade: Tone4;
  readonly hilt: Tone4;
  readonly glow: string; readonly glowHot: string; readonly glowCore: string;
  readonly slit: string;
  readonly kind: 'iron' | 'bone';
}

const PALETTES: Record<Look, Palette> = {
  a: {
    plate: ['#807A9C', '#4E4966', '#34304A', '#211D32'], plateDeep: '#141119',
    helm: ['#9A94B6', '#625C7E', '#423D5A', '#2A2640'],
    trim: ['#B49AD0', '#7A60A0', '#523C74', '#34244E'],
    cloth: ['#7A3A8E', '#5A2870', '#401A52', '#280E36'], clothDeep: '#180822',
    cape: ['#4A2A62', '#341C4A', '#241236', '#160A22'], capeDeep: '#0C0614',
    blade: ['#B0AAC8', '#6E6888', '#4A4462', '#2C283E'],
    hilt: ['#6A4C5C', '#4A3240', '#34222E', '#22141E'],
    glow: '#B040E0', glowHot: '#E890FF', glowCore: '#FFE8FF',
    slit: '#0A0610', kind: 'iron',
  },
  b: {
    plate: ['#A87A5C', '#7C5440', '#5A3A2C', '#3C241A'], plateDeep: '#24150E',
    helm: ['#F4EAD2', '#D8CAA6', '#B09E7A', '#7C6C50'],
    trim: ['#E8DCC0', '#C4B48E', '#9C8A66', '#6A5A40'],
    cloth: ['#B23A2A', '#8A2418', '#661810', '#440E08'], clothDeep: '#2C0804',
    cape: ['#8A7458', '#66543E', '#4A3C2C', '#30261C'], capeDeep: '#1E1810',
    blade: ['#B49C8A', '#7E6858', '#5A4638', '#3A2A20'],
    hilt: ['#E8DCC0', '#C4B48E', '#9C8A66', '#6A5A40'],
    glow: '#FF6A1E', glowHot: '#FFA040', glowCore: '#FFE8A0',
    slit: '#1A120A', kind: 'bone',
  },
};

// ── The figure ──────────────────────────────────────────────────────────────

/** One leg: where the ankle is, and optionally where the knee is forced to. */
interface Leg { readonly ankle: Cell; readonly knee?: Cell }

/** Where the weapon is: the grip between the hands, and the blade's heading (0 straight up, +x forward). */
type Blade =
  | { readonly kind: 'held'; readonly grip: Cell; readonly ang: number; readonly layer: Layer }
  | { readonly kind: 'dropped' };

/** Whether a held blade passes behind the body, in front of it, or rests on the near shoulder. */
type Layer = 'behind' | 'front' | 'top';

type Eyes = 'open' | 'flare' | 'shut';

interface Figure {
  readonly hip: Cell;
  readonly lean: number;
  readonly nod: number;
  readonly back: Leg;
  readonly front: Leg;
  readonly blade: Blade;
  /** Where the hands go when the blade is dropped, from each shoulder. */
  readonly empty: { readonly back: Cell; readonly front: Cell };
  readonly sway: number;
  readonly eyes: Eyes;
}

const HIP: Cell = { x: 40, y: 50 };
const ANKLE_Y = FIG_GROUND - 4;
const THIGH = 21, SHIN = 21, UPPER_ARM = 15, FOREARM = 15;
const TORSO_LEN = 27;
const STANCE_BACK = 29, STANCE_FRONT = 51, THROW = 3;
const HANGING = { back: { x: 1, y: 22 }, front: { x: 3, y: 22 } } as const;

const WALK_SWING = [1, 0.5, -0.5, -1, -0.5, 0.5] as const;
const WALK_LIFT_BACK = [0, 4, 2, 0, 0, 0] as const;
const WALK_LIFT_FRONT = [0, 0, 0, 0, 4, 2] as const;
const WALK_DROP = [2, 1, 0, 2, 1, 0] as const;

function walkFigure(f: WalkFrame): Figure {
  const swing = Math.round(WALK_SWING[f] * THROW);
  const drop = WALK_DROP[f];
  return {
    hip: add(HIP, 0, drop), lean: 0.08, nod: 0,
    back: { ankle: { x: STANCE_BACK - swing, y: ANKLE_Y - WALK_LIFT_BACK[f] } },
    front: { ankle: { x: STANCE_FRONT + swing, y: ANKLE_Y - WALK_LIFT_FRONT[f] } },
    // The blade rests on his shoulder and rides the step.
    blade: { kind: 'held', grip: { x: 51, y: 39 + drop }, ang: -0.62 + (drop - 1) * 0.03, layer: 'top' },
    empty: HANGING, sway: 2 - swing, eyes: 'open',
  };
}

function idleFigure(f: IdleFrame): Figure {
  // Planted, both hands on the pommel of a blade stood point down. The chest
  // heaves on 1 and 2 and the visor flares at the top of the breath.
  const breath = f === 1 || f === 2 ? 1 : 0;
  return {
    hip: HIP, lean: 0.06 - breath * 0.03, nod: f === 2 ? -0.05 : 0.04,
    back: { ankle: { x: 32, y: ANKLE_Y } },
    front: { ankle: { x: 48, y: ANKLE_Y } },
    blade: { kind: 'held', grip: { x: 55, y: 53 }, ang: Math.PI, layer: 'front' },
    empty: HANGING, sway: f === 3 ? 3 : 1 + breath, eyes: f === 2 ? 'flare' : 'open',
  };
}

/**
 * The cleave: 0 cocks the blade back over the shoulder, 1 raises it, 2 holds it overhead
 * with the body arched back, 3 brings it down through the ground in front.
 */
function attackFigure(f: AttackFrame): Figure {
  switch (f) {
    case 0: return {
      hip: add(HIP, -1, 3), lean: 0.12, nod: 0.05,
      back: { ankle: { x: 29, y: ANKLE_Y } }, front: { ankle: { x: 50, y: ANKLE_Y } },
      blade: { kind: 'held', grip: { x: 46, y: 38 }, ang: -1.0, layer: 'top' },
      empty: HANGING, sway: 1, eyes: 'open',
    };
    case 1: return {
      hip: add(HIP, -1, 1), lean: -0.04, nod: 0,
      back: { ankle: { x: 29, y: ANKLE_Y } }, front: { ankle: { x: 50, y: ANKLE_Y } },
      blade: { kind: 'held', grip: { x: 40, y: 18 }, ang: -1.2, layer: 'behind' },
      empty: HANGING, sway: 2, eyes: 'flare',
    };
    case 2: return {
      hip: add(HIP, -2, 0), lean: -0.14, nod: -0.1,
      back: { ankle: { x: 28, y: ANKLE_Y } }, front: { ankle: { x: 50, y: ANKLE_Y } },
      blade: { kind: 'held', grip: { x: 38, y: 11 }, ang: -2.1, layer: 'behind' },
      empty: HANGING, sway: 3, eyes: 'flare',
    };
    case 3: return {
      hip: add(HIP, -3, 6), lean: 0.42, nod: 0.1,
      back: { ankle: { x: 24, y: ANKLE_Y } }, front: { ankle: { x: 48, y: ANKLE_Y } },
      blade: { kind: 'held', grip: { x: 46, y: 50 }, ang: 2.7, layer: 'front' },
      empty: HANGING, sway: -2, eyes: 'flare',
    };
  }
}

const HIT_FIGURE: Figure = {
  hip: add(HIP, -2, 1), lean: -0.22, nod: -0.25,
  back: { ankle: { x: 32, y: ANKLE_Y } }, front: { ankle: { x: 48, y: ANKLE_Y - 5 } },
  blade: { kind: 'held', grip: { x: 46, y: 44 }, ang: 0.5, layer: 'front' },
  empty: HANGING, sway: 4, eyes: 'flare',
};

/** The fall: he staggers onto the blade, kneels on it, lets it go, and folds over. */
function deathFigure(f: DeathFrame): Figure {
  switch (f) {
    case 0: return {
      hip: add(HIP, 0, 5), lean: 0.25, nod: 0.3,
      back: { ankle: { x: 32, y: ANKLE_Y } }, front: { ankle: { x: 48, y: ANKLE_Y } },
      blade: { kind: 'held', grip: { x: 53, y: 53 }, ang: Math.PI - 0.22, layer: 'front' },
      empty: HANGING, sway: 1, eyes: 'flare',
    };
    case 1: return {
      // On one knee, leaning on the blade.
      hip: { x: 36, y: 72 }, lean: 0.3, nod: 0.45,
      back: { ankle: { x: 20, y: 93 }, knee: { x: 34, y: 90 } },
      front: { ankle: { x: 50, y: ANKLE_Y }, knee: { x: 51, y: 76 } },
      blade: { kind: 'held', grip: { x: 56, y: 53 }, ang: Math.PI - 0.08, layer: 'front' },
      empty: HANGING, sway: 0, eyes: 'open',
    };
    case 2: return {
      hip: { x: 31, y: 78 }, lean: 0.85, nod: 0.3,
      back: { ankle: { x: 18, y: 93 }, knee: { x: 40, y: 90 } },
      front: { ankle: { x: 22, y: 94 }, knee: { x: 44, y: 91 } },
      blade: { kind: 'dropped' },
      empty: { back: { x: 4, y: 20 }, front: { x: 7, y: 19 } }, sway: -2, eyes: 'shut',
    };
    case 3: return {
      hip: { x: 33, y: 82 }, lean: 1.3, nod: 0.25,
      back: { ankle: { x: 22, y: 93 }, knee: { x: 46, y: 92 } },
      front: { ankle: { x: 25, y: 94 }, knee: { x: 49, y: 93 } },
      blade: { kind: 'dropped' },
      empty: { back: { x: 9, y: 12 }, front: { x: 13, y: 12 } }, sway: -3, eyes: 'shut',
    };
  }
}

function figureOf(pose: Pose): Figure {
  switch (pose.kind) {
    case 'walk': return walkFigure(pose.frame);
    case 'idle': return idleFigure(pose.frame);
    case 'attack': return attackFigure(pose.frame);
    case 'hit': return HIT_FIGURE;
    case 'death': return deathFigure(pose.frame);
  }
}

/** A figure from the tables, moved into the box past its margin. */
function placed(f: Figure): Figure {
  const placedLeg = (leg: Leg): Leg => ({ ankle: add(leg.ankle, MARGIN.x, MARGIN.y), knee: leg.knee && add(leg.knee, MARGIN.x, MARGIN.y) });
  return {
    ...f,
    hip: add(f.hip, MARGIN.x, MARGIN.y),
    back: placedLeg(f.back), front: placedLeg(f.front),
    blade: f.blade.kind === 'held' ? { ...f.blade, grip: add(f.blade.grip, MARGIN.x, MARGIN.y) } : f.blade,
  };
}

// ── Painting ────────────────────────────────────────────────────────────────

const mask = (): Mask => partMask(DARK_KNIGHT_SPRITE);
const torsoOf = (f: Figure): Axis => ({ o: f.hip, ang: f.lean });
const headOf = (f: Figure): Axis => ({ o: on(torsoOf(f), 0.5, TORSO_LEN), ang: f.lean + f.nod });

function paint(f: Figure, look: Look): Drawn {
  const pal = PALETTES[look];
  const g = blank(DARK_KNIGHT_SPRITE);
  const t = torsoOf(f);
  const backShoulder = on(t, -3, 23), frontShoulder = on(t, 1, 23);
  const hands = handsOf(f, backShoulder, frontShoulder);

  // ---- behind ------------------------------------------------------------
  paintCape(g, f, pal);
  if (f.blade.kind === 'dropped') paintBlade(g, { o: { x: 12 + MARGIN.x, y: GROUND - 3 }, ang: Math.PI / 2 }, pal);
  paintArm(g, backShoulder, hands.back, far(pal.plate, pal.plateDeep));
  paintLeg(g, on(t, -2, 1), f.back, far(pal.plate, pal.plateDeep), pal);
  // A blade carried behind the body goes in before the body.
  const bladeBehind = f.blade.kind === 'held' && f.blade.layer === 'behind';
  if (f.blade.kind === 'held' && f.blade.layer === 'behind') paintBlade(g, { o: f.blade.grip, ang: f.blade.ang }, pal);

  // ---- body --------------------------------------------------------------
  paintTorso(g, t, pal);
  if (pal.kind === 'bone') paintPelt(g, t, pal);
  paintLeg(g, on(t, 2, 1), f.front, pal.plate, pal);
  paintTabard(g, f, pal);
  const eyes = paintHead(g, headOf(f), f.eyes, pal);

  // ---- the weapon arm, in front ------------------------------------------
  if (f.blade.kind === 'held' && f.blade.layer === 'front') paintBlade(g, { o: f.blade.grip, ang: f.blade.ang }, pal);
  paintArm(g, frontShoulder, hands.front, pal.plate);
  paintPauldron(g, t, pal);
  if (f.blade.kind === 'held' && f.blade.layer === 'top') {
    paintBlade(g, { o: f.blade.grip, ang: f.blade.ang }, pal);
    // The near hand closes over the grip again.
    shade(g, mask().rect(Math.round(hands.front.x) - 2, Math.round(hands.front.y) - 2, 5, 5), pal.plate);
  }
  return { grid: g, eyes: f.eyes === 'shut' ? [] : eyes };
}

/** Both hands on the grip, a fist apart, or hanging empty. */
function handsOf(f: Figure, back: Cell, front: Cell): { back: Cell; front: Cell } {
  if (f.blade.kind === 'dropped') {
    return { back: add(back, f.empty.back.x, f.empty.back.y), front: add(front, f.empty.front.x, f.empty.front.y) };
  }
  const ax: Axis = { o: f.blade.grip, ang: f.blade.ang };
  return { back: on(ax, 0, -4), front: on(ax, 0, 0) };
}

function paintArm(g: PixelGrid, shoulder: Cell, hand: Cell, tone: Tone4): void {
  const elbow = joint(shoulder, hand, UPPER_ARM, FOREARM, 1);
  shade(g, mask().taper(shoulder, elbow, 8, 7), tone);
  shade(g, mask().taper(elbow, hand, 7, 6), tone);
  // Couter at the elbow, and a gauntlet.
  shade(g, mask().ellipse(elbow.x + 0.5, elbow.y + 0.5, 3.2, 3.2), tone);
  shade(g, mask().rect(Math.round(hand.x) - 2, Math.round(hand.y) - 2, 5, 5), tone);
}

/** A plate leg: a cuisse, a knee cop that is the widest thing on it, a greave and a pointed sabaton. */
function paintLeg(g: PixelGrid, hip: Cell, leg: Leg, tone: Tone4, pal: Palette): void {
  const knee = leg.knee ?? joint(hip, leg.ankle, THIGH, SHIN, -1);
  shade(g, mask().taper(hip, knee, 10, 8), tone);
  shade(g, mask().taper(knee, leg.ankle, 8, 6), tone);
  shade(g, mask().ellipse(knee.x + 1, knee.y, 5, 4.5), tone);
  if (pal.kind === 'iron') fill(g, mask().rect(Math.round(knee.x), Math.round(knee.y) - 1, 2, 2), pal.glow);
  else shade(g, mask().poly([add(knee, 2, -3), add(knee, 7, -1), add(knee, 2, 2)]), pal.trim);
  const a = leg.ankle;
  shade(g, mask().poly([
    add(a, -3.5, -2), add(a, 3, -2), add(a, 7.5, 2.5), add(a, 7.5, 4), add(a, -3.5, 4),
  ]), tone);
}

function paintTorso(g: PixelGrid, t: Axis, pal: Palette): void {
  // Faulds: lames hanging from the waist over the hips.
  const faulds = mask().poly(polyOn(t, [[-10, 2], [9, 2], [11, -9], [-11, -9]]));
  shade(g, faulds, pal.plate, 0.45);
  for (const u of [-2, -6]) fill(g, mask().line(on(t, -9, u), on(t, 9, u), 2), pal.plate[3]);
  // The breastplate, deep-chested, ridged down the front.
  const chest = mask().poly(polyOn(t, [
    [-9, 0], [8, 0], [10, 8], [12.5, 15], [12, 22], [7, 28], [-6, 28], [-12, 24], [-13, 13], [-10, 4],
  ]));
  shade(g, chest, pal.plate, 0.42);
  fill(g, mask().line(on(t, 7, 5), on(t, 10, 17), 2), pal.plate[0]);
  // The belt.
  shade(g, mask().poly(polyOn(t, [[-9.5, 0], [8, 0], [8.5, 3.5], [-10, 3.5]])), pal.trim);
  if (pal.kind === 'iron') {
    // A rune worked into the breastplate, burning.
    fill(g, mask().line(on(t, 3, 21), on(t, 6, 16), 2).line(on(t, 6, 16), on(t, 3, 11), 2).line(on(t, 3, 16), on(t, 6, 16), 2), pal.glow);
  } else {
    // A rib cage of bone lashed over the rusted plate.
    for (const u of [12, 15.5, 19]) shade(g, mask().line(on(t, -6, u + 1), on(t, 8, u - 1), 2), pal.trim);
    shade(g, mask().line(on(t, 7, 10), on(t, 7, 22), 3), pal.trim);
  }
}

function paintPauldron(g: PixelGrid, t: Axis, pal: Palette): void {
  const p = mask().poly(polyOn(t, ovalPts(-0.5, 24, 9.5, 6.5)));
  // Two lames stepping down the arm.
  p.poly(polyOn(t, [[-8, 21], [7, 21], [6, 15], [-7, 15]]));
  if (pal.kind === 'bone') {
    // Rusted iron, three horns lashed to the top.
    shade(g, p, pal.plate, 0.45);
    fill(g, mask().line(on(t, -7, 19.5), on(t, 6, 19.5), 2), pal.plate[3]);
    const horns = mask();
    for (const fwd of [-6, -1.5, 3]) horns.poly(polyOn(t, [[fwd - 2, 28], [fwd - 1, 36], [fwd + 2, 28]]));
    shade(g, horns, pal.trim, 0.5);
    return;
  }
  shade(g, p, pal.plate, 0.45);
  fill(g, mask().line(on(t, -6, 19.5), on(t, 5, 19.5), 2), pal.plate[3]);
  shade(g, mask().line(on(t, -7, 26), on(t, 5, 27.5), 2), pal.trim);
}

function paintHead(g: PixelGrid, h: Axis, eyes: Eyes, pal: Palette): Cell[] {
  const eye = [on(h, 6, 8), on(h, 7, 8)];
  // A gorget under it, either way.
  shade(g, mask().poly(polyOn(h, [[-6, -2], [6, -2], [6, 3], [-6, 3]])), pal.plate);
  if (pal.kind === 'iron') {
    // The plume first, lying back along the helm and torn at the end.
    const plume = mask().poly(polyOn(h, [[2, 14], [-3, 16.5], [-12, 15], [-16, 10], [-13, 11], [-14, 6], [-9, 10], [-4, 11]]));
    shade(g, plume, pal.cloth);
    // A great helm, flat-faced, its crown domed.
    const helm = mask().poly(polyOn(h, [[-6, 0], [7, 0], [8.5, 6], [8.5, 11], [6, 14], [-3, 15], [-7, 12], [-7.5, 4]]));
    shade(g, helm, pal.helm, 0.45);
    // The visor: an eye slit and breaths, and a nasal bar.
    fill(g, mask().poly(polyOn(h, [[1, 7], [9, 7], [9, 9.2], [1, 9.2]])), pal.slit);
    fill(g, mask().line(on(h, 3, 4), on(h, 8, 4), 2), pal.slit);
    shade(g, mask().line(on(h, -5, 11.5), on(h, 6.5, 11.5), 2), pal.trim);
  } else {
    // A ram's skull: cranium, muzzle, and horns curled back round the ears.
    const skull = mask().poly(polyOn(h, ovalPts(0.5, 8, 6.5, 6.5)))
      .poly(polyOn(h, [[3, 11], [10.5, 8.5], [10.5, 3], [4, 1]]));
    shade(g, skull, pal.helm, 0.45);
    fill(g, mask().poly(polyOn(h, ovalPts(5.5, 7.8, 2.2, 1.8))), pal.slit);
    for (const fwd of [6, 9]) fill(g, mask().line(on(h, fwd, 3.5), on(h, fwd, 1.5), 2), pal.helm[0]);
    const horn = mask();
    const curl: [number, number][] = [[0, 13], [-5, 17.5], [-11, 17], [-15, 12], [-13, 5], [-8, 3], [-5, 5.5], [-6, 8.5]];
    for (let i = 0; i < curl.length - 1; i++) {
      horn.taper(on(h, ...curl[i]!), on(h, ...curl[i + 1]!), 7 - i * 0.6, 7 - (i + 1) * 0.6);
    }
    shade(g, horn, pal.trim, 0.45);
    for (let i = 1; i < curl.length - 1; i++) {
      const c = on(h, ...curl[i]!);
      fill(g, mask().rect(Math.round(c.x), Math.round(c.y), 2, 2), pal.trim[3]);
    }
  }
  const lit = eyes === 'flare' ? pal.glowCore : pal.glowHot;
  if (eyes !== 'shut') for (const c of eye) fill(g, mask().rect(Math.round(c.x), Math.round(c.y), 1, 1), lit);
  return eye.map((c) => ({ x: Math.round(c.x), y: Math.round(c.y) }));
}

/** A cape (A) or a pelt (B) hung from the shoulders, torn at the hem. */
function paintCape(g: PixelGrid, f: Figure, pal: Palette): void {
  const t = torsoOf(f);
  const bone = pal.kind === 'bone';
  const len = bone ? 20 : 30;
  const cape = mask().poly(polyOn(t, [
    [-9, 27], [4, 27], [2, 12], [0, -len + 6], [-8, -len], [-17 - f.sway, -len + 2], [-13, 10],
  ]));
  const tongues = [0, 4, 1, 3, 0, 5, 2, 1];
  const hem = Math.max(...cape.cells().map((c) => c.y));
  const cut = mask();
  if (Math.abs(f.lean) < 0.8) {
    for (const c of cape.cells()) {
      const depth = tongues[((c.x % tongues.length) + tongues.length) % tongues.length]!;
      if (c.y > hem - depth) cut.set(c.x, c.y);
    }
  }
  cape.cut(cut);
  shade(g, cape, far(pal.cape, pal.capeDeep), 0.4);
  for (const k of [0.3, 0.62]) {
    fill(g, mask().line(on(t, -9 + 9 * k, 22), on(t, -17 * k - f.sway * k, -len + 6), 2).cut(cut), pal.capeDeep);
  }
}

/** Look B's bear pelt, heaped over the back and shoulders, shaggy at its edge. */
function paintPelt(g: PixelGrid, t: Axis, pal: Palette): void {
  const heap = mask().poly(polyOn(t, ovalPts(-5, 24, 10, 7))).poly(polyOn(t, [[-14, 24], [-6, 30], [2, 28], [-4, 12], [-13, 14]]));
  for (const c of heap.cells()) if ((c.x * 3 + Math.floor(c.y / 2)) % 4 === 0 && !heap.has(c.x, c.y + 1)) heap.clear(c.x, c.y);
  shade(g, heap, pal.cape, 0.45);
  for (const c of heap.cells()) if ((c.x * 3 + Math.floor(c.y / 3)) % 5 === 0 && heap.has(c.x, c.y - 1)) fill(g, mask().set(c.x, c.y), pal.cape[3]);
}

/** A tabard (A) or a loincloth (B) hanging from the belt, front and back. */
function paintTabard(g: PixelGrid, f: Figure, pal: Palette): void {
  const t = torsoOf(f);
  const drop = pal.kind === 'bone' ? 20 : 17;
  const front = mask().poly(polyOn(t, [[1, 2], [9, 2], [10 + f.sway * 0.2, -drop], [6, -drop + 2], [3, -drop], [1, -drop + 3]]));
  shade(g, front, pal.cloth);
  if (pal.kind === 'iron') {
    // A rune stitched in the tabard, burning.
    fill(g, mask().line(on(t, 5.5, -4), on(t, 5.5, -11), 2).line(on(t, 3.5, -7), on(t, 7.5, -7), 2), pal.glow);
  }
}

/** The blade along its axis: hilt below the grip, guard, and the blade itself up the axis. */
function paintBlade(g: PixelGrid, ax: Axis, pal: Palette): void {
  const iron = pal.kind === 'iron';
  // Pommel and grip.
  shade(g, mask().line(on(ax, 0, -9), on(ax, 0, 3), 3), pal.hilt);
  shade(g, mask().poly(polyOn(ax, ovalPts(0, -10, 2.4, 2.4))), iron ? pal.trim : pal.hilt);
  // The blade: a long point for A, a broad notched cleaver for B.
  const blade = mask().poly(polyOn(ax, iron
    ? [[-3.5, 4], [3.5, 4], [3, 35], [0, 43], [-3, 35]]
    : [[-3.5, 4], [4, 4], [7.5, 33], [6, 41], [-3.5, 40]]));
  if (!iron) {
    // Notches hacked out of the edge.
    for (const u of [13, 22, 30]) blade.cut(mask().poly(polyOn(ax, [[5, u], [7, u - 1.5], [7, u + 1.5]])));
  }
  shade(g, blade, pal.blade, 0.5);
  if (iron) {
    // The fuller, a rune burning down it.
    fill(g, mask().line(on(ax, 0, 8), on(ax, 0, 32), 2), pal.glow);
    for (const u of [12, 20, 28]) fill(g, mask().rect(Math.round(on(ax, 0, u).x), Math.round(on(ax, 0, u).y), 1, 1), pal.glowHot);
  } else {
    fill(g, mask().line(on(ax, -2, 8), on(ax, -2, 34), 2), pal.blade[3]);
  }
  // The crossguard.
  shade(g, mask().line(on(ax, -6, 3.5), on(ax, 6, 3.5), 3), iron ? pal.trim : pal.hilt);
}

// ── The builder ─────────────────────────────────────────────────────────────

/** The dark knight, as a posed boss. */
export const DARK_KNIGHT_ART: BossArt = bossArt({
  name: 'darkknight',
  sprite: DARK_KNIGHT_SPRITE,
  originRow: DARK_KNIGHT_ORIGIN_ROW,
  ground: GROUND,
  paint: (pose, look) => paint(placed(figureOf(pose)), look),
  glow: (look) => PALETTES[look].glow,
});
