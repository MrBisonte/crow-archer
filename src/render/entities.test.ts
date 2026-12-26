import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  drawCrow,
  drawPickup,
  drawShot, drawShotFlame,
  type PickupKind,
  type ShotFlavour,
  type ShotVisual,
} from './entities';
import { stamps } from './stamps';
import { CROW_FADE_SECS, CROW_FALL_SECS, crowFallAlpha } from './foes/crows';
import { ALIVE, down, type Life } from './pose';
import { TICK_HZ } from '../sim/tick';
import { SATCHEL_ARM_FUSE_TICKS } from '../sim/weapons';

/**
 * One thing the code did to the context, in order. Property sets and method
 * calls share a log because several assertions here are about ordering — which
 * colour was set last before the countdown was written, for instance.
 */
type Entry =
  | { kind: 'call'; name: string; args: readonly unknown[] }
  | { kind: 'set'; name: string; value: unknown };

interface Recorder {
  ctx: CanvasRenderingContext2D;
  log: Entry[];
}

/** Everything the painters call. All no-ops; only the fact of the call matters. */
const NO_OP_METHODS = [
  'save', 'restore', 'translate', 'scale', 'rotate', 'beginPath', 'moveTo', 'lineTo',
  'arc', 'ellipse', 'quadraticCurveTo', 'bezierCurveTo', 'closePath', 'fill', 'stroke',
  'fillRect', 'strokeRect', 'drawImage', 'setLineDash', 'fillText', 'arcTo', 'rect',
  'clip', 'clearRect',
];

/**
 * A canvas context that draws nothing and remembers everything. The project
 * runs vitest under node with no DOM, and a fake is the point anyway: these are
 * assertions about the drawing commands, not about pixels.
 */
function fakeContext(): Recorder {
  const log: Entry[] = [];
  const target: Record<string, unknown> = {};
  for (const name of NO_OP_METHODS) {
    target[name] = (...args: unknown[]): void => { log.push({ kind: 'call', name, args }); };
  }
  const record = (name: string) => (...args: unknown[]): void => {
    log.push({ kind: 'call', name, args });
  };
  const gradient = { addColorStop: (): void => {} };
  target['createLinearGradient'] = (...args: unknown[]) => {
    record('createLinearGradient')(...args);
    return gradient;
  };
  target['createRadialGradient'] = (...args: unknown[]) => {
    record('createRadialGradient')(...args);
    return gradient;
  };
  target['measureText'] = (...args: unknown[]) => {
    record('measureText')(...args);
    return { width: 0 };
  };
  const proxy = new Proxy(target, {
    set(obj, prop, value): boolean {
      if (typeof prop === 'string') log.push({ kind: 'set', name: prop, value });
      return Reflect.set(obj, prop, value);
    },
  });
  return { ctx: proxy as unknown as CanvasRenderingContext2D, log };
}

const callsOf = (rec: Recorder, name: string): readonly (readonly unknown[])[] =>
  rec.log.flatMap((e) => (e.kind === 'call' && e.name === name ? [e.args] : []));

const setsOf = (rec: Recorder, prop: string): unknown[] =>
  rec.log.flatMap((e) => (e.kind === 'set' && e.name === prop ? [e.value] : []));

/** Every colour the draw committed to, in order. */
const stylesOf = (rec: Recorder): string[] =>
  rec.log.flatMap((e) =>
    e.kind === 'set'
    && (e.name === 'fillStyle' || e.name === 'strokeStyle')
    && typeof e.value === 'string'
      ? [e.value]
      : []);

/** Every sprite the draw blitted, in order, and where its corner went. */
const blitsOf = (rec: Recorder): { canvas: HTMLCanvasElement; at: readonly unknown[] }[] =>
  callsOf(rec, 'drawImage').map(([canvas, ...at]) => ({ canvas: canvas as HTMLCanvasElement, at }));

