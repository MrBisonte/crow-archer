/**
 * Pure state machine for the lobby. Input: current state + an action. Output:
 * new state + messages to send to the server. No I/O, no clock, no randomness.
 */

import {
  teamFor,
  type CharacterKind,
  type GameMode,
  type MapKind,
  type PlayerId,
  type RoomCode,
  type RoomView,
  type WinCondition,
} from '../net/protocol';
import { winText } from './lobby-menu';

/**
 * Which screen the lobby is showing.
 *
 * 'joining' covers the round trip for both create and join. It exists so the
 * client never claims to be in a room before the server has put it in one:
 * you hold a seat when ROOM_STATE says you do, not when you pressed a key.
 */
export type LobbyScreen = 'multiplayer' | 'host_join' | 'joining' | 'lobby';

/** The user's readiness on this device. Not sent until the screen confirms it. */
export type UserReadiness = 'not_ready' | 'pending_ready' | 'ready';

/**
 * What this player picked and the server has not yet answered with. Shown at
 * once and stepped from, so a quick second tap counts from the first one.
 */
export interface LobbyPicks {
  readonly character: CharacterKind | null;
  readonly mode: GameMode | null;
  readonly mapKind: MapKind | null;
  readonly win: WinCondition | null;
}

const NO_PICKS: LobbyPicks = { character: null, mode: null, mapKind: null, win: null };

/** Client-side lobby state. All transitions are pure; server state rides along. */
export interface LobbyState {
  screen: LobbyScreen;
  roomCode: RoomCode | null;
  userSlot: number | null;          // which slot (0-3) this client occupies
  userCharacter: CharacterKind;     // current pick (archer|wizard|knight)
  userReadiness: UserReadiness;
  roomView: RoomView | null;        // server state under this player's picks (null until join/create succeeds)
  picks: LobbyPicks;
  leftCode: RoomCode | null;        // the last room left, whose messages may still be on their way
  error: string | null;             // user-facing error message
}

/** Actions the user can take. */
export type LobbyAction =
  | { type: 'CLICK_HOST' }
  | { type: 'CLICK_JOIN' }
  | { type: 'ENTER_CODE'; code: RoomCode }
  | { type: 'PICK_CHARACTER'; char: CharacterKind }
  | { type: 'TOGGLE_READY' }
  | { type: 'SET_MODE'; mode: GameMode }
  | { type: 'SET_MAP'; mapKind: MapKind }
  | { type: 'SET_WIN_CONDITION'; win: WinCondition }
  | { type: 'LEAVE_ROOM' }
  // Carries `you` because that is how the client learns which seat is its own.
  // The stored roomView drops it again: userSlot is the one home for that fact.
  | { type: 'RECV_ROOM_STATE'; view: RoomView & { you: PlayerId } }
  | { type: 'RECV_ERROR'; code: string; message: string };

/** What to send to the server. */
export type LobbyOutbound =
  | { type: 'CREATE_ROOM' }
  | { type: 'JOIN_ROOM'; code: RoomCode }
  | { type: 'SET_CHARACTER'; character: CharacterKind }
  | { type: 'SET_READY'; ready: boolean }
  | { type: 'SET_MODE'; mode: GameMode }
  | { type: 'SET_MAP'; mapKind: MapKind }
  | { type: 'SET_WIN_CONDITION'; win: WinCondition }
  | { type: 'LEAVE_ROOM' };

/** Initial state: at the main menu. */
export function initialLobbyState(): LobbyState {
  return {
    screen: 'multiplayer',
    roomCode: null,
    userSlot: null,
    userCharacter: 'archer',
    userReadiness: 'not_ready',
    roomView: null,
    picks: NO_PICKS,
    leftCode: null,
    error: null,
  };
}

/** The room as this player should see it: the server's, with their own open picks over it. */
function withPicks(view: RoomView, picks: LobbyPicks): RoomView {
  const mode = picks.mode ?? view.mode;
  return {
    ...view,
    mode,
    mapKind: picks.mapKind ?? view.mapKind,
    win: picks.win ?? view.win,
    slots: view.slots.map((s) => ({ ...s, team: teamFor(s.id, mode) })),
  };
}

/** The picks a room state does not answer. An echo of an earlier tap leaves the later one open. */
function openPicks(picks: LobbyPicks, view: RoomView, character: CharacterKind | undefined): LobbyPicks {
  return {
    character: picks.character === character ? null : picks.character,
    mode: picks.mode === view.mode ? null : picks.mode,
    mapKind: picks.mapKind === view.mapKind ? null : picks.mapKind,
    win: picks.win && winText(picks.win) === winText(view.win) ? null : picks.win,
  };
}

/** Adds one pick to the lobby, on screen and in the list of open ones. */
function pick(state: LobbyState, room: RoomView, made: Partial<LobbyPicks>): LobbyState {
  const picks = { ...state.picks, ...made };
  return { ...state, picks, roomView: withPicks(room, picks) };
}

/**
 * Whether this client is in the room, or asked for it. A room it has left can
 * still have an update on its way, and that must not walk the player back in.
 */
