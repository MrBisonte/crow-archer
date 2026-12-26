import { afterEach, expect, it, vi } from 'vitest';

import { PROTOCOL_VERSION, type ServerMessage } from './protocol';
import { WsTransport } from './ws-transport';

afterEach(() => { vi.unstubAllGlobals(); });

/** A socket that answers HELLO with one message, and is told to close or not. */
function answering(reply: ServerMessage) {
  const closed: boolean[] = [];
  vi.stubGlobal('WebSocket', class {
    onopen: (() => void) | null = null;
    onmessage: ((e: { data: string }) => void) | null = null;
    constructor() { queueMicrotask(() => this.onopen?.()); }
    send(): void { queueMicrotask(() => this.onmessage?.({ data: JSON.stringify(reply) })); }
    close(): void { closed.push(true); }
  });
  return closed;
}

it('says at once that the page and the server are different versions, in place of waiting for a timeout', async () => {
  const closed = answering({ type: 'ERROR', code: 'VERSION_MISMATCH', message: 'This client is out of date.' });
  const transport = new WsTransport({ url: 'ws://localhost', name: 'PLAYER', handshakeTimeoutMs: 300 });
  await expect(transport.connect()).rejects.toThrow('This page and the server are different versions. Reload.');
  expect(transport.state).toBe('error');
  expect(transport.error).toBe('refused');
  expect(closed).toHaveLength(1);
});

it('passes on what else the server refuses a connection for', async () => {
  answering({ type: 'ERROR', code: 'BAD_NAME', message: 'Pick a name of 1 to 16 characters.' });
  const transport = new WsTransport({ url: 'ws://localhost', name: '', handshakeTimeoutMs: 300 });
  await expect(transport.connect()).rejects.toThrow('Pick a name of 1 to 16 characters.');
});

it('says when a message is waiting, and not for the handshake', async () => {
  let socket: { onmessage: ((e: { data: string }) => void) | null } | undefined;
  vi.stubGlobal('WebSocket', class {
    onopen: (() => void) | null = null;
    onmessage: ((e: { data: string }) => void) | null = null;
    constructor() { socket = this; queueMicrotask(() => this.onopen?.()); }
    send(): void { queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ type: 'WELCOME', v: PROTOCOL_VERSION }) })); }
  });
  const got: unknown[] = [];
  const transport: WsTransport = new WsTransport({ url: 'ws://localhost', name: 'PLAYER', onMessage: () => got.push(transport.recv()) });
  await transport.connect();
  expect(got).toEqual([]);
  const refusal: ServerMessage = { type: 'ERROR', code: 'ROOM_FULL', message: 'That room is full.' };
  socket!.onmessage!({ data: JSON.stringify(refusal) });
  expect(got).toEqual([refusal]);
});
