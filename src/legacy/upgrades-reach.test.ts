/**
 * Holds what the shop sells to each hero against what the game does.
 *
 * `rowsFor` says which eight rows a hero is offered. Each of them has to move
 * something that hero uses, or the shop takes feathers for nothing. Before
 * round 29 one list served all five heroes and ten of its forty cells were
 * dead: the knight could buy arrows.
 *
 * The question is never "does a CONFIG figure move". It is asked by playing:
 * use the ability and read the wait it leaves, fire the hero's own buttons and
 * see which pool goes down, take a pickup and count what it gave.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { CHARACTERS, type CharacterKind } from '../net/protocol';
import { NO_UPGRADES, type UpgradeId, maxLevel, rowsFor, statValue, type StatId } from '../sim/upgrades';
import { devHooks as g } from './game.js';

interface Feathers {
  wallet: () => number;
  grant: (n: number) => void;
  spend: (n: number) => void;
  maxHP: () => number;
  speed: () => number;
  stat: (id: string) => number;
  wardStart: () => boolean;
  onCrowKill: (white: boolean) => number;
  applyToGame: () => void;
  levels: () => Record<string, number>;
}
const feathers = (): Feathers => g.feathers() as unknown as Feathers;

type Pool = 'arrows' | 'dynamites' | 'satchels' | 'bombs' | 'focus';
const inv = (): Record<string, number> => g.inv() as unknown as Record<string, number>;

/** Sets one row of the hero being played to its top level, and clears the rest. */
function setLevels(id: UpgradeId | null): void {
  Object.assign(feathers().levels(), NO_UPGRADES, id === null ? {} : { [id]: maxLevel(id) });
  feathers().applyToGame();
}

/** Starts a run and clears whatever ceremony it staged in front of itself. */
function enterRun(char: CharacterKind): void {
  g.pick(char);
  g.go('playing');
  for (let i = 0; i < 8 && g.chooser() !== null; i++) g.chooserPick(0);
  g.healHero();
}

/**
 * Presses every firing button this hero has, a few times each.
 *
 * The secondary is pressed AND released. The archer's dynamite is a
 * charge-and-hold — `secondary()` only arms it and `throwDynamite` runs from
 * the release — so a probe that never let go reported that he does not spend
 * dynamite, which is the one hero the axis was named for.
 */
function useTheWholeKit(): void {
  const acts = [
    () => g.shoot(),
    () => { g.secondary(); g.stepSim(40); g.secondaryUp(); },
    () => { g.shift(); g.shiftUp(); },
  ];
  for (const act of acts) {
    for (let i = 0; i < 5; i++) { act(); g.stepSim(14); }
  }
}

/** Whether playing this hero ever draws the named pool down. */
function spendsFrom(char: CharacterKind, pool: Pool): boolean {
  enterRun(char);
  const before = inv()[pool]!;
  useTheWholeKit();
  return inv()[pool]! < before;
}

/**
 * Whether this hero ever swings the out-of-ammo melee, which is the only
 * thing `pfRange` reaches.
 *
 * Asked through the event bus rather than by watching a timer: `WEAPON_FIRED`
 * is what the swing announces, and the knight's answer is that he has no call
 * site at all — his sword is his primary and never runs out.
 */
function swingsFallbackMelee(char: CharacterKind): boolean {
  enterRun(char);
  let swung = false;
  const off = g.onEvent((e: { type: string; kind?: string }) => {
    if (e.type === 'WEAPON_FIRED' && (e.kind === 'pitchfork' || e.kind === 'broom')) swung = true;
  }) as unknown as (() => void) | undefined;
  const bag = inv();
  for (const key of ['arrows', 'fireArrows', 'ricochetArrows', 'bombs', 'fireBombs',
    'iceBombs', 'dynamites', 'satchels', 'focus']) bag[key] = 0;
  useTheWholeKit();
  if (typeof off === 'function') off();
  return swung;
}

/** Whether the axis moves a figure this hero is handed. */
function movesAFigure(char: CharacterKind, read: () => number, id: UpgradeId): boolean {
  enterRun(char);
  setLevels(null);
  const before = read();
  setLevels(id);
  const after = read();
  setLevels(null);
  return after !== before;
}

