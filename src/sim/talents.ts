/**
 * The talent system's pure half: per-character trees, mastery, and the run
 * draft. The arithmetic sibling of `upgrades.ts`, built to the same rule —
 * everything here is a function of plain data, checkable without a canvas, a
 * frame loop or a save file. The wallet, the save format and the screens stay
 * with their owners in `game.js`.
 *
 * ## The three structures, as the owner decided them
 *
 * **The baseline** is the FEATHERS shop (`upgrades.ts`), which sells health,
 * speed and the size and waits of a hero's kit. It is not modelled here.
 *
 * **A character's tree** is tiers bought with mastery and gated by it too: a
 * purchase spends that character's own purse, and a tier only opens once the
 * mastery it has earned reaches that rank. Feathers buy no talents at all;
 * they keep the generic axes above. Mastery comes from finishing things as
 * that character, never from grinding kills, so a bad run pays nothing and a
 * finished one pays well.
 *
 * **The run layer** is drafting what you own. Owned talents form a pool;
 * a run offers a pick of three at the start and another at each boss, and
 * only drafted talents are active. Ownership grows *options*, not raw power.
 * The capstones sit apart from that: reaching the top rank earns the *rite*,
 * a mid-run choice offered once the first boss is down, picking one exclusive
 * capstone for the rest of that run.
 *
 * ## Shape rules carried over from upgrades.ts
 *
 * One table, `Record<CharacterKind, …>`, so the compiler names any hero
 * missing a tree — the design-patterns doc records how a positional
 * fall-through shipped a broken sapper once already. Costs are an array,
 * cheapest first, so the maximum level is the array's length and is never
 * written twice. Effects reuse `UpgradeEffect`: a linear stat over a
 * caller-owned base, or an unlock that is simply held.
 */

import { CHARACTERS, type CharacterKind } from '../net/protocol';
import type { Rng } from './rng';
import { countFrom, type UpgradeEffect } from './upgrades';

/**
 * The climbable tiers. A tree uses the first three; the fourth opens with the
 * rite and holds only the last layer of LAST STAND.
 */
export type TalentTier = 1 | 2 | 3 | 4;

/** One purchasable talent in a character's tree. */
export interface TalentSpec {
  /** Unique within its tree; the save file and the draft both key on it. */
  readonly id: string;
  /** Shown on the tree screen and on draft cards. */
  readonly label: string;
  readonly desc: string;
  readonly tier: TalentTier;
  /** Feathers per level, cheapest first. Length is the maximum level. */
  readonly costs: readonly number[];
  readonly effect: UpgradeEffect;
}

/**
 * One of the exclusive picks the rite offers mid-run.
 *
 * No cost and no levels: a capstone is not bought, it is *earned* — reaching
 * `CAPSTONE_RANK` is the price, and the rite's choice is per run.
 */
export interface CapstoneSpec {
  readonly id: string;
  readonly label: string;
  readonly desc: string;
}

/** A character's whole tree: the climbable talents and the rite's options. */
export interface CharTree {
  readonly talents: readonly TalentSpec[];
  /** Zero (tree not built yet) or at least two — a rite of one is a cutscene. */
  readonly capstones: readonly CapstoneSpec[];
}

/**
 * Every character's tree, one row per hero — the shape the compiler can
 * check, so forgetting a character is a build error rather than the silent
 * fall-through the design-patterns doc records shipping once already.
 *
 * ## One shape, five heroes
 *
 * Every tree is **two tier-I talents, two tier-II and one tier-III**, and
 * `treesShareOneShape` in talents.test.ts fails if one drifts. The rite is
 * not level yet: the wizard has three capstones and the rest have two, and
 * a third for each of them is a rule in game.js rather than a row here.
 * That is a design rule rather than an implementation convenience: the ranks
 * are one-per-boss now, so a player meets the same ladder whoever they picked,
 * and a tier that exists for one hero and not another turns a rank-up into a
 * lottery. The tier-III row is the one that finishes a line -- it is the
 * talent the two tier-IIs below it were building toward.
 *
 * Each hero's tree deepens that hero's own passive, which is what keeps the
 * archer and the ranger diverging rather than converging: they share a quiver,
 * and one is paid for standing still while the other is paid for never doing
 * it. See `docs/talents.md`.
 *
 * Pilot figures: FOCUS DEPTH is owner-specified — "if he scales it he could
 * fire up to 3/4 bolts with a full pool" — so it is +1 over the base pool of
 * 3, one level. The other rows are priced into the FEATHERS tree's existing
 * band (5–45) and their effects are wired to consumers in the pilot's later
 * commits; a row whose effect nothing reads yet must not ship past that.
 */
