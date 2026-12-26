/**
 * The FEATHERS upgrade tree: what a run's meta-currency can be spent on, and
 * what each level is worth.
 *
 * This is the arithmetic half of `FEATHERS` in `src/legacy/game.js`, which
 * still owns the wallet, the save file and the screen. Only the tree moved,
 * and it moved for the reason the file header of `game.js` states: the
 * monolith is being dismantled into `sim/` and `render/`. Costs and stat
 * deltas are pure functions of a level record here, so they can be checked
 * without a canvas, a frame loop or `localStorage`.
 *
 * ## Shape
 *
 * An upgrade id is a plain string tag, exactly the way `CharacterKind` is,
 * and everything an upgrade does hangs off that tag in one table. Adding an
 * axis is a row in `UPGRADES`; the display order, the zero state and the
 * save-file reader all derive from that table rather than repeating its keys,
 * so there is no second list to forget.
 *
 * Levels belong to one hero: `SHARED_ROWS` are sold to all of them and
 * `KIT_ROWS` to the hero whose kit they move. The wallet is shared.
 *
 * ## Two kinds of upgrade
 *
 * A stat is bought repeatedly and moves a number: `base + per * level`. The
 * base belongs to the caller, not to this table, because the game's own bases
 * are not constants — arrow capacity starts from whichever pace preset is
 * running (`CONFIG.baseArrows`), so baking a base in here would silently pin
 * the tree to one difficulty.
 *
 * A perk is bought once and is either held or not. It is a separate effect
 * kind rather than a stat that happens to stop at one level, because what a
 * caller gets back is a different type: a question like "does this run start
 * shielded" has no per-level number to add to anything.
 */

import { CHARACTERS, type CharacterKind } from '../net/protocol';

/** The rows every hero has. */
export type SharedRowId = 'hp' | 'speed' | 'plume' | 'ward';

/** The rows of one hero's own kit. Two heroes with the same weapon share an id. */
export type KitRowId =
  | 'arrows' | 'restore' | 'tools' | 'pfRange'
  | 'spearRest' | 'whirlRest' | 'chargeRest' | 'javelins'
  | 'focusRest' | 'stormRest' | 'blinkRest'
  | 'pouch' | 'crate' | 'barrageRest';

export type UpgradeId = SharedRowId | KitRowId;

/** An axis that is bought once and then simply held. */
export type PerkId = 'ward';

/** An axis that moves a number, one step per level. */
export type StatId = Exclude<UpgradeId, PerkId>;

/** The rows every hero has, in the order the shop shows them. */
export const SHARED_ROWS: readonly SharedRowId[] = ['hp', 'speed', 'plume', 'ward'];

/**
 * The kit rows of each hero, in the order the shop shows them.
 *
 * Each row is a figure that hero uses, so nothing in the shop is dead for the
 * hero it is sold to. `upgrades-reach.test.ts` holds that against the game.
 */
export const KIT_ROWS: Readonly<Record<CharacterKind, readonly KitRowId[]>> = {
  archer: ['arrows', 'restore', 'tools', 'pfRange'],
  ranger: ['arrows', 'restore', 'tools', 'pfRange'],
  wizard: ['focusRest', 'stormRest', 'blinkRest', 'pfRange'],
  knight: ['spearRest', 'whirlRest', 'chargeRest', 'javelins'],
  sapper: ['pouch', 'crate', 'barrageRest', 'pfRange'],
};

/** Everything the shop sells to one hero: the shared rows, then the kit. */
export function rowsFor(char: CharacterKind): readonly UpgradeId[] {
  return [...SHARED_ROWS, ...KIT_ROWS[char]];
}

/** `base + per * level`. The base is the caller's, see the module note. */
export interface LinearEffect {
  readonly kind: 'linear';
  readonly per: number;
}

/** Held from the first level on. Carries no number: holding it is the effect. */
export interface UnlockEffect {
  readonly kind: 'unlock';
}

export type UpgradeEffect = LinearEffect | UnlockEffect;

interface SpecBase {
  /** Shown on the upgrades screen. */
  readonly label: string;
  readonly desc: string;
  /**
   * What each successive level costs, cheapest first. One entry per level, so
   * the maximum level is the length of this and is never written down twice.
   */
  readonly costs: readonly number[];
}

