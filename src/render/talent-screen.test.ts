import { describe, expect, it } from 'vitest';

import { CHARACTERS } from '../net/protocol';
import { CHAR_TREES, talentBankFrom, talentsOf } from '../sim/talents';
import { talentView, type TalentView, type TalentVisit } from '../ui/talent-view';
import { wrapWords } from './shop-words';
import { nameLines, talentLayout, talentTargetAt, type Box } from './talent-screen';

const bank = talentBankFrom(null);
const viewOf = (hero: (typeof CHARACTERS)[number], visit: TalentVisit = 'shop'): TalentView =>
  talentView({ hero, state: bank[hero], cursor: 0, visit, pressed: 'no' });
const boxes = (view: TalentView): Box[] => {
  const { nodes, ...rest } = talentLayout(view.nodes);
  return [...nodes, ...Object.values(rest)];
};
/** What a click in the middle of `b` means on the real canvas, four pixels a cell. */
const click = (view: TalentView, b: Box) => talentTargetAt((b.x + b.w / 2) * 4, (b.y + b.h / 2) * 4, 1760, view);

describe('where the talents sit', () => {
  it('keeps every box on the screen and off every other, for every hero', () => {
    for (const hero of CHARACTERS) {
      const all = boxes(viewOf(hero));
      all.forEach((a, i) => {
        expect(a.x >= 0 && a.y >= 0 && a.x + a.w <= 440 && a.y + a.h <= 276, `${hero} ${i}`).toBe(true);
        for (const b of all.slice(i + 1)) {
          expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `${hero} ${i}`).toBe(false);
        }
      });
    }
  });

  it('finds the talent that is drawn under the pointer', () => {
    const view = viewOf('archer');
    talentLayout(view.nodes).nodes.forEach((b, index) => expect(click(view, b)).toEqual({ kind: 'node', index }));
    const { nodes } = talentLayout(view.nodes);
    expect(talentTargetAt((nodes[0]!.x + nodes[0]!.w + 3) * 4, (nodes[0]!.y + 9) * 4, 1760, view)).toBeNull();
  });

  it('answers on a canvas of another size', () => {
    const view = viewOf('archer'), b = talentLayout(view.nodes).nodes[3]!;
    expect(talentTargetAt(b.x + 1, b.y + 1, 440, view)).toEqual({ kind: 'node', index: 3 });
  });

  it('leaves only the talents and the way out in a ceremony', () => {
    const shop = viewOf('archer'), paid = viewOf('archer', 'ceremony'), at = talentLayout(shop.nodes);
    const rest = [at.heroBack, at.heroNext, at.reset, at.upgrades, at.back];
    expect(rest.map((b) => click(shop, b))).toEqual([
      { kind: 'hero', step: -1 }, { kind: 'hero', step: 1 }, { kind: 'reset' }, { kind: 'upgrades' }, { kind: 'back' },
    ]);
    expect(rest.map((b) => click(paid, b))).toEqual([null, null, null, null, { kind: 'back' }]);
  });
});

describe('the words on the card', () => {
  it('fit in three lines, for every talent there is', () => {
    for (const hero of CHARACTERS) {
      const { nodes } = talentLayout(viewOf(hero).nodes);
      talentsOf(CHAR_TREES[hero]).forEach(({ label, desc }, i) => {
        expect(wrapWords(desc, 23).length, desc).toBeLessThanOrEqual(3);
        // The boxes of the path are lower: a second line would cover the levels.
        expect(nameLines(label, nodes[i]!).length, label).toBeLessThanOrEqual(nodes[i]!.h > 40 ? 2 : 1);
      });
    }
  });

  it('break at the spaces only', () => {
    expect(wrapWords('a long word here', 6)).toEqual(['a long', 'word', 'here']);
  });
});