export const CHAR_TREES: Record<CharacterKind, CharTree> = {
  archer: {
    talents: [
      {
        id: 'setFeet', label: 'SET FEET',
        desc: '-0.25 s to reach a full brace / level',
        tier: 1, costs: [1, 2], effect: { kind: 'linear', per: -0.25 },
      },
      {
        id: 'plantedShot', label: 'PLANTED SHOT',
        desc: '+0.1x boss damage from a full brace / level',
        tier: 1, costs: [1, 2], effect: { kind: 'linear', per: 0.1 },
      },
      {
        id: 'splitShaft', label: 'SPLIT SHAFT',
        desc: '+1 body a full power shot passes through / level',
        tier: 2, costs: [2, 3], effect: { kind: 'linear', per: 1 },
      },
      {
        id: 'longThrow', label: 'LONG THROW',
        desc: '+48 px/s on a thrown charge / level',
        tier: 2, costs: [2, 3], effect: { kind: 'linear', per: 48 },
      },
      {
        id: 'fullDraw', label: 'FULL DRAW',
        desc: 'A power shot reaches full draw 0.25 s sooner',
        tier: 3, costs: [3], effect: { kind: 'linear', per: -0.25 },
      },
    ],
    capstones: [
      {
        id: 'rooted', label: 'ROOTED',
        desc: 'A full brace holds through movement; only a hit knocks it down',
      },
      {
        id: 'splinter', label: 'SPLINTER',
        desc: 'Dynamite bursts into three smaller blasts',
      },
      {
        id: 'deadEye', label: 'DEAD EYE',
        desc: 'A power shot loosed at a full draw from a full brace costs no cooldown',
      },
    ],
  },
  wizard: {
    talents: [
      {
        id: 'focusDepth', label: 'FOCUS DEPTH',
        desc: '+1 Focus: a full pool casts four bolts',
        tier: 1, costs: [1], effect: { kind: 'linear', per: 1 },
      },
      {
        id: 'blinkReach', label: 'LONG STEP',
        desc: '+20 px blink distance / level',
        tier: 1, costs: [1, 2], effect: { kind: 'linear', per: 20 },
      },
      {
        id: 'heavySky', label: 'HEAVY SKY',
        desc: '+1 storm damage to a boss / level',
        tier: 2, costs: [2, 3], effect: { kind: 'linear', per: 1 },
      },
      // The blink line, tier by tier. LONG STEP above buys reach, and these
      // two buy the chain itself: the window to take the next hop in, and
      // then a third hop to take. THUNDERSTEP finishes it. Read down, it is
      // the one path on the roster that ends somewhere other than where it
      // started -- an escape button that becomes the attack.
      {
        id: 'heldStep', label: 'HELD STEP',
        desc: '+0.4 s to take the next hop in / level',
        tier: 2, costs: [2, 3], effect: { kind: 'linear', per: 0.4 },
      },
      // The first tier-3 talent in any tree. The tier existed and was gated
      // and nothing had earned it yet; a third hop is worth the rank because
      // two is the cap the ability shipped with, and the comment on
      // `wizBlinkMaxHops` says why: three crosses a room rather than breaking
      // contact. Paying rank 2 for it is the price of that.
      {
        id: 'thirdStep', label: 'THIRD STEP',
        desc: 'A third hop in a single chain',
        tier: 3, costs: [3], effect: { kind: 'linear', per: 1 },
      },
    ],
    capstones: [
      {
        id: 'overchannel', label: 'OVERCHANNEL',
        desc: 'Bolts cost no Focus for 4 s after a blink lands',
      },
      {
        id: 'stormcaller', label: 'STORMCALLER',
        desc: 'Lightning Storm recharges twice as fast',
      },
      // The end of the blink line, and the third thing his rite can be. The
      // other two deepen a hero who stands and casts; this one is for the
      // hero who does not stand anywhere.
      {
        id: 'thunderstep', label: 'THUNDERSTEP',
        desc: 'Every hop of a chain arrives harder than the last',
      },
    ],
  },
  knight: {
    talents: [
      {
        id: 'deeperCut', label: 'DEEPER CUT',
        desc: '+3% damage and swing speed per Bloodlust stack / level',
        tier: 1, costs: [1, 2], effect: { kind: 'linear', per: 0.03 },
      },
      {
        id: 'fourthBlood', label: 'FOURTH BLOOD',
        desc: 'A fourth Bloodlust stack to fill',
        tier: 1, costs: [1], effect: { kind: 'linear', per: 1 },
      },
      {
        id: 'chargeThrough', label: 'CHARGE THROUGH',
        desc: 'The charge cuts on every side of him, not only ahead',
        tier: 2, costs: [5], effect: { kind: 'unlock' },
      },
      {
        id: 'towerGuard', label: 'TOWER GUARD',
        desc: '-2 s off the block\'s cooldown / level',
        tier: 2, costs: [2, 3], effect: { kind: 'linear', per: -2 },
      },
      {
        id: 'longReach', label: 'LONG REACH',
        desc: '+12 px of spear, drawn and swung',
        tier: 3, costs: [3], effect: { kind: 'linear', per: 12 },
      },
    ],
    capstones: [
      {
        id: 'berserker', label: 'BERSERKER',
        desc: 'A miss drops one Bloodlust stack instead of all of them',
      },
      {
        id: 'juggernaut', label: 'JUGGERNAUT',
        desc: 'The dash cannot be stopped, and throws back what it hits',
      },
      {
        id: 'bulwark', label: 'BULWARK',
        desc: 'A blocked hit brings the guard straight back, and spends a Bloodlust stack',
      },
    ],
  },
  ranger: {
    talents: [
      {
        id: 'lightFoot', label: 'LIGHT FOOT',
        desc: '-75 px of ground to fill Momentum / level',
        tier: 1, costs: [1, 2], effect: { kind: 'linear', per: -75 },
      },
      {
        id: 'longWind', label: 'LONG WIND',
        desc: '+1 s before a standing ranger loses Momentum / level',
        tier: 1, costs: [1, 2], effect: { kind: 'linear', per: 1 },
      },
      {
        id: 'fullTilt', label: 'FULL TILT',
        desc: '+7.5% to the Momentum ceiling / level',
        tier: 2, costs: [2, 3], effect: { kind: 'linear', per: 0.075 },
      },
      {
        id: 'wideNet', label: 'WIDE NET',
        desc: '+8 px of net, at any draw / level',
        tier: 2, costs: [2, 3], effect: { kind: 'linear', per: 8 },
      },
      {
        id: 'fourthBolt', label: 'FOURTH BOLT',
        desc: 'A fourth bolt in every volley',
        tier: 3, costs: [3], effect: { kind: 'linear', per: 1 },
      },
    ],
    capstones: [
      {
        id: 'slipstream', label: 'SLIPSTREAM',
        desc: 'At full Momentum she runs through bodies unharmed, up to 3 s',
      },
      {
        id: 'shrapnel', label: 'SHRAPNEL',
        desc: 'The satchel throws bolts outward when it blows',
      },
      {
        id: 'holdfast', label: 'HOLDFAST',
        desc: 'Everything the net is holding takes double while it is held',
      },
    ],
  },
  sapper: {
    talents: [
      {
        id: 'longFuse', label: 'LONG FUSE',
        desc: '+18 px of reach for a bomb to light the next / level',
        tier: 1, costs: [1, 2], effect: { kind: 'linear', per: 18 },
      },
      {
        id: 'hotLinks', label: 'HOT LINKS',
        desc: '+10% boss damage per link of a chain / level',
        tier: 1, costs: [1, 2], effect: { kind: 'linear', per: 0.1 },
      },
      {
        id: 'stickyFan', label: 'STICKY FAN',
        desc: 'Barrage bombs stop where they land and keep their fuse',
        tier: 2, costs: [5], effect: { kind: 'unlock' },
      },
      {
        id: 'widerFan', label: 'WIDER FAN',
        desc: '+1 bomb in a barrage / level',
        tier: 2, costs: [2, 3], effect: { kind: 'linear', per: 1 },
      },
      {
        id: 'shortFuse', label: 'SHORT FUSE',
        desc: '-0.15 s between charges',
        tier: 3, costs: [3], effect: { kind: 'linear', per: -0.15 },
      },
    ],
    capstones: [
      {
        id: 'demolitionist', label: 'DEMOLITIONIST',
        desc: 'Every bomb a chain lights blows wider than the one before',
      },
      {
        id: 'shockwave', label: 'SHOCKWAVE',
        desc: 'A combo blast throws back everything it does not kill',
      },
      {
        id: 'minefield', label: 'MINEFIELD',
        desc: 'A barrage bomb that touches nothing arms where it lands and waits',
      },
    ],
  },
};

