/**
 * What the single-player run hands the posed crows and bosses, and what it
 * draws of the fallen: a tell that a hit must not hide, a pinned crow that
 * cannot dive, and remains that belong to the map they fell on.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { ONE_SECOND, aimAt, clearArena, stepPast } from './arena-testkit';
import { devHooks as g } from './game.js';
import { ARCHER_DRAW_SECS, KNIGHT_WIND_SECS } from '../render/foes/boss-pose';

/** One thing the code did to the context, in order. */
type Entry =
  | { kind: 'call'; name: string; args: readonly unknown[] }
  | { kind: 'set'; name: string; value: unknown };

/** A context that draws nothing and logs every call and property set. */
function recorder(): { ctx: CanvasRenderingContext2D; log: Entry[] } {
  const log: Entry[] = [];
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      return (...args: unknown[]): unknown => {
        log.push({ kind: 'call', name: String(prop), args });
        return { addColorStop: (): void => {}, width: 0 };
      };
    },
    set(obj, prop, value): boolean {
      log.push({ kind: 'set', name: String(prop), value });
      obj[prop] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

const callsOf = (log: Entry[], name: string): number =>
  log.filter((e) => e.kind === 'call' && e.name === name).length;
const setsOf = (log: Entry[], name: string): unknown[] =>
  log.flatMap((e) => (e.kind === 'set' && e.name === name ? [e.value] : []));

beforeAll(() => {
  // Sprites are baked into offscreen canvases through the stamp cache.
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: (): unknown => ({ width: 0, height: 0, getContext: () => recorder().ctx }),
    },
  });
});

afterAll(() => { Reflect.deleteProperty(globalThis, 'document'); });

interface Boss {
  kind: string; bstate: string; x: number; y: number;
  volleyCD: number; stateTimer: number; hitFlash: number; dazeTimer: number;
  charge: number; chargeAngle: number; chargeCD: number; facing: number;
}

/** Opens a fight with boss stage `n` on its own map, and hands the boss back unhurt and undazed. */
function fight(n: number, map: string): Boss {
  g.takeClock();
  g.pick('archer');
  g.go('playing');
  g.generateMap(map);
  g.spawnBossNow(n);
  g.go('boss_fight');
  const boss = g.boss() as Boss;
  boss.hitFlash = 0;
  boss.dazeTimer = 0;
  return boss;
}

/** A daze long enough to sit in its stun phase. */
const stunSecs = (): number => {
  const c = g.config() as { bossDazeSlow1Duration: number; bossDazeSlow2Duration: number };
  return c.bossDazeSlow1Duration + c.bossDazeSlow2Duration + 0.5;
};

describe('the dark archer', () => {
  /** In orbit, halfway through his draw before a volley. */
  const drawing = (): Boss => {
    const boss = fight(2, 'castle');
    expect(boss.kind).toBe('dark_archer');
    boss.bstate = 'orbit';
    boss.volleyCD = ARCHER_DRAW_SECS * 0.5;
    return boss;
  };

  it('keeps the draw on screen through a hit', () => {
    const boss = drawing();
    expect(g.bossPoseKey()).toBe('attack1');
    boss.hitFlash = 0.1;
    expect(g.bossPoseKey()).toBe('attack1');
  });

  it('still recoils from a hit when he is not drawing', () => {
    const boss = drawing();
    boss.volleyCD = ARCHER_DRAW_SECS + 1;
    boss.hitFlash = 0.1;
    expect(g.bossPoseKey()).toBe('hit');
  });

  it('does not hold a draw through a stun', () => {
    const boss = drawing();
    boss.dazeTimer = stunSecs();
    expect(g.bossPoseKey()).not.toMatch(/^attack/);
  });

  it('shows no release when the fight opens, before any volley has flown', () => {
    // The cooldown starts at the full interval, the same value a shot resets
    // it to. Read from the cooldown alone, the opening looks like a shot.
    const boss = fight(2, 'castle');
    boss.bstate = 'orbit';
    expect(boss.volleyCD).toBe((g.config() as { darkArcherVolleyInterval: number }).darkArcherVolleyInterval);
    expect(g.bossPoseKey()).not.toBe('attack3');
  });

  it('shows the release on the step a volley flies', () => {
    const boss = drawing();
    // He looses only when he can see the hero, so he stands on open ground.
    clearArena();
    const hero = g.player() as unknown as { x: number; y: number };
    boss.x = hero.x + 100;
    boss.y = hero.y;
    boss.volleyCD = 1e-6;
    stepPast(1);
    expect(g.bossPoseKey()).toBe('attack3');
  });
});

