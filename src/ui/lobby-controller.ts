/**
 * Drives the lobby UI. Thin glue between Transport, state machine, input, and
 * rendering. No business logic lives here — all of that is in lobby-state.ts
 * (pure) and the Transport.
 */

import { Team } from '../sim/team';
import type {
  CharacterKind,
  GameMode,
  MapKind,
  MatchResult,
  PlayerSlot,
  PlayerStart,
  RoomCode,
  ServerMessage,
  Snapshot,
  WinCondition,
} from '../net/protocol';
import type { Transport } from '../net/transport';
import {
  initialLobbyState,
  transitionLobby,
  type LobbyState,
} from './lobby-state';

/**
 * One key per character. `Record<CharacterKind, string>` rather than the
 * reverse, so widening `CharacterKind` fails to compile until the new hero
 * has a letter: the old shape, keyed by letter, let a forgotten binding
 * compile clean and leave a character nobody could ever pick.
 *
 * `r` is not free: the lobby screen already reads it as ready-toggle, and
 * that check runs before this table is ever consulted, so a ranger bound to
 * `r` would silently never be reachable. `x`, for x-bow, is not claimed by
 * ready, leave, a mode letter, or a win-condition letter below.
 */
const CHARACTER_KEYS: Record<CharacterKind, string> = {
  archer: 'a',
  wizard: 'w',
  knight: 'k',
  ranger: 'x',
  // 's' rather than an initial for the same reason as the others: it was free.
  sapper: 's',
};

/** The reverse lookup the picker actually reads a keypress against. */
const KEY_TO_CHARACTER = new Map<string, CharacterKind>(
  (Object.entries(CHARACTER_KEYS) as [CharacterKind, string][]).map(([kind, key]) => [key, kind]),
);

/**
 * The on-screen legend, built from `CHARACTER_KEYS` rather than written out a
 * second time. A hand-written copy here is exactly how a ranger who compiles
 * fine and answers to `x` still never gets seen: the key worked, nothing on
 * screen said so.
 */
const CHARACTER_LEGEND = (Object.entries(CHARACTER_KEYS) as [CharacterKind, string][])
  .map(([kind, key]) => `[${key.toUpperCase()}] ${kind.toUpperCase()}`)
  .join('  ');

/**
 * One key per map, host only.
 *
 * No map gets its own first letter: C is coop, F is frags, M is the
 * multiplayer screen itself, and the cavern wants that same taken C. So these
 * are mnemonic rather than initial — B is the cavern for being below — and
 * they live in a table for the same reason the character keys do. A fourth map
 * added as a fourth `if` is a fourth place to forget.
 */
const MAP_KEYS: Record<MapKind, string> = {
  forest: 'g',
  castle: 'v',
  maze: 'z',
  cavern: 'b',
  // 'b' is the cavern's and 's' is a movement key, so the bastion answers to
  // the last consonant nothing else wanted.
  bastion: 'n',
};

/** The reverse lookup the picker actually reads a keypress against. */
const KEY_TO_MAP = new Map<string, MapKind>(
  (Object.entries(MAP_KEYS) as [MapKind, string][]).map(([kind, key]) => [key, kind]),
);

/** Host-only hint next to the MAP line, built from the table, never typed twice. */
const MAP_LEGEND = Object.values(MAP_KEYS)
  .map((key) => key.toUpperCase())
  .join('/');

/** What MATCH_START hands off to the harness. One home, so a new field is one edit, not two. */
export interface MatchStartInfo {
  seed: number;
  mode: GameMode;
  mapKind: MapKind;
  starts: PlayerStart[];
  win: WinCondition;
}

/** What came of asking the browser to copy an invite link. */
export type InviteCopy = 'copied' | 'failed';

/** What the code line says once a copy was tried. */
const INVITE_NOTICE: Record<InviteCopy, string> = {
  copied: 'LINK COPIED',
  failed: 'NO LINK, SHARE THE CODE',
};

export class LobbyController {
  #transport: Transport;
  #state: LobbyState;
  #ctx: CanvasRenderingContext2D;
  #canvasW: number;
  #canvasH: number;
  #codeBuffer: string = '';  // for host_join screen text input
  readonly #copyInvite: (code: RoomCode) => Promise<InviteCopy>;
  /** The last copy, with its room: another room's lobby has copied nothing yet. */
  #invite: { code: RoomCode; outcome: InviteCopy } | null = null;

  constructor(options: {
    transport: Transport;
    canvas: HTMLCanvasElement;
    /** Puts a link to the room on the clipboard. The page address is the caller's. */
    copyInvite: (code: RoomCode) => Promise<InviteCopy>;
  }) {
    this.#transport = options.transport;
    this.#copyInvite = options.copyInvite;
    this.#state = initialLobbyState();
    const ctx = options.canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to get 2D context');
    this.#ctx = ctx;
    this.#canvasW = options.canvas.width;
    this.#canvasH = options.canvas.height;
  }