/**
 * LAST STAND: one path of four layers beside the tiers, the same for every
 * hero. Once per stage a killing hit leaves the hero at 1 health, and each
 * layer adds to what happens next.
 *
 * Each layer opens once the one before it has a level, except the last: it is
 * bought when the seven levels before it are, at the rank that opens the rite.
 */
export const LAST_STAND: readonly TalentSpec[] = [
  {
    id: 'lastStand', label: 'LAST STAND',
    desc: 'Once per stage, a killing hit leaves 1 health',
    tier: 1, costs: [1], effect: { kind: 'unlock' },
  },
  {
    id: 'standGuard', label: 'UNTOUCHED',
    desc: 'Then nothing hurts for 0.8 s / level',
    tier: 1, costs: [1, 1, 2], effect: { kind: 'linear', per: 0.8 },
  },
  {
    id: 'standSurge', label: 'SURGE',
    desc: 'Then 6 s of +10% speed and a hero bonus / level',
    tier: 1, costs: [2, 2, 3], effect: { kind: 'linear', per: 0.1 },
  },
  {
    id: 'standReady', label: 'EVERYTHING BACK',
    desc: 'And the special and the ultimate are ready at once',
    tier: 4, costs: [4], effect: { kind: 'unlock' },
  },
];

/** Everything a character can buy with mastery: its tree, then LAST STAND. */
export function talentsOf(tree: CharTree): readonly TalentSpec[] {
  return [...tree.talents, ...LAST_STAND];
}

