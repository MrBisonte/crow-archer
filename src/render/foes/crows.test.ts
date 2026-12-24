/**
 * The crows and the crow king on the pose contract, checked as data (see
 * ../grid-testkit.ts for why a picture is not the assertion). Every pose of
 * every kind and look is built here, so a pose a runtime can ask for and the
 * art cannot draw fails by name.
 */

import { describe, expect, it } from 'vitest';

import {
  CROW_ART, CROW_FALL_SECS, CROW_FADE_SECS, CROW_GROUND_ROW, CROW_KINDS, CROW_ORIGIN_ROW, CROW_SPRITE,
  CRUISE, DAZED, DIVE_RANGE_PX, FLY, KING_ART, KING_DEATH_FRAME_SECS, KING_GROUND_ROW, KING_ORIGIN_ROW,
  KING_SPRITE, PECK_RANGE_PX, POSE_BY_KEY, closing, crowFallAlpha, crowFallPose, crowPose, gather, kingPose,
  pecked, screech, type BirdArt, type CrowState, type KingState,
} from './crows';
import { LOOKS } from '../heroes/looks';
import {
  ALIVE, ALL_POSES, DEATH_FRAMES, DEATH_FRAME_SECS, HIT_POSE_SECS, Motion, UNHURT, down, poseKey, struck,
  type Pose,
} from '../pose';
import { countFilled, gridSize, invalidColours, raggedRows } from '../grid-testkit';
import type { PixelGrid } from '../pixel-grid';

const mask = (g: PixelGrid): string => g.map((r) => r.map((c) => (c ? '#' : '.')).join('')).join('\n');
const lowestRow = (g: PixelGrid): number => g.reduce((low, r, y) => (r.some((c) => c !== null) ? y : low), -1);
const touchesEdge = (g: PixelGrid): boolean =>
  g[0]!.some(Boolean) || g[g.length - 1]!.some(Boolean) || g.some((r) => r[0] !== null || r[r.length - 1] !== null);

const WALKS = ALL_POSES.filter((p) => p.kind === 'walk');
const IDLES = ALL_POSES.filter((p) => p.kind === 'idle');
const LAST_DEATH: Pose = { kind: 'death', frame: 3 };

interface Bird<K extends string> {
  name: string;
  art: BirdArt<K>;
  kinds: readonly K[];
  ground: number;
  minCells: number;
}

const BIRDS: readonly Bird<string>[] = [
  { name: 'crow', art: CROW_ART as BirdArt<string>, kinds: CROW_KINDS, ground: CROW_GROUND_ROW, minCells: 150 },
  { name: 'crow king', art: KING_ART as BirdArt<string>, kinds: ['crowking'], ground: KING_GROUND_ROW, minCells: 1200 },
];

describe('the bird frames', () => {
  it('index every pose the contract names, by key', () => {
    expect(new Set(POSE_BY_KEY.keys())).toEqual(new Set(ALL_POSES.map(poseKey)));
  });

  it('are 1.4x the old frames across, with room above for a raised wing', () => {
    // The old crow was 20x16 and the old king 64x44. Across, both are 1.4x;
    // down, a wing at the top of its beat needs rows the old flat body never did.
    expect(CROW_SPRITE).toEqual({ w: 32, h: 30 });
    expect(KING_SPRITE).toEqual({ w: 90, h: 80 });
    expect(CROW_ORIGIN_ROW).toBe(17);
    expect(KING_ORIGIN_ROW).toBe(48);
  });
});

for (const bird of BIRDS) {
  describe(`the ${bird.name}, posed`, () => {
    for (const kind of bird.kinds) {
      for (const look of LOOKS) {
        describe(`${kind}, look ${look}`, () => {
          for (const pose of ALL_POSES) {
            it(`${poseKey(pose)} fills the frame, inside its edges`, () => {
              const g = bird.art.grid(kind, pose, look);
              expect(gridSize(g)).toEqual(bird.art.sprite);
              expect(raggedRows(g)).toEqual([]);
              expect(invalidColours(g)).toEqual([]);
              expect(countFilled(g)).toBeGreaterThan(bird.minCells);
              // The outline is the outermost ring, so a filled edge cell means
              // the drawing ran off the frame and was cut.
              expect(touchesEdge(g)).toBe(false);
            });
          }

          it('flaps through six different drawings', () => {
            expect(new Set(WALKS.map((p) => mask(bird.art.grid(kind, p, look)))).size).toBe(6);
          });

          it('moves while it hovers', () => {
            expect(new Set(IDLES.map((p) => mask(bird.art.grid(kind, p, look)))).size).toBeGreaterThan(1);
          });

          it('ends its death on the ground, outline on the ground row', () => {
            expect(lowestRow(bird.art.grid(kind, LAST_DEATH, look))).toBe(bird.ground + 1);
          });

          it('opens its eye in flight and shuts it in death', () => {
            for (const p of WALKS) expect(bird.art.eye(kind, p, look), poseKey(p)).not.toBeNull();
            expect(bird.art.eye(kind, LAST_DEATH, look)).toBeNull();
          });

          it('builds each pose once', () => {
            expect(bird.art.grid(kind, WALKS[2]!, look)).toBe(bird.art.grid(kind, WALKS[2]!, look));
          });
        });
      }

      it(`${kind}: the two looks differ in shape, not only colour`, () => {
        const differ = ALL_POSES.filter((p) => mask(bird.art.grid(kind, p, 'a')) !== mask(bird.art.grid(kind, p, 'b')));
        expect(differ.length).toBeGreaterThan(ALL_POSES.length / 2);
      });
    }
  });
}

