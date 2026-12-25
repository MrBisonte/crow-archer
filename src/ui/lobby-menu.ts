/**
 * What the lobby offers and what each choice does, as pure functions of the
 * lobby state. Keys, clicks and drawing all read these rows, so a row cannot be
 * on screen and out of reach.
 */

import {
  CHARACTERS,
  FRAG_TARGETS,
  MODES,
  TIME_LIMITS,
  teamFor,
  type GameMode,
  type MatchResult,
  type PlayerId,
  type PlayerSlot,
  type WinCondition,
} from '../net/protocol';
import { MAP_KINDS } from '../sim/arena-map';
import { Team } from '../sim/team';
import { HERO_HOOK, heroKeys } from './hero-hooks';
import type { LobbyAction, LobbyState } from './lobby-state';

/** The name of a player who never chose one. */
export const DEFAULT_NAME = 'PLAYER';

export type RowId = 'host' | 'join' | 'invite' | 'hero' | 'mode' | 'map' | 'win' | 'ready';

/**
 * `press` does one thing, and `main` is the one the room waits for. `change`
 * steps through values, `locked` is the host's to change.
 */
export type RowUse = 'press' | 'main' | 'change' | 'locked';

export interface MenuRow {
  readonly id: RowId;
  readonly label: string;
  readonly value: string;
  /** A second line, under the value. */
  readonly note?: string;
  readonly use: RowUse;
}

/** What a line on screen means to the player reading it. */
export type Tone = 'good' | 'waiting' | 'wrong';

/** Which way a choice steps: back or on. */
export type Step = -1 | 1;

/** The screen before a room. */
export const START_ROWS: readonly MenuRow[] = [
  { id: 'host', label: '[H]  HOST A GAME', value: 'Open a room and invite friends', use: 'press' },
  { id: 'join', label: '[J]  JOIN A GAME', value: 'Type the four letters a friend gave you', use: 'press' },
];

const MODE_TEXT: Record<GameMode, string> = {
  deathmatch: 'DEATHMATCH  ·  TWO TEAMS',
  coop: 'CO-OP  ·  ONE TEAM',
};

/** Everything a match can play to, in the order the row steps through them. */
const WINS: readonly WinCondition[] = [
  ...FRAG_TARGETS.map((target) => ({ kind: 'frags' as const, target })),
  ...TIME_LIMITS.map((minutes) => ({ kind: 'time' as const, minutes })),
];

/** How a win condition reads on screen. */
export function winText(win: WinCondition): string {
  return win.kind === 'frags' ? `FIRST TO ${win.target} FRAGS` : `${win.minutes} MINUTES`;
}

/** The rows of the lobby, top to bottom. None before the server has given a seat. */
export function lobbyRows(state: LobbyState): MenuRow[] {
  const room = state.roomView;
  if (!room) return [];
  const hosts: RowUse = state.userSlot === room.host ? 'change' : 'locked';
  const hero = state.userCharacter;
  return [
    { id: 'invite', label: 'COPY INVITE LINK', value: '', use: 'press' },
    {
      id: 'hero', label: 'YOUR HERO', value: `${hero.toUpperCase()}  ·  ${HERO_HOOK[hero]}`,
      note: heroKeys(hero, room.mode), use: 'change',
    },
    { id: 'mode', label: 'MODE', value: MODE_TEXT[room.mode], use: hosts },
    { id: 'map', label: 'MAP', value: room.mapKind.toUpperCase(), use: hosts },
    { id: 'win', label: 'PLAY TO', value: winText(room.win), use: hosts },
    state.userReadiness === 'not_ready'
      ? { id: 'ready', label: 'READY UP', value: '', use: 'main' }
      : { id: 'ready', label: 'CANCEL READY', value: '', use: 'press' },
  ];
}

/** The focused row, or the first one open when the focus is on a row that is not. */
export function focusedRow(rows: readonly MenuRow[], focus: RowId): RowId {
  const open = rows.filter((r) => r.use !== 'locked');
  return (open.find((r) => r.id === focus) ?? open[0])?.id ?? focus;
}

/** One row up or down, over the locked ones, round the ends. */
export function moveFocus(rows: readonly MenuRow[], focus: RowId, step: Step): RowId {
  const open = rows.filter((r) => r.use !== 'locked').map((r) => r.id);
  return open.includes(focus) ? cycle(open, focus, step) : focusedRow(rows, focus);
}

/** What one step on a row asks for, or null when the row has nothing to step through. */
export function changeRow(state: LobbyState, id: RowId, step: Step): LobbyAction | null {
  const room = state.roomView;
  if (!room) return null;
  switch (id) {
    case 'hero':
      return { type: 'PICK_CHARACTER', char: cycle(heroesOpenTo(state), state.userCharacter, step) };
    case 'mode':
      return { type: 'SET_MODE', mode: cycle(MODES, room.mode, step) };
    case 'map':
      return { type: 'SET_MAP', mapKind: cycle(MAP_KINDS, room.mapKind, step) };
    case 'win': {
      const at = WINS.find((w) => winText(w) === winText(room.win)) ?? WINS[0]!;
      return { type: 'SET_WIN_CONDITION', win: cycle(WINS, at, step) };
    }
    case 'invite':
    case 'ready':
    case 'host':
    case 'join':
      return null;
  }
}

/** The heroes no teammate holds. The server refuses the rest, so they are not offered. */
function heroesOpenTo(state: LobbyState) {
  const slots = state.roomView?.slots ?? [];
  const team = slots.find((s) => s.id === state.userSlot)?.team;
  const taken = new Set(
    slots.filter((s) => s.id !== state.userSlot && s.team === team).map((s) => s.character),
  );
  return CHARACTERS.filter((c) => !taken.has(c));
}

/** The one thing the room is waiting for, said to this player. */
export function statusLine(state: LobbyState): string {
  const room = state.roomView;
  if (!room) return '';
  if (room.mode === 'deathmatch' && room.slots.length < 2) {
    return 'WAITING FOR A SECOND PLAYER: SEND THE LINK OR THE CODE';
  }
  if (state.userReadiness === 'not_ready') return 'PICK YOUR HERO, THEN READY UP';
  const late = room.slots.filter((s) => s.id !== state.userSlot && !s.ready).map(seatName);
  return late.length > 0 ? `WAITING FOR ${late.join(' AND ')}` : 'STARTING';
}

/** A player's name, numbered by seat when they never chose one. */
export function seatName(slot: PlayerSlot): string {
  return slot.name === DEFAULT_NAME ? `${DEFAULT_NAME} ${slot.id + 1}` : slot.name;
}

/** How a finished match went for the player in this seat, their own score first. */
export function describeResult(result: MatchResult, you: PlayerId): { text: string; tone: Tone } {
  if (result.outcome !== 'DEATHMATCH') return { text: `REACHED WAVE ${result.wave}`, tone: 'waiting' };
  const team = teamFor(you, 'deathmatch');
  const { scoreA, scoreB } = result;
  const line = team === Team.A ? `${scoreA} - ${scoreB}` : `${scoreB} - ${scoreA}`;
  if (result.winner === null) return { text: `DRAW  ${line}`, tone: 'waiting' };
  return result.winner === team
    ? { text: `YOU WON  ${line}`, tone: 'good' }
    : { text: `YOU LOST  ${line}`, tone: 'wrong' };
}

/** The neighbour of `current` in `list`, round the ends. From nowhere, the first. */
function cycle<T>(list: readonly T[], current: T, step: Step): T {
  const at = list.indexOf(current);
  return at < 0 ? list[0]! : list[(at + step + list.length) % list.length]!;
}