  /** Polls the socket and draws. The lobby's own frame, when it owns the screen. */
  frame(): void {
    this.poll();
    this.#render();
  }

  /**
   * Drains the socket without drawing. Once a match is running the view owns
   * the canvas, but snapshots still arrive here, so polling has to continue
   * independently of rendering.
   */
  poll(): void {
    // Process all queued messages from the server
    let msg: ServerMessage | undefined;
    while ((msg = this.#transport.recv())) {
      if (msg.type === 'ROOM_STATE') {
        const { state: next } = transitionLobby(this.#state, {
          type: 'RECV_ROOM_STATE',
          view: msg,
        });
        this.#state = next;
      } else if (msg.type === 'ERROR') {
        const { state: next } = transitionLobby(this.#state, {
          type: 'RECV_ERROR',
          code: msg.code,
          message: msg.message,
        });
        this.#state = next;
        // Clear code on error so the user can try again
        if (this.#state.screen === 'host_join') {
          this.#codeBuffer = '';
        }
      } else if (msg.type === 'MATCH_START') {
        this.#matchStart = {
          seed: msg.seed,
          mode: msg.mode,
          mapKind: msg.mapKind,
          starts: msg.starts,
          win: msg.win,
        };
        this.#lastResult = null;
      } else if (msg.type === 'MATCH_END') {
        // Cleared with it, or matchStart() would keep describing the match that
        // just finished and the session would open it again immediately.
        this.#matchStart = null;
        this.#lastResult = msg.result;
      } else if (msg.type === 'SNAPSHOT') {
        // Held for the session to drain: the match view owns drawing them, and
        // the first snapshots can arrive before it has been built.
        this.#snapshots.push(msg.snap);
      }
    }
  }

  /** Asks the server for a seat in this room, from a typed code or from a link. */
  joinRoom(code: RoomCode): void {
    const { state: next, send } = transitionLobby(this.#state, { type: 'ENTER_CODE', code });
    this.#setState(next, send);
  }

  /**
   * Handle a key press. Returns true if handled by the lobby, false if it
   * should propagate to the game.
   */
  handleKey(key: string): boolean {
    if (this.#state.screen === 'multiplayer') {
      if (key.toUpperCase() === 'H') {
        const { state: next, send } = transitionLobby(this.#state, { type: 'CLICK_HOST' });
        this.#setState(next, send);
        return true;
      }
      if (key.toUpperCase() === 'J') {
        const { state: next, send } = transitionLobby(this.#state, { type: 'CLICK_JOIN' });
        this.#setState(next, send);
        return true;
      }
    }

    if (this.#state.screen === 'host_join') {
      if (key === 'Escape') {
        this.#state = initialLobbyState();
        this.#codeBuffer = '';
        return true;
      }
      if (key === 'Enter') {
        if (this.#codeBuffer.length === 4) {
          this.joinRoom(this.#codeBuffer);
          this.#codeBuffer = '';
          return true;
        }
      }
      if (key === 'Backspace') {
        this.#codeBuffer = this.#codeBuffer.slice(0, -1);
        return true;
      }
      if (/^[a-zA-Z]$/.test(key) && this.#codeBuffer.length < 4) {
        this.#codeBuffer += key.toUpperCase();
        return true;
      }
    }

    if (this.#state.screen === 'lobby') {
      if (key.toUpperCase() === 'R') {
        const { state: next, send } = transitionLobby(this.#state, { type: 'TOGGLE_READY' });
        this.#setState(next, send);
        return true;
      }
      if (key === 'Escape') {
        const { state: next, send } = transitionLobby(this.#state, { type: 'LEAVE_ROOM' });
        this.#setState(next, send);
        return true;
      }
      const room = this.#state.roomCode;
      if (key.toUpperCase() === 'L' && room) {
        void this.#copyInvite(room).then((outcome) => { this.#invite = { code: room, outcome }; });
        return true;
      }
      // Character picker: one key per character, from CHARACTER_KEYS.
      const char = KEY_TO_CHARACTER.get(key.toLowerCase());
      if (char) {
        const { state: next, send } = transitionLobby(this.#state, {
          type: 'PICK_CHARACTER',
          char,
        });
        this.#setState(next, send);
        return true;
      }
      // Win condition: F cycles the frag target, T cycles the time limit. Each
      // also selects that kind, so picking one turns the other off.
      if (this.#state.userSlot === this.#state.roomView?.host) {
        const cycle = { f: 'frags', t: 'time' } as const;
        const kind = cycle[key.toLowerCase() as 'f' | 't'];
        if (kind) {
          const { state: next, send } = transitionLobby(this.#state, {
            type: 'CYCLE_WIN_CONDITION',
            kind,
          });
          this.#setState(next, send);
          return true;
        }
      }
      // Mode toggle: C for coop, D for deathmatch (host only)
      if (this.#state.userSlot === this.#state.roomView?.host) {
        if (key.toLowerCase() === 'c') {
          const { state: next, send } = transitionLobby(this.#state, {
            type: 'SET_MODE',
            mode: 'coop',
          });
          this.#setState(next, send);
          return true;
        }
        if (key.toLowerCase() === 'd') {
          const { state: next, send } = transitionLobby(this.#state, {
            type: 'SET_MODE',
            mode: 'deathmatch',
          });
          this.#setState(next, send);
          return true;
        }
      }
      // Map picker: one key per map, from MAP_KEYS. Host only.
      if (this.#state.userSlot === this.#state.roomView?.host) {
        const mapKind = KEY_TO_MAP.get(key.toLowerCase());
        if (mapKind) {
          const { state: next, send } = transitionLobby(this.#state, {
            type: 'SET_MAP',
            mapKind,
          });
          this.#setState(next, send);
          return true;
        }
      }
    }

    return false;
  }

  /** Read-only view of the lobby, for the dev hook and for tests. */
  get state(): Readonly<LobbyState> {
    return this.#state;
  }

  /** Room code typed so far on the join screen, before it is submitted. */
  get typedCode(): string {
    return this.#codeBuffer;
  }

  /**
   * Has the game started? Once MATCH_START arrives, the harness should hand
   * off to the game. Returns null until then.
   */
  matchStart(): MatchStartInfo | null {
    return this.#matchStart;
  }

  /** How the last match finished, for the lobby to report. Null before the first. */
  get lastResult(): MatchResult | null {
    return this.#lastResult;
  }

  #matchStart: MatchStartInfo | null = null;
  #lastResult: MatchResult | null = null;
  readonly #snapshots: Snapshot[] = [];

  /** Snapshots received since the last call, oldest first. Drains the buffer. */
  takeSnapshots(): Snapshot[] {
    return this.#snapshots.splice(0, this.#snapshots.length);
  }

  /**
   * Is the lobby still active? Returns false once all activity ceases or if
   * the Transport errors.
   */
  isActive(): boolean {
    return (
      this.#transport.state === 'connected' &&
      (this.#state.screen === 'host_join' || this.#state.screen === 'lobby') &&
      !this.#matchStart
    );
  }

  #setState(
    next: LobbyState,
    send: Array<any>,
  ): void {
    this.#state = next;
    for (const msg of send) {
      try {
        this.#transport.send(msg);
      } catch (e) {
        console.error('Failed to send:', e);
      }
    }
  }

  #render(): void {
    // Clear
    this.#ctx.fillStyle = '#0a0f0a';
    this.#ctx.fillRect(0, 0, this.#canvasW, this.#canvasH);

    if (this.#state.screen === 'multiplayer') {
      this.#renderMultiplayerScreen();
    } else if (this.#state.screen === 'host_join') {
      this.#renderHostJoinScreen();
    } else if (this.#state.screen === 'joining') {
      this.#renderJoiningScreen();
    } else if (this.#state.screen === 'lobby') {
      this.#renderLobbyScreen();
    }
  }

  /** Waiting on the server to hand out a seat. */
  #renderJoiningScreen(): void {
    const x = this.#canvasW / 2;
    const y = this.#canvasH / 2;
    this.#ctx.fillStyle = '#39ff14';
    this.#ctx.font = '20px monospace';
    this.#ctx.textAlign = 'center';
    this.#ctx.fillText(
      this.#state.roomCode ? `JOINING ${this.#state.roomCode}` : 'CREATING ROOM',
      x,
      y,
    );
  }

  #renderMultiplayerScreen(): void {
    const x = this.#canvasW / 2;
    const y = this.#canvasH / 2;
    this.#ctx.fillStyle = '#39ff14';
    this.#ctx.font = '24px monospace';
    this.#ctx.textAlign = 'center';
    this.#ctx.fillText('MULTIPLAYER', x, y - 60);
    this.#ctx.font = '16px monospace';
    this.#ctx.fillText('[H] HOST', x, y);
    this.#ctx.fillText('[J] JOIN', x, y + 40);

    // A failed create or join lands back here, so this is where it is reported
    if (this.#state.error) {
      this.#ctx.fillStyle = '#ff1f1f';
      this.#ctx.font = '12px monospace';
      this.#ctx.fillText(this.#state.error.toUpperCase(), x, y + 90);
    }
  }

  #renderHostJoinScreen(): void {
    const x = this.#canvasW / 2;
    const y = this.#canvasH / 2;
    this.#ctx.fillStyle = '#39ff14';
    this.#ctx.font = '24px monospace';
    this.#ctx.textAlign = 'center';
    this.#ctx.fillText('JOIN ROOM', x, y - 60);
    this.#ctx.font = '16px monospace';
    const codeDisplay = this.#codeBuffer.padEnd(4, '_');
    this.#ctx.fillText(`CODE  ${codeDisplay}`, x, y);
    this.#ctx.fillText('[ESC] BACK   [ENTER] JOIN', x, y + 60);
  }

  #renderLobbyScreen(): void {
    if (!this.#state.roomView) return;
    const x = this.#canvasW / 2;
    let y = 40;

    this.#ctx.fillStyle = '#39ff14';
    this.#ctx.font = '24px monospace';
    this.#ctx.textAlign = 'center';
    this.#ctx.fillText('LOBBY', x, y);

    this.#ctx.font = '16px monospace';
    y += 40;
    const { code } = this.#state.roomView;
    const invite = this.#invite?.code === code ? INVITE_NOTICE[this.#invite.outcome] : '[L] COPY LINK';
    this.#ctx.fillText(`CODE: ${code}  ${invite}`, x, y);
    y += 30;

    // Mode (clickable for host)
    const isHost = this.#state.userSlot === this.#state.roomView.host;
    const modeText = `MODE: ${this.#state.roomView.mode.toUpperCase()}${isHost ? ' [C/D]' : ''}`;
    this.#ctx.fillText(modeText, x, y);
    y += 30;

    // The arena. Same host-only pattern as mode, one line below it.
    const mapText = `MAP: ${this.#state.roomView.mapKind.toUpperCase()}${isHost ? ` [${MAP_LEGEND}]` : ''}`;
    this.#ctx.fillText(mapText, x, y);
    y += 30;

    // What ends the match. One or the other, so only the chosen one is shown as
    // set, and the host is told which key changes each.
    this.#ctx.fillText(`${describeWin(this.#state.roomView.win)}${isHost ? '  [F/T]' : ''}`, x, y);
    y += 30;

    // How the last one went, so a finished match is reported rather than the
    // screen simply reappearing as though nothing had happened.
    if (this.#lastResult) {
      this.#ctx.fillText(describeResult(this.#lastResult), x, y);
    }
    y += 40;

    // Character picker
    this.#ctx.fillText(CHARACTER_LEGEND, x, y);
    y += 40;

    // Render slots
    for (const line of describeSlots(this.#state.roomView.slots, this.#state.userSlot)) {
      this.#ctx.fillText(line, x, y);
      y += 25;
    }

    y += 20;
    this.#ctx.fillText('[R] READY  [ESC] LEAVE', x, y);
  }
}