export interface StatSpec extends SpecBase {
  readonly effect: LinearEffect;
}

export interface PerkSpec extends SpecBase {
  readonly effect: UnlockEffect;
}

export type UpgradeSpec = StatSpec | PerkSpec;

/**
 * Every upgrade, in the order the screen lists them.
 *
 * The type is an intersection rather than one `Record<UpgradeId, UpgradeSpec>`
 * so the two id unions above stay honest: a row under a `StatId` refuses to
 * compile with an `unlock` effect, and a row under a `PerkId` refuses a
 * `linear` one. That is what lets `statValue` and `perkHeld` each accept only
 * the ids they can actually answer for.
 *
 * The kit rows of every hero cost the same 225 feathers in total, so no hero
 * is dearer to finish than another.
 */
export const UPGRADES: Record<StatId, StatSpec> & Record<PerkId, PerkSpec> = {
  arrows: {
    label: 'QUIVER DEPTH', desc: '+2 arrow capacity / level',
    costs: [5, 12, 25], effect: { kind: 'linear', per: 2 },
  },
  hp: {
    label: 'VITALITY', desc: '+1 max HP / level',
    costs: [8, 20, 40], effect: { kind: 'linear', per: 1 },
  },
  pfRange: {
    label: 'LONG HAFT', desc: '+8 px of reach for the swing / level',
    costs: [6, 15, 30], effect: { kind: 'linear', per: 8 },
  },
  speed: {
    label: 'SWIFTNESS', desc: '+20 move speed / level',
    costs: [7, 18, 35], effect: { kind: 'linear', per: 20 },
  },
  // Capacity for whatever the chosen hero throws, rather than for dynamite by
  // name: the archer's sticks and the ranger's satchels both come off the same
  // pace-preset figure, so one axis raises the tool the hero actually carries.
  // Dearer per point than arrows, because a stick is worth several of them.
  tools: {
    label: 'POWDER KEG', desc: '+1 charge carried / level',
    costs: [9, 22, 45], effect: { kind: 'linear', per: 1 },
  },
  // How much a quiver pickup gives back, which is the other half of the ammo
  // economy: capacity decides how much can be held, this decides how often the
  // run has to break off and go stand on something.
  restore: {
    label: 'FLETCHER CACHE', desc: '+2 arrows per pickup / level',
    costs: [6, 16, 34], effect: { kind: 'linear', per: 2 },
  },
  spearRest: {
    label: 'QUICK SPEAR', desc: '-0.1 s between thrusts / level',
    costs: [5, 12, 25], effect: { kind: 'linear', per: -0.1 },
  },
  whirlRest: {
    label: 'SECOND WIND', desc: '-0.5 s between whirlwinds / level',
    costs: [9, 22, 45], effect: { kind: 'linear', per: -0.5 },
  },
  chargeRest: {
    label: 'WAR HORN', desc: '-0.4 s between charges / level',
    costs: [6, 15, 30], effect: { kind: 'linear', per: -0.4 },
  },
  javelins: {
    label: 'JAVELIN SHEAF', desc: '+1 javelin per pickup / level',
    costs: [6, 16, 34], effect: { kind: 'linear', per: 1 },
  },
  focusRest: {
    label: 'CLEAR MIND', desc: '-0.2 s for a point of Focus / level',
    costs: [9, 22, 45], effect: { kind: 'linear', per: -0.2 },
  },
  stormRest: {
    label: 'BOTTLED STORM', desc: '-1 s between storms / level',
    costs: [6, 16, 34], effect: { kind: 'linear', per: -1 },
  },
  blinkRest: {
    label: 'LOOSE SAND', desc: '-0.5 s between blinks / level',
    costs: [5, 12, 25], effect: { kind: 'linear', per: -0.5 },
  },
  pouch: {
    label: 'DEEP POUCH', desc: '+2 bombs carried / level',
    costs: [5, 12, 25], effect: { kind: 'linear', per: 2 },
  },
  crate: {
    label: 'BOMB CRATE', desc: '+1 bomb per pickup / level',
    costs: [6, 16, 34], effect: { kind: 'linear', per: 1 },
  },
  barrageRest: {
    label: 'SHORT CORD', desc: '-0.5 s between barrages / level',
    costs: [9, 22, 45], effect: { kind: 'linear', per: -0.5 },
  },
  // The only axis that buys more of the currency instead of a fight stat, so
  // it is the one upgrade that pays for the others. Two levels, not three:
  // compounding a third would make the order the tree is bought in matter
  // more than what gets bought.
  plume: {
    label: 'PLUME BOUNTY', desc: '+25% feathers per kill / level',
    costs: [10, 26], effect: { kind: 'linear', per: 0.25 },
  },
  // One free hit at the start of every run, forever, through the same shield
  // the game already grants from a pickup and from the knight's block. The
  // dearest thing on the board and deliberately so: bought once, never spent.
  ward: {
    label: 'WARD FEATHER', desc: 'Every run starts shielded',
    costs: [45], effect: { kind: 'unlock' },
  },
};

