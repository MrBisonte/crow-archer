// Follows the flight-recorder logs in a directory and prints one line per thing worth
// a human's (or a monitoring agent's) attention: alarms, uncaught errors,
// page hellos and goodbyes, state transitions — and a HANG line of its own
// when the beats stop mid-run, which is the one failure the page cannot
// report because it is no longer running code. Beats themselves stay silent,
// so the output volume is "events", not "telemetry".
//
// Usage: node scripts/flight-watch.mjs [logDir]   (default: _flightlogs)
// Pairs with src/dev/flight-files.ts, which names what this reads: one file per
// page load, so every open page is a file of its own and all of them are
// followed. Each line starts with the first 8 characters of the page load id.

import { openSync, readSync, closeSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const POLL_MS = 500;
/** Beats come every second; this much silence mid-run is a hang. */
const HANG_AFTER_MS = 3500;
/** A gap wider than this is a stale log replayed on attach, not a live stall:
 * beats are seconds old at most while a page runs, so an old trailing gap is
 * history and must not raise HANG. This is the fix for the overnight false
 * alarm — a dev server left running writes a log whose last beat is hours old,
 * and following it from the start once looked exactly like a fresh hang. */
const STALE_MS = 30000;
const RUNNING_STATES = ['playing', 'boss_fight'];

const dir = process.argv[2] ?? '_flightlogs';

/** One entry per file, by name. Filled by the first poll that finds a file. */
const followed = new Map();

function follower(name, offset) {
  return {
    tag: /_([0-9A-Za-z-]{8})[0-9A-Za-z-]*\.jsonl$/.exec(name)?.[1] ?? '',
    offset,
    partial: '',
    lastBeatSrv: 0,     // the last beat's OWN server timestamp, not read time
    lastBeatVis: null,  // 'visible' | 'hidden' — a hidden tab beats ~1/min
    lastState: null,    // pulse.state of the last beat
    hangSaid: false,
  };
}

function stamp() {
  return new Date().toTimeString().slice(0, 8);
}

function say(line, f) {
  console.log(`[${stamp()}] ${f?.tag ? `${f.tag} ` : ''}${line}`);
}

/** Every log with its size and last write; empty while the sink has written none. */
function logs() {
  let names;
  try { names = readdirSync(dir).filter((n) => n.endsWith('.jsonl')); }
  catch { return []; }
  return names.flatMap((name) => {
    const s = statSync(join(dir, name), { throwIfNoEntry: false });
    return s === undefined ? [] : [{ name, size: s.size, mtimeMs: s.mtimeMs }];
  });
}

/** Attaching replays the newest file from its start and takes every other one
 * from its end. A file that appears later is read from its start. */
function attach(found) {
  const newest = found.reduce((a, b) => (b.mtimeMs > a.mtimeMs ? b : a));
  for (const { name, size } of found) {
    followed.set(name, follower(name, name === newest.name ? 0 : size));
  }
  say(`following ${join(dir, newest.name)}`);
}

function handle(rec, f) {
  const k = rec.kind;
  if (k === 'beat') {
    f.lastBeatSrv = rec.srv ?? Date.now();
    f.lastBeatVis = rec.vis ?? 'visible';
    if (rec.pulse) f.lastState = rec.pulse.state;
    if (f.hangSaid) { say('beats resumed', f); f.hangSaid = false; }
    for (const e of rec.events ?? []) {
      if (e.source === 'transitionTo') say(`state ${e.message}`, f);
      if (e.level === 'error') say(`ERROR ${e.source}: ${e.message}`, f);
    }
    return;
  }
  if (k === 'alarm') {
    const p = rec.pulse ?? {};
    say(`ALARM ${rec.class} — state=${p.state} t=${p.t} held=${p.held} map=${p.map} char=${p.char}`, f);
    return;
  }
  if (k === 'err') { say(`UNCAUGHT ${rec.msg}`, f); return; }
  if (k === 'hello') { say(`page connected: ${rec.href}`, f); f.lastState = null; return; }
  if (k === 'bye') { say('page closed (clean goodbye)', f); f.lastState = null; f.hangSaid = false; return; }
}

function readNew() {
  const found = logs();
  if (found.length === 0) return;
  if (followed.size === 0) attach(found);
  for (const { name, size } of found) {
    if (!followed.has(name)) {
      followed.set(name, follower(name, 0));
      say(`following ${join(dir, name)}`);
    }
    const f = followed.get(name);
    if (size > f.offset) readFrom(join(dir, name), size, f);
  }
}

/** Handles what one file gained since the last read. */
function readFrom(path, size, f) {
  const fd = openSync(path, 'r');
  const buf = Buffer.alloc(size - f.offset);
  readSync(fd, buf, 0, buf.length, f.offset);
  closeSync(fd);
  f.offset = size;
  const lines = (f.partial + buf.toString('utf8')).split('\n');
  f.partial = lines.pop() ?? '';
  for (const line of lines) {
    if (line.trim() === '') continue;
    try { handle(JSON.parse(line), f); }
    catch { say(`unparsable line: ${line.slice(0, 80)}`, f); }
  }
}

/**
 * Should a HANG line fire now? Pure, so the freshness gate has a test.
 *
 * A hang is a LIVE stream going quiet, so the gap is measured from the last
 * beat's own server timestamp (`srv`), never from when this process read the
 * line. Two guards keep it honest: the last beat must be `visible` (a hidden
 * tab is throttled to roughly one beat a minute and its long gaps are not a
 * hang), and the gap must sit under STALE_MS (an old trailing gap is a log
 * replayed on attach, not a stall happening now).
 */
function hangDue({ now, lastBeatSrv, lastBeatVis, lastState, hangSaid }) {
  if (hangSaid || lastBeatSrv === 0) return false;
  if (lastBeatVis !== 'visible') return false;
  if (!RUNNING_STATES.includes(lastState)) return false;
  const gap = now - lastBeatSrv;
  // ponytail: a gap window, not visibilitychange tracking. A tab that goes
  // hidden between two visible beats can still trip one HANG?/beats-resumed
  // pair inside the ~60s before its first hidden beat lands; wire the log's
  // 'tab hidden' event in to disarm sooner if that noise ever matters.
  return gap > HANG_AFTER_MS && gap < STALE_MS;
}

function checkHang(f) {
  if (!hangDue({ now: Date.now(), ...f })) return;
  f.hangSaid = true;
  const quiet = (Date.now() - f.lastBeatSrv) / 1000;
  say(`HANG? no beat for ${quiet.toFixed(1)}s mid-run — main thread likely hung; last state=${f.lastState}`, f);
}

/** One runnable check for the freshness gate: `node flight-watch.mjs --selftest`. */
function selfTest() {
  const R = 'boss_fight', now = 1_000_000;
  const cases = [
    ['fires on a fresh visible gap', { lastBeatSrv: now - 4000, lastBeatVis: 'visible', lastState: R, hangSaid: false }, true],
    ['silent on a stale replayed tail', { lastBeatSrv: now - 7 * 3600 * 1000, lastBeatVis: 'visible', lastState: R, hangSaid: false }, false],
    ['silent on a throttled hidden tab', { lastBeatSrv: now - 4000, lastBeatVis: 'hidden', lastState: R, hangSaid: false }, false],
    ['silent under the threshold', { lastBeatSrv: now - 1000, lastBeatVis: 'visible', lastState: R, hangSaid: false }, false],
    ['silent off a run', { lastBeatSrv: now - 4000, lastBeatVis: 'visible', lastState: 'menu', hangSaid: false }, false],
    ['no repeat once said', { lastBeatSrv: now - 4000, lastBeatVis: 'visible', lastState: R, hangSaid: true }, false],
  ];
  let bad = 0;
  for (const [name, arg, want] of cases) {
    const got = hangDue({ now, ...arg });
    if (got === want) { console.log(`ok   ${name}`); }
    else { console.error(`FAIL ${name}: want ${want}, got ${got}`); bad++; }
  }
  process.exit(bad === 0 ? 0 : 1);
}

if (process.argv.includes('--selftest')) selfTest();

say(`watching ${dir} for flight logs`);
setInterval(() => { readNew(); for (const f of followed.values()) checkHang(f); }, POLL_MS);
