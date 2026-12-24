/**
 * The link a host sends a friend, and how the friend's page reads it back.
 *
 * Both directions live here so the name of the query field has one home.
 */

import { ROOM_CODE_PATTERN, type RoomCode } from './protocol';

const ROOM_FIELD = 'room';

/**
 * A link to this room on the page at `href`. Null for a page opened from disk,
 * whose address opens nothing on another machine.
 *
 * Only `?server=` is carried over, because the room exists on that server and
 * on no other. The rest of the host's query, their name included, is theirs.
 */
export function inviteLink(href: string, code: RoomCode): string | null {
  const link = new URL(href);
  if (link.protocol !== 'http:' && link.protocol !== 'https:') return null;
  const server = link.searchParams.get('server');
  link.search = '';
  link.hash = '';
  if (server) link.searchParams.set('server', server);
  link.searchParams.set(ROOM_FIELD, code);
  return link.href;
}

/** The room a page's query string invites to, or null when it names none. */
export function invitedRoom(search: string): RoomCode | null {
  const code = new URLSearchParams(search).get(ROOM_FIELD)?.toUpperCase() ?? '';
  return ROOM_CODE_PATTERN.test(code) ? code : null;
}

/**
 * Whether a page may join its room with no key pressed. Not when the link also
 * names a server: anyone can write that link, and joining sends the player's
 * name there, so opening multiplayer stays their choice.
 */
export function joinsUnasked(search: string): boolean {
  return invitedRoom(search) !== null && !new URLSearchParams(search).has('server');
}
