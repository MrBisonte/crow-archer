import { describe, expect, it } from 'vitest';

import { CHAR_TREES, talentBankFrom, type CharTalentState } from '../sim/talents';
import { talentView, type TalentInput } from './talent-view';

const fresh = talentBankFrom(null).knight;
const view = (state: Partial<CharTalentState> = {}, more: Partial<TalentInput> = {}) =>
  talentView({ hero: 'knight', state: { ...fresh, ...state }, cursor: 0, visit: 'shop', pressed: 'no', ...more });
const tagsOf = (v: ReturnType<typeof view>, place: 1 | 2 | 3 | 'stand') =>
  v.nodes.filter((n) => n.place === place).map((n) => [n.state, n.tag]);

describe('the talents as a hero sees them', () => {
  it('hangs the tree in three rows and LAST STAND beside it', () => {
    const v = view();
    expect(v.nodes.map((n) => n.place)).toEqual([1, 1, 2, 2, 3, 'stand', 'stand', 'stand', 'stand']);
    expect(v.rites).toEqual(CHAR_TREES.knight.capstones.map((c) => c.label));
  });

  it('says what a talent costs, or what has to come first', () => {
    const v = view({ mastery: 1 });
    expect(tagsOf(v, 1)[0]).toEqual(['open', '1 MASTERY']);
    expect(tagsOf(v, 2)[0]).toEqual(['locked', 'RANK I']);
    expect(tagsOf(v, 'stand').slice(0, 3)).toEqual([
      ['open', '1 MASTERY'], ['locked', 'LAST STAND first'], ['locked', 'UNTOUCHED first'],
    ]);
  });

  it('tells an empty purse from a full ladder', () => {
    const v = view({ mastery: 1, spent: 1, levels: { lastStand: 1 } });
    expect(tagsOf(v, 'stand').slice(0, 2)).toEqual([['maxed', 'FULL'], ['tooPoor', '1 MASTERY']]);
  });

  it('counts toward the next rank, and says when there is none', () => {
    expect(view({ mastery: 1 }).rankLine).toBe('RANK I: earn 2 in all, 1 so far');
    expect(view({ mastery: 5 }).rankLine).toBe('RANK III: earn 8 in all, 5 so far');
    expect(view({ mastery: 8 })).toMatchObject({ rankLine: 'RANK III, the highest', rite: 'earned' });
    expect(view({ mastery: 7 }).rite).toBe('closed');
  });

  it('asks once more before a reset', () => {
    const bought = { mastery: 9, spent: 1, levels: { lastStand: 1 } };
    expect(view().reset).toBe('nothingToReset');
    expect(view(bought)).toMatchObject({ reset: 'open', resetCost: 1 });
    expect(view(bought, { pressed: 'once' }).reset).toBe('armed');
  });
});