/**
 * One line per seat, own seat marked.
 *
 * A hero more than one seat holds is named as SHARED on every seat holding it.
 * The server allows the duplicate, and without a word for it the screen cannot
 * be told apart from one where everybody picked separately: a seat opens on the
 * archer, so a room where nobody has chosen yet is already full of them, and
 * the rows say only what each player is playing.
 */
export function describeSlots(slots: readonly PlayerSlot[], userSlot: number | null): string[] {
  const held = new Map<CharacterKind, number>();
  for (const slot of slots) held.set(slot.character, (held.get(slot.character) ?? 0) + 1);
  return slots.map((slot) => {
    const marker = slot.id === userSlot ? '▶ ' : '  ';
    const readyMark = slot.ready ? '[✓]' : '[ ]';
    const shared = (held.get(slot.character) ?? 0) > 1 ? ' SHARED' : '';
    return `${marker}${slot.name.padEnd(8)} ${slot.character.padEnd(8)} ${readyMark}${shared}`;
  });
}

/**
 * How the win condition reads on screen. One line, because only one of the two
 * is ever in force.
 */
export function describeWin(win: WinCondition): string {
  return win.kind === 'frags' ? `FIRST TO: ${win.target} FRAGS` : `TIME LIMIT: ${win.minutes} MIN`;
}

/** How a finished match reads on the lobby screen. */
export function describeResult(result: MatchResult): string {
  if (result.outcome !== 'DEATHMATCH') return `LAST: WAVE ${result.wave}`;
  const line = `${result.scoreA} - ${result.scoreB}`;
  if (result.winner === null) return `LAST: DRAW  ${line}`;
  return `LAST: TEAM ${result.winner === Team.A ? 'A' : 'B'} WON  ${line}`;
}
