/**
 * What is drawn on and out of the taller bodies: a shot leaves the weapon, and
 * ice, a net and a poison haze cover the whole body rather than its feet.
 *
 * Read off the drawing commands, because the size of a mark and the place a
 * shot appears are only ever in the drawing.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ONE_SECOND, aimAt, clearArena, stepPast } from './arena-testkit';
import { devHooks as g } from './game.js';
import { heroBox, weaponHeight } from '../render/characters';
import { SETTLE_SECS } from '../render/shot-lift';
import { ICE_PAD } from '../render/status-fx';

type Call = { readonly name: string; readonly args: readonly number[] };

/** A context that draws nothing and logs every call. */
function recorder(): { ctx: CanvasRenderingContext2D; log: Call[] } {
  const log: Call[] = [];
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (obj, prop) => obj[prop] ?? ((...args: number[]): unknown => {
      log.push({ name: String(prop), args });
      return { addColorStop: (): void => {}, width: 0 };
    }),
    set: (obj, prop, value): boolean => { obj[prop] = value; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

/** The drawing commands of one draw function. */
function drawn(name: string): Call[] {
  const { ctx, log } = recorder();
  g.paintInto(ctx, name);
  return log;
}

beforeAll(() => {
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: (): unknown => ({ width: 0, height: 0, getContext: () => recorder().ctx }) },
  });
});
afterAll(() => { Reflect.deleteProperty(globalThis, 'document'); });

interface Shot { x: number; y: number; vx: number; vy: number }

function hero(kind: string): { x: number; y: number } {
  g.takeClock();
  g.selectChar(kind);
  g.go('playing');
  clearArena();
  const p = g.player() as { x: number; y: number };
  p.x = 600; p.y = 500;
  // Due east over open ground.
  aimAt(1400, 500);
  return p;
}

/** The attack button, down for one step. */
function shoot(): void {
  g.shoot();
  stepPast(1);
}

/** The height a draw function put its first sprite at, by the sprite's middle. A shot is blitted on whole pixels. */
function spriteY(name: string): number {
  const [sprite, , y] = drawn(name).find((c) => c.name === 'drawImage')!.args as unknown as [{ height: number }, number, number];
  return y + sprite.height / 2;
}
/** How far whole pixels can put a sprite off its true height. */
const SNAP = 0.5;

const HUD = (): number => (g.config() as { hudHeight: number }).hudHeight;

describe('a shot in flight', () => {
  /** Puts one shot of the hero's in the air and hands back its list and its drawing. */
  const FIRED = {
    archer: () => { shoot(); return { shots: g.arrows() as Shot[], draw: 'arrows' }; },
    wizard: () => { shoot(); return { shots: g.arrows() as Shot[], draw: 'arrows' }; },
    ranger: () => { shoot(); return { shots: g.arrows() as Shot[], draw: 'arrows' }; },
    sapper: () => { g.sapperShot(); return { shots: g.sapperShots() as Shot[], draw: 'sapperShots' }; },
  } as const;

  for (const [kind, fire] of Object.entries(FIRED)) {
    it(`leaves the ${kind}'s weapon and settles onto its own line`, () => {
      const p = hero(kind);
      const { shots, draw } = fire();
      expect(shots.length).toBeGreaterThan(0);
      const drawnY = (): number => spriteY(draw) - HUD();
      const shot = shots[0]!;
      const above = shot.y - drawnY();
      expect(above, 'at the muzzle').toBeGreaterThan(weaponHeight(kind as 'archer') * 0.6);
      expect(above).toBeLessThanOrEqual(weaponHeight(kind as 'archer') + SNAP);
      expect(Math.abs(shot.y - p.y), 'the shot itself never moved off its line').toBeLessThan(40);
      stepPast(Math.ceil(SETTLE_SECS * ONE_SECOND) + 1);
      expect(shots[0], 'still flying').toBe(shot);
      expect(Math.abs(drawnY() - shot.y)).toBeLessThanOrEqual(SNAP);
    });
  }
});

