/**
 * The lobby as a player meets it: keys and clicks in, messages to the server
 * and words on the screen out. A room arrives as a ROOM_STATE off the
 * transport, which is the only way one ever does.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { Team } from '../sim/team';
import {
  DEFAULT_WIN_CONDITION,
  type ClientMessage,
  type PlayerSlot,
  type RoomView,
  type ServerMessage,
} from '../net/protocol';
import type { Transport, TransportState } from '../net/transport';
import { LobbyController } from './lobby-controller';
import { VALUE_X } from './lobby-screen';

/** A connected transport with a hand-fed inbox. No socket, no clock. */
class FakeTransport implements Transport {
  state: TransportState = 'connected';
  readonly sent: ClientMessage[] = [];
  readonly #inbox: ServerMessage[] = [];

  connect(): Promise<void> {
    return Promise.resolve();
  }

  send(msg: ClientMessage): void {
    this.sent.push(msg);
  }

  recv(): ServerMessage | undefined {
    return this.#inbox.shift();
  }

  close(): void {
    this.state = 'idle';
  }

  /** Queues a message as though the server had sent it. */
  deliver(msg: ServerMessage): void {
    this.#inbox.push(msg);
  }
}

type Drawn = { readonly text: string; readonly x: number; readonly y: number; readonly size: number };

/** A context that draws nothing and keeps every string, with where it went. */
function recorder(): { ctx: CanvasRenderingContext2D; drawn: Drawn[] } {
  const drawn: Drawn[] = [];
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (obj, prop) => obj[prop] ?? ((...args: unknown[]): unknown => {
      if (prop === 'fillText') {
        const size = Number(/(\d+(?:\.\d+)?)px/.exec(String(obj['font']))?.[1]);
        drawn.push({ text: args[0] as string, x: args[1] as number, y: args[2] as number, size });
      }
      return { addColorStop: (): void => {}, width: 0, data: new Uint8ClampedArray(4) };
    }),
    set: (obj, prop, value): boolean => { obj[prop] = value; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn };
}

beforeAll(() => {
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: (): unknown => ({ width: 0, height: 0, getContext: () => recorder().ctx }) },
  });
});
afterAll(() => { Reflect.deleteProperty(globalThis, 'document'); });

const seat = (id: number, over: Partial<PlayerSlot> = {}): PlayerSlot => ({
  id, name: 'PLAYER', character: 'archer', ready: false, team: id % 2 === 0 ? Team.A : Team.B, ...over,
});

const roomState = (
  slots: PlayerSlot[],
  over: Partial<RoomView & { you: number }> = {},
): Extract<ServerMessage, { type: 'ROOM_STATE' }> => ({
  type: 'ROOM_STATE', you: 0, code: 'AAAA', mode: 'deathmatch', mapKind: 'forest', host: 0,
  win: DEFAULT_WIN_CONDITION, slots, ...over,
});

/** A lobby screen on a fake server, with the copy ending in `notice`. */
function open(notice = '') {
  const transport = new FakeTransport();
  const { ctx, drawn } = recorder();
  const asked: string[] = [];
  const clock = { ms: 0 };
  const controller = new LobbyController({
    transport,
    canvas: { width: 1760, height: 1088, getContext: () => ctx } as unknown as HTMLCanvasElement,
    copyInvite: async (code) => { asked.push(code); return notice; },
    now: () => clock.ms,
  });
  /** One frame, and every string it drew. */
  const frame = (): Drawn[] => {
    drawn.length = 0;
    controller.frame();
    return [...drawn];
  };
  const says = (text: string): boolean => frame().some((d) => d.text.includes(text));
  const press = (...keys: string[]): void => { for (const key of keys) controller.handleKey(key); };
  /** Takes a seat, and forgets what was sent to get there. */
  const enter = (state: ServerMessage): void => {
    if (controller.state.screen === 'multiplayer') press('h');
    transport.deliver(state);
    controller.frame();
    transport.sent.length = 0;
  };
  /** Clicks the middle of the first string drawn that holds `text`, moved by `dx`. */
  const click = (text: string, dx = 0): void => {
    const at = frame().find((d) => d.text.includes(text));
    if (!at) throw new Error(`nothing drawn says ${text}`);
    controller.pointerDown();
    controller.click(at.x + dx, at.y);
  };
  return { transport, controller, clock, asked, frame, says, press, enter, click };
}