/**
 * Screen order, derived from the table rather than written out again: an
 * upgrade that exists cannot go missing from the list that draws it.
 */
export const UPGRADE_ORDER = Object.keys(UPGRADES) as readonly UpgradeId[];

/** How many levels of an upgrade there are to buy. */
export function maxLevel(id: UpgradeId): number {
  return UPGRADES[id].costs.length;
}

/** How many levels of each upgrade one hero has bought. */
export type UpgradeLevels = Record<UpgradeId, number>;

/** A tree with nothing bought. Derived, so a new row starts at zero for free. */
export const NO_UPGRADES: UpgradeLevels = Object.freeze(
  Object.fromEntries(UPGRADE_ORDER.map((id) => [id, 0])),
) as UpgradeLevels;

/** The shared wallet, and what one hero has already spent out of it. */
export interface Progress {
  readonly feathers: number;
  readonly levels: UpgradeLevels;
}

/** Nothing earned and nothing bought: the save file that does not exist yet. */
export const NEW_PROGRESS: Progress = { feathers: 0, levels: NO_UPGRADES };

/**
 * What came of trying to buy the next level of something.
 *
 * Three outcomes rather than a boolean, because "already maxed" and "cannot
 * afford it" are different answers and the screen says different things about
 * them. `short` is how many more feathers were needed, which is the number a
 * player actually wants.
 */
export type Purchase =
  | { readonly kind: 'bought'; readonly progress: Progress; readonly spent: number }
  | { readonly kind: 'maxed' }
  | { readonly kind: 'tooPoor'; readonly cost: number; readonly short: number };

/** Levels held, clamped into range whatever the record claims. */
export function levelOf(levels: UpgradeLevels, id: UpgradeId): number {
  const raw = levels[id] ?? 0;
  return Math.min(Math.max(Math.trunc(raw), 0), maxLevel(id));
}

export function isMaxed(levels: UpgradeLevels, id: UpgradeId): boolean {
  return levelOf(levels, id) >= maxLevel(id);
}

/** What the next level costs, or null when there is no next level. */
export function nextCost(levels: UpgradeLevels, id: UpgradeId): number | null {
  const level = levelOf(levels, id);
  return level >= maxLevel(id) ? null : UPGRADES[id].costs[level]!;
}

/**
 * A stat at its current level, applied to the caller's base.
 *
 * Takes only a `StatId`: asking this about a perk is a compile error rather
 * than a plausible-looking number.
 */
export function statValue(levels: UpgradeLevels, id: StatId, base: number): number {
  return base + UPGRADES[id].effect.per * levelOf(levels, id);
}

/** Whether a perk has been bought. Takes only a `PerkId`, for the same reason. */
export function perkHeld(levels: UpgradeLevels, id: PerkId): boolean {
  return levelOf(levels, id) > 0;
}

/**
 * Feathers actually awarded for a kill worth `base` of them.
 *
 * Rounded, not floored: at one level of PLUME BOUNTY a plain crow is worth
 * 1.25, and flooring that would pay nothing at all for the upgrade on the
 * commonest kill in the game.
 */