/** The wait an ability leaves behind it, read right after it is used. */
const WAITS: Partial<Record<UpgradeId, () => number>> = {
  spearRest: () => { g.shoot(); g.stepSim(1); return g.waits().spear; },
  whirlRest: () => { g.secondary(); return g.waits().whirlwind; },
  chargeRest: () => { g.shift(); g.stepSim(4); g.shiftUp(); return g.waits().charge; },
  stormRest: () => { g.secondary(); return g.waits().storm; },
  blinkRest: () => { g.shift(); return g.waits().blink; },
  barrageRest: () => { g.secondary(); return g.waits().barrage; },
};

/** The hero's wait with this row at its top level, or at none. */
function waitAt(char: CharacterKind, id: UpgradeId, row: UpgradeId | null): number {
  enterRun(char);
  setLevels(row);
  const wait = WAITS[id]!();
  setLevels(null);
  return wait;
}

/** What one ricochet pickup adds to a pool that was empty. */
function pickupGives(char: CharacterKind, pool: string, row: UpgradeId | null): number {
  enterRun(char);
  setLevels(row);
  inv()[pool] = 0;
  const at = g.player() as { x: number; y: number };
  g.pickups().push({ x: at.x, y: at.y, type: 'ricochet', life: 9 });
  g.stepSim(1);
  setLevels(null);
  return inv()[pool]!;
}

/** Whether a row does anything at all for a hero, measured. */
function measureReach(id: UpgradeId, char: CharacterKind): boolean {
  switch (id) {
    case 'hp': return movesAFigure(char, () => feathers().maxHP(), id);
    case 'speed': return movesAFigure(char, () => feathers().speed(), id);
    case 'plume': return movesAFigure(char, () => {
      // The bounty is a multiplier on a roll, so the floor of many white kills
      // is what stays deterministic.
      feathers().spend(feathers().wallet());
      let least = Infinity;
      for (let i = 0; i < 40; i++) {
        const before = feathers().wallet();
        feathers().onCrowKill(true);
        least = Math.min(least, feathers().wallet() - before);
      }
      return least;
    }, id);
    case 'ward': return movesAFigure(char, () => (feathers().wardStart() ? 1 : 0), id);
    case 'arrows': return spendsFrom(char, 'arrows');
    case 'tools': return spendsFrom(char, 'dynamites') || spendsFrom(char, 'satchels');
    case 'pouch': return spendsFrom(char, 'bombs');
    case 'restore': return pickupGives(char, 'arrows', id) > pickupGives(char, 'arrows', null);
    case 'crate': return pickupGives(char, 'bombs', id) > pickupGives(char, 'bombs', null);
    case 'javelins':
      return pickupGives(char, 'knightJavelins', id) > pickupGives(char, 'knightJavelins', null);
    case 'pfRange': return swingsFallbackMelee(char);
    case 'focusRest': return focusAfterASecond(char, id) > focusAfterASecond(char, null);
    default: return waitAt(char, id, id) < waitAt(char, id, null);
  }
}

function focusAfterASecond(char: CharacterKind, row: UpgradeId | null): number {
  enterRun(char);
  setLevels(row);
  inv().focus = 0;
  g.stepSim(60);
  setLevels(null);
  return inv().focus!;
}

describe('every row of the shop does something for the hero it is sold to', () => {
  beforeEach(() => { setLevels(null); });

  for (const char of CHARACTERS) {
    describe(char, () => {
      for (const id of rowsFor(char)) {
        it(`uses ${id}`, () => {
          expect(measureReach(id, char), `${id} does nothing for the ${char}`).toBe(true);
        });
      }
    });
  }

  it('gives a wait exactly what the row promises', () => {
    for (const [char, id] of [['knight', 'whirlRest'], ['wizard', 'stormRest'],
      ['wizard', 'blinkRest'], ['sapper', 'barrageRest'], ['knight', 'chargeRest']] as const) {
      const base = waitAt(char, id, null);
      const top = { ...NO_UPGRADES, [id]: maxLevel(id) };
      expect(waitAt(char, id, id), id).toBeCloseTo(statValue(top, id as StatId, base), 1);
    }
  });
});