describe('the dark knight', () => {
  /** At the end of his lead-in, raising the blade. */
  const raising = (): Boss => {
    const boss = fight(3, 'castle');
    expect(boss.kind).toBe('dark_knight');
    boss.bstate = 'orbit';
    const orbit = (g.config() as { darkKnightOrbitDuration: number }).darkKnightOrbitDuration;
    boss.stateTimer = orbit - KNIGHT_WIND_SECS / 2;
    return boss;
  };

  it('keeps the raise on screen through a hit', () => {
    const boss = raising();
    expect(g.bossPoseKey()).toMatch(/^attack/);
    boss.hitFlash = 0.1;
    expect(g.bossPoseKey()).toMatch(/^attack/);
  });

  it('does not hold a raise through a stun', () => {
    const boss = raising();
    boss.dazeTimer = stunSecs();
    expect(g.bossPoseKey()).not.toMatch(/^attack/);
  });
});

describe('a pinned crow', () => {
  interface Crow { x: number; y: number; state: string; frozenTimer?: number; heldTimer: number }

  /** An aggro crow 30 px from the hero, well inside its dive. */
  function diving(): Crow {
    g.takeClock();
    g.pick('archer');
    g.go('playing');
    g.generateMap('forest');
    g.spawnCrow();
    const c = (g.crows() as Crow[]).at(-1);
    if (c === undefined) throw new Error('spawnCrow put nothing on the field');
    const p = g.player() as { x: number; y: number };
    c.state = 'aggro'; c.x = p.x + 30; c.y = p.y; c.heldTimer = 0; c.frozenTimer = 0;
    return c;
  }

  it('dives when free', () => {
    expect(g.crowPoseKey(diving())).toMatch(/^attack/);
  });

  it('hovers when iced, rather than diving on the spot', () => {
    const c = diving();
    c.frozenTimer = 2;
    expect(g.crowPoseKey(c)).toMatch(/^idle/);
  });

  it('hovers when netted, rather than diving on the spot', () => {
    const c = diving();
    c.heldTimer = 2;
    expect(g.crowPoseKey(c)).toMatch(/^idle/);
  });
});

describe('a pinned soldier', () => {
  interface Soldier { x: number; y: number; heldTimer: number; frozenTimer: number; walkPhase: number; shotCD: number }

  /** A bowman in reach of the hero with his next shot about to go, or a spearman at arm's length. */
  function attacking(kind: 'archer' | 'spearman'): Soldier {
    g.takeClock();
    g.pick('archer');
    g.go('playing');
    g.generateMap('forest');
    (g.soldiers() as unknown[]).length = 0;
    g.spawnSoldier(kind);
    const s = (g.soldiers() as Soldier[])[0]!;
    const p = g.player() as { x: number; y: number };
    s.x = p.x + (kind === 'archer' ? 60 : 5); s.y = p.y;
    s.heldTimer = 0; s.frozenTimer = 0; s.shotCD = 0.05;
    return s;
  }

  for (const kind of ['archer', 'spearman'] as const) {
    it(`strikes when free and holds still when iced or netted (${kind})`, () => {
      expect(g.soldierPoseKey(attacking(kind))).toMatch(/^attack/);
      for (const pin of ['frozenTimer', 'heldTimer'] as const) {
        const s = attacking(kind);
        s[pin] = 5;
        const seen = new Set<string>();
        for (let i = 0; i < 2 * ONE_SECOND; i++) {
          stepPast(1);
          g.healHero();
          seen.add(g.soldierPoseKey(s) as string);
        }
        expect([...seen], pin).toEqual(['idle0']);
      }
    });
  }
});