/** One talent of this character. Throws on an id from another tree. */
function talentSpec(tree: CharTree, id: string): TalentSpec {
  const spec = talentsOf(tree).find((t) => t.id === id);
  if (!spec) throw new Error(`no talent '${id}' in this tree`);
  return spec;
}

/**
 * The layer that keeps this one shut, or null when the path has reached it.
 * A talent outside the path is never shut by it.
 */
function pathLock(state: CharTalentState, id: string): TalentSpec | null {
  const at = LAST_STAND.findIndex((layer) => layer.id === id);
  if (at < 1) return null;
  if (at < LAST_STAND.length - 1) {
    const before = LAST_STAND[at - 1]!;
    return talentLevel(state, before.id) > 0 ? null : before;
  }
  return LAST_STAND.slice(0, at)
    .find((layer) => talentLevel(state, layer.id) < layer.costs.length) ?? null;
}

/** What one character has: mastery points banked and talent levels bought. */
export interface CharTalentState {
  /**
   * Mastery ever earned. Never falls, because this is what opens tiers.
   *
   * Two figures rather than one balance: a single counter cannot both open a
   * tier and pay for what is inside it. Spending it would shut a tier the
   * player had already reached, so a talent would cost them the rank they
   * bought it with.
   */
  readonly mastery: number;
  /** Mastery already spent on talents. `mastery - spent` is what is buyable. */
  readonly spent: number;
  readonly levels: Readonly<Record<string, number>>;
  /** Times this character's talents were reset. It sets the price of the next. */
  readonly resets: number;
}

/** What each reset costs in mastery. Past the end, the last figure repeats. */
export const TALENT_RESET_COSTS: readonly number[] = [1, 2, 3];

/** The price of the reset after `resets` of them. */
export function talentResetCost(resets: number): number {
  return TALENT_RESET_COSTS[Math.min(resets, TALENT_RESET_COSTS.length - 1)]!;
}