describe('the first screen', () => {
  it('hosts with Enter alone, since that row is the one already chosen', () => {
    const { transport, press } = open();
    press('Enter');
    expect(transport.sent).toEqual([{ type: 'CREATE_ROOM' }]);
  });

  it('reaches the code boxes with an arrow, a letter or a click', () => {
    const byArrow = open(); byArrow.press('ArrowDown', 'Enter');
    const byLetter = open(); byLetter.press('j');
    const byClick = open(); byClick.click('JOIN');
    for (const { controller } of [byArrow, byLetter, byClick]) {
      expect(controller.state.screen).toBe('host_join');
    }
  });

  it('gives Escape back to the game, which is what leaves the screen', () => {
    expect(open().controller.handleKey('Escape')).toBe(false);
  });
});

describe('typing a code', () => {
  it('joins on the fourth letter, with no Enter', () => {
    const { transport, press } = open();
    press('j', 'q', 'r', 'x', 'Backspace', 't');
    expect(transport.sent).toEqual([]);
    press('z');
    expect(transport.sent).toEqual([{ type: 'JOIN_ROOM', code: 'QRTZ' }]);
  });

  it('says why a code failed, on the boxes it is typed into', () => {
    const { transport, controller, press, says } = open();
    press('j', 'q', 'r', 't', 'z');
    transport.deliver({ type: 'ERROR', code: 'ROOM_NOT_FOUND', message: 'No room has that code.' });
    expect(says('NO ROOM HAS THAT CODE')).toBe(true);
    expect(controller.state.screen).toBe('host_join');
  });

  it('goes back one screen on Escape', () => {
    const { controller, press } = open();
    press('j');
    expect(controller.handleKey('Escape')).toBe(true);
    expect(controller.state.screen).toBe('multiplayer');
  });
});

