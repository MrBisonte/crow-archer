/**
 * Bounties: the two small goals a single-player run always has on offer.
 *
 * The rules live here, away from the game loop, so the order, the shot test
 * and the "already met" guard can be checked without a run. `game.js` owns the
 * drawing and the paying out.
 */
import type { CharacterKind } from '../net/protocol';
import { TILE_SIZE } from './arena-map';
import type { Rng } from './rng';

/** Something a killing shot did that was hard to do. */
export type Feat = 'longShot' | 'ricochet';

/** What a bounty asks for. */
export type Goal =
  | { readonly kind: 'multi'; readonly count: number }
  | { readonly kind: 'spree'; readonly count: number }
  | { readonly kind: 'shot'; readonly feat: Feat };

/** What a bounty pays. `count` is in arrows, for a hero who carries them. */
export type Reward =
  | { readonly type: 'arrows' | 'ricochet' | 'fire'; readonly count: number }
  | { readonly type: 'shield' };

export interface Bounty {
  readonly id: string;
  readonly label: string;
  readonly desc: string;
  readonly goal: Goal;
  readonly reward: Reward;
}

/** The state of the run a goal is measured against. */
export interface Tally {
  /** Kills in quick succession. */
  readonly multi: number;
  /** Kills since the hero last took damage. */
  readonly spree: number;
  /** Feats of the shots that killed in this step. */
  readonly feats: ReadonlySet<Feat>;
}

interface Point { readonly x: number; readonly y: number }

/** Tiles between the hero and the body for a kill to be a long shot. An arrow
 *  flies 23 tiles in its life, and 15 of them take it 0.96 s. */
export const LONG_SHOT_TILES = 15;

/** How many bounties are on offer at once. */
export const BOUNTY_SLOTS = 2;

export const BOUNTIES: readonly Bounty[] = [
  { id: 'double_kill', label: 'Double Tap',    desc: 'Land a Double Kill',     goal: { kind: 'multi', count: 2 },  reward: { type: 'ricochet', count: 3 } },
  { id: 'triple_kill', label: 'Triple Threat', desc: 'Land a Multi Kill (3+)', goal: { kind: 'multi', count: 3 },  reward: { type: 'fire', count: 3 } },
  { id: 'spree_3',     label: 'On A Roll',     desc: 'Reach a 3-kill streak',  goal: { kind: 'spree', count: 3 },  reward: { type: 'arrows', count: 5 } },
  { id: 'spree_5',     label: 'Rampage',       desc: 'Reach a 5-kill streak',  goal: { kind: 'spree', count: 5 },  reward: { type: 'shield' } },
  { id: 'streak_10',   label: 'Carnage',       desc: 'Reach a 10-kill streak', goal: { kind: 'spree', count: 10 }, reward: { type: 'ricochet', count: 5 } },
  { id: 'long_shot',   label: 'Long Shot',     desc: `Kill from ${LONG_SHOT_TILES} tiles away`, goal: { kind: 'shot', feat: 'longShot' }, reward: { type: 'fire', count: 5 } },
  { id: 'ricochet',    label: 'Trick Shot',    desc: 'Kill with a ricochet',   goal: { kind: 'shot', feat: 'ricochet' }, reward: { type: 'shield' } },
];

/** The heroes whose shot flies straight and can bounce. The wizard's bolt
 *  steers itself, and the knight and the sapper fire no arrow. */
const SHARPSHOOTERS: ReadonlySet<CharacterKind> = new Set(['archer', 'ranger']);

/** The feats of one of the hero's shots that killed a body at `hit`. */
export function shotFeats(
  shot: { readonly firedFrom: Point; readonly bounces: number },
  hit: Point,
): Feat[] {
  const feats: Feat[] = [];
  const far = Math.hypot(hit.x - shot.firedFrom.x, hit.y - shot.firedFrom.y);
  if (far >= LONG_SHOT_TILES * TILE_SIZE) feats.push('longShot');
  if (shot.bounces > 0) feats.push('ricochet');
  return feats;
}

/** Whether the run has met a goal. */
export function isMet(goal: Goal, tally: Tally): boolean {
  switch (goal.kind) {
    case 'multi': return tally.multi >= goal.count;
    case 'spree': return tally.spree >= goal.count;
    case 'shot': return tally.feats.has(goal.feat);
  }
}

/** The bounties `hero` can complete, in a new order for each run. */
export function dealBounties(hero: CharacterKind, rng: Rng): Bounty[] {
  const deck = BOUNTIES.filter((b) => b.goal.kind !== 'shot' || SHARPSHOOTERS.has(hero));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j] as Bounty, deck[i] as Bounty];
  }
  return deck;
}

/**
 * The next bounty to offer out of `deck`, or undefined when none fits now.
 *
 * A goal already met is passed over, or a hero on a streak of ten would be
 * paid for a streak of three the moment it appeared. Only one shot bounty is
 * offered at a time, so a player who cannot land one still has a slot that
 * moves.
 */
export function nextBounty(
  deck: readonly Bounty[],
  active: readonly Bounty[],
  tally: Tally,
): Bounty | undefined {
  const shotOnOffer = active.some((b) => b.goal.kind === 'shot');
  return deck.find((b) => !isMet(b.goal, tally) && !(shotOnOffer && b.goal.kind === 'shot'));
}
