import { describe, expect, it } from 'vitest';

import { ShotFlavourCode, packShotState } from '../net/entity-state';
import { EntityKind, type EntitySnapshot } from '../net/protocol';
import { ShotLaunches } from './shot-launches';

const TEAMS: Record<number, number> = { 1: 0, 2: 1, 3: 0 };
const teamOf = (id: number): number | undefined => TEAMS[id];

const body = (id: number, x: number, y: number): EntitySnapshot =>
  ({ id, kind: EntityKind.PLAYER, x, y, hp: 10, state: 0 });

const shot = (id: number, x: number, y: number, aim: number, team: 0 | 1 = 0,
  flavour: ShotFlavourCode = ShotFlavourCode.BOLT): EntitySnapshot =>
  ({ id, kind: EntityKind.PROJECTILE, x, y, hp: 0, state: packShotState({ team, flavour, aim, fuse: 0, fiery: false }) });

describe('shots read as launches', () => {
  it('gives a new shot beside a body to that body, at the time it was first seen', () => {
    const l = new ShotLaunches();
    l.observe([body(1, 100, 100)], 0, teamOf);
    expect(l.lastShotOf(1)).toBeUndefined();
    l.observe([body(1, 100, 100), shot(1000, 125, 100, 0)], 50, teamOf);
    expect(l.lastShotOf(1)).toEqual({ flavour: ShotFlavourCode.BOLT, at: 50 });
    expect(l.launchOf(1000)).toEqual({ owner: 1, at: 50 });
    // Still flying: the same launch, not a new one.
    l.observe([body(1, 100, 100), shot(1000, 160, 100, 0)], 100, teamOf);
    expect(l.lastShotOf(1)?.at).toBe(50);
    expect(l.launchOf(1000)).toEqual({ owner: 1, at: 50 });
  });

  it('never gives a shot to the other side, however close it passes', () => {
    const l = new ShotLaunches();
    l.observe([body(1, 60, 100), body(2, 100, 100), shot(1000, 105, 100, 0)], 10, teamOf);
    expect(l.launchOf(1000)?.owner).toBe(1);
    expect(l.lastShotOf(2)).toBeUndefined();
  });

  it('gives it to the body behind it, not to a team mate it flies toward', () => {
    const l = new ShotLaunches();
    l.observe([body(1, 100, 100), body(3, 135, 100), shot(1000, 125, 100, 0)], 10, teamOf);
    expect(l.launchOf(1000)?.owner).toBe(1);
  });

  it('gives a shot first seen in mid flight to nobody', () => {
    const l = new ShotLaunches();
    l.observe([body(1, 100, 100), shot(1000, 400, 100, 0)], 10, teamOf);
    expect(l.launchOf(1000)).toBeNull();
    expect(l.lastShotOf(1)).toBeUndefined();
    // Nor later, when its owner happens to stand behind it.
    l.observe([body(1, 380, 100), shot(1000, 410, 100, 0)], 20, teamOf);
    expect(l.launchOf(1000)).toBeNull();
  });

  it('says what the shot was, so a throw from the other hand can be told from the weapon', () => {
    const l = new ShotLaunches();
    l.observe([body(1, 100, 100), shot(1000, 120, 100, 0, 0, ShotFlavourCode.SATCHEL)], 10, teamOf);
    expect(l.lastShotOf(1)).toEqual({ flavour: ShotFlavourCode.SATCHEL, at: 10 });
  });

  it('forgets a shot once it is gone', () => {
    const l = new ShotLaunches();
    l.observe([body(1, 100, 100), shot(1000, 125, 100, 0)], 10, teamOf);
    l.observe([body(1, 100, 100)], 20, teamOf);
    expect(l.launchOf(1000)).toBeNull();
  });
});
