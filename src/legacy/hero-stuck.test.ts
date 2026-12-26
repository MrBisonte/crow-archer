/**
 * A hero who is asked to walk walks, or a wall he can see says no.
 *
 * Two causes made players reach for the key that frees a stuck hero: a corner
 * a few pixels into the way of an opening, and a drawn bow that outlived the
 * key that was holding it.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { TILE, type TileId } from '../sim/tilemap';
import { clearArena, stepPast } from './arena-testkit';
import { devHooks as g } from './game.js';

const keys = (): Record<string, boolean> => g.keys() as Record<string, boolean>;
const hero = (): { x: number; y: number } => g.player() as { x: number; y: number };
const tiles = (): { set: (row: number, col: number, tile: TileId) => void } =>
  g.tiles() as { set: (row: number, col: number, tile: TileId) => void };
const SIZE = (g.config() as { tileSize: number }).tileSize;

function open(char: string): void {
  for (const k of Object.keys(keys())) keys()[k] = false;
  g.setMode('brawl');
  g.pick(char);
  g.go('playing');
  clearArena();
}

/** A wall across row 14 with one tile open at column 20, and the hero under it. */
function belowTheGap(besidePx: number): void {
  for (let col = 14; col <= 26; col++) if (col !== 20) tiles().set(14, col, TILE.ROCK);
  hero().x = 20.5 * SIZE + besidePx;
  hero().y = 15 * SIZE + 9;
}

describe('a corner in the way of an opening', () => {
  // 22 px beside the middle: 14 of his 16 px are behind the wall.
  it.each(['archer', 'knight', 'wizard', 'ranger', 'sapper'])('does not stop the %s', (char) => {
    open(char);
    belowTheGap(22);
    keys().ArrowUp = true;
    stepPast(40);
    keys().ArrowUp = false;
    expect(hero().y).toBeLessThan(14 * SIZE);
  });

  it('still stops him at a wall with no opening beside him', () => {
    open('knight');
    belowTheGap(3 * SIZE);
    const { x } = hero();
    keys().ArrowUp = true;
    stepPast(40);
    keys().ArrowUp = false;
    expect(hero().x).toBe(x);
    expect(hero().y).toBeGreaterThan(15 * SIZE);
  });
});

describe('a wall nearer than one step', () => {
  it.each(['archer', 'ranger', 'sapper'])('lets the %s walk right up to it', (char) => {
    open(char);
    for (let row = 12; row <= 18; row++) tiles().set(row, 20, TILE.ROCK);
    hero().x = 20 * SIZE - 8 - 11;
    hero().y = 15.5 * SIZE;
    keys().ArrowRight = true;
    stepPast(30);
    keys().ArrowRight = false;
    // His right edge is half his 16 px from the middle, the wall starts at column 20.
    expect(20 * SIZE - (hero().x + 8)).toBeLessThanOrEqual(1);
  });
});

describe('the hop from a blast', () => {
  it('never leaves the archer partly inside a wall', () => {
    open('archer');
    for (let col = 10; col <= 30; col++) tiles().set(14, col, TILE.ROCK);
    for (let below = 4; below < 80; below += 4) {
      hero().x = 20.5 * SIZE;
      hero().y = 15 * SIZE + 20;
      g.hopFromBlast(hero().x - 3, hero().y + below, 80);
      expect(g.fits()).toBe(true);
    }
  });
});

describe('burnt trees that grow back round a hero', () => {
  /** Ash on every tile round a 2 by 1 clearing, which grows into a closed ring. */
  function ringOfAsh(): void {
    for (let row = 9; row <= 11; row++) {
      for (let col = 19; col <= 22; col++) {
        if (row !== 10 || col === 19 || col === 22) tiles().set(row, col, TILE.ASH);
      }
    }
  }

  it('leave him a way out', () => {
    open('knight');
    ringOfAsh();
    for (let i = 0; i < 120; i++) {
      hero().x = 20.5 * SIZE;
      hero().y = 10.5 * SIZE;
      g.growBack(1);
    }
    const at = g.tiles() as { get: (row: number, col: number) => TileId };
    const ring = [[9, 20], [9, 21], [11, 20], [11, 21], [10, 19], [10, 22]] as const;
    expect(ring.filter(([row, col]) => at.get(row, col) !== TILE.TREE)).toHaveLength(1);
  });
});

describe('a walking key held through another screen', () => {
  it('still walks him when the fight goes on', () => {
    open('knight');
    g.holdKey('ArrowRight', 'ArrowRight');
    stepPast(1);
    g.go('paused');
    stepPast(2);
    g.go('playing');
    const { x } = hero();
    stepPast(10);
    g.letKeyGo('ArrowRight', 'ArrowRight');
    expect(hero().x).toBeGreaterThan(x);
  });

  it('is forgotten when he let it go meanwhile', () => {
    open('knight');
    g.holdKey('ArrowRight', 'ArrowRight');
    stepPast(1);
    g.go('paused');
    g.letKeyGo('ArrowRight', 'ArrowRight');
    g.go('playing');
    const { x } = hero();
    stepPast(10);
    expect(hero().x).toBe(x);
  });

  it('is forgotten when the window lost its focus', () => {
    open('knight');
    g.holdKey('ArrowRight', 'ArrowRight');
    stepPast(1);
    g.loseFocus();
    // Let go in another window, where nothing here hears it. A pause after that
    // must not bring the key back.
    g.go('paused');
    stepPast(1);
    g.go('playing');
    const { x } = hero();
    stepPast(10);
    expect(hero().x).toBe(x);
  });
});

describe('a hold whose key was let go where the game could not hear it', () => {
  beforeEach(() => open('archer'));

  it('a pause lets the bow down, and the archer walks again', () => {
    g.shift();
    expect(g.archerDraw().drawing).toBe(true);
    g.go('paused');
    g.go('playing');
    clearArena();
    expect(g.archerDraw().drawing).toBe(false);
  });

  it('a lost window focus lets go of every hold', () => {
    g.shift();
    g.loseFocus();
    expect(g.archerDraw().drawing).toBe(false);
    const { x } = hero();
    keys().ArrowRight = true;
    stepPast(10);
    keys().ArrowRight = false;
    expect(hero().x).toBeGreaterThan(x);
  });

  it('the net of the ranger goes down with it', () => {
    open('ranger');
    g.pressNet();
    expect(g.rangerNet().drawing).toBe(true);
    g.loseFocus();
    expect(g.rangerNet().drawing).toBe(false);
  });
});
