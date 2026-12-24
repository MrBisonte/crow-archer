/**
 * Drives the lobby UI. Thin glue between Transport, state machine, input, and
 * drawing. What a row does lives in lobby-menu.ts, what a message does in
 * lobby-state.ts, and how it looks in lobby-screen.ts.
 */

import type {
  GameMode,
  MapKind,
  MatchResult,
  PlayerStart,
  RoomCode,
  ServerMessage,
  Snapshot,
  WinCondition,
} from '../net/protocol';
import type { Transport } from '../net/transport';
import {
  START_ROWS,
  changeRow,
  describeResult,
  focusedRow,
  lobbyRows,
  moveFocus,
  statusLine,
  type MenuRow,
  type RowId,
  type Step,
} from './lobby-menu';
import {
  paintCode,
  paintCodeBoxes,
  paintFrame,
  paintNotice,
  paintRows,
  paintSeats,
  placeRows,
  rowAt,
  stepAt,
  type Screen,
} from './lobby-screen';
import { initialLobbyState, transitionLobby, type LobbyAction, type LobbyState } from './lobby-state';

/** Letters in a room code. The last one typed sends it. */
const CODE_LENGTH = 4;

/**
 * How long the lobby is deaf after a match, in milliseconds. A match ends with
 * fingers still tapping, and the next tap would land on a row and change it.
 */
const SETTLE_MS = 700;

/** What MATCH_START hands off to the harness. One home, so a new field is one edit, not two. */
export interface MatchStartInfo {
  seed: number;
  mode: GameMode;
  mapKind: MapKind;
  starts: PlayerStart[];
  win: WinCondition;
}

export class LobbyController {
  readonly #transport: Transport;
  readonly #screen: Screen;
  readonly #now: () => number;
  readonly #copyInvite: (code: RoomCode) => Promise<string>;
  #state: LobbyState = initialLobbyState();
  /** Letters typed so far on the join screen. */
  #typed = '';
  /** The row the arrows are on. Resolved against the rows on screen when read. */
  #focus: RowId = 'hero';
  /** Where the pointer last was, so a still one does not fight the arrows. */
  #pointer = { x: -1, y: -1 };
  /** The last copy, with its room: another room's lobby has copied nothing yet. */
  #invite: { code: RoomCode; notice: string } | null = null;
  #matchStart: MatchStartInfo | null = null;
  #lastResult: MatchResult | null = null;
  /** When the lobby listens again after a match. */
  #deafUntil = 0;
  /** Whether the mouse button went down in the lobby, rather than in a match. */
  #pressedHere = false;
  readonly #snapshots: Snapshot[] = [];

