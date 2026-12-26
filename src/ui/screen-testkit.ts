/**
 * What the multiplayer screen tests stand on: a server that is a list of
 * messages, and a canvas that remembers the words drawn on it.
 */

import type { ClientMessage, ServerMessage } from '../net/protocol';
import type { Transport, TransportError, TransportState } from '../net/transport';

/** A connected transport with a hand-fed inbox. No socket, no clock. */
export class FakeTransport implements Transport {
  state: TransportState = 'connected';
  error?: TransportError;
  readonly sent: ClientMessage[] = [];
  readonly #inbox: ServerMessage[] = [];
  readonly #onMessage: (() => void) | undefined;

  constructor(onMessage?: () => void) {
    this.#onMessage = onMessage;
  }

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
    this.#onMessage?.();
  }
}

export type Drawn = { readonly text: string; readonly x: number; readonly y: number; readonly size: number };

/** A context that draws nothing and keeps every string, with where it went. */
export function recorder(): { ctx: CanvasRenderingContext2D; drawn: Drawn[] } {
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
