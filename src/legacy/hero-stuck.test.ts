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
  it.each(['archer', 'knight', 'wizard', 'ranger', 'sapper'])('does not stop the %s', (char) => {
    open(char);
    belowTheGap(18);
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
