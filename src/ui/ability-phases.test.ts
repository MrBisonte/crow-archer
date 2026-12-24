import { beforeEach, describe, expect, it } from 'vitest';

import { AbilityPhase } from '../net/entity-state';
import { AbilityPhases, phaseAge } from './ability-phases';

describe('AbilityPhases', () => {
  let phases: AbilityPhases;

  beforeEach(() => { phases = new AbilityPhases(); });

  it('starts a body it has never seen in the phase it arrives in, timed from now', () => {
    expect(phases.observe(1, AbilityPhase.WINDING, 10, 20, 0, 500)).toMatchObject({
      phase: AbilityPhase.WINDING, since: 500, heldMs: 0,
    });
  });

  it('keeps the start time while the phase holds', () => {
    phases.observe(1, AbilityPhase.WINDING, 10, 20, 0, 0);
    expect(phases.observe(1, AbilityPhase.WINDING, 10, 20, 0, 900).since).toBe(0);
  });

  it('restarts the clock on a change of phase', () => {
    phases.observe(1, AbilityPhase.NONE, 10, 20, 0, 0);
    expect(phases.observe(1, AbilityPhase.WINDING, 10, 20, 0, 300).since).toBe(300);
  });

  it('remembers where the body was on the frame before a surge, which is where a blink left from', () => {
    phases.observe(1, AbilityPhase.NONE, 10, 20, 0, 0);
    phases.observe(1, AbilityPhase.NONE, 12, 20, 0, 16);
    expect(phases.observe(1, AbilityPhase.SURGING, 170, 20, 0, 33)).toMatchObject({ fromX: 12, fromY: 20 });
  });

  it('commits the aim of the last wind-up frame, as releasing the key does', () => {
    phases.observe(1, AbilityPhase.WINDING, 0, 0, 0.5, 0);
    phases.observe(1, AbilityPhase.WINDING, 0, 0, 1.25, 16);
    expect(phases.observe(1, AbilityPhase.SURGING, 4, 0, 2, 33).aimAtStart).toBe(1.25);
  });

  it('says how long the wind-up before a dash was held', () => {
    phases.observe(1, AbilityPhase.NONE, 0, 0, 0, 0);
    phases.observe(1, AbilityPhase.WINDING, 0, 0, 0, 100);
    expect(phases.observe(1, AbilityPhase.SURGING, 0, 0, 0, 1600).heldMs).toBe(1500);
  });

  it('keeps each body apart', () => {
    phases.observe(1, AbilityPhase.WINDING, 0, 0, 0, 0);
    phases.observe(2, AbilityPhase.NONE, 0, 0, 0, 0);
    expect(phases.observe(2, AbilityPhase.WINDING, 0, 0, 0, 700).since).toBe(700);
    expect(phases.observe(1, AbilityPhase.WINDING, 0, 0, 0, 700).since).toBe(0);
  });
});

describe('phaseAge', () => {
  it('counts the seconds of a phase as a fraction of its length', () => {
    expect(phaseAge({ since: 1000 }, 1500, 2)).toBe(0.25);
  });

  it('runs past 1, so the caller decides whether a finished effect still draws', () => {
    expect(phaseAge({ since: 0 }, 3000, 1)).toBe(3);
  });
});

describe('AbilityPhases, as the clock a posed body reads', () => {
  it('remembers the phase before this one, so an ended draw reads as a release', () => {
    const phases = new AbilityPhases();
    phases.observe(1, AbilityPhase.WINDING, 0, 0, 0, 100);
    const after = phases.observe(1, AbilityPhase.NONE, 0, 0, 0, 900);
    expect(after).toMatchObject({ phase: AbilityPhase.NONE, previous: AbilityPhase.WINDING, since: 900 });
  });

  it('starts a body it has never seen with nothing before', () => {
    expect(new AbilityPhases().observe(4, AbilityPhase.NONE, 0, 0, 0, 0).previous).toBe(AbilityPhase.NONE);
  });
});
