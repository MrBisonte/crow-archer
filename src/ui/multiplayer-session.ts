/**
 * Hosts the multiplayer screens inside the legacy game's loop.
 *
 * The legacy monolith owns the canvas, the clock, and the keydown listener, and
 * it keeps owning them here: this session is driven by a call per frame, and
 * the game's own listeners hand it the keys and clicks a lobby answers. Nothing
 * starts a second requestAnimationFrame and nothing adds a second listener,
 * because two clocks driving one canvas is the bug that costs an afternoon to
 * find.
 *
 * It owns the socket, so leaving the screen closes it.
 */

import { inviteLink } from '../net/invite-link';
import type { RoomCode } from '../net/protocol';
import { defaultServerUrl } from '../net/server-url';
import type { Transport } from '../net/transport';
import { WsTransport, type WsTransportOptions } from '../net/ws-transport';
import { LobbyController, type MatchStartInfo } from './lobby-controller';
import { DEFAULT_NAME } from './lobby-menu';
import { paintFrame, paintNotice, type Screen } from './lobby-screen';
import { someoneJoined } from './lobby-state';
import type { MatchCue } from './match-cues';
import type { WeatherSetting } from './weather-setting';
import { MatchView, type AimInput } from './match-view';

/** Remembered display name. Per-profile naming is a later phase. */
const NAME_KEY = 'crowArcher.playerName';

/**
 * How the session is getting on, for the screen to report. `failed` never
 * reached the server, `lost` had it and then did not.
 */
export type SessionPhase = 'connecting' | 'live' | 'failed' | 'lost';

/** What the multiplayer screens can make heard: a match's own cues, and a player coming into the room. */
export type SessionCue = MatchCue | 'joined';

/** What the lobby says when there is no link to send. */
const NO_LINK = 'COPY FAILED, SHARE THE CODE';

/**
 * Copies a link to the room and answers what the lobby should say. Every way it can fail reads the same to a player,
 * who still has the code: a page opened from disk, a page served without HTTPS,
 * which browsers give no clipboard, or a browser that refuses.
 */
async function copyInvite(code: RoomCode): Promise<string> {
  const link = inviteLink(location.href, code);
  if (!link) return NO_LINK;
  try {
    await navigator.clipboard.writeText(link);
    return 'LINK COPIED';
  } catch {
    return NO_LINK;
  }
}

export class MultiplayerSession {
  readonly #canvas: HTMLCanvasElement;
  readonly #play: (cue: SessionCue) => void;
  readonly #weather: WeatherSetting;
  readonly #connectTo: (options: WsTransportOptions) => Transport;
  #transport: Transport | null = null;
  #controller: LobbyController | null = null;
  #match: MatchView | null = null;
  #phase: SessionPhase = 'connecting';
  #failure = '';
  #wasLive = false;

  /** The room to join as soon as the socket is live: an invite's, or the one the player was in when it was lost. */
  #room: RoomCode | null;

  /**
   * `play` makes a cue heard. `weather` is the player's choice for the match
   * to draw. `connectTo` makes the connection, so a test can
   * hand over one with no socket.
   */
  constructor(
    canvas: HTMLCanvasElement,
    invited: RoomCode | null,
    play: (cue: SessionCue) => void,
    weather: WeatherSetting,
    connectTo = (options: WsTransportOptions): Transport => new WsTransport(options),
  ) {
    this.#canvas = canvas;
    this.#room = invited;
    this.#play = play;
    this.#weather = weather;
    this.#connectTo = connectTo;
  }

  get phase(): SessionPhase {
    return this.#phase;
  }

  /** Whether it ever reached the server, which is when an invite counts as used. */
  get wasLive(): boolean {
    return this.#wasLive;
  }

  get failure(): string {
    return this.#failure;
  }

  /** The match this session was told to start, or null while still in a lobby. */
  matchStart() {
    return this.#controller?.matchStart() ?? null;
  }