describe('a fire arrow leaving the bow', () => {
  it('sheds its flames off the shaft as it is drawn, not off its line', () => {
    hero('archer');
    const inv = g.inv() as Record<string, number>;
    inv['fireArrows'] = 1;
    shoot();
    const arrow = (g.arrows() as Shot[])[0]!;
    let shed = 0;
    for (let i = 0; i < Math.floor(SETTLE_SECS * ONE_SECOND); i++) {
      const before = g.counts().particles;
      stepPast(1);
      if (g.counts().particles === before) continue;
      const shaft = spriteY('arrows');
      // The newest flame, a stamp drawn by its corner.
      const [stamp, x, y] = drawn('particles').filter((c) => c.name === 'drawImage').at(-1)!.args as unknown as
        [{ width: number; height: number }, number, number];
      expect(Math.abs(x + stamp.width / 2 - arrow.x), `flame ${shed} is this arrow's`).toBeLessThan(20);
      expect(Math.abs(y + stamp.height / 2 - shaft), `flame ${shed}`).toBeLessThan(3);
      shed++;
    }
    expect(shed, 'flames while it settles').toBeGreaterThan(2);
  });
});

describe('what goes over a body covers it', () => {
  /** The rows the ice covers, from the body's origin at `y`: its picture, less the frame round it. */
  function iceRows(log: Call[], y: number): { top: number; bottom: number } {
    // The ice is the last thing drawn over the body.
    const [sprite, , at] = log.filter((c) => c.name === 'drawImage').at(-1)!.args as unknown as [{ height: number }, number, number];
    const top = at - HUD() - y;
    return { top: top + ICE_PAD, bottom: top + sprite.height - ICE_PAD };
  }

  interface Foe { x: number; y: number; frozenTimer: number; heldTimer: number; white?: boolean }

  /** One foe alone on the field, still and unhurt. */
  function alone(list: 'crows' | 'skeletons' | 'soldiers', spawn: () => void): Foe {
    hero('archer');
    for (const each of [g.crows(), g.skeletons(), g.soldiers()] as unknown[][]) each.length = 0;
    spawn();
    const foe = (g[list]() as Foe[])[0]!;
    foe.x = 700; foe.y = 500;
    return foe;
  }

  /** Every kind that ice can catch, and the rows it is painted over from its origin. */
  const ICED = [
    { name: 'crow', list: 'crows', spawn: () => g.spawnCrow(), top: -16, bottom: 9 },
    { name: 'skeleton', list: 'skeletons', spawn: () => g.spawnSkeleton('normal'), top: -28, bottom: 9 },
    { name: 'rat', list: 'skeletons', spawn: () => g.spawnSkeleton('rat'), top: -9, bottom: 4 },
    { name: 'spearman', list: 'soldiers', spawn: () => g.spawnSoldier('spearman'), top: -28, bottom: 8 },
  ] as const;

  for (const { name, list, spawn, top, bottom } of ICED) {
    it(`ice on a ${name} reaches from its head to its feet`, () => {
      const foe = alone(list, spawn);
      foe.frozenTimer = 2;
      const ice = iceRows(drawn('foes'), foe.y);
      expect(Math.abs(ice.top - top)).toBeLessThanOrEqual(1);
      expect(Math.abs(ice.bottom - bottom)).toBeLessThanOrEqual(1);
    });
  }

  it('ice and a net go over a white crow too', () => {
    const crow = alone('crows', () => g.spawnCrow());
    crow.white = true; crow.frozenTimer = 2; crow.heldTimer = 2;
    expect(() => { drawn('foes'); drawn('heldMarkers'); }).not.toThrow();
  });

  for (const kind of ['archer', 'wizard', 'knight', 'ranger', 'sapper'] as const) {
    it(`ice and poison on the ${kind} are as tall as the drawn hero`, () => {
      const { y } = hero(kind);
      const { cy, ry } = heroBox(kind);
      const ice = iceRows(drawn('frozenPlayer'), y);
      expect(ice.top).toBeLessThan(cy - ry);
      expect(ice.bottom).toBeGreaterThan(cy + ry);
      // The haze is the first shape filled, the bubbles come after it.
      const log = drawn('poisonedPlayer');
      const haze = log.slice(0, log.findIndex((c) => c.name === 'fill')).filter((c) => c.name === 'rect').map((c) => c.args[1]! - HUD() - y);
      expect(Math.abs(Math.min(...haze) - (cy - ry))).toBeLessThanOrEqual(3);
      expect(Math.abs(Math.max(...haze) + 2 - (cy + ry))).toBeLessThanOrEqual(3);
    });
  }

  it('a net on a skeleton is as tall as the skeleton', () => {
    hero('archer');
    (g.skeletons() as unknown[]).length = 0;
    (g.crows() as unknown[]).length = 0;
    g.spawnSkeleton('normal');
    const s = (g.skeletons() as { heldTimer: number }[])[0]!;
    s.heldTimer = 1;
    const ys = drawn('heldMarkers').filter((c) => c.name === 'moveTo' || c.name === 'lineTo').map((c) => c.args[1]!);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThanOrEqual(36);
  });
});

