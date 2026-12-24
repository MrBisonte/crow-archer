/**
 * The wizard's staff as numbers: where it sits for a pose, checked without a
 * canvas. The painting itself is looked at, not asserted.
 */

import { describe, expect, it } from 'vitest';

import { paintWizardStaff, plotLine, staffGeometry } from './wizard-staff';
import { WIZARD_ART } from './heroes/wizard';
import { LOOKS } from './heroes/looks';
import { hairlines, meanCell, recorder } from './weapon-testkit';

/** The iron of look B's ferrule and claws, the painter's own colour. */
const IRON = '#8A8E9A';

const IDLE = { kind: 'idle', frame: 0 } as const;

describe('the wizard staff', () => {
  for (const look of LOOKS) {
    it(`hangs the arm from the pose's shoulder and holds the staff out along the aim (look ${look})`, () => {
      const rig = WIZARD_ART.rig(IDLE, look);
      const geo = staffGeometry(0, rig)!;
      expect(geo.shoulder).toEqual(rig.shoulder);
      expect(geo.elbow).toEqual(rig.elbow);
      // Aiming straight ahead: the grip is a forearm in front of the elbow,
      // and the head is further out on the same row.
      expect(geo.grip.x).toBeCloseTo(rig.elbow!.x + rig.reach);
      expect(geo.grip.y).toBeCloseTo(rig.elbow!.y);
      expect(geo.head.x).toBeGreaterThan(geo.grip.x);
      expect(geo.butt.x).toBeLessThan(geo.grip.x);
    });
  }

  it('keeps the elbow below the shoulder, so the forearm passes under the beard', () => {
    const rig = WIZARD_ART.rig(IDLE, 'a');
    expect(rig.elbow!.y).toBeGreaterThan(rig.shoulder!.y);
  });

  it('stops tracking the aim in a fall, and keeps the head above the ground', () => {
    for (const frame of [0, 1] as const) {
      const rig = WIZARD_ART.rig({ kind: 'death', frame }, 'a');
      const up = staffGeometry(-1, rig)!, down = staffGeometry(1, rig)!;
      expect(up.head, `death${frame}`).toEqual(down.head);
      // The origin is the ground between the feet: the head stays above it.
      expect(up.head.y, `death${frame}`).toBeLessThan(0);
    }
  });

  it('is not held at all once he lies on the ground', () => {
    expect(staffGeometry(0, WIZARD_ART.rig({ kind: 'death', frame: 3 }, 'a'))).toBeNull();
  });

  for (const look of LOOKS) {
    it(`lights the shaft on the face up and to the left, aimed ahead or straight up (look ${look})`, () => {
      const rig = WIZARD_ART.rig(IDLE, look);
      const paint = (aim: number) => {
        const { ctx, rects } = recorder();
        paintWizardStaff(ctx, { aim, t: 0, cooldown: null, wash: (c) => c, rig });
        return rects;
      };
      // Aimed ahead the shaft is level, so its lit face is the top one; aimed
      // up it is upright, so its lit face is the left one.
      const ahead = paint(0);
      expect(meanCell(ahead, rig.wood.lit).y).toBeLessThan(meanCell(ahead, rig.wood.body).y);
      const up = paint(-Math.PI / 2);
      expect(meanCell(up, rig.wood.lit).x).toBeLessThan(meanCell(up, rig.wood.body).x);
    });
  }

  it('refuses a mark one cell wide, which the canvas scaling down deletes, and takes one two wide', () => {
    const { ctx } = recorder();
    expect(() => plotLine(ctx, { x: 0, y: 0 }, { x: 6, y: 3 }, 1)).toThrow(/THIN/);
    expect(() => plotLine(ctx, { x: 0, y: 0 }, { x: 6, y: 3 }, 2)).not.toThrow();
  });

  it('draws the claws round look B\'s crystal two cells wide at every aim', () => {
    const rig = WIZARD_ART.rig(IDLE, 'b');
    for (const aim of [0, -0.8, -Math.PI / 2, 0.6, Math.PI / 4]) {
      const { ctx, rects } = recorder();
      paintWizardStaff(ctx, { aim, t: 0, cooldown: null, wash: (c) => c, rig });
      expect(rects.some((r) => r.style === IRON), `aim ${aim}`).toBe(true);
      expect(hairlines(rects, IRON), `aim ${aim}`).toEqual([]);
    }
  });
});