/** Mastery that went into resets and never comes back. */
function resetsPaid(resets: number): number {
  const rising = TALENT_RESET_COSTS.slice(0, resets).reduce((a, b) => a + b, 0);
  return rising + Math.max(0, resets - TALENT_RESET_COSTS.length) * talentResetCost(resets);
}

/** Mastery that went into the levels held. */
function levelsPaid(tree: CharTree, levels: Readonly<Record<string, number>>): number {
  return talentsOf(tree).reduce((sum, spec) => sum + spec.costs
    .slice(0, levels[spec.id] ?? 0).reduce((a, b) => a + b, 0), 0);
}

/** What this character can still spend. Never negative, whatever a save holds. */
export function masteryAvailable(state: CharTalentState): number {
  return Math.max(0, state.mastery - state.spent);
}

// ── Mastery ──────────────────────────────────────────────────────────────────

/** The run milestones that pay mastery. Nothing else does, by design. */
export type MasteryMilestone = 'boss_down' | 'stage_cleared' | 'siege_cleared' | 'run_won';

/**
 * What each boss is worth in mastery, decided by the boss.
 *
 * Loot, in other words: the crow king pays one, so a first kill buys exactly
 * one tier-I talent and the player makes one choice rather than five. What the
 * later ones pay is a dial per row, which is the point of a table — raising
 * the minotaur is an edit here and nothing else.
 *
 * Keyed by boss kind, the same shape `BOSS_ON_HIT` and `BOSS_HP_KEY` in
 * `game.js` already use, so a sixth boss is a row in each rather than a new
 * kind of lookup.
 */
export const BOSS_MASTERY: Record<string, number> = {
  crowking: 1,
  dark_archer: 2,
  dark_knight: 2,
  minotaur: 3,
  commander: 3,
};

/**
 * What downing `kind` pays. An unknown boss pays the floor rather than
 * throwing: a boss that pays nothing is a boss nobody notices killing, and a
 * crash in the death sequence is worse than a cheap kill.
 */
export function bossMastery(kind: string): number {
  return BOSS_MASTERY[kind] ?? 1;
}

/**
 * Points per milestone. Chunky on purpose: mastery pays for *finishing
 * things* as a character, so a run abandoned at the first wave banks nothing
 * and a siege survived banks the most.
 */
export const MASTERY_AWARDS: Record<MasteryMilestone, number> = {
  // Not paid by anything. A boss banks `bossMastery(kind)` through
  // `awardBoss`, which is per boss and ranges 1 to 3; this row survives as the
  // milestone type's default and is what `masteryAfter` would use if a caller
  // ever passed 'boss_down' to it. Nothing does. Kept rather than deleted
  // because the milestone is a real thing that happened even when the figure
  // comes from elsewhere, but do not read this number as what a boss pays.
  boss_down: 2,
  stage_cleared: 1,
  siege_cleared: 3,
  run_won: 3,
};

/**
 * Points at which each rank is reached: rank N at `RANK_THRESHOLDS[N - 1]`.
 * Rank 0 is free — a brand-new character must have something to buy, or the
 * pool the run draft draws from can never start existing.
 *
 * One boss, one tier. These are not round numbers picked for feel: they are
 * exactly what a run has banked at each of its three boss deaths, and a boss
 * death is the ONLY moment a ceremony opens. `queueBossChoosers` in game.js is
 * reached from two boss-death handlers and nowhere else, it refuses to open
 * mid-siege, the minotaur cannot die, and neither the maze door, the siege win
 * nor the win screen queues anything. So a rank crossed anywhere else is a
 * rank the player cannot spend or seal until the next boss — and a rank
 * crossed after the last boss cannot be used in that run at all.
 *
 *     crow king    1 + 1 =  2   → rank I opens tier II
 *     dark archer  2 + 1 =  5   → rank II opens tier III
 *     dark knight  2 + 1 =  8   → rank III opens the rite
 *
 * They were [4, 10, 18], which put every rank above the ceiling. A full
 * winning campaign banks 15, so rank III was unreachable in a first run; worse,
 * the most a player can hold at any run-1 boss death is 8, so rank II was out
 * of reach too and a tier-III talent could not be bought on a first
 * playthrough. The first rite a character could ever be offered was the second
 * boss of its second run. See `masteryThroughACampaign` in talents.test.ts,
 * which is the guard that now says so.
 */