  constructor(options: {
    transport: Transport;
    canvas: HTMLCanvasElement;
    /** Puts a link to the room on the clipboard, and answers what to tell the player. */
    copyInvite: (code: RoomCode) => Promise<string>;
    /** Milliseconds, for the heroes to breathe by. */
    now: () => number;
  }) {
    const ctx = options.canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to get 2D context');
    this.#screen = { ctx, w: options.canvas.width, h: options.canvas.height };
    this.#transport = options.transport;
    this.#copyInvite = options.copyInvite;
    this.#now = options.now;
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
        this.#dispatch({ type: 'RECV_ROOM_STATE', view: msg });
      } else if (msg.type === 'ERROR') {
        this.#dispatch({ type: 'RECV_ERROR', code: msg.code, message: msg.message });
      } else if (msg.type === 'MATCH_START') {
        // From a room this player has just left. There is no seat to play it from.
        if (this.#state.screen !== 'lobby') continue;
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
        this.#deafUntil = this.#now() + SETTLE_MS;
      } else if (msg.type === 'SNAPSHOT') {
        // Held for the session to drain: the match view owns drawing them, and
        // the first snapshots can arrive before it has been built.
        this.#snapshots.push(msg.snap);
      }
    }
  }

  /** Asks the server for a seat in this room, from a typed code or from a link. */
  joinRoom(code: RoomCode): void {
    this.#dispatch({ type: 'ENTER_CODE', code });
  }

  /**
   * One key, straight from its event. False when the lobby has no use for it,
   * which on Escape means there is no screen left to go back to.
   */
  handleKey(key: string): boolean {
    if (key === 'Escape') return this.#back();
    if (this.#now() < this.#deafUntil) return false;
    if (this.#state.screen === 'host_join') return this.#type(key);
    const rows = this.#rows();
    const focus = focusedRow(rows, this.#focus);
    switch (key) {
      case 'ArrowUp': this.#focus = moveFocus(rows, focus, -1); return true;
      case 'ArrowDown': this.#focus = moveFocus(rows, focus, 1); return true;
      case 'ArrowLeft': this.#change(focus, -1); return true;
      case 'ArrowRight': this.#change(focus, 1); return true;
      case 'Enter': this.#press(focus); return true;
    }
    if (this.#state.screen !== 'multiplayer') return false;
    const letter = key.toLowerCase();
    if (letter === 'h') this.#press('host');
    else if (letter === 'j') this.#press('join');
    else return false;
    return true;
  }

  /** The mouse button went down. The click it ends in counts only if this was in the lobby. */
  pointerDown(): void {
    this.#pressedHere = this.#matchStart === null && this.#now() >= this.#deafUntil;
  }

  /**
   * One click, in canvas pixels. The browser sends it when the button comes up,
   * so a shot held through the end of a match arrives here however late.
   */
  click(x: number, y: number): void {
    if (!this.#pressedHere) return;
    const hit = rowAt(this.#placed(), x, y);
    if (!hit || hit.row.use === 'locked') return;
    this.#focus = hit.row.id;
    if (hit.row.use === 'change') this.#change(hit.row.id, stepAt(hit.rect, x));
    else this.#press(hit.row.id);
  }

  /** Where the pointer is. Only one that moved takes the focus from the arrows. */
  hover(x: number, y: number): void {
    if (x === this.#pointer.x && y === this.#pointer.y) return;
    this.#pointer = { x, y };
    if (this.clickable(x, y)) this.#focus = rowAt(this.#placed(), x, y)!.row.id;
  }

  /** Whether a click here would do something, for the cursor to say so. */
  clickable(x: number, y: number): boolean {
    const hit = rowAt(this.#placed(), x, y);
    return hit !== null && hit.row.use !== 'locked';
  }

  /** Read-only view of the lobby, for the dev hook and for tests. */
  get state(): Readonly<LobbyState> {
    return this.#state;
  }

  /** Room code typed so far on the join screen, before it is submitted. */
  get typedCode(): string {
    return this.#typed;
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

  /** Snapshots received since the last call, oldest first. Drains the buffer. */
  takeSnapshots(): Snapshot[] {
    return this.#snapshots.splice(0, this.#snapshots.length);
  }

  /** One screen back, or false on the first one. */
  #back(): boolean {
    switch (this.#state.screen) {
      case 'host_join':
        this.#typed = '';
        this.#state = initialLobbyState();
        return true;
      case 'lobby':
        this.#dispatch({ type: 'LEAVE_ROOM' });
        // It belongs to the room, and the next one has played nothing yet.
        this.#lastResult = null;
        return true;
      case 'multiplayer':
      case 'joining':
        return false;
    }
  }

  /** One key on the code boxes. The last letter sends the code. */
  #type(key: string): boolean {
    if (key === 'Backspace') {
      this.#typed = this.#typed.slice(0, -1);
      return true;
    }
    if (!/^[a-zA-Z]$/.test(key)) return false;
    this.#typed += key.toUpperCase();
    if (this.#typed.length === CODE_LENGTH) {
      const code = this.#typed;
      this.#typed = '';
      this.joinRoom(code);
    }
    return true;
  }

  #press(id: RowId): void {
    switch (id) {
      case 'host': this.#dispatch({ type: 'CLICK_HOST' }); return;
      case 'join': this.#dispatch({ type: 'CLICK_JOIN' }); return;
      case 'ready': this.#dispatch({ type: 'TOGGLE_READY' }); return;
      case 'invite': this.#shareRoom(); return;
      // Enter on a value steps it on, so nothing on screen ignores Enter.
      case 'hero':
      case 'mode':
      case 'map':
      case 'win': this.#change(id, 1); return;
    }
  }

  #change(id: RowId, step: Step): void {
    const action = changeRow(this.#state, id, step);
    if (action) this.#dispatch(action);
  }

  /**
   * Copies a link to the room. Runs inside the key or mouse event, never from
   * a frame: Safari only allows a copy that starts there.
   */
  #shareRoom(): void {
    const code = this.#state.roomCode;
    if (!code) return;
    void this.#copyInvite(code).then((notice) => { this.#invite = { code, notice }; });
  }

  #dispatch(action: LobbyAction): void {
    const { state, send } = transitionLobby(this.#state, action);
    // Each screen opens on the row a player wants first.
    if (state.screen !== this.#state.screen) this.#focus = state.screen === 'lobby' ? 'hero' : 'host';
    this.#state = state;
    for (const msg of send) {
      try {
        this.#transport.send(msg);
      } catch (e) {
        console.error('Failed to send:', e);
      }
    }
  }

  #rows(): readonly MenuRow[] {
    switch (this.#state.screen) {
      case 'multiplayer': return START_ROWS;
      case 'lobby': return this.#withNotice(lobbyRows(this.#state));
      case 'host_join':
      case 'joining': return [];
    }
  }

  /** The invite row says how the last copy for this room went, after what it does. */
  #withNotice(rows: readonly MenuRow[]): readonly MenuRow[] {
    const { notice, code } = this.#invite ?? {};
    if (!notice || code !== this.#state.roomCode) return rows;
    return rows.map((row) => (row.id === 'invite' ? { ...row, label: `${row.label}  ·  ${notice}` } : row));
  }

  #placed() {
    return placeRows(this.#rows(), this.#screen.w);
  }

  #render(): void {
    switch (this.#state.screen) {
      case 'multiplayer': this.#renderStart(); return;
      case 'host_join': this.#renderCode(); return;
      case 'joining': this.#renderJoining(); return;
      case 'lobby': this.#renderLobby(); return;
    }
  }

  #renderStart(): void {
    paintFrame(this.#screen, 'MULTIPLAYER', 'UP / DOWN  CHOOSE     ENTER OR CLICK  CONFIRM     ESC  BACK TO TITLE');
    this.#paintRows();
    this.#paintError(720);
  }

  #renderCode(): void {
    paintFrame(this.#screen, 'JOIN A GAME', 'BACKSPACE  ERASE     ESC  BACK');
    paintNotice(this.#screen, 'TYPE THE FOUR LETTERS YOUR FRIEND GAVE YOU', 320, 'waiting');
    paintCodeBoxes(this.#screen, this.#typed);
    this.#paintError(620);
  }

  /** Waiting on the server to hand out a seat. */
  #renderJoining(): void {
    const code = this.#state.roomCode;
    paintFrame(this.#screen, 'MULTIPLAYER', 'ESC  BACK TO TITLE');
    paintNotice(this.#screen, code ? `JOINING ROOM ${code}` : 'OPENING A ROOM', this.#screen.h / 2, 'waiting');
  }

  #renderLobby(): void {
    const room = this.#state.roomView;
    if (!room) return;
    const { userSlot } = this.#state;
    const last = this.#lastResult && userSlot !== null ? describeResult(this.#lastResult, userSlot) : null;
    paintFrame(
      this.#screen, last?.text ?? 'LOBBY',
      'UP / DOWN  CHOOSE     LEFT / RIGHT  CHANGE     ENTER OR CLICK  CONFIRM     ESC  LEAVE',
      last?.tone,
    );
    paintCode(this.#screen, room.code);
    paintSeats(this.#screen, room, this.#state.userSlot, this.#now() / 1000);
    this.#paintRows();
    if (this.#state.error) this.#paintError(1012);
    else paintNotice(this.#screen, statusLine(this.#state), 1012, 'waiting');
  }

  #paintRows(): void {
    paintRows(this.#screen, this.#placed(), focusedRow(this.#rows(), this.#focus));
  }

  #paintError(y: number): void {
    if (this.#state.error) paintNotice(this.#screen, this.#state.error.toUpperCase(), y, 'wrong');
  }
}