describe('the lobby', () => {
  it('opens on the hero row, however the player got there', () => {
    const { transport, press, enter } = open();
    press('ArrowDown', 'Enter', 'a', 'a', 'a', 'a');
    enter(roomState([seat(0), seat(1)], { you: 1 }));
    press('ArrowRight');
    expect(transport.sent).toEqual([{ type: 'SET_CHARACTER', character: 'wizard' }]);
  });

  it('changes the hero with the arrows alone', () => {
    const { transport, press, enter } = open();
    enter(roomState([seat(0)]));
    press('ArrowRight');
    expect(transport.sent).toEqual([{ type: 'SET_CHARACTER', character: 'wizard' }]);
  });

  it('gets a host from the hero down to ready, through every setting', () => {
    const { transport, press, enter } = open();
    enter(roomState([seat(0), seat(1)]));
    press('ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'Enter');
    expect(transport.sent).toEqual([
      { type: 'SET_MODE', mode: 'coop' },
      { type: 'SET_MAP', mapKind: 'castle' },
      { type: 'SET_WIN_CONDITION', win: { kind: 'frags', target: 15 } },
      { type: 'SET_READY', ready: true },
    ]);
  });

  it('counts every quick tap, before and between the answers', () => {
    const { transport, press, enter, frame, says } = open();
    enter(roomState([seat(0)]));
    press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowRight');
    expect(says('FIRST TO 20 FRAGS')).toBe(true);
    transport.deliver(roomState([seat(0)], { win: { kind: 'frags', target: 15 } }));
    frame();
    press('ArrowRight', 'ArrowRight');
    expect(transport.sent.at(-1)).toEqual({ type: 'SET_WIN_CONDITION', win: { kind: 'frags', target: 30 } });
  });

  it('counts every quick tap on the hero too', () => {
    const { transport, press, enter, frame } = open();
    enter(roomState([seat(0)]));
    press('ArrowRight', 'ArrowRight');
    transport.deliver(roomState([seat(0, { character: 'wizard' })]));
    frame();
    press('ArrowRight');
    expect(transport.sent.at(-1)).toEqual({ type: 'SET_CHARACTER', character: 'ranger' });
  });

  it('follows the server again once it has answered', () => {
    const { transport, press, enter, says } = open();
    enter(roomState([seat(0)]));
    press('ArrowDown', 'ArrowDown', 'ArrowRight');
    transport.deliver(roomState([seat(0)], { mapKind: 'castle' }));
    expect(says('CASTLE')).toBe(true);
    transport.deliver(roomState([seat(0)], { mapKind: 'maze' }));
    expect(says('MAZE')).toBe(true);
  });

  it('steps on with a click anywhere on a row, and back only on its left arrow', () => {
    const { transport, controller, frame, enter, click } = open();
    enter(roomState([seat(0)]));
    click('MAP');
    click('CASTLE', -40);
    const label = frame().find((d) => d.text === 'MAP')!;
    controller.pointerDown();
    controller.click(label.x + VALUE_X, label.y);
    expect(transport.sent.map((m) => (m.type === 'SET_MAP' ? m.mapKind : m.type))).toEqual(['castle', 'maze', 'castle']);
  });

  it('sends nothing when a guest clicks what the host picks, and says whose it is', () => {
    const { transport, enter, click, says } = open();
    enter(roomState([seat(0), seat(1)], { you: 1 }));
    click('FOREST', 40);
    expect(transport.sent).toEqual([]);
    expect(says('HOST PICKS')).toBe(true);
  });

  it('moves the choice to the row under a pointer that moved, and not under a still one', () => {
    const { transport, controller, enter, frame, press } = open();
    enter(roomState([seat(0)]));
    const map = frame().find((d) => d.text.includes('FOREST'))!;
    controller.hover(map.x, map.y);
    press('ArrowRight');
    press('ArrowUp');
    controller.hover(map.x, map.y);
    press('ArrowRight');
    expect(transport.sent.map((m) => m.type)).toEqual(['SET_MAP', 'SET_MODE']);
  });

  it('ignores a shot still being fired when the match ends', () => {
    const { transport, clock, enter, press, click } = open();
    enter(roomState([seat(0)]));
    clock.ms = 5000;
    enter({ type: 'MATCH_END', result: { outcome: 'DEATHMATCH', winner: Team.A, scoreA: 10, scoreB: 4 } });
    click('FOREST', 40);
    press('ArrowRight');
    expect(transport.sent).toEqual([]);
    clock.ms += 1000;
    click('FOREST', 40);
    expect(transport.sent).toEqual([{ type: 'SET_MAP', mapKind: 'castle' }]);
  });

  it('ignores a button held since the match, however late it comes up', () => {
    const { transport, controller, clock, enter, frame } = open();
    enter(roomState([seat(0)]));
    const map = frame().find((d) => d.text.includes('FOREST'))!;
    enter({ type: 'MATCH_START', seed: 1, mode: 'deathmatch', mapKind: 'forest', starts: [], win: DEFAULT_WIN_CONDITION });
    controller.pointerDown();
    enter({ type: 'MATCH_END', result: { outcome: 'DEATHMATCH', winner: Team.A, scoreA: 10, scoreB: 4 } });
    clock.ms += 5000;
    controller.click(map.x + 40, map.y);
    expect(transport.sent).toEqual([]);
  });

  it('leaves the room on Escape and stays in multiplayer', () => {
    const { transport, controller, enter } = open();
    enter(roomState([seat(0)]));
    expect(controller.handleKey('Escape')).toBe(true);
    expect(transport.sent).toEqual([{ type: 'LEAVE_ROOM' }]);
    expect(controller.state.screen).toBe('multiplayer');
  });

  it('stays out of a room it left, whatever was still on its way', () => {
    const { transport, controller, frame, press, enter } = open();
    enter(roomState([seat(0), seat(1)]));
    press('Escape');
    transport.deliver(roomState([seat(0), seat(1, { ready: true })]));
    transport.deliver({ type: 'MATCH_START', seed: 1, mode: 'deathmatch', mapKind: 'forest', starts: [], win: DEFAULT_WIN_CONDITION });
    frame();
    expect(controller.state.screen).toBe('multiplayer');
    expect(controller.matchStart()).toBeNull();

    press('h');
    transport.deliver(roomState([seat(0), seat(1)]));
    frame();
    expect(controller.state.screen).toBe('joining');
    transport.deliver(roomState([seat(0)], { code: 'BBBB' }));
    frame();
    expect(controller.state.roomCode).toBe('BBBB');
    expect(controller.state.screen).toBe('lobby');
  });

  it('shows every seat: who is in it, their hero, and the open ones', () => {
    const { enter, frame } = open();
    enter(roomState([seat(0, { ready: true }), seat(1, { name: 'SAM', character: 'knight' })]));
    const texts = frame().map((d) => d.text);
    for (const text of ['PLAYER 1', 'YOU', 'HOST', 'READY', 'SAM', 'KNIGHT']) expect(texts).toContain(text);
    expect(texts.filter((text) => text === 'OPEN SEAT')).toHaveLength(2);
  });

  it('says so when the server refuses something', () => {
    const { transport, enter, says } = open();
    enter(roomState([seat(0)]));
    transport.deliver({ type: 'ERROR', code: 'CHARACTER_TAKEN', message: 'Your team already has that hero.' });
    expect(says('YOUR TEAM ALREADY HAS THAT HERO')).toBe(true);
  });
});

describe('reading the screens', () => {
  it('writes nothing smaller than 28, which is 14 on a 1080p screen', () => {
    const { controller, enter, frame, press } = open();
    const seen = [...frame()];
    press('j');
    seen.push(...frame());
    controller.handleKey('Escape');
    enter(roomState([seat(0), seat(1)], { you: 1 }));
    seen.push(...frame());
    expect(seen.filter((d) => !(d.size >= 28)).map((d) => d.text)).toEqual([]);
  });

  it('puts how the match went in the place of the title, until the room is left', () => {
    const { clock, enter, frame, press } = open();
    enter(roomState([seat(0), seat(1)]));
    expect(frame()[0]!.text).toBe('LOBBY');
    enter({ type: 'MATCH_END', result: { outcome: 'DEATHMATCH', winner: Team.A, scoreA: 10, scoreB: 4 } });
    expect(frame()[0]!.text).toBe('YOU WON  10 - 4');
    clock.ms += 5000;
    press('Escape');
    enter(roomState([seat(0)], { code: 'BBBB' }));
    expect(frame()[0]!.text).toBe('LOBBY');
  });
});

describe('inviting a friend', () => {
  it('copies the link for this room and says how it went', async () => {
    const { asked, press, enter, says } = open('LINK COPIED');
    enter(roomState([seat(0)]));
    press('ArrowUp', 'Enter');
    // Asked before anything is awaited: a browser that wants a user gesture
    // refuses a copy that starts any later.
    expect(asked).toEqual(['AAAA']);
    await Promise.resolve();
    expect(says('COPY INVITE LINK  ·  LINK COPIED')).toBe(true);
  });

  it('does not claim a copy for the next room', async () => {
    const { press, enter, says } = open('LINK COPIED');
    enter(roomState([seat(0)]));
    press('ArrowUp', 'Enter');
    await Promise.resolve();
    press('Escape');
    enter(roomState([seat(0)], { code: 'BBBB' }));
    expect(says('LINK COPIED')).toBe(false);
  });

  it('joins the room a link named, with no key pressed', () => {
    const { transport, controller } = open();
    controller.joinRoom('QRTZ');
    expect(transport.sent).toEqual([{ type: 'JOIN_ROOM', code: 'QRTZ' }]);
    expect(controller.state.screen).toBe('joining');
  });
});