describe('out of ammunition', () => {
  /** The drawing with `ammo` in the bag, as the filled rectangles of the arm and weapon. */
  const rects = (): number => drawn('player').filter((c) => c.name === 'fillRect').length;

  for (const kind of ['ranger', 'sapper'] as const) {
    it(`the ${kind} keeps the arm, with the pitchfork at its fist`, () => {
      hero(kind);
      empty();
      expect(rects(), 'no arm painted').toBeGreaterThan(20);
    });
  }

  /** How far the archer's live arm and weapon reach across a level aim, in px from his bow shoulder. */
  const reachAcross = (): number => {
    const live = drawn('player').filter((c) => c.name === 'fillRect' && Math.abs(c.args[0]!) < 60);
    return Math.max(...live.map((c) => Math.abs(c.args[1]! + weaponHeight('archer'))));
  };
  const empty = (): void => {
    const inv = g.inv() as Record<string, number>;
    for (const k of Object.keys(inv)) if (typeof inv[k] === 'number') inv[k] = 0;
  };

  it('the archer puts the bow away and keeps the arm', () => {
    hero('archer');
    stepPast(1);
    expect(reachAcross(), 'the bow, stocked').toBeGreaterThan(10);
    empty();
    expect(rects(), 'no arm painted').toBeGreaterThan(20);
    expect(reachAcross(), 'the bow, empty').toBeLessThan(6);
  });

  it('the archer keeps the bow through the release of his last arrow', () => {
    hero('archer');
    empty();
    (g.inv() as Record<string, number>)['arrows'] = 1;
    shoot();
    expect((g.inv() as Record<string, number>)['arrows']).toBe(0);
    expect(reachAcross(), 'mid-release').toBeGreaterThan(10);
    stepPast(ONE_SECOND);
    expect(reachAcross(), 'after it').toBeLessThan(6);
  });
});

describe('the reticle', () => {
  it.each(['archer', 'wizard', 'knight', 'ranger', 'sapper'])('of the %s is drawn on the point the shot goes to', (kind) => {
    hero(kind);
    const at = g.reticleAt() as { x: number; y: number };
    const log = drawn('reticle');
    expect(log.find((c) => c.name === 'translate')!.args).toEqual([Math.round(at.x), Math.round(at.y)]);
    expect(log.some((c) => c.name === 'rect')).toBe(true);
  });

  it('of the sapper shows the reach his bomb has', () => {
    hero('sapper');
    const reach = (g.config() as { dynamiteBlastRadius: number }).dynamiteBlastRadius;
    const xs = drawn('reticle').filter((c) => c.name === 'rect').map((c) => c.args[0]! + c.args[2]!);
    expect(Math.max(...xs)).toBe(reach);
  });
});