export const RANK_THRESHOLDS: readonly number[] = [2, 5, 8];

/** The rank the rite demands. The top of the ladder, deliberately. */
export const CAPSTONE_RANK = RANK_THRESHOLDS.length;

/** Mastery after a run's milestones land on what was already banked. */
export function masteryAfter(banked: number, milestones: readonly MasteryMilestone[]): number {
  return milestones.reduce((sum, m) => sum + MASTERY_AWARDS[m], banked);
}

/** Rank held at a point total: how many thresholds it has crossed. */
export function rankOf(points: number): number {
  let rank = 0;
  for (const at of RANK_THRESHOLDS) {
    if (points >= at) rank += 1;
  }
  return rank;
}

/** Whether a tier is open at a point total. Tier N wants rank N − 1. */
export function tierOpenAt(points: number, tier: TalentTier): boolean {
  return rankOf(points) >= tier - 1;
}

/** Whether the rite may be offered at all for this character. */
export function riteEligible(points: number): boolean {
  return rankOf(points) >= CAPSTONE_RANK;
}

// ── Buying ───────────────────────────────────────────────────────────────────

/**
 * What came of trying to buy a talent. The same three outcomes the FEATHERS
 * tree reports, plus the two this system adds: a tier the character's mastery
 * has not opened, carrying both ranks so the screen can say which milestone
 * is missing rather than only "no", and a layer of LAST STAND whose turn has
 * not come, carrying the label of the layer to finish first.
 */
export type TalentPurchase =
  | { readonly kind: 'bought'; readonly state: CharTalentState; readonly spent: number }
  | { readonly kind: 'maxed' }
  | { readonly kind: 'tooPoor'; readonly cost: number; readonly short: number }
  | { readonly kind: 'tierLocked'; readonly rankNeeded: number; readonly rankHeld: number }
  | { readonly kind: 'pathLocked'; readonly needs: string };

/** Levels held in a talent, clamped into the range its ladder allows. */
export function talentLevel(state: CharTalentState, id: string): number {
  const raw = state.levels[id] ?? 0;
  return Math.max(0, Math.trunc(raw));
}

/**
 * Whether an unlock talent is held at all. The sibling of `talentValue` for
 * the effects that carry no number — holding one IS the effect, exactly as
 * `perkHeld` reads the FEATHERS tree's perks.
 */
export function talentHeld(tree: CharTree, state: CharTalentState, id: string): boolean {
  const spec = talentSpec(tree, id);
  if (spec.effect.kind !== 'unlock') throw new Error(`talent '${id}' is not an unlock`);
  return talentLevel(state, id) > 0;
}

/**
 * A cursor kept inside a list of `count` items.
 *
 * The shop screen's cursor outlives the character it was set on, and the
 * trees are authored one per hero and need not be the same length. An
 * unclamped cursor carried from a long tree onto a short one indexes past the
 * end, and the screen buys `undefined`. Here rather than in the screen for
 * this file's usual reason: it is arithmetic, and arithmetic is checkable
 * without a canvas.
 */
export function clampCursor(count: number, index: number): number {
  if (count <= 0) return 0;
  return Math.min(Math.max(Math.trunc(index), 0), count - 1);
}

/**
 * A talent's stat at its current level, over the caller's base — the same
 * split `statValue` uses: bases belong to the game, arithmetic lives here.
 */
export function talentValue(tree: CharTree, state: CharTalentState, id: string, base: number): number {
  const spec = talentSpec(tree, id);
  if (spec.effect.kind !== 'linear') throw new Error(`talent '${id}' is not a stat`);
  const level = Math.min(talentLevel(state, id), spec.costs.length);
  return base + spec.effect.per * level;
}

/**
 * Whether anything in this tree can be bought right now.
 *
 * The question a boss asks before it opens the tree: paying mastery is only
 * worth stopping the run for if there is something to spend it on. A tree
 * fully bought, or a purse that covers nothing in an open tier, answers no
 * and the run carries on.
 */
export function anyAffordable(tree: CharTree, state: CharTalentState): boolean {
  return talentsOf(tree).some((spec) => purchaseTalent(tree, state, spec.id).kind === 'bought');
}

