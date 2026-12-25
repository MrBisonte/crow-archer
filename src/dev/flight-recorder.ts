/**
 * The flight recorder: ships the diagnostic log off the page while a human
 * plays, so a freeze arrives as a timestamped JSONL trail instead of a memory.
 *
 * Three pieces, one per way a game can stop:
 *
 * - A once-per-second beat POSTs the run's vitals (`devHooks.pulse()`) plus
 *   everything `log` (src/sim/log.ts) recorded since the last beat to the dev
 *   server's `/__flight` sink (src/dev/flight-sink.ts). If the beats stop with
 *   no goodbye, the main thread hung: the server-side gap IS the freeze
 *   timestamp, and the last beat's trace summary says which frame section to
 *   suspect. The page cannot diagnose a hard hang from inside — it runs no
 *   code — so that one is the sink's to catch.
 * - A watchdog compares the game's own frame clock against this module's
 *   independent requestAnimationFrame counter; `classify` below is the whole
 *   decision table. Its two alarms flush immediately with
 *   `movementBlockers()` attached, so a stuck run names its captor.
 * - `error` / `unhandledrejection` listeners flush immediately, stack attached.
 *
 * Opt-in everywhere, published build included: main.js imports this
 * dynamically only when the URL says `?rec=1`. A public page that recorded
 * every stranger who opened it would be collecting telemetry nobody asked for,
 * so the switch is a deliberate one a monitored session turns on, not a build
 * flag. Where the records go is `flightEndpoint`'s decision, not this module's.
 * It reads the game through `window.__game` rather than importing game.js —
 * the recorder observes the page a player has, it is not part of the sim.
 */

import { log } from '../sim/log';
import type { LogEvent } from '../sim/log';

import { flightEndpoint } from './flight-path';
import {
  NOTICE_VERSION, noticeFontPx, recordingCode, showRecordingNotice,
} from './recording-notice';

/** The build this page came from. vite.config.ts injects it. */
declare const __BUILD_ID__: string;

/** What `devHooks.pulse()` answers once a beat: the run's vitals in one read. */
export interface Pulse {
  readonly state: string;
  readonly mode: string;
  readonly map: string;
  readonly char: string;
  /** Sim seconds; owes progress only in the states `classify` watches. */
  readonly t: number;
  /** The loop's own frame clock, ms. Stalled = loop() has stopped arriving. */
  readonly lastTs: number;
  /** False while a harness drives the clock (devHooks.takeClock). */
  readonly live: boolean;
  /** Hitstop frames still owed — context for the reader of an alarm, not a
   * `classify` input: the streak threshold is the hitstop filter. */
  readonly held: number;
  readonly hp: number;
  readonly kills: number;
  readonly crows: number;
  readonly skels: number;
  readonly soldiers: number;
  readonly arrows: number;
  readonly boss: string | null;
}

/** The stops the page can diagnose from inside. */
export type AlarmClass = 'loop-dead' | 'logic-freeze' | 'no-frames';

/** The states in which the game owes motion: sim time advances (the
 * `gameTime += dt` branches) and frames must render. Gates both `logic-freeze`
 * and `no-frames`, so a screen that never animates by design raises neither. */
const RUNNING_STATES: readonly string[] = ['playing', 'boss_fight'];

/**
 * One watchdog sample against the previous one.
 *
 * 'loop-dead' says the game's frame clock stalled while this module's own
 * requestAnimationFrame kept ticking — the browser is still animating, so the
 * loop itself died (an exception unhooked it). 'no-frames' says nothing
 * animates at all while the tab still claims visible: not the loop's fault,
 * but exactly what a player calls a freeze, so it gets a line rather than
 * silence — an embedded or throttled view (the hidden Browser-pane trap)
 * looks like this, and it raises only in a running state where frames are
 * owed: a static screen is excused. 'logic-freeze' says frames arrive but sim
 * time is stuck during a run with no state change to excuse it. Hitstop looks exactly like that
 * for a sample or two, deliberately: the caller's streak threshold outlasts
 * anything the hitstop ladder can owe, so a held world never alarms — and a
 * world held *forever* still does, which an exemption here would hide.
 *
 * Pure so the table is testable; the caller owns streaks and thresholds.
 */
export function classify(
  prev: Pulse | null,
  cur: Pulse,
  rafTicked: boolean,
  visible: boolean,
): AlarmClass | null {
  if (prev === null || !visible || !cur.live || !prev.live) return null;
  if (cur.lastTs === prev.lastTs) {
    // A dead loop is a fault on any screen: the browser still animates while
    // the game clock does not, so it is never gated. A page-wide stall is only
    // a freeze where the game owes frames; on a static screen (menu, gameover,
    // chooser) no-frames is the screen at rest, so gate it to a running state.
    if (rafTicked) return 'loop-dead';
    return RUNNING_STATES.includes(cur.state) ? 'no-frames' : null;
  }
  if (RUNNING_STATES.includes(cur.state) && cur.state === prev.state && cur.t === prev.t) {
    return 'logic-freeze';
  }
  return null;
}