describe('the crow king stunned', () => {
  it('drops a screech or a gather the moment he is stunned', () => {
    const king = fight(1, 'forest') as Boss & { screchCD: number };
    for (const state of ['screech', 'orbit']) {
      king.bstate = state;
      king.stateTimer = 0.1;
      king.screchCD = 0.05;
      king.dazeTimer = 0;
      expect(g.crowKingPoseKey(), state).toMatch(/^attack/);
      king.dazeTimer = stunSecs();
      expect(g.crowKingPoseKey(), state).not.toMatch(/^attack/);
    }
  });
});

describe('a boss hit', () => {
  it('flashes for the shared hit duration', () => {
    const boss = fight(2, 'castle');
    const c = g.config() as { hitFlashSecs: number };
    const was = c.hitFlashSecs;
    c.hitFlashSecs = 0.4;
    try {
      clearArena();
      const p = g.player() as { x: number; y: number };
      p.x = 600; p.y = 500;
      aimAt(1400, 500);
      g.shoot();
      for (let i = 0; i < ONE_SECOND && boss.hitFlash === 0; i++) {
        boss.x = 680; boss.y = 500; (boss as { shield?: boolean }).shield = false;
        stepPast(1);
      }
      // Set this step, and counted down by at most this step.
      expect(boss.hitFlash).toBeGreaterThan(0.4 - 2 / ONE_SECOND);
    } finally {
      c.hitFlashSecs = was;
    }
  });
});

describe('the commander on the charge', () => {
  /** Mid-charge along `angle`, the hero a hundred pixels the other way, no next charge due. */
  const charging = (angle: number): Boss => {
    const boss = fight(5, 'cavern');
    expect(boss.kind).toBe('commander');
    const p = g.player() as { x: number; y: number };
    p.x = boss.x - Math.cos(angle) * 100;
    p.y = boss.y;
    boss.charge = 0.5;
    boss.chargeAngle = angle;
    boss.chargeCD = 10;
    return boss;
  };

  // The art faces +x and is mirrored when facing is below zero.
  it('faces right on a charge to the right with the hero behind him on the left', () => {
    const boss = charging(0);
    stepPast(1);
    expect(boss.facing).toBe(1);
  });

  it('faces left on a charge to the left with the hero behind him on the right', () => {
    const boss = charging(Math.PI);
    stepPast(1);
    expect(boss.facing).toBe(-1);
  });
});

describe('the commander struck', () => {
  /** In the cavern between charges, struck this instant for the shared hit duration. */
  const struckNow = (): Boss => {
    const boss = fight(5, 'cavern');
    expect(boss.kind).toBe('commander');
    boss.chargeCD = 10;
    boss.hitFlash = (g.config() as { hitFlashSecs: number }).hitFlashSecs;
    return boss;
  };

  it('counts his hit down once a step, at the rate of the clock', () => {
    const boss = struckNow();
    const secs = (g.config() as { hitFlashSecs: number }).hitFlashSecs;
    stepPast(6);
    expect(boss.hitFlash).toBeCloseTo(secs - 6 / ONE_SECOND, 5);
    expect(g.commanderPoseKey()).toBe('hit');
  });

  it('measures the time since the hit from the shared hit duration', () => {
    // A hit duration longer than the hit pose: the flash outlasts the recoil,
    // so 0.3 s after the hit he is out of the pose with the flash still on.
    const c = g.config() as { hitFlashSecs: number };
    const was = c.hitFlashSecs;
    c.hitFlashSecs = 0.5;
    try {
      const boss = struckNow();
      expect(g.commanderPoseKey()).toBe('hit');
      stepPast(Math.round(0.3 * ONE_SECOND));
      expect(boss.hitFlash).toBeGreaterThan(0);
      expect(g.commanderPoseKey()).not.toBe('hit');
    } finally {
      c.hitFlashSecs = was;
    }
  });
});