/**
 * Buys the next level of a talent, if mastery has opened its tier and the
 * wallet covers it. Pure: the state handed in is left alone and a new one
 * comes back; the caller owns the wallet and subtracts `spent` itself, the
 * way FEATHERS owns its own `_feathers`.
 *
 * Throws on an unknown id rather than answering politely: the ids reaching
 * this are the tree's own, so a miss is a programmer error and a quiet
 * `tooPoor` for it would be a bug wearing a price tag.
 */
export function purchaseTalent(
  tree: CharTree, state: CharTalentState, id: string,
): TalentPurchase {
  const spec = talentSpec(tree, id);

  // Tiers read mastery EARNED, never what is left. A player who spent down to
  // nothing keeps every tier their kills opened.
  if (!tierOpenAt(state.mastery, spec.tier)) {
    return { kind: 'tierLocked', rankNeeded: spec.tier - 1, rankHeld: rankOf(state.mastery) };
  }
  const shutBy = pathLock(state, id);
  if (shutBy !== null) return { kind: 'pathLocked', needs: shutBy.label };
  const level = talentLevel(state, id);
  if (level >= spec.costs.length) return { kind: 'maxed' };
  const cost = spec.costs[level]!;
  const purse = masteryAvailable(state);
  if (purse < cost) return { kind: 'tooPoor', cost, short: cost - purse };

  return {
    kind: 'bought',
    spent: cost,
    state: {
      ...state,
      spent: state.spent + cost,
      levels: { ...state.levels, [id]: level + 1 },
    },
  };
}

/** What came of asking for one character's talents back. */
export type TalentReset =
  | { readonly kind: 'reset'; readonly state: CharTalentState; readonly cost: number }
  | { readonly kind: 'nothingToReset' }
  | { readonly kind: 'tooPoor'; readonly cost: number; readonly short: number };

/**
 * Hands back the mastery in every level this character holds, less the price
 * of the reset. `mastery` is untouched, so the rank never drops.
 */
export function resetTalents(tree: CharTree, state: CharTalentState): TalentReset {
  if (levelsPaid(tree, state.levels) === 0) return { kind: 'nothingToReset' };
  const cost = talentResetCost(state.resets);
  const spent = resetsPaid(state.resets + 1);
  if (spent > state.mastery) return { kind: 'tooPoor', cost, short: spent - state.mastery };
  return {
    kind: 'reset', cost,
    state: { mastery: state.mastery, spent, levels: {}, resets: state.resets + 1 },
  };
}

// ── The save file ────────────────────────────────────────────────────────────

/**
 * Reads one character's slice of the save file into a state that is safe to
 * do arithmetic with — the same distrust `levelsFrom` gives the FEATHERS
 * save, for the same reason: a save survives versions and is one devtools
 * console away from holding anything. Unknown talent ids are dropped, levels
 * are clamped into the ladder the tree actually has, and mastery is a
 * non-negative integer or it is zero.
 */
export function talentStateFrom(tree: CharTree, raw: unknown): CharTalentState {
  const source = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const rawLevels = (typeof source.levels === 'object' && source.levels !== null
    ? source.levels : {}) as Record<string, unknown>;
  const levels: Record<string, number> = {};
  for (const spec of talentsOf(tree)) {
    const level = Math.min(countFrom(rawLevels[spec.id]), spec.costs.length);
    if (level > 0) levels[spec.id] = level;
  }
  const mastery = countFrom(source.mastery);
  const resets = countFrom(source.resets);
  // Never more than was earned: a negative purse would make every price read
  // as affordable. And never more than the levels held and the resets cost, so
  // the mastery in a talent that left the tree comes back.
  const owed = levelsPaid(tree, levels) + resetsPaid(resets);
  return { mastery, spent: Math.min(countFrom(source.spent), mastery, owed), levels, resets };
}

/**
 * The whole save: one state per character the protocol knows, each read
 * against its own tree. A row the file lacks — or holds junk in — comes back
 * fresh rather than crashing the load, so an old save meets a new character
 * the way it met every character on its first ever run.
 */
export function talentBankFrom(raw: unknown): Record<CharacterKind, CharTalentState> {
  const source = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const bank = {} as Record<CharacterKind, CharTalentState>;
  for (const char of CHARACTERS) {
    bank[char] = talentStateFrom(CHAR_TREES[char], source[char]);
  }
  return bank;
}