/** What the recorder needs of `window.__game`; game.js owns the real thing. */
interface GameHooks {
  pulse(): Pulse;
  movementBlockers(): Record<string, unknown>;
  trace(): { level: string; frames: number; spans: Record<string, unknown> };
  setTrace(level: string): string;
}

const BEAT_MS = 1000;
const WATCH_MS = 500;
/** Consecutive suspicious samples before each alarm raises. A dead loop is
 * certain fast; a quiet second of sim time has innocent look-alikes (a long
 * hitstop tail, a modal about to open), so it gets two; a whole page not
 * animating has the most (window occlusion, a dragged tab), so it gets five. */
const ALARM_AFTER: Record<AlarmClass, number> = {
  'loop-dead': 2, 'logic-freeze': 4, 'no-frames': 10,
};
/** Every alarm class. src/dev/flight-schema.ts publishes this list. */
export const ALARM_KINDS: readonly AlarmClass[] = ['loop-dead', 'logic-freeze', 'no-frames'];
/** A beat carries at most this many log events; the rest become a count. */
const MAX_EVENTS_PER_BEAT = 400;
/** After this many straight send failures the sink is gone; stop asking. */
const MAX_SEND_FAILURES = 5;

let started = false;
/** Set by startFlightRecorder, before the first record is sent. */
let updateNotice: (state: string | null, visibleMs: number) => void = () => {};
let hooks: GameHooks | null = null;
let lastEventId = 0;
let rafCount = 0;
let rafSeen = 0;
let failures = 0;
let lastSample: Pulse | null = null;
const streaks: Record<AlarmClass, number> = {
  'loop-dead': 0, 'logic-freeze': 0, 'no-frames': 0,
};

/** Everything `log` holds that has not been shipped yet, watermarked by id. */
function drain(): readonly LogEvent[] {
  const fresh = log.events().filter((e) => e.id > lastEventId);
  const last = fresh[fresh.length - 1];
  if (last !== undefined) lastEventId = last.id;
  return fresh;
}

/** Mints an id for one page load.
 *
 * `crypto.randomUUID` needs a secure context, which localhost is, but a plain
 * http:// LAN address is not. The fallback keeps the recorder working there
 * rather than throwing on boot in the one situation you most want telemetry.
 * It is random from its first character, because the first 8 are the code a
 * player quotes to have a recording deleted.
 */
