/**
 * Dev-server sink for the flight recorder (src/dev/flight-recorder.ts).
 *
 * POST /__flight appends one JSONL line per request to a file in
 * `_flightlogs/`, one file per page load, each line wrapped with the server's own
 * receive time — so when the page hangs and its beats stop, the gap between
 * `srv` stamps marks the freeze from the outside, which the hung page cannot.
 *
 * Lives inside the vite dev server because `npm run dev` already IS the
 * controlled instance a monitored playtest runs on; a second process would be
 * one more thing to forget. `apply: 'serve'` keeps it out of builds entirely.
 * The deployed server answers the same path for the published build — see
 * src/server/index.ts — and both take the format from src/dev/flight-path.ts and
 * the file from src/dev/flight-files.ts.
 */

import { join } from 'node:path';

import type { Plugin } from 'vite';

import { readBody } from './flight-body';
import { openFlightLog } from './flight-files';
import { FLIGHT_PATH, MAX_BODY_BYTES, toRecord } from './flight-path';

export function flightSink(): Plugin {
  return {
    name: 'flight-sink',
    apply: 'serve',
    configureServer(server) {
      const dir = join(server.config.root, '_flightlogs');
      const log = openFlightLog(dir, Date.now());
      server.config.logger.info(`flight sink: ${dir}`);
      server.middlewares.use(FLIGHT_PATH, (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        void readBody(req, MAX_BODY_BYTES)
          .then((body) => {
            const receivedAt = Date.now();
            return log.append(toRecord(body, receivedAt), receivedAt);
          })
          .then(() => { res.statusCode = 204; res.end(); })
          // A body over the cap lands here too, on a socket already hung up.
          .catch(() => { res.statusCode = 400; res.end(); });
      });
    },
  };
}
