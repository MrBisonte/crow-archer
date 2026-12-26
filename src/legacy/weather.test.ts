/** The weather in the game itself: it stops with the run, and the player can turn it off. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { paintWeather } from '../render/weather';
import { devHooks as g } from './game.js';

vi.mock('../render/weather', () => ({ paintWeather: vi.fn() }));
const painted = vi.mocked(paintWeather);

/** The clock the weather is drawn at, or null when none is drawn. */
function weatherAt(): number | null {
  painted.mockClear();
  g.paintInto({}, 'weather');
  return painted.mock.calls[0]?.[2] ?? null;
}

const weatherRow = (): number => g.controlsRowY((g.ctrlActions() as unknown[]).length);

let saved: Map<string, string>;
beforeEach(() => {
  saved = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => { saved.set(k, v); },
  });
  vi.stubGlobal('requestAnimationFrame', () => 0);
  g.loadWeather();
  g.go('playing');
});
afterEach(() => { vi.unstubAllGlobals(); g.loadWeather(); g.go('menu'); });

describe('the weather of a run', () => {
  it('moves while the run goes on, and stands still while it is paused', () => {
    const start = weatherAt()!;
    g.frame(100);
    const moved = weatherAt()!;
    expect(moved).toBeGreaterThan(start);
    g.go('paused');
    g.frame(100);
    expect(weatherAt()).toBe(moved);
    g.go('playing');
    g.frame(100);
    expect(weatherAt()).toBeCloseTo(moved + 0.1, 5);
  });

  it('goes off and on again from its row on the controls screen, and is remembered', () => {
    expect(weatherAt()).not.toBeNull();
    g.pickControlsRow(weatherRow());
    expect(weatherAt()).toBeNull();
    expect(g.loadWeather()).toBe('off');
    g.pickControlsRow(weatherRow());
    expect(weatherAt()).not.toBeNull();
    expect(g.loadWeather()).toBe('on');
  });

  it('leaves the key rows to the keys', () => {
    (g.ctrlActions() as { key: string }[]).forEach((a, i) => {
      g.pickControlsRow(g.controlsRowY(i));
      expect(g.remapTarget()).toBe(a.key);
    });
    g.pickControlsRow(weatherRow());
    expect(g.remapTarget()).toBeNull();
  });
});
