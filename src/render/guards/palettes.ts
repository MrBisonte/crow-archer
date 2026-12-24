/**
 * The guards' colours, one letter per tone, four tones a material, lit from
 * the upper left.
 *
 * Every kind wears the same cloth, so the retinue reads as one company before
 * it reads as four kinds: the militia, in ochre padded jacks, olive hoods,
 * dull iron and patched brown hose. The team trim is a scarf at the throat
 * and a band on the shield.
 *
 * `*` and `#` are the team trim and its shade, filled in per call. `+` is the
 * rank gold, used for nothing but the rank studs, so a rank is countable as
 * that colour alone.
 */

import type { GuardKind } from '../../sim/guards';
import { shadeHex } from '../pixel-grid';
import type { Palette } from '../paint-kit';

/** The rank gold. Nothing else on a guard is painted in it. */
export const RANK_GOLD = '#FFD23C';
/** The priest's cross. Nothing else in the retinue is painted in it. */
export const CROSS_RED = '#D62828';
/** The cross's shaded half. */
export const CROSS_SHADE = '#981A1A';

const SKIN = { S: '#F2CCA4', s: '#D9A27A', k: '#A86E4E', K: '#6A3E2C', e: '#1E1410' };
const LEATHER = { L: '#A87A4A', l: '#7E5632', m: '#5A3A20', M: '#38220E' };
const WOOD = { R: '#C89A5E', r: '#946634', q: '#5E3E1E' };
const BRASS = { g: '#C8962E', G: '#F0D27C' };
/** The rank stud, and the dark strap it is riveted to. */
const RANK = { '+': RANK_GOLD, '=': '#2E1C0C' };
const CROSS = { x: CROSS_RED, X: CROSS_SHADE };
/** Light for a blessing, and its warm edge. */
const GLOW = { '!': '#FFF6C8', '?': '#FFC94A' };

const COMMON = { ...SKIN, ...LEATHER, ...WOOD, ...BRASS, ...RANK, ...CROSS, ...GLOW };

/**
 * The letters every kind carries, by material:
 *
 * C c d D  the main cloth (jack, habit)
 * H h j J  the second cloth (hood, sleeves, cap)
 * P p o O  hose
 * Z z v V  steel
 * n N      mail, lit and dark
 * B b      boots, lit and dark (with M for the sole)
 */
const BASE: Palette = {
  ...COMMON,
  C: '#D8B47C', c: '#B48E58', d: '#8A6A3E', D: '#5C4628',
  H: '#7E8648', h: '#606834', j: '#454C24', J: '#2C3216',
  P: '#8A6E52', p: '#6A523A', o: '#4C3A28', O: '#30241A',
  Z: '#C6C4BA', z: '#989690', v: '#6C6A64', V: '#46443F',
  n: '#8C8C84', N: '#56564F',
  B: '#5A4030', b: '#3C2A1C',
};

/**
 * What a kind changes from the base. The priest wears a friar's brown habit
 * and a rope girdle; nothing else differs by kind, which is the point.
 */
const KIND_OVERRIDES: Partial<Record<GuardKind, Palette>> = {
  priest: { C: '#A8865E', c: '#84643E', d: '#62482A', D: '#40301C', H: '#9C7C56', h: '#7A5C3A', j: '#5A4228', J: '#3A2A18' },
};

/** The horse's coat, mane and hooves: a bay rouncey with a black mane, a farm horse pressed into service. Only the knight reads these letters. */
export const HORSE: Palette = { 1: '#C88A56', 2: '#9E623A', 3: '#744426', 4: '#4C2A16', 5: '#2E2420', 6: '#16100C', 7: '#2A2420' };

/** The palette for one kind with the team trim filled in. */
export function paletteFor(kind: GuardKind, trim: string): Palette {
  return {
    ...BASE,
    ...(KIND_OVERRIDES[kind] ?? {}),
    ...HORSE,
    '*': trim,
    '#': shadeHex(trim, 0.62),
  };
}

/** Every colour a kind can paint, trim aside. For the tests. */
export function baseColours(kind: GuardKind): readonly string[] {
  const { '+': _rank, ...rest } = { ...BASE, ...(KIND_OVERRIDES[kind] ?? {}), ...HORSE };
  return Object.values(rest);
}