const textsOf = (rec: Recorder): unknown[] => callsOf(rec, 'fillText').map((args) => args[0]);

const shot = (over: Partial<ShotVisual> = {}): ShotVisual =>
  ({ x: 100, y: 50, angle: 0, flavour: 'arrow', team: 0, fuse: 0, ...over });

/** Draws one shot into a fresh recorder and hands the recorder back. */
const recordShot = (over: Partial<ShotVisual>, loopT = 0): Recorder => {
  const rec = fakeContext();
  drawShot(rec.ctx, shot(over), loopT, 32);
  return rec;
};

/** The contract every one of these functions owes its caller. */
function expectContextHandedBack(rec: Recorder): void {
  expect(callsOf(rec, 'save').length).toBeGreaterThan(0);
  expect(callsOf(rec, 'save')).toHaveLength(callsOf(rec, 'restore').length);
  expect(setsOf(rec, 'globalAlpha').at(-1) ?? 1).toBe(1);
  expect(callsOf(rec, 'setLineDash').at(-1) ?? [[]]).toEqual([[]]);
}

/** Numbers the stub canvases, so two sprites of one size do not compare equal. */
let canvases = 0;

beforeAll(() => {
  // The crow's eye glow comes from the shared stamp cache, which bakes it into
  // an offscreen canvas. Stubbed here rather than in the source, because the
  // source must keep talking to a real canvas in the browser.
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement(tag: string): unknown {
        if (tag !== 'canvas') throw new Error(`the renderer only makes canvases, not <${tag}>`);
        return { id: ++canvases, width: 0, height: 0, getContext: (): CanvasRenderingContext2D => fakeContext().ctx };
      },
    },
  });
});

afterAll(() => { Reflect.deleteProperty(globalThis, 'document'); });

const FLAVOURS: readonly ShotFlavour[] = ['arrow', 'bolt', 'dynamite'];
const KINDS: readonly PickupKind[] = ['ricochet', 'fire', 'shield'];

