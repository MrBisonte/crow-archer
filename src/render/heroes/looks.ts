/**
 * Which of two candidate drawings a hero is shown in. TEMPORARY.
 *
 * Each redrawn hero ships two looks, `a` and `b`, so both can be judged in the
 * running game before one is kept. The query string picks them:
 *
 *     ?looks=archer:b,knight:a
 *
 * A hero the string does not name is drawn in look `a`. The string is read
 * once, the first time a look is asked for, and both runtimes ask through
 * `lookFor`. Once every hero has a chosen look, this module and the losing
 * drawings are deleted.
 */

/** The candidate looks, in the order a review sheet shows them. */
export const LOOKS = ['a', 'b'] as const;
export type Look = (typeof LOOKS)[number];

export const DEFAULT_LOOK: Look = 'a';

const isLook = (s: string): s is Look => (LOOKS as readonly string[]).includes(s);

/** Parses `?looks=hero:look,...` out of a query string. Unknown looks are dropped. */
export function parseLooks(search: string): ReadonlyMap<string, Look> {
  const raw = new URLSearchParams(search).get('looks') ?? '';
  const out = new Map<string, Look>();
  for (const pair of raw.split(',')) {
    const [hero, look] = pair.split(':').map((s) => s.trim().toLowerCase());
    if (hero && look && isLook(look)) out.set(hero, look);
  }
  return out;
}

/** A hero's look in a parsed set, or the default. */
export function lookIn(looks: ReadonlyMap<string, Look>, hero: string): Look {
  return looks.get(hero) ?? DEFAULT_LOOK;
}

let fromPage: ReadonlyMap<string, Look> | null = null;

/** The look this page was opened with for `hero`. Node, with no page, gets the default. */
export function lookFor(hero: string): Look {
  fromPage ??= parseLooks(typeof location === 'undefined' ? '' : location.search);
  return lookIn(fromPage, hero);
}
