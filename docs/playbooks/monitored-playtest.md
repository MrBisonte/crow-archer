# Monitored playtests

This page is the operating manual for the flight recorder: how to run a
recorded playtest, the complete wire format of the log it produces, how each
kind of stop appears in that log, and what a fresh session needs to resume
the work. The design rationale (why beats, why a server stamp, which halves
live where) is in
[architecture.md](../architecture.md#the-flight-recorder) and is not repeated
here.

The recorder found two shipped bugs on its first day of use (2026-08-30):
a frame-loop crash in `PathScheduler.invalidateThrough` and a latched WASD
key. Both were diagnosed from log lines of the kinds documented below.

## Overview

The system has five parts. There are two sinks, not one: the recorder ships in
the published build now, so a session can be recorded from a page a developer's
machine did not serve.

| Part | File | Role |
|---|---|---|
| recorder | `src/dev/flight-recorder.ts` | Runs in the game page. Sends telemetry once per second and raises alarms. |
| dev sink | `src/dev/flight-sink.ts` | A vite dev-server plugin. Answers `/__flight` under `npm run dev`. |
| deployed sink | `src/server/index.ts` | The same route on the production server, for the published build. |
| flight log | `session-<first record>_<cid>.jsonl` | One page load. One JSON object per line. |
| watcher | `scripts/flight-watch.mjs` | Follows the logs that grow and prints one line per notable record. |

```mermaid
flowchart LR
  page["game page<br/>src/dev/flight-recorder.ts"] -->|"POST /__flight<br/>beat 1/s, alarm, err, bye"| sink["a sink: the vite dev server,<br/>or src/server/index.ts"]
  sink -->|"append line, add srv stamp"| log["session-(first record)_(cid).jsonl"]
  log --> watch["scripts/flight-watch.mjs"]
  watch -->|"one line per event"| reader["terminal, or an agent monitor"]
```

`src/dev/flight-path.ts` is the one home for everything the three have to
agree on: the endpoint path `/__flight`, the 1 MB body cap, and `toRecord`,
which makes the line a sink writes. `src/dev/flight-files.ts` picks the file
that line goes to, for both sinks. `flight-path.ts` also decides the address a
page posts to: relative wherever the page came from a server, and the deployed server by name
from GitHub Pages, which serves the game and answers no route of its own.

### Topology

The complete system, producers to consumers:

```
+------------------------- game page, opted in with ?rec=1 -------------------+
|                                                                             |
|  producers                          src/sim/log.ts                          |
|    game.js transitionTo()   info --+                                        |
|    EventBus, every emit    debug --+--> Logger ring, 500 entries            |
|    logTraceSummary, 1/s    debug --+    {id, level, timestamp, source,      |
|    route invalidation      debug --+     message, code?, data?}             |
|    window error hooks      error --+           |                            |
|    recorder lifecycle   info/err --+           |  drained by id watermark   |
|                                                v                            |
|  window.__game.pulse() ----------->  src/dev/flight-recorder.ts             |
|    state, t, lastTs, counts          |  beat timer  1000 ms -> beat         |
|                                      |  watchdog     500 ms -> classify     |
|  own requestAnimationFrame  ------>  |     -> alarm, once per episode       |
|    the page-alive reference          |  error hooks         -> err          |
|                                      |  pagehide            -> bye          |
+--------------------------------------+--------------------------------------+
                                       |
                    fetch POST /__flight      (beat)
                    sendBeacon /__flight      (alarm, err, bye; survives
                                               page unload)
                    one JSON object per request; the sender goes quiet
                    after 5 consecutive failures
                                       |
                                       v
+------------------------------- a sink --------------------------------------+
|  src/dev/flight-sink.ts   vite plugin, apply 'serve'; absent from builds    |
|  src/server/index.ts      the same route on the deployed server             |
|    /__flight:  non-POST -> 405, body over 1 MB -> dropped, non-object       |
|    JSON -> 400, else wrap {...body, srv: Date.now()} -> 204                 |
|    deployed only: an Origin off the allowlist -> 403, an allowed one is     |
|    echoed back as access-control-allow-origin                               |
|    append one line -> <log dir>/session-<first record>_<cid>.jsonl          |
+--------------------------------------+--------------------------------------+
                                       |
                                       |  poll every 500 ms: read what each
                                       |  *.jsonl gained since the last poll
                                       v
+------------------------------- consumers -----------------------------------+
|  scripts/flight-watch.mjs  (npm run flight:watch)                           |
|    prints hello, bye, transitions, alarms, uncaught errors;                 |
|    emits HANG? after 3.5 s without a beat while the last state was a run    |
|  an agent monitor wrapping the same script: one notification per line       |
|  ad-hoc readers: the commands in the section "Reading a log"                |
+-----------------------------------------------------------------------------+
```

Component notes, top to bottom:

- The six producers write into one shared `Logger` instance
  (`src/sim/log.ts`). The `EventBus` subscription is registered at module
  load by `attachToEvents`; it costs nothing until the recorder raises the
  log floor to `debug`.
- The recorder polls `devHooks.pulse()` for game state and keeps its own
  `requestAnimationFrame` counter as the page-alive reference. It never
  imports `game.js`; it reads `window.__game`.
- Beats use `fetch` with `keepalive`. Alarms, errors and the goodbye prefer
  `navigator.sendBeacon`, which the browser completes even while the page
  unloads. Both carry one JSON object per request. Both send a bare string
  with no custom header, so a cross-origin post is a CORS "simple request"
  and no browser preflights it — there is no `OPTIONS` handler and none is
  owed. What a cross-origin page does need is the allow-origin header coming
  back: without it `fetch` rejects, the recorder counts a failure, and after
  five it stops sending.
- A sink is the only writer of its log file. It answers 405 to non-POST,
  400 to a body that is not a JSON object, and 204 on append. It creates the
  log directory on first use. The deployed one additionally refuses an
  `Origin` outside its allowlist — `PAGES_ORIGIN` and `SERVER_ORIGIN` in
  `src/net/server-url.ts`, which is where the client reads them too — because
  an open sink on a public URL is a file anyone can fill.
- The watcher keeps one read offset per file and nothing across restarts. On
  attach it reads the newest file from the start, so its first burst is
  history. It takes every other file from its end.

## Running a monitored session

1. Create a worktree for the branch under test and arm the git hooks. Hooks
   are per-worktree; a fresh worktree starts unguarded.

   ```bash
   git -C <repo> worktree add .claude/worktrees/<name> <branch>
   ```

   ```bash
   cd <repo>/.claude/worktrees/<name> && npm install && npm run hooks:install
   ```

   where
   - `<repo>` is the clone root, the directory holding `package.json`.
   - `<name>` is the worktree directory name.
   - `<branch>` is the branch to serve.

2. Start the dev server. The sink rides inside it; no second process exists.

   ```bash
   npm run dev -- --port 8090 --strictPort
   ```

   Any free port works. `--strictPort` makes vite fail instead of moving to
   another port, which matters when a player is about to be handed the URL.
   At startup the server prints `flight sink: <directory>`. Each page load
   gets a file of its own there.

3. Hand the player the URL **with `?rec=1` on it**. The recorder is off
   unless that parameter says otherwise, in every build — a page handed out
   without it records nothing, which is the point: a public link should not
   collect telemetry from whoever opens it. The page tells the player that the
   play is recorded and published; see
   [The publication notice](#the-publication-notice).

4. Optionally follow the log live:

   ```bash
   npm run flight:watch
   ```

   The watcher prints one line per alarm, uncaught error, state transition,
   page connect and page goodbye, plus a `HANG?` line of its own when beats
   stop during a run. An agent runs the same script as a background monitor
   and receives one notification per line.

> **Note.** Two open pages are two files. The watcher follows both, detects a
> gap in each one separately, and starts each line with the first 8 characters
> of the page load id.

> **Note.** The watcher reads the newest `.jsonl` file in the directory from
> the start when it attaches. The first burst of output after attaching is
> history, not live traffic.

> **Note.** When a harness drives the page instead of a human: a hidden
> Browser pane starves `requestAnimationFrame` while
> `document.visibilityState` still reports `visible`. The recorder
> classifies that state as `no-frames`. To run the real loop in such a pane,
> execute `setInterval(() => __game.frame(16.7), 16)` in the page.
> `devHooks.frame()` keeps `pulse.live` true, so the watchdogs stay armed;
> `devHooks.takeClock()` sets it false and stands them down.

## The flight log

A sink writes one file per page load, `session-<first record>_<cid>.jsonl`.
`<first record>` is the receive time of its first record in ISO format, with
`:` and `.` replaced by `-`. `<cid>` is the page load id. A page load that
outlives the server continues the same file after the restart. A file with no
write for 60 minutes is closed. A record that comes after that starts a new file
for the same page load, so a page load can have more than one. The new file has
no `hello` unless the page sends one.

| Case | File |
|---|---|
| `cid` matches `^[0-9A-Za-z-]{8,64}$` | `session-2026-12-25T01-02-03-456Z_06c7a45a-a550-468f-836b-729691f60b54.jsonl` |
| no `cid`, or any other value | `session-<process start>.jsonl`, one per server process |
| a new page load when 2000 page load files exist | `session-<process start>.jsonl` |

The limit is `MAX_PAGE_LOADS` in `src/dev/flight-files.ts`. It bounds what a
sender of made-up ids can use: 2000 small files on the volume and 2000 index
entries in memory. The hourly limits below set how fast a sender gets there. The server counts the files when it receives its first
record, so files deleted by hand count until the next restart. Recordings made
before one file per page load have the `session-<process start>.jsonl` name.

The deployed server also limits what it takes in an hour
(`src/server/flight-budget.ts`). Over a limit it answers 429 and writes nothing.
The page stops sending after five refusals in a row, so it needs a reload to
record again.

| Limit in one hour | One sender | All senders |
|---|---|---|
| data | 10 MB | 30 MB |
| different page loads | 30 | 90 |

One recorded page sends about 3.6 MB an hour. A sender is one IPv4 address or
one IPv6 /64. The address comes from the header that `CLIENT_ADDRESS_HEADER`
names, set in `fly.toml`. The server keeps it in memory for the hour and never
writes it to a file. The dev server has no such limits.

Where a file lands depends on which sink took the record.

| Sink | Directory |
|---|---|
| vite dev server | `_flightlogs/` beside `package.json`. Gitignored. |
| deployed server | `$FLIGHT_LOG_DIR`, a Fly volume mounted at `/data/flightlogs` so the log survives a restart (`fly.toml`). Unset, it falls back to `_flightlogs/` beside the process. |

Each line is one JSON object: the body of one POST from the page, plus one
field the sink adds.

- `srv` (number, ms since epoch) is the server's receive time. The sink
  overwrites any client-sent `srv`. This is the one timestamp the page
  cannot produce, so a gap between consecutive `srv` values is measured on
  a clock that keeps running when the page hangs.

Four clocks appear in the file.

| Field | Type | Unit | Set by | Use |
|---|---|---|---|---|
| `srv` | number | ms epoch | sink, at receive | ordering; hang detection by gap |
| `wall` | number | ms epoch | page, `Date.now()` | matching a human report ("it broke around 17:14") |
| `perf` | number | ms | page, `performance.now()`, rounded | monotonic page-relative time |
| `events[].timestamp` | number | ms epoch | logger, at record | ordering events inside a second |

### Record kinds

The wire is JSON, so the types below are the closest SQL equivalents:
`bigint` for ms-epoch integers, `double` for floats, `varchar(n)` where a
closed value set bounds the length (n is the longest member), `text` where
nothing does, and `json` for free structure. `PK` marks the real key, `cid`,
which every record carries and which ties one page load's records together. The
remaining size bounds are the array caps on the relations and the sink's
1,000,000-byte limit per line (`MAX_BODY_BYTES` in `src/dev/flight-path.ts`).

```mermaid
erDiagram
  hello {
    varchar(36) cid PK "page load id"
    bigint srv "sink receive time, ms epoch"
    bigint wall "page clock, ms epoch"
    text href "page URL, query string reduced to ?rec=1"
    text ua "user agent"
    double dpr "device pixel ratio"
    text build "package version + short commit; optional"
    int notice "version of the publication notice; optional"
  }
  beat {
    varchar(36) cid PK "page load id"
    bigint srv "sink receive time, ms epoch"
    bigint wall "page clock, ms epoch"
    bigint perf "performance.now, ms, rounded"
    int raf "recorder rAF count"
    varchar(7) vis "visible or hidden"
    int dropped "events discarded; optional"
  }
  alarm {
    varchar(36) cid PK "page load id"
    bigint srv "sink receive time, ms epoch"
    bigint wall "page clock, ms epoch"
    bigint perf "performance.now, ms, rounded"
    varchar(11) class "loop-dead, logic-freeze, no-frames"
  }
  err {
    varchar(36) cid PK "page load id"
    bigint srv "sink receive time, ms epoch"
    bigint wall "page clock, ms epoch"
    text msg "error message"
    text stack "stack trace; optional"
  }
  bye {
    varchar(36) cid PK "page load id"
    bigint srv "sink receive time, ms epoch"
    bigint wall "page clock, ms epoch"
  }
  beat ||--o| Pulse : "pulse; null before boot"
  beat ||--o{ LogEvent : "events, 0 to 400"
  alarm ||--|| Pulse : "pulse"
  alarm ||--|| Blockers : "blockers"
  alarm ||--|| Trace : "trace"
  alarm ||--o{ LogEvent : "events"
  err ||--o{ LogEvent : "events"
  bye ||--o{ LogEvent : "events, last 100"
  hello ||--o{ beat : "cid"
  hello ||--o{ alarm : "cid"
  hello ||--o{ err : "cid"
  hello ||--o| bye : "cid"
```

The nested objects, fully typed:

```mermaid
erDiagram
  Pulse {
    varchar(13) state "one of the 15 appStates"
    varchar(5) mode "brawl, waves, siege"
    varchar map "a MAP_KINDS value"
    varchar(6) char "archer, wizard, knight, ranger, sapper"
    double t "sim seconds, 3 decimals"
    bigint lastTs "loop frame clock, ms"
    boolean live "false under a harness clock"
    int held "hitstop frames owed"
    int hp "player hit points"
    int kills "kills this run"
    int crows "crows array length"
    int skels "skeletons array length"
    int soldiers "soldiers array length"
    int arrows "player projectile count"
    varchar(11) boss "boss kind; null when none"
  }
  LogEvent {
    int id PK "monotonic from 1 per page session"
    varchar(5) level "debug, info, warn, error"
    bigint timestamp "ms epoch at record time"
    varchar source "caller name, for example EventBus"
    text message "freeform"
    varchar code "kebab tag; only on error; optional"
    json data "structured context; optional"
  }
  Blockers {
    double frozen "freeze seconds left on the player"
    boolean charging "knight wind-up active"
    double dashing "knight dash seconds left"
    boolean buried "player does not fit at its position"
    boolean snipeKeyHeld "snipe key currently down"
    varchar snipeKeyName "default Shift"
    json heldKeys "array of names down in the keys map"
    double x "player x, px"
    double y "player y, px"
    varchar(13) state "as in Pulse"
    varchar(6) char "as in Pulse"
    varchar map "as in Pulse"
  }
  Trace {
    varchar(4) level "off, time, ops"
    int frames "held frames, 0 to 120"
  }
  SpanStats {
    varchar(8) span_name PK "sim, tiles, fog, bodies, vignette, hud"
    double ms "mean ms per frame"
    double msMax "worst single frame, ms"
    double fillRect "mean call count; 0 unless ops"
    double drawImage "mean call count; 0 unless ops"
    double fill "mean call count; 0 unless ops"
    double stroke "mean call count; 0 unless ops"
    double px "mean fill area, px; 0 unless ops"
  }
  Trace ||--|{ SpanStats : "spans, keyed by span_name"
```

| `kind` | Sent when | Fields beyond `srv` and `kind` |
|---|---|---|
| `hello` | page session starts | `wall`, `href`, `ua`, `dpr`, `build`, `notice` |
| `beat` | once per second | `wall`, `perf`, `raf`, `vis`, `pulse`, `events`, `dropped` |
| `alarm` | a watchdog classifies a stop | `class`, `wall`, `perf`, `pulse`, `blockers`, `trace`, `events` |
| `err` | uncaught error or unhandled rejection | `wall`, `msg`, `stack`, `events` |
| `bye` | `pagehide` fires (close, reload, navigate) | `wall`, `events` |

### cid, the page load id

Every record carries `cid`, a string minted once when the recorder starts and
constant for as long as that page lives.

A sink names the file after it. It also tells page loads apart in a
per-process file, which can hold several, while the log ring's event ids
restart at 1 on each of them.

`cid` is applied in `send`, so it rides on every kind including `bye`. A page
that outlives the server therefore continues its own file.

The first 8 characters are the recording code: the player sees it, and quotes
it to have the recording deleted.

`crypto.randomUUID` is used where the context is secure, which localhost is. A
plain http:// LAN address is not, and there the recorder makes 32 random hex
digits with `crypto.getRandomValues` rather than throwing on boot.

### hello

- `cid` (string) is the page load id, as above. Present on every kind.
- `href` (string) is `location.href` of the page, with the query string reduced
  to `?rec=1`. The same goes for every other text in a record, stack traces
  included, because `?name=` holds the player's name. Recordings made before
  this rule can hold the full address.
- `ua` (string) is `navigator.userAgent`.
- `dpr` (number) is `devicePixelRatio`.
- `build` (string) is the package version, `+`, and the short commit. It ends
  in `+unknown` when the build found no commit. The dev server names the commit
  it started on. Absent on recordings made before the field existed.
- `notice` (integer) is the version of the publication notice the player saw.
  Absent on recordings made before the notice existed.

```json
{"cid": "6f1c2f0e-6d1b-4f43-9a2c-0c9c2b8f1a55",
 "kind": "hello",
 "wall": 1788101911786,
 "href": "http://localhost:8090/",
 "ua": "Mozilla/5.0 ...",
 "dpr": 1,
 "build": "0.1.0+5945a17",
 "notice": 1,
 "srv": 1788101911788}
```

### beat

- `raf` (number) is the recorder's own `requestAnimationFrame` counter. It
  is independent of the game loop. It is the reference the watchdog uses to
  decide whether the page as a whole is animating.
- `vis` (string) is `document.visibilityState`: `visible` or `hidden`.
- `pulse` (object or null) is the game state snapshot defined below. It is
  null only before `boot()` has attached `window.__game`.
- `events` (array of LogEvent) is everything the diagnostic log recorded
  since the previous drain, at most 400 entries.
- `dropped` (number, optional) is present when more than 400 events were
  pending; it counts the entries that were discarded, oldest first.

A real beat from a boss fight, second event abridged:

```json
{"kind":"beat","wall":1788102822416,"perf":45313,"raf":8097,"vis":"visible",
 "pulse":{"state":"boss_fight","mode":"brawl","map":"forest","char":"ranger",
          "t":35.133,"lastTs":45311,"live":true,"held":0,"hp":8,"kills":10,
          "crows":6,"skels":0,"soldiers":0,"arrows":3,"boss":"crowking"},
 "events":[{"id":126,"level":"info","timestamp":1788102821670,
            "source":"transitionTo",
            "message":"boss_entrance -> boss_fight",
            "data":{"prev":"boss_entrance","next":"boss_fight",
                    "gameMode":"brawl","mapKind":"forest"}}],
 "srv":1788102822417}
```

### pulse

Produced by `devHooks.pulse()` in `src/legacy/game.js`. Appears in `beat`
and `alarm`.

| Field | Type | Meaning |
|---|---|---|
| `state` | string | current `appState` |
| `mode` | string | game mode: `brawl`, `waves`, `siege` |
| `map` | string | map kind, for example `forest` |
| `char` | string | selected character: `archer`, `wizard`, `knight`, `ranger`, `sapper` |
| `t` | number | sim seconds, 3 decimals |
| `lastTs` | number | the game loop's frame clock, ms, rounded |
| `live` | boolean | false while a harness holds the clock |
| `held` | number | hitstop frames still owed |
| `hp` | number | player hit points |
| `kills` | number | kill count this run |
| `crows` | number | length of the `crows` array |
| `skels` | number | length of the `skeletons` array |
| `soldiers` | number | length of the `soldiers` array |
| `arrows` | number | length of the player projectile array |
| `boss` | string or null | boss kind, null when none is spawned |

- `state` takes the values the render dispatch in `game.js` branches on:
  `menu`, `charselect`, `mapselect`, `controls`, `playing`, `stage_intro`,
  `boss_entrance`, `boss_fight`, `paused`, `chooser`, `inventory`,
  `talents`, `gameover`, `win`, `multiplayer`.
- `t` advances only in `playing` and `boss_fight`; every other state holds
  it. A stuck `t` outside those states is normal.
- `lastTs` is the timestamp of the most recent `loop()` call. If it stops
  changing, the loop has stopped running.
- `live` is set false by `devHooks.takeClock()` and never by gameplay. The
  watchdogs stand down while it is false.
- `held` drains by one per fixed step. Values above the hitstop ladder's
  maximum indicate a bug, not a long effect.
- `boss` values observed: `crowking`, `dark_archer`, `dark_knight`,
  `minotaur`.

### events entries (LogEvent)

The entries are the ring buffer of the shared logger in `src/sim/log.ts`,
drained incrementally: the recorder remembers the highest `id` it shipped
and sends only newer entries. The ring holds 500 entries; an unshipped
overflow is lost oldest first.

| Field | Type | Meaning |
|---|---|---|
| `id` | number | monotonic per page session, from 1; resets on reload |
| `level` | string | `debug`, `info`, `warn`, `error` |
| `timestamp` | number | ms epoch at record time |
| `source` | string | the caller's name for itself |
| `message` | string | human-readable event text |
| `code` | string, optional | machine-checkable tag, set only on `error` entries |
| `data` | object, optional | structured context |

Sources observed in practice:

| `source` | Level | Carries |
|---|---|---|
| `transitionTo` | info | every `appState` change, with `prev`, `next`, `gameMode`, `mapKind` |
| `EventBus` | debug | every gameplay event; `message` is the event type, `data` its payload |
| `trace` | debug | once per second, the frame tracer's per-section rows and the worst section |
| `path` | debug | a terrain change dropped cached routes; `data` has `r`, `c`, `dropped` |
| `recorder` | info, error | recorder lifecycle, tab visibility changes, alarms |
| `window` | error | uncaught errors, with file and line in `data` |

Two real entries:

```json
{"id": 4, "level": "info", "timestamp": 1788101933171,
 "source": "transitionTo", "message": "menu -> playing",
 "data": {"prev": "menu", "next": "playing",
          "gameMode": "brawl", "mapKind": "forest"}}
```

```json
{"id": 3, "level": "debug", "timestamp": 1788101913262,
 "source": "trace", "message": "1 frames",
 "data": {"map": "forest", "worst": "sim",
          "rows": ["sim   0.10ms   max 0.10   0 fill   0 img   0.00Mpx"]}}
```

### alarm

- `class` (string) is one of `loop-dead`, `logic-freeze`, `no-frames`. The
  section "Stop classification" defines each.
- `pulse` is the snapshot at the moment the alarm raised.
- `blockers` (object) is `devHooks.movementBlockers()`:

  | Field | Type | Meaning |
  |---|---|---|
  | `frozen` | number | seconds of freeze effect remaining on the player |
  | `charging` | boolean | knight charge wind-up active |
  | `dashing` | number | knight dash timer, seconds |
  | `buried` | boolean | the player does not fit at its own position |
  | `snipeKeyHeld` | boolean | the snipe key is currently down |
  | `snipeKeyName` | string | which key that is, default `Shift` |
  | `heldKeys` | string array | every name currently down in the `keys` map |
  | `x`, `y` | number | player position, px |
  | `state`, `char`, `map` | string | as in `pulse` |

  `heldKeys` is the field that exposes a latched key: a name listed here
  that the player is not physically holding.

- `trace` (object) is the frame tracer readout: `level` (string: `off`,
  `time`, `ops`), `frames` (number of frames held, at most 120), and
  `spans`, an object keyed by section name. The sections, in frame order:
  `sim`, `tiles`, `fog`, `bodies`, `vignette`, `hud`. Each holds:

  | Field | Type | Meaning |
  |---|---|---|
  | `ms` | number | mean milliseconds per frame over the held frames |
  | `msMax` | number | worst single frame, ms |
  | `fillRect`, `drawImage`, `fill`, `stroke` | number | mean canvas call counts; zero unless level is `ops` |
  | `px` | number | mean fill area, px; zero unless level is `ops` |

- `events` is a drain, as in `beat`.

A real alarm, `spans` and later events elided:

```json
{"kind":"alarm","class":"loop-dead","wall":1788102842916,"perf":65813,
 "pulse":{"state":"boss_fight","t":53.85,"lastTs":64488,"live":true,
          "held":0,"boss":"crowking","...":"..."},
 "blockers":{"frozen":0,"charging":false,"dashing":0,"buried":false,
             "snipeKeyHeld":false,"snipeKeyName":"Shift","heldKeys":[],
             "x":678.87,"y":190.09,
             "state":"boss_fight","char":"ranger","map":"forest"},
 "trace":{"level":"time","frames":120,"spans":"..."},
 "events":[{"id":280,"level":"error","timestamp":1788102842916,
            "source":"recorder",
            "message":"loop-dead after 1000ms","code":"loop-dead"}],
 "srv":1788102842917}
```

### err

- `msg` (string) is the error message.
- `stack` (string, optional) is the stack trace when the error object
  carried one; absent for unhandled rejections of non-Error values.
- `events` is a drain, as in `beat`.

The line that identified the brawl freeze, stack abridged to two frames:

```json
{"kind":"err","wall":1788102841592,
 "msg":"Uncaught TypeError: Cannot read properties of undefined (reading 'length')",
 "stack":"TypeError ... at invalidateThrough (pathfinding.ts:67:30) ...",
 "srv":1788102841594}
```

### bye

- `events` is the final drain, capped at the last 100 entries because the
  goodbye is sent with `navigator.sendBeacon`, which limits payload size.

```json
{"kind":"bye","wall":1788102120910,"events":[],"srv":1788102120912}
```

> **Note.** A `bye` means the page left on purpose (close, reload,
> navigation). A log that ends without one ended abnormally. `pagehide` can
> be skipped when a browser process is killed outright, so treat a missing
> `bye` as strong evidence, not proof.

### Timing constants

| Constant | Value | Defined in |
|---|---|---|
| beat interval | 1000 ms | `flight-recorder.ts` `BEAT_MS` |
| watchdog sample interval | 500 ms | `flight-recorder.ts` `WATCH_MS` |
| alarm streak, `loop-dead` | 2 samples (1 s) | `flight-recorder.ts` `ALARM_AFTER` |
| alarm streak, `logic-freeze` | 4 samples (2 s) | `flight-recorder.ts` `ALARM_AFTER` |
| alarm streak, `no-frames` | 10 samples (5 s) | `flight-recorder.ts` `ALARM_AFTER` |
| events per beat, maximum | 400 | `flight-recorder.ts` `MAX_EVENTS_PER_BEAT` |
| send failures before giving up | 5 consecutive | `flight-recorder.ts` `MAX_SEND_FAILURES` |
| logger ring capacity | 500 entries | `src/sim/log.ts` `Logger` |
| sink body limit | 1,000,000 bytes | `flight-path.ts` `MAX_BODY_BYTES` |
| page load files, maximum | 2000 | `flight-files.ts` `MAX_PAGE_LOADS` |
| full publication notice | 15 s of visible time | `recording-notice.ts` `NOTICE_MS` |
| recording closed after | 60 min without a write | `flight-files.ts` `CLOSED_AFTER_MS` |
| data taken in one hour | 10 MB from one sender, 30 MB in all | `flight-budget.ts` `PER_SENDER`, `IN_ALL` |
| page loads taken in one hour | 30 from one sender, 90 in all | `flight-budget.ts` `PER_SENDER`, `IN_ALL` |
| copied recording kept for | 30 days after the last write | `flight-recordings.ts` `KEEP_MS` |
| watcher poll interval | 500 ms | `flight-watch.mjs` `POLL_MS` |
| watcher hang threshold | 3500 ms without a beat | `flight-watch.mjs` `HANG_AFTER_MS` |

## Stop classification

The watchdog samples `pulse` every 500 ms and compares it with the previous
sample. `classify` in `src/dev/flight-recorder.ts` is the decision table;
an alarm raises after the class holds for its streak length, once per
episode.

```mermaid
flowchart TD
  s["sample, every 500 ms"] --> v{"tab visible and pulse.live?"}
  v -- no --> q0["quiet"]
  v -- yes --> c{"lastTs advanced?"}
  c -- no --> r{"page raf ticked?"}
  r -- yes --> ld["loop-dead"]
  r -- no --> nf["no-frames"]
  c -- yes --> t{"t advanced, or state changed, or not in a run?"}
  t -- yes --> q1["quiet"]
  t -- no --> lf["logic-freeze"]
```

| Class | Evidence | Meaning |
|---|---|---|
| `loop-dead` | game clock stalled while the page still animates | an exception unhooked the rAF loop; expect an `err` line immediately before |
| `logic-freeze` | frames arrive but `t` is stuck during `playing` or `boss_fight` | the sim is being held; the 2 s streak outlasts any legitimate hitstop |
| `no-frames` | nothing animates while the tab claims `visible` | the environment starved rAF: window occlusion, an embedded pane |
| hard hang | beats stop; no `bye` at end of file | the main thread hung; no alarm line exists because the page runs no code |

For a hard hang, the timestamp is the last `srv` plus about one second, and
the last beat's `trace` and `events` describe the final recorded second.

> **Note.** Browsers throttle timers in hidden tabs to roughly one fire per
> minute. A page that is already `loop-dead` and then backgrounded produces
> sparse beats, which the watcher reports as alternating `HANG?` and
> `beats resumed` lines. Read those against the earlier alarm, not as a new
> failure.

## Reading a log

Kind counts plus every alarm and error:

```bash
node -e "const l=require('fs').readFileSync(process.argv[1],'utf8').trim().split('\n').map(JSON.parse);const k={};for(const r of l)k[r.kind]=(k[r.kind]||0)+1;console.log(k);for(const r of l)if(r.kind==='alarm'||r.kind==='err')console.log(new Date(r.srv).toISOString(),r.kind,r.class||r.msg)" <file>
```

where
- `<file>` is a path to a `session-*.jsonl` log; see
  [The flight log](#the-flight-log) for where a sink puts one.

All records inside a wall-clock window, for chasing a human report:

```bash
node -e "const[f,a,b]=process.argv.slice(1);const t0=Date.parse(a),t1=Date.parse(b);for(const r of require('fs').readFileSync(f,'utf8').trim().split('\n').map(JSON.parse))if(r.srv>=t0&&r.srv<=t1)console.log(new Date(r.srv).toISOString(),r.kind,JSON.stringify(r.pulse||r.msg||r.class||'').slice(0,120))" <file> <fromISO> <toISO>
```

where
- `<fromISO>` and `<toISO>` are ISO timestamps, for example
  `2026-08-30T15:13:50Z` and `2026-08-30T15:14:10Z`.

## The publication notice

A page with `?rec=1` shows a notice before the first record is sent. It says
that the play is recorded and published on flightdeck without a name, gives the
recording code, and says how to ask for deletion and how to stop.
`src/dev/recording-notice.ts` holds the text and the rules.

| When | What the page shows |
|---|---|
| the first 15 s of visible time, on every screen | the full text, at the bottom edge |
| after that, during a run and in multiplayer | nothing |
| after that, on every other screen, for example paused | `REC <code>` |
| always | `CROW ARCHER (REC <code>)` as the page title |

It is an element over the page and takes no pointer events, so clicks and keys
reach the game. In a window with no room under the canvas it covers the bottom
of the playfield, never the HUD. Raise `NOTICE_VERSION` when the meaning of the
text changes.

## Copying recordings off the server

A server-side job copies recordings with three routes. Each needs the header
`Authorization: Bearer <FLIGHT_READ_KEY>`. The vite dev server does not have
them.

| Route | Answer |
|---|---|
| `GET /__flight/recordings` | `{"recordings":[{"name","bytes","lastWrite","closed","copied"}]}`. `lastWrite` is ms since epoch. `closed` is true 60 minutes after the last write |
| `GET /__flight/recordings/<name>` | The file as it is at that moment, `application/x-ndjson` |
| `POST /__flight/recordings/<name>/copied` | Body `{"sha256":"<64 hex digits>"}`. 204 when the file has that hash now, 409 when it does not |

| Status | Cause |
|---|---|
| 400 | the confirmation body holds no sha256 |
| 401 | no key, or a wrong one |
| 404 | the name is not in the list |
| 405 | another method |
| 503 | `FLIGHT_READ_KEY` is not set on the server |

The list also holds recordings made before the publication notice existed. Their
players were never told, so a job must not publish them: skip a recording whose
`hello` has no `notice`, and one with no `hello` at all.

One page load can have several files. A request to delete a recording by its code
covers every file whose page load id starts with that code.

### Cleanup

One minute after start, and then once a day, the server deletes a recording when
both are true:

- its last write is over 30 days old
- a copy was confirmed, and the file still has the confirmed hash

The confirmation is a file beside the recording, `<name>.copied`, so it survives
a restart. A write after a confirmation sets `copied` back to false. A recording
nobody confirmed is never deleted. The storage check runs right after it.

### Setting the read key

The commands make the key, give it to Fly and to the repository of the job, and
print it nowhere. Run them in Git Bash or another POSIX shell. Fly does not show
a secret again, so set both sides in one go. `fly secrets import` restarts the
machine; add `--stage` to wait for the next deploy.

```bash
key=$(openssl rand -hex 32)
printf 'FLIGHT_READ_KEY=%s\n' "$key" | fly secrets import --app crow-archer
printf '%s' "$key" | gh secret set FLIGHT_READ_KEY --repo <owner>/<repo>
unset key
```

where
- `<owner>/<repo>` is the repository whose job copies the recordings.

`fly secrets list --app crow-archer` shows the name and a digest, not the key.
Running the commands again replaces the key on both sides.

## The value sets

`schema/flight-log.json` lists every value `state`, `mode`, `map`, `char`,
`boss`, the alarm `class` and the event names can take, for a reader outside
this repository. `npm run schema:flight` writes it from the TypeScript lists.
`src/dev/flight-schema.test.ts` fails and names the value when the two differ.

## The release build

The production build contains the recorder, and running it there is the whole
reason this section changed: a bug nobody can reproduce on a dev server is the
one worth recording from the build a player actually opened.

`src/main.js` imports `src/dev/flight-recorder.ts` dynamically when the URL
says `?rec=1`, and only then. That is the single switch, in every build. There
is no build-time gate any more, so "which build is this?" is no longer a
question anyone has to answer before reading a log — it is on or it is not,
and the `hello` record's `href` says which page it was.

Two things follow from where the page came from.

- **Served by the deployed server** (`crow-archer.fly.dev`): the post is
  same-origin and the route is right there. Nothing to configure.
- **Served by GitHub Pages**: Pages runs no server, so the recorder posts to
  the deployed one by name and the request is cross-origin. It lands because
  that route answers `access-control-allow-origin` for the Pages origin. A
  page opened from a downloaded `crow-archer.html` reaches nothing at all —
  a `file://` page has no origin to post from, and the recorder gives up
  after five failed sends.

Cost of carrying it: 463.29 kB to 468.67 kB of artifact, 152.22 kB to
154.48 kB gzipped.

## Planned work: verbosity levels

Status: not built. Requested by the owner on 2026-08-30. This section is
the task brief, not a description of current behavior.

The goal is an instrumented, release-shaped build for bugs that only occur
in the single-file artifact. The requested shape:

| `?rec=` value | Sends |
|---|---|
| `off` | nothing |
| `alarms` | `hello`, `err`, `alarm`, `bye` |
| `beats` | the above plus `beat` without `events` |
| `full` | everything, as today |

Two of the original constraints have since been met by other work, and are
recorded here as done rather than deleted, because they were the reason the
levels were asked for. The release build now carries the recorder and
defaults to sending nothing, and its sink origin is explicit
(`src/net/server-url.ts`); and every record carries a per-page `cid`, which
lifts the one-page-at-a-time restriction above.

Constraints for whoever builds it:

- One constant table in `flight-recorder.ts` maps level to behavior. No
  scattered conditionals.
- `?rec=1` is today's switch and would become `?rec=full`. Keep `1` working
  or change the playbook's launch step in the same commit; a stale recipe
  hands a player a URL that records nothing and says so nowhere.

## Resuming this work

State as of 2026-08-30, all branches local, none pushed. `COORDINATION.md`
at the repo root governs rounds, worktrees and pushing; read it before
touching `origin`.

| Branch | Content |
|---|---|
| `feat/flight-recorder` | recorder, sink, watcher, this page |
| `fix/invalidate-routeless-agents` | the brawl-freeze fix and its two regression tests |
| `fix/wasd-shift-latch` | the latched-key fix and `noteKeyDown` / `noteKeyUp` in `src/sim/input.ts` |
| `verify/brawl-freeze` | the three above merged, for live verification; discard after the round merges |

To serve a worktree from a session whose own directory is elsewhere, point
npm at it in `.claude/launch.json`:

```json
{
  "name": "flight-dev",
  "runtimeExecutable": "npm",
  "runtimeArgs": ["--prefix", "<worktree>", "run", "dev", "--", "--port", "8090", "--strictPort"],
  "port": 8090
}
```

where
- `<worktree>` is the absolute path of the checkout to serve.