export function featherYield(levels: UpgradeLevels, base: number): number {
  return Math.round(statValue(levels, 'plume', 1) * base);
}

/**
 * Buys the next level of one upgrade, if it can be bought. Pure: the progress
 * passed in is left alone and a new one comes back.
 */
export function purchase(progress: Progress, id: UpgradeId): Purchase {
  const cost = nextCost(progress.levels, id);
  if (cost === null) return { kind: 'maxed' };
  if (progress.feathers < cost) {
    return { kind: 'tooPoor', cost, short: cost - progress.feathers };
  }
  return {
    kind: 'bought',
    spent: cost,
    progress: {
      feathers: progress.feathers - cost,
      levels: { ...progress.levels, [id]: levelOf(progress.levels, id) + 1 },
    },
  };
}

/** What a reset keeps for itself. The rest of the hero's feathers come back. */
export const RESET_COST = 10;

/** What the first `levels` steps of a price ladder cost together. */
export function paidFor(costs: readonly number[], levels: number): number {
  return costs.slice(0, levels).reduce((a, b) => a + b, 0);
}

/** Feathers paid for these levels so far. */
export function feathersSpent(levels: UpgradeLevels): number {
  return UPGRADE_ORDER.reduce((sum, id) => sum + paidFor(UPGRADES[id].costs, levelOf(levels, id)), 0);
}

/** What came of asking for one hero's levels back. */
export type Reset =
  | { readonly kind: 'reset'; readonly progress: Progress }
  | { readonly kind: 'nothingToReset' }
  | { readonly kind: 'tooPoor'; readonly short: number };

/**
 * Hands back every feather one hero has spent, less {@link RESET_COST}.
 *
 * The cost may come out of the feathers that come back, so an empty wallet
 * does not lock a hero into a mistake.
 */
export function resetHero(progress: Progress): Reset {
  const back = feathersSpent(progress.levels);
  if (back === 0) return { kind: 'nothingToReset' };
  const feathers = progress.feathers + back - RESET_COST;
  if (feathers < 0) return { kind: 'tooPoor', short: -feathers };
  return { kind: 'reset', progress: { feathers, levels: NO_UPGRADES } };
}

/** The whole shop on disk: one wallet, and the levels of each hero. */
export interface ShopSave {
  readonly feathers: number;
  readonly heroes: Readonly<Record<CharacterKind, UpgradeLevels>>;
}

/**
 * Reads the save file.
 *
 * Before round 29 one set of `levels` counted for every hero. Such a file
 * gets those feathers back in the wallet, and every hero starts from nothing.
 */
export function shopSaveFrom(raw: unknown): ShopSave {
  const source = objectFrom(raw);
  const saved = objectFrom(source.heroes);
  const heroes = Object.fromEntries(CHARACTERS.map((char) => [char, levelsFrom(saved[char], char)]));
  return {
    feathers: countFrom(source.feathers) + feathersSpent(levelsOver(source.levels, UPGRADE_ORDER)),
    heroes: heroes as Record<CharacterKind, UpgradeLevels>,
  };
}

/**
 * Reads whatever was in the save file into a level record that is safe to do
 * arithmetic with.
 *
 * A save file is not trustworthy input: it survives across versions, and it is
 * one devtools console away from holding anything at all. Unknown ids are
 * dropped, missing ones start at zero, and a level outside the range the table
 * allows is clamped rather than believed — otherwise a save written before an
 * axis was shortened hands the game a cost lookup that does not exist. A row
 * this hero is not sold is dropped the same way.
 */
export function levelsFrom(raw: unknown, char: CharacterKind): UpgradeLevels {
  return levelsOver(raw, rowsFor(char));
}

function levelsOver(raw: unknown, ids: readonly UpgradeId[]): UpgradeLevels {
  const source = objectFrom(raw);
  const levels = { ...NO_UPGRADES };
  for (const id of ids) levels[id] = Math.min(countFrom(source[id]), maxLevel(id));
  return levels;
}

function objectFrom(raw: unknown): Record<string, unknown> {
  return (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
}

/** One saved count: a whole number from zero up, or zero for anything else. */
export function countFrom(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(Math.trunc(raw), 0) : 0;
}
