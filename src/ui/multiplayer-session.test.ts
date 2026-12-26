/**
 * What a player sees when the server goes away: the screen says so, and Enter
 * goes back to the room they were in.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { DEFAULT_WIN_CONDITION, EntityKind, type ServerMessage } from '../net/protocol';
import { Team } from '../sim/team';
import { MultiplayerSession } from './multiplayer-session';
import { FakeTransport, recorder } from './screen-testkit';

beforeAll(() => {
  const saved = new Map<string, string>();
  vi.stubGlobal('location', { search: '', href: 'http://localhost/', protocol: 'http:', host: 'localhost', hostname: 'localhost' });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => { saved.set(k, v); },
  });
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => recorder().ctx }) });
});
afterAll(() => { vi.unstubAllGlobals(); });

const room: ServerMessage = {
  type: 'ROOM_STATE', you: 0, code: 'QRTZ', mode: 'deathmatch', mapKind: 'forest', host: 0,
  win: DEFAULT_WIN_CONDITION,
  slots: [{ id: 0, name: 'PLAYER', character: 'archer', ready: false, team: Team.A }],
};
const matchStart: ServerMessage = {
  type: 'MATCH_START', seed: 1, mode: 'deathmatch', mapKind: 'forest', win: DEFAULT_WIN_CONDITION,
  starts: [{ id: 0, character: 'archer', team: Team.A, x: 200, y: 200 }],
};

/** A session whose every connection is a fake one, newest last. */
async function connected(invited: string | null = null) {
  const servers: FakeTransport[] = [];
  const { ctx, drawn } = recorder();
  const canvas = { width: 1760, height: 1088, getContext: () => ctx } as unknown as HTMLCanvasElement;
  const heard: string[] = [];
  const session = new MultiplayerSession(canvas, invited, (cue) => heard.push(cue), 'on', ({ onMessage }) => {
    const server = new FakeTransport(onMessage);
    servers.push(server);
    return server;
  });
  await session.open();
  const server = (): FakeTransport => servers[servers.length - 1]!;
  const says = (text: string): boolean => {
    drawn.length = 0;
    session.frame({});
    return drawn.some((d) => d.text.includes(text));
  };
  const enter = (): void => {
    session.press('h');
    server().deliver(room);
    session.frame({});
  };
  /** The server stops, which a client learns from the state of its socket. */
  const lose = (): void => { server().state = 'error'; session.frame({}); };
  /** Presses Enter, and waits out the handshake. */
  const retry = async (): Promise<void> => { session.press('Enter'); await Promise.resolve(); await Promise.resolve(); };
  return { session, server, servers, says, enter, lose, retry, heard };
}

it('says that the server refused, and why, when it answered with a refusal', async () => {
  const { ctx, drawn } = recorder();
  const canvas = { width: 1760, height: 1088, getContext: () => ctx } as unknown as HTMLCanvasElement;
  const refusing = new FakeTransport();
  refusing.connect = () => {
    refusing.state = 'error';
    refusing.error = 'refused';
    return Promise.reject(new Error('This page and the server are different versions. Reload.'));
  };
  const session = new MultiplayerSession(canvas, null, () => {}, 'on', () => refusing);
  await session.open();
  session.frame({});
  const said = drawn.map((d) => d.text);
  expect(said).toContain('THE SERVER REFUSED THIS PAGE');
  expect(said).toContain('THIS PAGE AND THE SERVER ARE DIFFERENT VERSIONS. RELOAD.');
  expect(said).not.toContain('THE SERVER DID NOT ANSWER');
});

describe('a match', () => {
  it('is heard: a hit on you, on the frame its snapshot arrives', async () => {
    const { enter, server, session, heard } = await connected();
    enter();
    server().deliver(matchStart);
    const at = (tick: number, hp: number): void => {
      server().deliver({ type: 'SNAPSHOT', snap: {
        tick, acks: [], scores: { a: 0, b: 0 },
        entities: [{ id: 0, kind: EntityKind.PLAYER, x: 200, y: 200, hp, state: 0 }],
      } });
      session.frame({});
    };
    at(300, 9);
    expect(heard).toEqual([]);
    at(302, 8);
    at(304, 8);
    expect(heard).toEqual(['struck']);
  });
});

describe('someone coming into the room', () => {
  const seats = (...ids: number[]): ServerMessage => ({
    ...room,
    slots: ids.map((id) => ({ id, name: 'PLAYER', character: 'archer', ready: false, team: Team.A })),
  });

  it('is heard with no frame drawn, as in a tab behind another one', async () => {
    const { enter, server, heard } = await connected();
    enter();
    expect(heard).toEqual([]);
    server().deliver(seats(0, 1));
    expect(heard).toEqual(['joined']);
  });

  it('is heard for a seat that was left and taken again', async () => {
    const { enter, server, heard } = await connected();
    enter();
    for (const ids of [[0, 1], [0], [0, 1]]) server().deliver(seats(...ids));
    expect(heard).toEqual(['joined', 'joined']);
  });

  it('is not heard for you, for a change in the room, or for a player who leaves', async () => {
    const { session, server, heard } = await connected();
    session.press('h');
    server().deliver(seats(0, 1, 2));
    server().deliver({ ...seats(0, 1, 2), mapKind: 'bastion' } as ServerMessage);
    server().deliver(seats(0, 2));
    session.frame({});
    expect(heard).toEqual([]);
  });
});

describe('losing the server', () => {
  it('says so in the lobby', async () => {
    const { enter, lose, says } = await connected();
    enter();
    expect(says('CONNECTION LOST')).toBe(false);
    lose();
    expect(says('CONNECTION LOST')).toBe(true);
    expect(says('ENTER  RECONNECT')).toBe(true);
  });

  it('says so in a match, where every tick sends', async () => {
    const { enter, server, lose, says, session } = await connected();
    enter();
    server().deliver(matchStart);
    session.frame({});
    expect(session.matchStart()).not.toBeNull();
    lose();
    expect(session.matchStart()).toBeNull();
    expect(says('CONNECTION LOST')).toBe(true);
  });

  it('asks for the same room again on Enter', async () => {
    const { enter, lose, retry, server, servers, session } = await connected();
    enter();
    lose();
    await retry();
    expect(servers).toHaveLength(2);
    expect(session.phase).toBe('live');
    expect(server().sent).toEqual([{ type: 'JOIN_ROOM', code: 'QRTZ' }]);
  });

  it('does not go back to an invited room that the player had left', async () => {
    const { enter, lose, retry, server, session } = await connected('QRTZ');
    enter();
    session.press('Escape');
    lose();
    await retry();
    expect(server().sent).toEqual([]);
  });

  it('leaves on Escape, and remembers that the invite was used', async () => {
    const { enter, lose, session } = await connected('QRTZ');
    enter();
    lose();
    expect(session.press('Escape')).toBe('leave');
    expect(session.wasLive).toBe(true);
  });
});