function expectsRoom(state: LobbyState, code: RoomCode): boolean {
  switch (state.screen) {
    case 'lobby': return state.roomCode === code;
    // A new room has no code until the server names it.
    case 'joining': return state.roomCode === null ? code !== state.leftCode : code === state.roomCode;
    case 'multiplayer':
    case 'host_join': return false;
  }
}

/**
 * Pure state transition. Returns the new state and any messages that should be
 * sent to the server.
 */
export function transitionLobby(
  state: LobbyState,
  action: LobbyAction,
): { state: LobbyState; send: LobbyOutbound[] } {
  const send: LobbyOutbound[] = [];

  switch (action.type) {
    case 'CLICK_HOST':
      // No room code is invented here. The server picks it, and RECV_ROOM_STATE
      // is what moves this client onto the lobby screen.
      return {
        state: { ...state, screen: 'joining', roomCode: null, error: null },
        send: [{ type: 'CREATE_ROOM' }],
      };

    case 'CLICK_JOIN':
      return { state: { ...state, screen: 'host_join', error: null }, send: [] };

    case 'ENTER_CODE': {
      const code = action.code.toUpperCase();
      return {
        state: { ...state, screen: 'joining', roomCode: code, error: null },
        send: [{ type: 'JOIN_ROOM', code }],
      };
    }

    case 'PICK_CHARACTER': {
      if (state.screen !== 'lobby' || !state.roomView) return { state, send: [] };
      return {
        state: { ...pick(state, state.roomView, { character: action.char }), userCharacter: action.char },
        send: [{ type: 'SET_CHARACTER', character: action.char }],
      };
    }

    case 'TOGGLE_READY': {
      if (state.screen !== 'lobby' || !state.roomView) return { state, send: [] };
      // Toggle between ready and not_ready. Cycle through pending_ready in between.
      const nextReady =
        state.userReadiness === 'not_ready' ? 'pending_ready' : 'not_ready';
      const shouldReady = nextReady === 'pending_ready';
      return {
        state: { ...state, userReadiness: nextReady },
        send: [{ type: 'SET_READY', ready: shouldReady }],
      };
    }

    case 'SET_MODE': {
      if (state.screen !== 'lobby' || !state.roomView) return { state, send: [] };
      // Only host can change mode; others ignore
      if (state.userSlot !== state.roomView.host) return { state, send: [] };
      return {
        state: pick(state, state.roomView, { mode: action.mode }),
        send: [{ type: 'SET_MODE', mode: action.mode }],
      };
    }

    case 'SET_MAP': {
      if (state.screen !== 'lobby' || !state.roomView) return { state, send: [] };
      // Only host can change the map; others ignore
      if (state.userSlot !== state.roomView.host) return { state, send: [] };
      return {
        state: pick(state, state.roomView, { mapKind: action.mapKind }),
        send: [{ type: 'SET_MAP', mapKind: action.mapKind }],
      };
    }

    case 'SET_WIN_CONDITION': {
      if (state.screen !== 'lobby' || !state.roomView) return { state, send: [] };
      // Host only, like the mode.
      if (state.userSlot !== state.roomView.host) return { state, send: [] };
      return {
        state: pick(state, state.roomView, { win: action.win }),
        send: [{ type: 'SET_WIN_CONDITION', win: action.win }],
      };
    }

    case 'LEAVE_ROOM':
      return {
        state: { ...initialLobbyState(), leftCode: state.roomCode },
        send: state.screen === 'lobby' ? [{ type: 'LEAVE_ROOM' }] : [],
      };

    case 'RECV_ROOM_STATE': {
      const view = action.view;
      if (!expectsRoom(state, view.code)) return { state, send: [] };
      // `you` from the server tells us which slot we are
      const userSlot = view.you;
      // By id: the server leaves empty seats out, so a seat's place in the list
      // moves when an earlier one empties.
      const mySlot = view.slots.find((s) => s.id === userSlot);
      const picks = openPicks(state.picks, view, mySlot?.character);
      return {
        state: {
          ...state,
          screen: 'lobby',
          roomCode: view.code,
          userSlot,
          userCharacter: picks.character ?? mySlot?.character ?? state.userCharacter,
          userReadiness: mySlot?.ready ? 'ready' : 'not_ready',
          roomView: withPicks(view, picks),
          picks,
          error: null,
        },
        send: [],
      };
    }

    case 'RECV_ERROR': {
      const errorText = action.message || action.code;
      // A failed create or join has nowhere to stand, so any error during the
      // round trip returns to the screen that asked: the code boxes for a join,
      // the first screen for a new room. One rule rather than a list of codes:
      // ROOM_FULL, ROOM_IN_MATCH and ALREADY_IN_ROOM would all strand the
      // player on a screen for a seat they never got.
      if (state.screen === 'joining') {
        const screen = state.roomCode ? 'host_join' : 'multiplayer';
        return { state: { ...initialLobbyState(), screen, error: errorText }, send: [] };
      }
      // A pick is shown before the server answers it. A refusal sends no room
      // state, so the seat's own entry in the last one is what the server holds.
      const mySlot = state.roomView?.slots.find((s) => s.id === state.userSlot);
      const userCharacter = mySlot?.character ?? state.userCharacter;
      return { state: { ...state, userCharacter, picks: NO_PICKS, error: errorText }, send: [] };
    }
  }
}