export function mintClientId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),
    (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** This page load's id, fixed for as long as the page lives. */
const CLIENT_ID = mintClientId();

/** The id every record from this page carries. */
export function clientId(): string {
  return CLIENT_ID;
}

/** Stamps a payload with the page load id.
 *
 * The sink names the file after `cid`, and it is the key of a record in the
 * per-process file too, where several page loads can meet and log event ids
 * restart at 1 on each. Because it is applied here rather than at each call
 * site it rides on every kind, `bye` included, so a goodbye sent after a server
 * restart still reaches the file of its `hello`.
 *
 * The payload wins on collision, so a caller can always be explicit.
 */
export function stamp(payload: Record<string, unknown>): Record<string, unknown> {
  return { cid: CLIENT_ID, ...payload };
}

/** What a record keeps of the page's query string. */
const KEPT_QUERY = '?rec=1';

/**
 * One record as sent, with the page's query string taken out of every text.
 *
 * The notice says a play is published without a name, and `?name=` carries one.
 * The build is one inlined page, so the address is in more than `hello.href`:
 * every frame of a stack trace and the file of an error name it too.
 */
export function encodeRecord(
  payload: Record<string, unknown>, page: { readonly search: string; readonly hash: string },
): string {
  if (page.search === '') return JSON.stringify(payload);
  return JSON.stringify(payload, (_key, value: unknown) => (typeof value === 'string'
    ? value.replaceAll(page.search + page.hash, KEPT_QUERY).replaceAll(page.search, KEPT_QUERY)
    : value));
}

function send(payload: Record<string, unknown>, urgent = false): void {
  if (failures >= MAX_SEND_FAILURES) return;
  const body = encodeRecord(stamp(payload), location);
  // Read per send rather than once at module load: this module is imported by
  // tests in node, where there is no `location` to ask.
  const url = flightEndpoint(location);
  // sendBeacon survives a closing page, which is what `urgent` means here.
  if (urgent && typeof navigator.sendBeacon === 'function'
      && navigator.sendBeacon(url, body)) return;
  void fetch(url, { method: 'POST', body, keepalive: urgent })
    .then((r) => { failures = r.ok ? 0 : failures + 1; })
    .catch(() => { failures += 1; });
}

/** Lazy because boot() assigns `window.__game` and import order is not a
 * contract; the first sighting also turns the tracer and the log floor up to
 * what a monitored session needs. */
function gameHooks(): GameHooks | null {
  if (hooks !== null) return hooks;
  const g = (window as Window & { __game?: unknown }).__game;
  if (g !== null && typeof g === 'object' && typeof (g as GameHooks).pulse === 'function') {
    hooks = g as GameHooks;
    if (hooks.trace().level === 'off') hooks.setTrace('time');
    log.info('recorder', 'flight recorder on', { beatMs: BEAT_MS, watchMs: WATCH_MS });
  }
  return hooks;
}

function raise(kind: AlarmClass, cur: Pulse, h: GameHooks): void {
  log.error('recorder', `${kind} after ${ALARM_AFTER[kind] * WATCH_MS}ms`, kind);
  send({
    kind: 'alarm', class: kind, wall: Date.now(), perf: Math.round(performance.now()),
    pulse: cur, blockers: h.movementBlockers(), trace: h.trace(), events: drain(),
  }, true);
}

function watch(): void {
  const h = gameHooks();
  const visibleMs = document.visibilityState === 'visible' ? WATCH_MS : 0;
  if (h === null) { updateNotice(null, visibleMs); return; }
  const cur = h.pulse();
  updateNotice(cur.state, visibleMs);
  const ticked = rafCount > rafSeen;
  rafSeen = rafCount;
  const alarm = classify(lastSample, cur, ticked, document.visibilityState === 'visible');
  lastSample = cur;
  for (const kind of ALARM_KINDS) {
    if (alarm !== kind) { streaks[kind] = 0; continue; }
    streaks[kind] += 1;
    // Fires once at the threshold, not every sample after it; the streak
    // resets when the condition clears, which re-arms the alarm.
    if (streaks[kind] === ALARM_AFTER[kind]) raise(kind, cur, h);
  }
}

function beat(): void {
  const h = gameHooks();
  const fresh = drain();
  const dropped = Math.max(0, fresh.length - MAX_EVENTS_PER_BEAT);
  send({
    kind: 'beat', wall: Date.now(), perf: Math.round(performance.now()),
    raf: rafCount, vis: document.visibilityState,
    pulse: h === null ? null : h.pulse(),
    events: dropped > 0 ? fresh.slice(-MAX_EVENTS_PER_BEAT) : fresh,
    ...(dropped > 0 ? { dropped } : {}),
  });
}

function installErrorHooks(): void {
  window.addEventListener('error', (e) => {
    log.error('window', String(e.message), 'uncaught', { file: e.filename, line: e.lineno });
    send({
      kind: 'err', wall: Date.now(), msg: String(e.message),
      stack: e.error instanceof Error ? e.error.stack : undefined, events: drain(),
    }, true);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason instanceof Error ? e.reason : new Error(String(e.reason));
    log.error('window', reason.message, 'unhandled-rejection');
    send({
      kind: 'err', wall: Date.now(), msg: reason.message, stack: reason.stack,
      events: drain(),
    }, true);
  });
}

/** The first record of a page load. */
export function helloPayload(
  page: { readonly href: string; readonly ua: string; readonly dpr: number },
  wall: number,
): Record<string, unknown> {
  return { kind: 'hello', wall, ...page, build: __BUILD_ID__, notice: NOTICE_VERSION };
}

export function startFlightRecorder(): void {
  if (started) return;
  started = true;
  // First, and allowed to throw: a page that cannot show the notice must not
  // record, and nothing has been sent or hooked at this point.
  updateNotice = showRecordingNotice(
    document, recordingCode(CLIENT_ID), noticeFontPx(innerWidth, screen.width),
  );
  installErrorHooks();
  // Debug is the floor a human testing session wants — src/sim/log.ts says so
  // — and it is what makes the per-second trace summary and the EventBus feed
  // start landing in the ring this module drains.
  log.setLevel('debug');
  document.addEventListener('visibilitychange', () => {
    log.info('recorder', `tab ${document.visibilityState}`);
  });
  // A goodbye separates "closed the tab" from "the tab died": a hang sends
  // nothing, so a log that ends without one ended the bad way.
  window.addEventListener('pagehide', () => {
    send({ kind: 'bye', wall: Date.now(), events: drain().slice(-100) }, true);
  });
  const tick = (): void => { rafCount += 1; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  setInterval(watch, WATCH_MS);
  setInterval(beat, BEAT_MS);
  send(helloPayload(
    { href: location.href, ua: navigator.userAgent, dpr: devicePixelRatio }, Date.now(),
  ));
}