describe('drawShot', () => {
  it('draws every flavour without falling over', () => {
    for (const flavour of FLAVOURS) {
      expect(() => recordShot({ flavour, fuse: 0.4 }, 1.7)).not.toThrow();
    }
  });

  it('hands the context back the way it found it', () => {
    for (const flavour of FLAVOURS) expectContextHandedBack(recordShot({ flavour, fuse: 0.4 }, 1.7));
  });

  it('draws below the HUD, because that is where the arena starts', () => {
    expect(callsOf(recordShot({ x: 100, y: 50 }), 'translate')[0]).toEqual([100, 82]);
  });

  it('points an arrow and a bolt where they are going', () => {
    for (const flavour of ['arrow', 'bolt'] as const) {
      const east = blitsOf(recordShot({ flavour, angle: 0 }));
      expect(east).toHaveLength(1);
      expect(blitsOf(recordShot({ flavour, angle: Math.PI / 2 }))).not.toEqual(east);
    }
  });

  it('draws a shot on whole pixels, wherever the sim has it', () => {
    for (const flavour of FLAVOURS) {
      const rec = recordShot({ flavour, x: 100.4, y: 50.7, fuse: 0.4 }, 1.3);
      for (const name of ['translate', 'drawImage'])
        for (const args of callsOf(rec, name))
          for (const n of args) if (typeof n === 'number') expect(Number.isInteger(n), `${flavour} ${name} ${n}`).toBe(true);
    }
  });

  it('streams the fire of a burning shot along its flight, and stands it up on a bomb', () => {
    const flame = (flavour: ShotVisual['flavour'], angle: number): unknown => {
      const rec = fakeContext();
      drawShotFlame(rec.ctx, shot({ flavour, angle }), 0, 32);
      expect(blitsOf(rec), flavour).toHaveLength(1);
      return blitsOf(rec);
    };
    for (const flavour of ['arrow', 'bolt', 'shock'] as const) expect(flame(flavour, 0), flavour).not.toEqual(flame(flavour, 2));
    for (const flavour of ['dynamite', 'satchel'] as const) expect(flame(flavour, 0), flavour).toEqual(flame(flavour, 2));
  });

  it('paints the two sides apart, so you can tell whose shot is coming at you', () => {
    for (const flavour of ['arrow', 'bolt'] as const) {
      expect(blitsOf(recordShot({ flavour, team: 0 }))).not.toEqual(blitsOf(recordShot({ flavour, team: 1 })));
    }
  });

  it('draws the same dynamite for both sides, because the blast does not take sides', () => {
    const theirs = recordShot({ flavour: 'dynamite', team: 0, fuse: 0.3 }, 2);
    const ours = recordShot({ flavour: 'dynamite', team: 1, fuse: 0.3 }, 2);
    expect(blitsOf(theirs)).toEqual(blitsOf(ours));
    expect(stylesOf(theirs)).toEqual(stylesOf(ours));
  });

  describe('dynamite', () => {
    const dyn = (fuse: number, loopT = 0): Recorder =>
      recordShot({ flavour: 'dynamite', fuse }, loopT);

    it('shows the blast it is about to make', () => {
      // The ring is the first shape filled, in square marks round the stick.
      const marks = callsOf(dyn(0.2), 'rect') as [x: number, y: number, w: number][];
      expect(Math.max(...marks.map(([x, , w]) => x + w))).toBe(90);
      expect(Math.min(...marks.map(([x]) => x))).toBe(-90);
    });

    it('counts the seconds down as the fuse burns', () => {
      expect(textsOf(dyn(0.1)).at(-1)).toBe('2');
      expect(textsOf(dyn(0.9)).at(-1)).toBe('1');
      expect(textsOf(dyn(0.1))).not.toEqual(textsOf(dyn(0.9)));
    });

    it('never shows a zero, which would claim it had already gone off', () => {
      expect(textsOf(dyn(1))).not.toContain('0');
    });

    it('runs the number white, then amber, then red as it runs out', () => {
      expect(stylesOf(dyn(0.1)).at(-1)).toBe('#FFFFFF');
      expect(stylesOf(dyn(0.5)).at(-1)).toBe('#FFB400');
      expect(stylesOf(dyn(0.9)).at(-1)).toBe('#FF1F1F');
    });

    it('tumbles on the clock, so no stored angle has to be sent for it', () => {
      expect(blitsOf(dyn(0.4, 0))[1]).not.toEqual(blitsOf(dyn(0.4, 1.5))[1]);
    });

    it('shortens the cord the further the fuse has burnt', () => {
      expect(blitsOf(dyn(0.1))[1]).not.toEqual(blitsOf(dyn(0.8))[1]);
    });
  });

  describe('satchel', () => {
    // The bag carries only a normalised fuse, so the seconds on it come from
    // the renderer's own copy of the fuse length. Pinned to the sim's figure:
    // a copy that drifts counts down to the wrong moment.
    it('counts down from the fuse the sim arms it with', () => {
      const justArmed = recordShot({ flavour: 'satchel', fuse: 0.01 }, 0);
      expect(textsOf(justArmed).at(-1)).toBe(String(Math.ceil(SATCHEL_ARM_FUSE_TICKS / TICK_HZ)));
    });

    it('shows no countdown and no spark before it is armed', () => {
      expect(textsOf(recordShot({ flavour: 'satchel', fuse: 0 }, 0))).toEqual([]);
      expect(blitsOf(recordShot({ flavour: 'satchel', fuse: 0 }))).toHaveLength(2);
      expect(blitsOf(recordShot({ flavour: 'satchel', fuse: 0.2 }))).toHaveLength(3);
    });
  });
});