describe('the commander killed mid-charge', () => {
  it('fades with the death sequence and drops the dust streak', () => {
    const boss = fight(5, 'cavern');
    expect(boss.kind).toBe('commander');
    g.killBoss();
    // Into the fade: it starts 0.7 s into the death sequence.
    stepPast(Math.ceil(0.85 * ONE_SECOND));
    // The death sequence does not zero a charge; pinned so the streak is due.
    boss.charge = 0.5;
    boss.chargeAngle = 0;
    const { ctx, log } = recorder();
    g.paintInto(ctx, 'commander');
    const alphas = setsOf(log, 'globalAlpha') as number[];
    expect(alphas[0]).toBeGreaterThan(0);
    expect(alphas[0]).toBeLessThan(1);
    // The streak was three cloth rects at 0.4 alpha, then a write of 1 that
    // undid the death fade for the body drawn after it.
    expect(callsOf(log, 'fillRect')).toBe(0);
    expect(alphas).toEqual([alphas[0]]);
  });
});

describe('the fallen belong to the map they fell on', () => {
  beforeEach(() => {
    g.takeClock();
    g.pick('archer');
    g.go('playing');
    g.generateMap('forest');
  });

  it('clears shot crows and killed soldiers when the next map is generated', () => {
    (g.crowFalls() as unknown[]).push({ x: 100, y: 100, kind: 'normal', facing: -1, secs: 0 });
    (g.fallenSoldiers() as unknown[]).push({ x: 100, y: 100, kind: 'spear', facing: 1, secs: 0 });
    g.generateMap('castle');
    expect(g.crowFalls()).toEqual([]);
    expect(g.fallenSoldiers()).toEqual([]);
  });

  it('goes on falling through a boss entrance', () => {
    g.setMode('siege');
    g.go('playing');
    g.stepSim(1);
    g.downGuard(0);
    (g.crowFalls() as unknown[]).push({ x: 100, y: 100, kind: 'normal', facing: -1, secs: 0 });
    (g.fallenSoldiers() as unknown[]).push({ x: 100, y: 100, kind: 'spearman', facing: 1, secs: 0 });
    (g.skeletonRemains() as unknown[]).push({ x: 100, y: 100, kind: 'normal', facing: 1, secsDown: 0, of: g.skeletons() });
    g.spawnBossNow(1);
    g.go('boss_entrance');
    stepPast(6);
    expect(g.state()).toBe('boss_entrance');
    const aged = (list: unknown): number => {
      const [f] = list as { secs?: number; secsDown?: number }[];
      return f!.secs ?? f!.secsDown!;
    };
    for (const name of ['crowFalls', 'fallenSoldiers', 'fallenGuards', 'skeletonRemains'] as const) {
      expect(aged(g[name]()), name).toBeCloseTo(6 / ONE_SECOND, 5);
    }
    g.setMode('brawl');
  });

  it('draws a fall only where the hero can see, like every other body', () => {
    g.generateMap('maze');
    g.respawnPlayer();
    g.stepSim(1);
    const p = g.player() as { x: number; y: number };
    const c = g.config() as { canvasW: number; canvasH: number };
    // Somewhere in the fog: the far corner of the field from the hero.
    const dark = { x: p.x < c.canvasW / 2 ? c.canvasW - 40 : 40, y: p.y < c.canvasH / 2 ? c.canvasH - 80 : 80 };
    expect(g.lit(dark.x, dark.y)).toBe(false);
    expect(g.lit(p.x, p.y)).toBe(true);
    const falls = g.crowFalls() as unknown[];
    falls.push({ x: dark.x, y: dark.y, kind: 'normal', facing: -1, secs: 0 });
    const hidden = recorder();
    g.paintInto(hidden.ctx, 'crowFalls');
    expect(callsOf(hidden.log, 'drawImage')).toBe(0);

    falls.push({ x: p.x, y: p.y, kind: 'normal', facing: -1, secs: 0 });
    const seen = recorder();
    g.paintInto(seen.ctx, 'crowFalls');
    expect(callsOf(seen.log, 'drawImage')).toBe(1);
  });
});
