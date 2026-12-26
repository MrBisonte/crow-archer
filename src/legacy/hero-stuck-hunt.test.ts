/**
 * Every hero on every map, played at random, and asked one question each step:
 * he was told to walk, so did he walk?
 *
 * A step he did not take needs a reason a player can see: something solid right
 * in front of him, the edge of the field, or a hold of his own (a drawn bow, a
 * charge, ice). Anything else is a stuck hero, whatever caused it, and the
 * message says where to look. `hero-stuck.test.ts` has the causes found so far.
 *
 * HUNT_FRAMES and HUNT_SEED make a longer hunt out of the same test.
 */
import { afterAll, describe, expect, it } from 'vitest';

import { CHARACTERS } from '../net/protocol';
import { mulberry32 } from '../sim/rng';
import { aimAt } from './arena-testkit';
import { devHooks as g } from './game.js';

const FRAMES = Number(process.env['HUNT_FRAMES'] ?? 900);
const SEED = Number(process.env['HUNT_SEED'] ?? 1);
/**
 * How far beside him an opening still counts. Walking straight, the width of a
 * hero: any opening he stands partly in front of. Into a corner with two keys,
 * the pixel or two of one step: he is pushing away from anything further.
 */
const BESIDE_PX = { straight: 16, corner: 1 };
/** Steps in a row without moving before it counts. A dash ends within one. */
const STILL_STEPS = 3;

const config = g.config() as { canvasW: number; rows: number; tileSize: number };
const EDGE = {
  left: config.tileSize + 8, right: config.canvasW - 8,
  top: config.tileSize + 8, bottom: (config.rows - 1) * config.tileSize - 8,
};
const keys = (): Record<string, boolean> => g.keys() as Record<string, boolean>;
const hero = (): { x: number; y: number } => g.player() as { x: number; y: number };

const realRandom = Math.random;
afterAll(() => { Math.random = realRandom; });

interface Want { readonly dx: number; readonly dy: number }

function hold({ dx, dy }: Want): void {
  keys().ArrowLeft = dx < 0;
  keys().ArrowRight = dx > 0;
  keys().ArrowUp = dy < 0;
  keys().ArrowDown = dy > 0;
}

/**
 * Is there room for him one pixel on, here or up to `beside` pixels to one side?
 */
function roomAhead(dx: number, dy: number, beside: number): boolean {
  const { x, y } = hero();
  const [tx, ty] = [x + dx, y + dy];
  if (tx < EDGE.left || tx > EDGE.right || ty < EDGE.top || ty > EDGE.bottom) return false;
  for (let off = -beside; off <= beside; off++) {
    const [ox, oy] = dx === 0 ? [off, 0] : [0, off];
    if (g.fits(x + ox, y + oy) && g.fits(tx + ox, ty + oy)) return true;
  }
  return false;
}

/** Is there room for him where he is asked to go? */
function roomFor({ dx, dy }: Want): boolean {
  const beside = dx !== 0 && dy !== 0 ? BESIDE_PX.corner : BESIDE_PX.straight;
  return (dx !== 0 && roomAhead(dx, 0, beside)) || (dy !== 0 && roomAhead(0, dy, beside));
}

/** One random thing a player might do besides walking. */
function meddle(roll: number, random: () => number, char: string): void {
  const near = (px: number): [number, number] =>
    [hero().x + (random() - 0.5) * px, hero().y + (random() - 0.5) * px];
  if (roll < 0.05) aimAt(...near(500));
  else if (roll < 0.054) g.shift();
  else if (roll < 0.064) g.shiftUp();
  else if (roll < 0.067) g.pressNet();
  else if (roll < 0.073) g.releaseNet();
  else if (roll < 0.079) g.secondary();
  else if (roll < 0.087) g.secondaryUp();
  else if (roll < 0.089) { g.setUltimateCD(0); g.special('key'); }
  else if (roll < 0.095 && char === 'archer') g.hopFromBlast(...near(40), 80);
  else if (roll < 0.12) g.shoot();
  else if (roll < 0.121) g.loseFocus();
}

function begin(char: string, map: string): void {
  g.setMode('brawl');
  g.pick(char);
  g.go('playing');
  g.generateMap(map as Parameters<typeof g.generateMap>[0]);
  if (!g.fits()) g.forceUnstick();
}

/** Puts a run back on its field. True when this step was spent on that. */
function backToTheField(char: string, map: string): boolean {
  const { state, map: here } = g.pulse();
  if (here === map && (state === 'playing' || state === 'boss_fight')) return false;
  if (state === 'boss_entrance') g.stepSim(1);
  else if (state === 'chooser') g.chooserPick(0);
  else if (state !== 'stage_intro' || !g.dismissIntro()) begin(char, map);
  return true;
}

/** Every stuck moment of one run, in words. */
function hunt(char: string, map: string, random: () => number): string[] {
  const found: string[] = [];
  let want: Want = { dx: 0, dy: 0 }, left = 0, still = 0;
  begin(char, map);
  for (let frame = 0; frame < FRAMES; frame++) {
    if (backToTheField(char, map)) { still = 0; continue; }
    g.healHero();
    if (left-- <= 0) {
      left = 10 + Math.floor(random() * 70);
      want = { dx: Math.floor(random() * 3) - 1, dy: Math.floor(random() * 3) - 1 };
    }
    const fitted = g.fits();
    meddle(random(), random, char);
    hold(want);
    const { x, y } = hero();
    const paused = g.hitstop() > 0;
    // Asked on both sides of the step: a blast can open a wall he was right to stop at.
    const roomBefore = still === STILL_STEPS - 1 && roomFor(want);
    g.stepSim(1);
    const b = g.movementBlockers();
    const where = `${char}, ${map}, frame ${frame}, at ${hero().x.toFixed(1)},${hero().y.toFixed(1)}`;
    if (fitted && !b.leaping && !g.fits()) found.push(`inside a wall: ${where}`);
    const held = paused || b.frozen > 0 || b.charging || b.dashing > 0 || b.drawing || b.beaming || b.leaping;
    const asked = want.dx !== 0 || want.dy !== 0;
    if (held || !asked || hero().x !== x || hero().y !== y) { still = 0; continue; }
    if (++still !== STILL_STEPS || !roomBefore || !roomFor(want)) continue;
    found.push(`room ahead and no step: ${where}, asked ${want.dx},${want.dy}`);
  }
  hold({ dx: 0, dy: 0 });
  return found;
}

describe.each(['forest', 'castle', 'maze', 'cavern', 'bastion'])('a hunt for stuck heroes: %s', (map) => {
  it.each([...CHARACTERS])('the %s always walks when asked', (char) => {
    const random = mulberry32(SEED * 1000 + CHARACTERS.indexOf(char));
    Math.random = random;
    expect(hunt(char, map, random)).toEqual([]);
  });
});