  /**
   * A flat summary for the dev hook, so a headless check can read the screen
   * without scraping the canvas.
   */
  describe() {
    const lobby = this.#controller?.state;
    return {
      phase: this.#phase,
      failure: this.#failure,
      screen: lobby?.screen ?? null,
      code: lobby?.roomCode ?? null,
      typed: this.#controller?.typedCode ?? '',
      slot: lobby?.userSlot ?? null,
      character: lobby?.userCharacter ?? null,
      readiness: lobby?.userReadiness ?? null,
      mode: lobby?.roomView?.mode ?? null,
      mapKind: lobby?.roomView?.mapKind ?? null,
      players: lobby?.roomView?.slots.length ?? 0,
      error: lobby?.error ?? null,
      match: this.matchStart(),
      tick: this.#match?.latest?.tick ?? null,
      entities: this.#match?.latest?.entities ?? null,
      pending: this.#match?.pending ?? null,
      // Where this client thinks it is, against where the snapshot puts it.
      // The gap between the two is the health of prediction, and it is the
      // number that showed the client and server were running at different
      // rates, so it is worth being able to read without a debugger.
      predicted: this.#match?.predicted ?? null,
      // What is actually on screen for everyone else, as opposed to what the
      // last snapshot said. Smoothness lives here.
      interpolated: this.#match?.interpolated ?? null,
      interpDelayMs: this.#match?.interpDelayMs ?? null,
      /** What the room plays to, the running score, and how the last one went. */
      win: lobby?.roomView?.win ?? null,
      scores: this.#match?.latest?.scores ?? null,
      lastResult: this.#controller?.lastResult ?? null,
    };
  }