describe('a fallen crow', () => {
  it('lies with its wing spread flat behind it on the ground', () => {
    // The flat wing reaches back to the frame's edge: its outline is on
    // column 1, the first column inside the empty edge.
    const leftmost = (g: PixelGrid): number => Math.min(...g.map((r) => r.findIndex((c) => c !== null)).filter((x) => x >= 0));
    for (const kind of CROW_KINDS) {
      for (const look of LOOKS) expect(leftmost(CROW_ART.grid(kind, LAST_DEATH, look)), `${kind} ${look}`).toBe(1);
    }
  });
});

describe('the white crow', () => {
  it('differs from the black one in shape as well as colour, in every look', () => {
    for (const look of LOOKS) {
      // The crest and the longer hand change the outline; a wing over the
      // crest can hide it on a frame or two.
      const differ = ALL_POSES.filter((p) => mask(CROW_ART.grid('white', p, look)) !== mask(CROW_ART.grid('normal', p, look)));
      expect(differ.length, look).toBeGreaterThanOrEqual(ALL_POSES.length * 0.75);
    }
  });
});

describe('crowPose', () => {
  const at = (s: Partial<CrowState>): string => poseKey(crowPose({
    hurt: UNHURT, dive: CRUISE, motion: Motion.MOVING, wingPhase: 0, clock: 0, ...s,
  }));

  it('flaps through the six frames over one wing cycle', () => {
    const keys = [0, 1, 2, 3, 4, 5].map((i) => at({ wingPhase: (i + 0.5) * (Math.PI / 3) }));
    expect(keys).toEqual(['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5']);
  });

  it('hovers when a net holds it still', () => {
    expect(at({ motion: Motion.STILL })).toBe('idle0');
  });

  it('cruises past a hero who is out of diving range', () => {
    expect(at({ dive: closing(DIVE_RANGE_PX) })).toBe('walk0');
  });

  it('winds up through the dive as it closes, then strikes on the peck', () => {
    expect(at({ dive: closing(DIVE_RANGE_PX - 1) })).toBe('attack0');
    expect(at({ dive: closing(PECK_RANGE_PX) })).toBe('attack2');
    expect(at({ dive: pecked(0) })).toBe('attack3');
  });

  it('dives only on what the caller says: a pinned crow is passed CRUISE, not its distance', () => {
    // crowPose reads the dive as given. A netted or iced crow near the hero
    // still has a closing distance, so its caller must not pass one.
    expect(at({ dive: closing(30), motion: Motion.STILL })).toMatch(/^attack/);
    expect(at({ dive: CRUISE, motion: Motion.STILL })).toBe('idle0');
  });

  it('lets a fresh hit outrank the dive', () => {
    expect(at({ dive: closing(PECK_RANGE_PX), hurt: struck(HIT_POSE_SECS / 2) })).toBe('hit');
  });
});

describe('a crow shot down', () => {
  it('tumbles through the death frames and lies on the last', () => {
    const keys = [0, 1, 2, 3, 10].map((i) => poseKey(crowFallPose(i * DEATH_FRAME_SECS + 0.01)));
    expect(keys).toEqual(['death0', 'death1', 'death2', 'death3', 'death3']);
  });

  it('lies whole until the fade, then fades to nothing by the end', () => {
    expect(DEATH_FRAMES * DEATH_FRAME_SECS).toBeLessThan(CROW_FALL_SECS - CROW_FADE_SECS);
    expect(crowFallAlpha(0)).toBe(1);
    expect(crowFallAlpha(CROW_FALL_SECS - CROW_FADE_SECS)).toBe(1);
    expect(crowFallAlpha(CROW_FALL_SECS - CROW_FADE_SECS / 2)).toBeCloseTo(0.5);
    expect(crowFallAlpha(CROW_FALL_SECS)).toBe(0);
  });
});

describe('kingPose', () => {
  const at = (s: Partial<KingState>): string => poseKey(kingPose({
    life: ALIVE, hurt: UNHURT, act: FLY, wingPhase: 0, clock: 0, ...s,
  }));

  it('flaps when he flies', () => {
    expect(at({ wingPhase: 3.5 * (Math.PI / 3) })).toBe('walk3');
  });

  it('gathers before the screech and spreads his wings on it', () => {
    expect(at({ act: gather(0.2) })).toBe('attack0');
    expect(at({ act: gather(0.8) })).toBe('attack1');
    expect(at({ act: screech(0.1) })).toBe('attack2');
    expect(at({ act: screech(0.9) })).toBe('attack3');
  });

  it('keeps the screech on screen through a hit: it is the tell to step away', () => {
    expect(at({ act: screech(0.1), hurt: struck(0) })).toBe('attack2');
    expect(at({ hurt: struck(0) })).toBe('hit');
  });

  it('hovers, dazed', () => {
    expect(at({ act: DAZED })).toBe('idle0');
  });

  it('recoils only for the hit pose time, then goes back to what he was doing', () => {
    expect(at({ act: DAZED, hurt: struck(HIT_POSE_SECS / 2) })).toBe('hit');
    // A blow older than the recoil leaves a dazed king hovering, not flapping.
    expect(at({ act: DAZED, hurt: struck(HIT_POSE_SECS) })).toBe('idle0');
    expect(at({ hurt: struck(HIT_POSE_SECS), wingPhase: 3.5 * (Math.PI / 3) })).toBe('walk3');
  });

  it('falls through his death frames, then lies on the last', () => {
    const keys = [0, 1, 2, 3, 9].map((i) => at({ life: down(i * KING_DEATH_FRAME_SECS + 0.01) }));
    expect(keys).toEqual(['death0', 'death1', 'death2', 'death3', 'death3']);
  });
});
