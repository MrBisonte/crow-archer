/**
 * WebSocket transport for the browser client. Connects to the server,
 * sends and receives protocol messages, queues inbound so the UI can
 * pull on its own time.
 */

import {
  PROTOCOL_VERSION,
  parseServerMessage,
  type ClientMessage,
  type ServerMessage,
} from './protocol';
import type { Transport, TransportError, TransportState } from './transport';

const DIFFERENT_VERSIONS = 'This page and the server are different versions. Reload.';

export interface WsTransportOptions {
  /** The server's URL, e.g. `ws://localhost:8082` or `wss://example.com`. */
  url: string;
  /** How many milliseconds to wait for the server to say WELCOME before giving up. */
  handshakeTimeoutMs?: number;
  /** Display name sent on HELLO. 1 to MAX_NAME_LENGTH characters. */
  name: string;
  /**
   * Called when a message is waiting. For what cannot wait for the next frame:
   * a browser draws none for a tab behind another one.
   */
  onMessage?: () => void;
}

export class WsTransport implements Transport {
  #url: string;
  #name: string;
  #handshakeTimeoutMs: number;
  #onMessage: (() => void) | undefined;
  #socket: WebSocket | null = null;
  #queue: ServerMessage[] = [];
  #state: TransportState = 'idle';
  #error: TransportError | undefined;

  constructor(options: WsTransportOptions) {
    this.#url = options.url;
    this.#name = options.name;
    this.#handshakeTimeoutMs = options.handshakeTimeoutMs ?? 5000;
    this.#onMessage = options.onMessage;
  }

  get state(): TransportState {
    return this.#state;
  }

  get error(): TransportError | undefined {
    return this.#error;
  }

  async connect(): Promise<void> {
    if (this.#state !== 'idle') throw new Error(`Cannot connect from state ${this.#state}`);
    this.#state = 'connecting';
    this.#error = undefined;

    return new Promise((resolve, reject) => {
      const socket = new WebSocket(this.#url);
      const timeout = setTimeout(() => {
        socket.close();
        this.#state = 'error';
        this.#error = 'timeout';
        reject(new Error('handshake timeout'));
      }, this.#handshakeTimeoutMs);

      socket.onopen = () => {
        // Send HELLO, wait for WELCOME
        const hello: ClientMessage = {
          type: 'HELLO',
          v: PROTOCOL_VERSION,
          name: this.#name,
        };
        socket.send(JSON.stringify(hello));
      };

      socket.onmessage = (event) => {
        const msg = parseServerMessage(JSON.parse(String(event.data)));
        if (!msg) {
          socket.close();
          this.#state = 'error';
          this.#error = 'protocol_error';
          clearTimeout(timeout);
          reject(new Error('server sent unparseable message'));
          return;
        }

        // First message must be WELCOME; after that, queue everything
        if (msg.type === 'WELCOME') {
          clearTimeout(timeout);
          this.#socket = socket;
          this.#state = 'connected';
          resolve();
        } else if (msg.type === 'ERROR' && this.#state === 'connecting') {
          socket.close();
          this.#state = 'error';
          this.#error = 'refused';
          clearTimeout(timeout);
          // Either side can be the old one, so the server's own text would blame the wrong half.
          reject(new Error(msg.code === 'VERSION_MISMATCH' ? DIFFERENT_VERSIONS : msg.message));
        } else {
          this.#queue.push(msg);
          this.#onMessage?.();
        }
      };

      socket.onerror = () => {
        this.#state = 'error';
        this.#error = 'network';
        clearTimeout(timeout);
        reject(new Error('WebSocket error'));
      };

      socket.onclose = () => {
        if (this.#state === 'connected') this.#state = 'error';
      };
    });
  }

  send(msg: ClientMessage): void {
    if (!this.#socket || this.#socket.readyState !== WebSocket.OPEN) {
      throw new Error(`Cannot send: not connected (state: ${this.#state})`);
    }
    this.#socket.send(JSON.stringify(msg));
  }

  recv(): ServerMessage | undefined {
    return this.#queue.shift();
  }

  close(): void {
    if (this.#socket) {
      this.#socket.close();
      this.#socket = null;
    }
    this.#state = 'idle';
    this.#error = undefined;
    this.#queue = [];
  }
}
