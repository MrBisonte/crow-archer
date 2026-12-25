import { describe, expect, it } from 'vitest';

import {
  AbilityPhase,
  packBlastState,
  packPlayerState,
  packShotState,
  SECONDARY_AMMO_MAX,
  ShotFlavourCode,
  unpackBlastState,
  unpackPlayerState,
  unpackShotState,
  type PlayerVisualState,
} from './entity-state';

const TAU = Math.PI * 2;

/** A body doing nothing in particular, so a case states only what it is about. */
const RESTING: PlayerVisualState = {
  dead: false,
  shielded: false,
  aim: 0,
  swing: 0,
  secondaryAmmo: 0,
  ability: AbilityPhase.NONE,
  marked: false,
};

describe('player state packing', () => {
  const roundTrip = (v: Partial<PlayerVisualState>) =>
    unpackPlayerState(packPlayerState({ ...RESTING, ...v }));

  it('carries the flags back', () => {
    expect(roundTrip({ dead: true, shielded: false, aim: 0, swing: 0, secondaryAmmo: 0 })).toMatchObject({
      dead: true,
      shielded: false,
    });
    expect(roundTrip({ dead: false, shielded: true, aim: 0, swing: 0, secondaryAmmo: 0 })).toMatchObject({
      dead: false,
      shielded: true,
    });
  });

  it('carries both flags at once, since a shielded body can also go down', () => {
    expect(roundTrip({ dead: true, shielded: true, aim: 0, swing: 0, secondaryAmmo: 0 })).toMatchObject({
      dead: true,
      shielded: true,
    });
  });

  it('keeps the aim angle within the quantisation step', () => {
    for (const aim of [0, 0.5, 1, 2, 3, 4, 5, 6.2]) {
      const back = roundTrip({ dead: false, shielded: false, aim, swing: 0, secondaryAmmo: 0 });
      expect(Math.abs(back.aim - aim)).toBeLessThan(TAU / 256 + 1e-9);
    }
  });

  it('normalises a negative angle instead of letting the sign reach the flags', () => {
    const back = roundTrip({ dead: false, shielded: false, aim: -Math.PI / 2, swing: 0, secondaryAmmo: 0 });
    expect(back.dead).toBe(false);
    expect(back.shielded).toBe(false);
    expect(Math.abs(back.aim - (TAU - Math.PI / 2))).toBeLessThan(TAU / 256 + 1e-9);
  });

  it('normalises an angle past a full turn', () => {
    const back = roundTrip({ dead: false, shielded: false, aim: TAU + 1, swing: 0, secondaryAmmo: 0 });
    expect(Math.abs(back.aim - 1)).toBeLessThan(TAU / 256 + 1e-9);
  });

  it('carries swing progress back to within a sixteenth', () => {
    for (const swing of [0, 0.25, 0.5, 0.75, 0.99]) {
      const back = roundTrip({ dead: false, shielded: false, aim: 0, swing, secondaryAmmo: 0 });
      expect(Math.abs(back.swing - swing)).toBeLessThan(1 / 16 + 1e-9);
    }
  });

  it('reports not swinging as exactly zero, so a rest pose is never a swing', () => {
    expect(roundTrip({ dead: false, shielded: false, aim: 1, swing: 0, secondaryAmmo: 0 }).swing).toBe(0);
  });

  it('keeps every field independent', () => {
    const back = roundTrip({ dead: true, shielded: true, aim: 3, swing: 0.5, secondaryAmmo: 0 });
    expect(back.dead).toBe(true);
    expect(back.shielded).toBe(true);
    expect(Math.abs(back.aim - 3)).toBeLessThan(TAU / 256 + 1e-9);
    expect(Math.abs(back.swing - 0.5)).toBeLessThan(1 / 16 + 1e-9);
  });

  it('carries the rounds left, so the HUD can say what you have', () => {
    for (const secondaryAmmo of [0, 1, 4, 7]) {
      expect(roundTrip({ dead: false, shielded: false, aim: 0, swing: 0, secondaryAmmo }).secondaryAmmo)
        .toBe(secondaryAmmo);
    }
  });

  it('keeps the rounds clear of every other field', () => {
    const back = roundTrip({ dead: true, shielded: true, aim: 3, swing: 0.5, secondaryAmmo: 4 });
    expect(back.dead).toBe(true);
    expect(back.shielded).toBe(true);
    expect(back.secondaryAmmo).toBe(4);
    expect(Math.abs(back.aim - 3)).toBeLessThan(TAU / 256 + 1e-9);
  });

  it.each(Object.entries(AbilityPhase))('carries the %s phase back as itself', (_name, ability) => {
    expect(roundTrip({ ability }).ability).toBe(ability);
  });

  it('carries the mark, so a marked body can be drawn as one', () => {
    expect(roundTrip({ marked: true }).marked).toBe(true);
    expect(roundTrip({ marked: false }).marked).toBe(false);
  });

  it('keeps the phase and the mark clear of every other field', () => {
    const back = roundTrip({
      dead: true,
      shielded: true,
      aim: 3,
      swing: 0.5,
      secondaryAmmo: 7,
      ability: AbilityPhase.SURGING,
      marked: true,
    });
    expect(back.dead).toBe(true);
    expect(back.shielded).toBe(true);
    expect(back.secondaryAmmo).toBe(7);
    expect(back.ability).toBe(AbilityPhase.SURGING);
    expect(back.marked).toBe(true);
    expect(Math.abs(back.aim - 3)).toBeLessThan(TAU / 256 + 1e-9);
    expect(Math.abs(back.swing - 0.5)).toBeLessThan(1 / 16 + 1e-9);
  });

  it('packs to a non-negative integer, which is what the wire encodes', () => {
    const packed = packPlayerState({
      ...RESTING,
      dead: true,
      shielded: true,
      aim: 5.9,
      swing: 0.9,
      secondaryAmmo: SECONDARY_AMMO_MAX,
      ability: AbilityPhase.SURGING,
      marked: true,
    });
    expect(Number.isInteger(packed)).toBe(true);
    expect(packed).toBeGreaterThanOrEqual(0);
  });
});

