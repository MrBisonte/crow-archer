import { describe, expect, it } from 'vitest';

import { Team } from '../sim/team';
import { DEFAULT_WIN_CONDITION } from '../net/protocol';
import {
  initialLobbyState,
  transitionLobby,
  type LobbyState,
} from './lobby-state';

describe('Lobby state machine', () => {
  describe('main menu', () => {
    it('starts at multiplayer screen', () => {
      const state = initialLobbyState();
      expect(state.screen).toBe('multiplayer');
      expect(state.roomCode).toBeNull();
      expect(state.error).toBeNull();
    });

    it('waits on the server after click host rather than claiming a room', () => {
      const state = initialLobbyState();
      const { state: next, send } = transitionLobby(state, { type: 'CLICK_HOST' });
      expect(next.screen).toBe('joining');
      expect(next.roomCode).toBeNull();     // the server names the room, not us
      expect(send).toEqual([{ type: 'CREATE_ROOM' }]);
    });

    it('reaches the lobby only when the server sends a seat', () => {
      let { state } = transitionLobby(initialLobbyState(), { type: 'CLICK_HOST' });
      ({ state } = transitionLobby(state, {
        type: 'RECV_ROOM_STATE',
        view: {
          code: 'QRTZ',
          mode: 'coop',
          mapKind: 'forest',
          host: 0,
          you: 0,
          win: DEFAULT_WIN_CONDITION,
          slots: [{ id: 0, name: 'alex', character: 'archer', ready: false, team: Team.A }],
        },
      }));
      expect(state.screen).toBe('lobby');
      expect(state.roomCode).toBe('QRTZ');
    });

    it('returns to the code boxes when a join fails, whatever the reason', () => {
      for (const code of ['ROOM_NOT_FOUND', 'ROOM_FULL', 'ROOM_IN_MATCH', 'ALREADY_IN_ROOM']) {
        let { state } = transitionLobby(initialLobbyState(), {
          type: 'ENTER_CODE',
          code: 'QRTZ',
        });
        expect(state.screen).toBe('joining');
        ({ state } = transitionLobby(state, { type: 'RECV_ERROR', code, message: `nope: ${code}` }));
        expect(state.screen).toBe('host_join');
        expect(state.error).toBe(`nope: ${code}`);
      }
    });

    it('transitions to host_join on click join', () => {
      const state = initialLobbyState();
      const { state: next, send } = transitionLobby(state, { type: 'CLICK_JOIN' });
      expect(next.screen).toBe('host_join');
      expect(send).toEqual([]);
    });
  });

  describe('host/join screen', () => {
    it('sends JOIN_ROOM with uppercase code', () => {
      const state = { ...initialLobbyState(), screen: 'host_join' as const };
      const { state: next, send } = transitionLobby(state, {
        type: 'ENTER_CODE',
        code: 'qrtz',
      });
      expect(send).toEqual([{ type: 'JOIN_ROOM', code: 'QRTZ' }]);
      expect(next.roomCode).toBe('QRTZ');
    });
  });

  describe('lobby screen', () => {
    const roomView = {
      code: 'AAAA' as const,
      mode: 'coop' as const,
      mapKind: 'forest' as const,
      host: 0,
      you: 0,
      win: DEFAULT_WIN_CONDITION,
      slots: [
        {
          id: 0,
          name: 'alex',
          character: 'archer' as const,
          ready: false,
          team: Team.A,
        },
      ],
    };

    it('transitions to lobby on RECV_ROOM_STATE', () => {
      const state = { ...initialLobbyState(), screen: 'joining' as const };
      const { state: next } = transitionLobby(state, {
        type: 'RECV_ROOM_STATE',
        view: roomView,
      });
      expect(next.screen).toBe('lobby');
      expect(next.roomCode).toBe('AAAA');
      expect(next.userSlot).toBe(0);
      expect(next.roomView).toEqual(roomView);
    });

    it('reflects server character picks', () => {
      const state = { ...initialLobbyState(), screen: 'joining' as const };
      const view = {
        ...roomView,
        slots: [{ ...roomView.slots[0]!, character: 'wizard' as const }],
      };
      const { state: next } = transitionLobby(state, {
        type: 'RECV_ROOM_STATE',
        view,
      });
      expect(next.userCharacter).toBe('wizard');
    });

    it('reflects server readiness', () => {
      const state = { ...initialLobbyState(), screen: 'joining' as const };
      const view = { ...roomView, slots: [{ ...roomView.slots[0]!, ready: true }] };
      const { state: next } = transitionLobby(state, {
        type: 'RECV_ROOM_STATE',
        view,
      });
      expect(next.userReadiness).toBe('ready');
    });

    it('reads its own seat by id once an earlier seat has emptied', () => {
      const mine = { ...roomView.slots[0]!, id: 2, character: 'knight' as const, ready: true };
      const view = { ...roomView, you: 2, slots: [roomView.slots[0]!, mine, { ...mine, id: 3, character: 'ranger' as const, ready: false }] };
      const { state: next } = transitionLobby({ ...initialLobbyState(), screen: 'joining' }, { type: 'RECV_ROOM_STATE', view });
      expect(next.userCharacter).toBe('knight');
      expect(next.userReadiness).toBe('ready');
    });

    it('sends SET_CHARACTER and updates locally', () => {
      const state = { ...initialLobbyState(), screen: 'lobby' as const, roomView };
      const { state: next, send } = transitionLobby(state, {
        type: 'PICK_CHARACTER',
        char: 'knight',
      });
      expect(next.userCharacter).toBe('knight');
      expect(send).toEqual([{ type: 'SET_CHARACTER', character: 'knight' }]);
    });

    it('goes back to the seat\'s own hero when the server refuses a pick', () => {
      const state = { ...initialLobbyState(), screen: 'lobby' as const, roomView, userSlot: 0 };
      const picked = transitionLobby(state, { type: 'PICK_CHARACTER', char: 'knight' }).state;
      const { state: next } = transitionLobby(picked, {
        type: 'RECV_ERROR',
        code: 'CHARACTER_TAKEN',
        message: 'Your team already has that hero.',
      });
      expect(next.userCharacter).toBe('archer');
      expect(next.error).toBe('Your team already has that hero.');
    });

    it('toggles readiness: not_ready -> pending_ready -> not_ready', () => {
      const state = {
        ...initialLobbyState(),
        screen: 'lobby' as const,
        roomView,
        userReadiness: 'not_ready' as const,
      };
      const { state: state1, send: send1 } = transitionLobby(state, { type: 'TOGGLE_READY' });
      expect(send1).toEqual([{ type: 'SET_READY', ready: true }]);
      expect(state1.userReadiness).toBe('pending_ready');

      const { state: state2, send: send2 } = transitionLobby(state1, { type: 'TOGGLE_READY' });
      expect(send2).toEqual([{ type: 'SET_READY', ready: false }]);
      expect(state2.userReadiness).toBe('not_ready');
    });

    it('only host can change mode', () => {
      // Host (slot 0)
      const hostState = {
        ...initialLobbyState(),
        screen: 'lobby' as const,
        roomView,
        userSlot: 0,
      };
      const { send: hostSend } = transitionLobby(hostState, {
        type: 'SET_MODE',
        mode: 'deathmatch',
      });
      expect(hostSend).toEqual([{ type: 'SET_MODE', mode: 'deathmatch' }]);

      // Non-host (slot 1)
      const guestState = { ...hostState, userSlot: 1 };
      const { send: guestSend } = transitionLobby(guestState, {
        type: 'SET_MODE',
        mode: 'deathmatch',
      });
      expect(guestSend).toEqual([]);
    });

    it('puts the seats on their new teams with the mode, before the server answers', () => {
      const slots = [roomView.slots[0]!, { ...roomView.slots[0]!, id: 1 }];
      const host = { ...initialLobbyState(), screen: 'lobby' as const, roomView: { ...roomView, slots }, userSlot: 0 };
      const { state: next } = transitionLobby(host, { type: 'SET_MODE', mode: 'deathmatch' });
      expect(next.roomView?.mode).toBe('deathmatch');
      expect(next.roomView?.slots.map((s) => s.team)).toEqual([Team.A, Team.B]);
    });

    it('only host can change the map', () => {
      const hostState = {
        ...initialLobbyState(),
        screen: 'lobby' as const,
        roomView,
        userSlot: 0,
      };
      const { send: hostSend } = transitionLobby(hostState, {
        type: 'SET_MAP',
        mapKind: 'castle',
      });
      expect(hostSend).toEqual([{ type: 'SET_MAP', mapKind: 'castle' }]);

      const guestState = { ...hostState, userSlot: 1 };
      const { send: guestSend } = transitionLobby(guestState, {
        type: 'SET_MAP',
        mapKind: 'castle',
      });
      expect(guestSend).toEqual([]);
    });

    it('only host can change what the match plays to', () => {
      const win = { kind: 'time', minutes: 5 } as const;
      const host = { ...initialLobbyState(), screen: 'lobby' as const, roomView, userSlot: 0 };
      expect(transitionLobby(host, { type: 'SET_WIN_CONDITION', win }).send)
        .toEqual([{ type: 'SET_WIN_CONDITION', win }]);
      expect(transitionLobby({ ...host, userSlot: 1 }, { type: 'SET_WIN_CONDITION', win }).send).toEqual([]);
    });

    it('returns to main menu with error when a room could not be created', () => {
      const state = initialLobbyState();
      const { state: next } = transitionLobby(state, {
        type: 'RECV_ERROR',
        code: 'SERVER_FULL',
        message: 'The server has no room to spare.',
      });
      expect(next.screen).toBe('multiplayer');
      expect(next.error).toBe('The server has no room to spare.');
    });

    it('returns to main menu and clears state on leave', () => {
      const state = {
        ...initialLobbyState(),
        screen: 'lobby' as const,
        roomCode: 'AAAA' as const,
        roomView,
      };
      const { state: next, send } = transitionLobby(state, { type: 'LEAVE_ROOM' });
      expect(next.screen).toBe('multiplayer');
      expect(next.roomCode).toBeNull();
      expect(send).toEqual([{ type: 'LEAVE_ROOM' }]);
    });
  });
});
