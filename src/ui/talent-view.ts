/**
 * What the talent screen shows and what a player can point at in it.
 *
 * The talent counterpart of `shop-view.ts`: the rules (`src/sim/talents.ts`)
 * and the screen (`src/render/talent-screen.ts`) meet here and nowhere else.
 */

import type { CharacterKind } from '../net/protocol';
import {
  CAPSTONE_RANK, CHAR_TREES, RANK_THRESHOLDS, masteryAvailable, purchaseTalent, rankOf,
  resetTalents, talentLevel, talentResetCost, talentsOf,
  type CharTalentState, type CharTree, type TalentSpec,
} from '../sim/talents';

/** Opened from the pause menu, or by a boss that just paid. */
export type TalentVisit = 'shop' | 'ceremony';

/** Whether the next level can be bought, and what stands in the way. */
export type TalentState = 'open' | 'tooPoor' | 'locked' | 'maxed';

/** One talent on the screen. The words are ready to print. */
export interface TalentNode {
  readonly id: string;
  readonly label: string;
  readonly desc: string;
  /** Which row of the tree it hangs in, or `stand` for the path beside it. */
  readonly place: 1 | 2 | 3 | 'stand';
  readonly level: number;
  readonly max: number;
  readonly state: TalentState;
  /** The price, or what has to come first. */
  readonly tag: string;
}

/** The talents as one hero sees them: the tree first, then LAST STAND. */
export interface TalentView {
  readonly hero: CharacterKind;
  readonly visit: TalentVisit;
  /** Mastery that can be spent now. */
  readonly purse: number;
  /** The rank held and what the next one takes. */
  readonly rankLine: string;
  readonly nodes: readonly TalentNode[];
  /** The index in `nodes` of the picked one. */
  readonly cursor: number;
  /** The names of the three rites, and whether the rank for them is held. */
  readonly rites: readonly string[];
  readonly rite: 'earned' | 'closed';
  readonly resetCost: number;
  /** `armed` is after a first press: the next one resets. */
  readonly reset: 'open' | 'armed' | 'tooPoor' | 'nothingToReset';
}

/** What is under the pointer. */
export type TalentTarget =
  | { readonly kind: 'node'; readonly index: number }
  | { readonly kind: 'hero'; readonly step: -1 | 1 }
  | { readonly kind: 'reset' }
  | { readonly kind: 'upgrades' }
  | { readonly kind: 'back' };

/** Everything {@link talentView} reads. */
export interface TalentInput {
  readonly hero: CharacterKind;
  readonly state: CharTalentState;
  readonly cursor: number;
  readonly visit: TalentVisit;
  /** Whether the reset was pressed once already. */
  readonly pressed: 'once' | 'no';
}

/** A rank as it is written on the screen. Nobody holds rank 0. */
export const rankName = (rank: number): string => ['none', 'I', 'II', 'III'][rank] ?? String(rank);

/** The talents as `hero` sees them, ready to draw. */
export function talentView(input: TalentInput): TalentView {
  const { hero, state } = input;
  const tree = CHAR_TREES[hero], rank = rankOf(state.mastery);
  const reset = resetTalents(tree, state).kind;
  return {
    hero,
    visit: input.visit,
    purse: masteryAvailable(state),
    rankLine: rank === CAPSTONE_RANK
      ? `RANK ${rankName(rank)}, the highest`
      : `RANK ${rankName(rank + 1)}: earn ${RANK_THRESHOLDS[rank]!} in all, ${state.mastery} so far`,
    nodes: talentsOf(tree).map((spec) => nodeOf(tree, state, spec)),
    cursor: input.cursor,
    rites: tree.capstones.map((c) => c.label),
    rite: rank === CAPSTONE_RANK ? 'earned' : 'closed',
    resetCost: talentResetCost(state.resets),
    reset: reset !== 'reset' ? reset : input.pressed === 'once' ? 'armed' : 'open',
  };
}

function nodeOf(tree: CharTree, state: CharTalentState, spec: TalentSpec): TalentNode {
  return {
    id: spec.id, label: spec.label, desc: spec.desc,
    place: tree.talents.includes(spec) ? spec.tier as 1 | 2 | 3 : 'stand',
    level: talentLevel(state, spec.id),
    max: spec.costs.length,
    ...standing(tree, state, spec),
  };
}

/** Asks the shop itself, so the screen never repeats one of its rules. */
function standing(tree: CharTree, state: CharTalentState, spec: TalentSpec): Pick<TalentNode, 'state' | 'tag'> {
  const answer = purchaseTalent(tree, state, spec.id);
  switch (answer.kind) {
    case 'bought': return { state: 'open', tag: `${answer.spent} MASTERY` };
    case 'tooPoor': return { state: 'tooPoor', tag: `${answer.cost} MASTERY` };
    case 'maxed': return { state: 'maxed', tag: 'FULL' };
    case 'tierLocked': return { state: 'locked', tag: `RANK ${rankName(answer.rankNeeded)}` };
    case 'pathLocked': return { state: 'locked', tag: `${answer.needs} first` };
  }
}