describe('shot state packing', () => {
  const roundTrip = (v: Parameters<typeof packShotState>[0]) => unpackShotState(packShotState(v));

  it('carries the firing team', () => {
    expect(roundTrip({ team: 0, flavour: ShotFlavourCode.ARROW, aim: 0, fuse: 0, fiery: false }).team).toBe(0);
    expect(roundTrip({ team: 1, flavour: ShotFlavourCode.ARROW, aim: 0, fuse: 0, fiery: false }).team).toBe(1);
  });

  // Every declared code, not a hand-picked three: the list this walks IS the
  // enum, so a flavour added without room in the field fails here by name
  // rather than unpacking as whichever one it aliases onto.
  it.each(Object.entries(ShotFlavourCode))('carries %s back as itself', (_name, flavour) => {
    expect(roundTrip({ team: 1, flavour, aim: 2, fuse: 0.5, fiery: false }).flavour).toBe(flavour);
  });

  it('keeps the widest flavour clear of every other field', () => {
    const widest = Math.max(...Object.values(ShotFlavourCode)) as ShotFlavourCode;
    const back = roundTrip({ team: 1, flavour: widest, aim: 4, fuse: 0.5, fiery: true });
    expect(back.flavour).toBe(widest);
    expect(back.team).toBe(1);
    expect(back.fiery).toBe(true);
    expect(Math.abs(back.aim - 4)).toBeLessThan(TAU / 256 + 1e-9);
    expect(Math.abs(back.fuse - 0.5)).toBeLessThan(1 / 16 + 1e-9);
  });

  it('carries the direction of travel, so a shot points where it is going', () => {
    const back = roundTrip({ team: 0, flavour: ShotFlavourCode.ARROW, aim: 2.5, fuse: 0, fiery: false });
    expect(Math.abs(back.aim - 2.5)).toBeLessThan(TAU / 256 + 1e-9);
  });

  it('carries the fuse, so a countdown can be drawn', () => {
    const back = roundTrip({ team: 0, flavour: ShotFlavourCode.DYNAMITE, aim: 0, fuse: 0.75, fiery: false });
    expect(Math.abs(back.fuse - 0.75)).toBeLessThan(1 / 16 + 1e-9);
  });

  it('says whether a shot was fired alight, so it reads as a fire arrow', () => {
    const lit = roundTrip({ team: 0, flavour: ShotFlavourCode.ARROW, aim: 1, fuse: 0, fiery: true });
    expect(lit.fiery).toBe(true);
    expect(lit.team).toBe(0);
    expect(lit.flavour).toBe(ShotFlavourCode.ARROW);
    const cold = roundTrip({ team: 1, flavour: ShotFlavourCode.BOLT, aim: 1, fuse: 0, fiery: false });
    expect(cold.fiery).toBe(false);
    expect(cold.team).toBe(1);
  });

  it('keeps every field independent', () => {
    const back = roundTrip({ team: 1, flavour: ShotFlavourCode.DYNAMITE, aim: 4, fuse: 0.5, fiery: true });
    expect(back.fiery).toBe(true);
    expect(back.team).toBe(1);
    expect(back.flavour).toBe(ShotFlavourCode.DYNAMITE);
    expect(Math.abs(back.aim - 4)).toBeLessThan(TAU / 256 + 1e-9);
    expect(Math.abs(back.fuse - 0.5)).toBeLessThan(1 / 16 + 1e-9);
  });
});

describe('blast state packing', () => {
  it.each([70, 90, 120, 180])('carries a radius of %i exactly, at every step of the fade', (radius) => {
    for (let step = 0; step < 16; step++) {
      expect(unpackBlastState(packBlastState({ progress: step / 16, radius }))).toEqual({ progress: step / 16, radius });
    }
  });

  it('stops at the last step, clear of the radius', () => {
    expect(unpackBlastState(packBlastState({ progress: 1, radius: 90 }))).toEqual({ progress: 15 / 16, radius: 90 });
  });
});
