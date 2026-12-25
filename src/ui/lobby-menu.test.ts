import { describe, expect, it } from 'vitest';

import type { PlayerSlot, RoomView } from '../net/protocol';
import { Team } from '../sim/team';
import { changeRow, describeResult, lobbyRows, moveFocus, seatName, statusLine } from './lobby-menu';
import { placeRows } from './lobby-screen';
import { initialLobbyState, type LobbyState } from './lobby-state';

const seat = (id: number, over: Partial<PlayerSlot> = {}): PlayerSlot => ({
  id, name: 'PLAYER', character: 'archer', ready: false, team: id % 2 === 0 ? Team.A : Team.B, ...over,
});

/** A lobby seen from seat `me`, in a room seat 0 hosts. */
function lobby(me: number, slots: PlayerSlot[], room: Partial<RoomView> = {}): LobbyState {
  const mine = slots.find((s) => s.id === me)!;
  return {
    ...initialLobbyState(),
    screen: 'lobby',
    roomCode: 'QRTZ',
    userSlot: me,
    userCharacter: mine.character,
    userReadiness: mine.ready ? 'ready' : 'not_ready',
    roomView: {
      code: 'QRTZ', mode: 'deathmatch', mapKind: 'forest', host: 0,
      win: { kind: 'frags', target: 10 }, slots, ...room,
    },
  };
}

const use = (state: LobbyState) => Object.fromEntries(lobbyRows(state).map((r) => [r.id, r.use]));

describe('lobbyRows', () => {
  it('lets the host change the match and a guest only see it', () => {
    const slots = [seat(0), seat(1)];
    expect(use(lobby(0, slots))).toEqual({
      invite: 'press', hero: 'change', mode: 'change', map: 'change', win: 'change', ready: 'main',
    });
    expect(use(lobby(1, slots))).toEqual({
      invite: 'press', hero: 'change', mode: 'locked', map: 'locked', win: 'locked', ready: 'main',
    });
  });

  it('says how the picked hero is played, to a guest as to the host', () => {
    const slots = [seat(0), seat(1, { character: 'wizard' })];
    const note = (me: number) => lobbyRows(lobby(me, slots)).find((r) => r.id === 'hero')!.note;
    expect(note(0)).toBe('CLICK  ARROW     RIGHT CLICK  DYNAMITE     HOLD SHIFT  POWER SHOT');
    expect(note(1)).toBe('CLICK  BOLT     RIGHT CLICK  STORM     SHIFT  BLINK');
  });

  it('gives every row its own ground, clear of the seats above', () => {
    const rects = placeRows(lobbyRows(lobby(0, [seat(0)])), 1760).map((p) => p.rect).slice(1);
    expect(rects[0]!.y).toBeGreaterThan(580);
    for (let i = 1; i < rects.length; i++) expect(rects[i]!.y).toBeGreaterThan(rects[i - 1]!.y + rects[i - 1]!.h);
  });

  it('stops pushing ready once the player is', () => {
    expect(use(lobby(0, [seat(0, { ready: true })])).ready).toBe('press');
  });
});

describe('moveFocus', () => {
  it('steps over what a guest cannot change, and wraps', () => {
    const rows = lobbyRows(lobby(1, [seat(0), seat(1)]));
    expect(moveFocus(rows, 'hero', 1)).toBe('ready');
    expect(moveFocus(rows, 'ready', -1)).toBe('hero');
    expect(moveFocus(rows, 'ready', 1)).toBe('invite');
  });

  it('starts again from the top when the focused row locked under the player', () => {
    const rows = lobbyRows(lobby(1, [seat(0), seat(1)]));
    expect(moveFocus(rows, 'map', 1)).toBe('invite');
  });
});

describe('changeRow', () => {
  it('goes both ways through the heroes and wraps', () => {
    const state = lobby(0, [seat(0)]);
    expect(changeRow(state, 'hero', 1)).toEqual({ type: 'PICK_CHARACTER', char: 'wizard' });
    expect(changeRow(state, 'hero', -1)).toEqual({ type: 'PICK_CHARACTER', char: 'sapper' });
  });

  it('skips a hero a teammate holds, and not one an opponent holds', () => {
    // Seats 0 and 2 are one team, seat 1 is the other.
    const slots = [seat(0), seat(1, { character: 'knight' }), seat(2, { character: 'wizard' })];
    expect(changeRow(lobby(0, slots), 'hero', 1)).toEqual({ type: 'PICK_CHARACTER', char: 'knight' });
  });

  it('runs one list through the frag targets and then the time limits', () => {
    const at = (win: RoomView['win']) => lobby(0, [seat(0)], { win });
    expect(changeRow(at({ kind: 'frags', target: 30 }), 'win', 1))
      .toEqual({ type: 'SET_WIN_CONDITION', win: { kind: 'time', minutes: 5 } });
    expect(changeRow(at({ kind: 'frags', target: 10 }), 'win', -1))
      .toEqual({ type: 'SET_WIN_CONDITION', win: { kind: 'time', minutes: 10 } });
  });

  it('changes the mode and the map', () => {
    const state = lobby(0, [seat(0)]);
    expect(changeRow(state, 'mode', 1)).toEqual({ type: 'SET_MODE', mode: 'coop' });
    expect(changeRow(state, 'map', 1)).toEqual({ type: 'SET_MAP', mapKind: 'castle' });
  });

  it('has nothing to change on a row that is pressed', () => {
    expect(changeRow(lobby(0, [seat(0)]), 'ready', 1)).toBeNull();
  });
});

describe('statusLine', () => {
  it('asks for a second player before anything else, ready or not', () => {
    expect(statusLine(lobby(0, [seat(0)]))).toContain('SECOND PLAYER');
    expect(statusLine(lobby(0, [seat(0, { ready: true })]))).toContain('SECOND PLAYER');
  });

  it('does not ask co-op for a second player, which starts alone', () => {
    expect(statusLine(lobby(0, [seat(0)], { mode: 'coop' }))).toBe('PICK YOUR HERO, THEN READY UP');
  });

  it('names who the room is waiting for once this player is ready', () => {
    const slots = [seat(0, { ready: true }), seat(1), seat(2, { name: 'SAM' }), seat(3, { ready: true })];
    expect(statusLine(lobby(0, slots))).toBe('WAITING FOR PLAYER 2 AND SAM');
  });
});

describe('describeResult', () => {
  const won = { outcome: 'DEATHMATCH', winner: Team.A, scoreA: 10, scoreB: 4 } as const;

  it('says it from the side of the player reading it, own score first', () => {
    expect(describeResult(won, 0)).toEqual({ text: 'YOU WON  10 - 4', tone: 'good' });
    expect(describeResult(won, 2)).toEqual({ text: 'YOU WON  10 - 4', tone: 'good' });
    expect(describeResult(won, 1)).toEqual({ text: 'YOU LOST  4 - 10', tone: 'wrong' });
  });

  it('calls a draw a draw for both sides', () => {
    const draw = { outcome: 'DEATHMATCH', winner: null, scoreA: 3, scoreB: 3 } as const;
    expect(describeResult(draw, 1)).toEqual({ text: 'DRAW  3 - 3', tone: 'waiting' });
  });
});

describe('seatName', () => {
  it('numbers the players who never chose a name, so two can be told apart', () => {
    expect([seat(0), seat(1), seat(2, { name: 'SAM' })].map(seatName)).toEqual(['PLAYER 1', 'PLAYER 2', 'SAM']);
  });
});