describe('drawPickup', () => {
  const pickup = (kind: PickupKind, loopT = 0): Recorder => {
    const rec = fakeContext();
    drawPickup(rec.ctx, { x: 60, y: 40, kind }, loopT, 32);
    return rec;
  };

  it('draws all three kinds without falling over', () => {
    for (const kind of KINDS) expect(() => pickup(kind, 3.1)).not.toThrow();
  });

  it('hands the context back the way it found it', () => {
    for (const kind of KINDS) expect(setsOf(pickup(kind, 3.1), 'globalAlpha').at(-1) ?? 1).toBe(1);
  });

  it('gives each kind a look of its own, so loot is identifiable on sight', () => {
    expect(new Set(KINDS.map((kind) => blitsOf(pickup(kind)).at(-1)?.canvas)).size).toBe(3);
  });

  it('bobs over a shadow that stays put, so loot does not read as scenery', () => {
    const [low, high] = [blitsOf(pickup('shield', 0)), blitsOf(pickup('shield', 0.7))];
    expect(low[0]).toEqual(high[0]);
    expect(low.at(-1)?.at).not.toEqual(high.at(-1)?.at);
  });

  it('draws below the HUD', () => {
    const { canvas, at } = blitsOf(pickup('fire'))[0]!;
    expect(at).toEqual([60 - canvas.width / 2, 72 + 12 - canvas.height / 2]);
  });
});

describe('drawCrow', () => {
  const crow = (wingPhase: number, loopT = 0, life: Life = ALIVE): Recorder => {
    const rec = fakeContext();
    drawCrow(rec.ctx, { x: 200, y: 90, wingPhase, life }, loopT, 32);
    return rec;
  };
  /** The sprite canvas the crow's body was blitted from: the first drawImage. */
  const body = (rec: Recorder): unknown => callsOf(rec, 'drawImage')[0]?.[0];

  it('draws without falling over and hands the context back', () => {
    expect(() => crow(1.2, 4.4)).not.toThrow();
    expectContextHandedBack(crow(1.2, 4.4));
    expectContextHandedBack(crow(0, 0, down(0.5)));
  });

  it('draws below the HUD', () => {
    expect(callsOf(crow(0), 'translate')[0]).toEqual([200, 122]);
  });

  it('flaps: a different wing phase blits a different frame', () => {
    expect(body(crow(0.4))).not.toBe(body(crow(2.9)));
  });

  it('faces the way the flock flies, which is -x', () => {
    expect(callsOf(crow(1), 'scale')).toEqual([[-1, 1]]);
  });

  it('a shot crow falls: no shadow, no eye, a death frame', () => {
    const falling = crow(0, 0, down(0.5));
    expect(callsOf(falling, 'ellipse')).toEqual([]);
    expect(callsOf(falling, 'drawImage')).toHaveLength(1);
    expect(body(falling)).not.toBe(body(crow(0)));
  });

  it('fades a shot crow out at the end of its fall, as single player does', () => {
    expect(setsOf(crow(0), 'globalAlpha')).toEqual([]);
    expect(setsOf(crow(0, 0, down(0.1)), 'globalAlpha')).toEqual([crowFallAlpha(0.1)]);
    const fading = CROW_FALL_SECS - CROW_FADE_SECS / 2;
    expect(setsOf(crow(0, 0, down(fading)), 'globalAlpha')).toEqual([crowFallAlpha(fading)]);
    expect(crowFallAlpha(fading)).toBeLessThan(1);
  });

  it('never blurs live, because a whole flock of them would cost the frame', () => {
    expect(setsOf(crow(1, 2), 'shadowBlur')).toEqual([0]);
    // The body, then the baked eye.
    expect(callsOf(crow(1, 2), 'drawImage')).toHaveLength(2);
  });

  it('reuses one baked eye and one canvas per frame across the flock', () => {
    crow(0.1);
    const before = stamps.size;
    crow(0.1, 3);
    crow(0.1 + Math.PI * 2, 7);
    expect(stamps.size).toBe(before);
  });
});