  /** Opens the socket. Safe to call once per entry to the screen. */
  async open(): Promise<void> {
    const params = new URLSearchParams(location.search);
    const url = params.get('server') ?? defaultServerUrl(location);
    const name =
      params.get('name') ?? localStorage.getItem(NAME_KEY) ?? DEFAULT_NAME;
    localStorage.setItem(NAME_KEY, name);

    const transport = this.#connectTo({ url, name, onMessage: () => this.#hearRoom() });
    this.#transport = transport;
    this.#controller = new LobbyController({
      transport, canvas: this.#canvas, copyInvite, now: () => performance.now(),
    });

    try {
      await transport.connect();
      this.#phase = 'live';
      this.#wasLive = true;
      if (this.#room) this.#controller?.joinRoom(this.#room);
    } catch (err) {
      this.#phase = 'failed';
      this.#failure = err instanceof Error ? err.message : String(err);
    }
  }

  /**
   * One frame: poll the socket and draw. `keys` is what a match reads. The
   * lobby takes its keys from press(), one event at a time, so a tap shorter
   * than a frame still counts.
   */
  frame(keys: Record<string, boolean>, aim?: AimInput): void {
    // Before anything is sent this frame, because a send on a closed socket throws.
    if (this.#phase === 'live' && this.#transport?.state === 'error') this.#lose();
    if (this.#phase === 'lost') {
      this.#drawLost();
      return;
    }
    if (this.#phase === 'failed') {
      this.#drawFailure();
      return;
    }
    if (this.#phase === 'connecting') {
      this.#drawConnecting();
      return;
    }
    if (!this.#controller) return;

    // The controller keeps polling the socket once a match is running, because
    // that is where snapshots arrive; only drawing and input move to the view.
    const started = this.#controller.matchStart();
    if (started && !this.#match) this.#openMatch(started);
    // The controller clears matchStart on MATCH_END, so a match that has ended
    // stops being drawn and the lobby screen takes the canvas back with the
    // ROOM_STATE the server sends alongside it.
    if (!started && this.#match) this.#match = null;

    if (this.#match) {
      this.#controller.poll();                   // socket only; the view draws
      for (const snap of this.#controller.takeSnapshots()) this.#match.apply(snap);
      this.#match.frame(keys, aim);
      return;
    }

    if (aim) this.#controller.hover(aim.x, aim.y);
    this.#controller.frame();
  }

  /**
   * Reads the room as each message arrives, not on the next frame: the player
   * waiting for a friend is often in another tab, where there are no frames.
   * A match is left to its frames, which open and close its view in order.
   */
  #hearRoom(): void {
    if (!this.#controller || this.#match) return;
    const before = this.#controller.state;
    this.#controller.poll();
    if (someoneJoined(before, this.#controller.state)) this.#play('joined');
  }

  /** The server went away. The lobby and the match go with it, and only the room's code is kept. */
  #lose(): void {
    this.#phase = 'lost';
    this.#room = this.#controller?.state.roomCode ?? null;
    this.#controller = null;
    this.#match = null;
  }

  /** Swaps the lobby screens for the match view once the server says play began. */
  #openMatch(started: MatchStartInfo): void {
    const ctx = this.#canvas.getContext('2d');
    if (!ctx || !this.#transport) return;
    this.#match = new MatchView({
      ctx,
      canvasW: this.#canvas.width,
      canvasH: this.#canvas.height,
      transport: this.#transport,
      starts: started.starts,
      mode: started.mode,
      mapKind: started.mapKind,
      weather: this.#weather,
      win: started.win,
      seed: started.seed,
      you: this.#controller?.state.userSlot ?? 0,
      play: this.#play,
    });
  }

  /** One key, from its own event. Answers whether the player is done with multiplayer. */
  press(key: string): 'stay' | 'leave' {
    if ((this.#phase === 'failed' || this.#phase === 'lost') && key === 'Enter') {
      this.#phase = 'connecting';
      void this.open();
      return 'stay';
    }
    const handled = this.#lobby()?.handleKey(key) ?? false;
    return key === 'Escape' && !handled ? 'leave' : 'stay';
  }

  /** The mouse button went down, in the lobby or in a match. */
  pointerDown(): void {
    this.#controller?.pointerDown();
  }

  /** One click, in canvas pixels. */
  click(x: number, y: number): void {
    this.#lobby()?.click(x, y);
  }

  /** Whether the pointer is over something a click would act on. */
  clickable(x: number, y: number): boolean {
    return this.#lobby()?.clickable(x, y) ?? false;
  }

  /**
   * The lobby while it owns the screen. Not during the handshake: a press then
   * threw inside send() and was swallowed, leaving the screen claiming a room
   * the server had never heard of. Not in a match, where the keys are the game's.
   */
  #lobby(): LobbyController | null {
    return this.#phase === 'live' && !this.matchStart() ? this.#controller : null;
  }

  /** Closes the socket. Called when the screen is left, however it is left. */
  close(): void {
    this.#transport?.close();
    this.#transport = null;
    this.#controller = null;
    this.#match = null;
  }

  /** The canvas as the lobby's painters take it. */
  #screen(): Screen | null {
    const ctx = this.#canvas.getContext('2d');
    return ctx && { ctx, w: this.#canvas.width, h: this.#canvas.height };
  }

  #drawConnecting(): void {
    const s = this.#screen();
    if (!s) return;
    paintFrame(s, 'MULTIPLAYER', 'ESC  BACK TO TITLE');
    paintNotice(s, 'CONTACTING THE SERVER', s.h / 2, 'waiting');
  }

  #drawLost(): void {
    const s = this.#screen();
    if (!s) return;
    paintFrame(s, 'CONNECTION LOST', 'ENTER  RECONNECT     ESC  BACK TO TITLE', 'wrong');
    paintNotice(s, 'THE SERVER STOPPED, OR THE NETWORK DROPPED', s.h / 2 - 40, 'waiting');
    if (this.#room) paintNotice(s, `ENTER TRIES ROOM ${this.#room} AGAIN`, s.h / 2 + 10, 'waiting');
  }

  #drawFailure(): void {
    const s = this.#screen();
    if (!s) return;
    paintFrame(s, 'MULTIPLAYER', 'ENTER  TRY AGAIN     ESC  BACK TO TITLE');
    const refused = this.#transport?.error === 'refused';
    paintNotice(s, refused ? 'THE SERVER REFUSED THIS PAGE' : 'THE SERVER DID NOT ANSWER', s.h / 2 - 40, 'wrong');
    paintNotice(s, this.#failure.toUpperCase().slice(0, 60), s.h / 2 + 10, 'wrong');
    if (refused) return;
    paintNotice(s, 'RUNNING THE GAME YOURSELF?  START ONE WITH  npm run server', s.h / 2 + 90, 'waiting');
  }
}
