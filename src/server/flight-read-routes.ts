/**
 * The three routes a server-side job uses to copy recordings off the volume.
 *
 * | Route | Answer |
 * |---|---|
 * | GET  /__flight/recordings               | the list |
 * | GET  /__flight/recordings/<name>        | one file, streamed |
 * | POST /__flight/recordings/<name>/copied | 204, or 409 when the hash differs |
 *
 * All three need `Authorization: Bearer <FLIGHT_READ_KEY>`. With no key set
 * they answer 503, so a deployment that forgot it is closed and says why.
 * There is no CORS header: a browser page has no business reading these.
 */

import { createHash, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

import { readBody } from '../dev/flight-body';
import { FLIGHT_PATH } from '../dev/flight-path';
import { confirmCopy, listRecordings, recordingFile, type ConfirmResult } from './flight-recordings';

const RECORDINGS_PATH = `${FLIGHT_PATH}/recordings`;

/** Room for `{"sha256":"<64 hex>"}` and some white space. */
const MAX_CONFIRM_BYTES = 1000;

const CONFIRM_STATUS: Readonly<Record<ConfirmResult, number>> = {
  confirmed: 204, different: 409, missing: 404,
};

export interface FlightReadOptions {
  readonly dir: string;
  /** FLIGHT_READ_KEY. Undefined or empty closes the routes. */
  readonly key: string | undefined;
  readonly now: () => number;
}

export function isRecordingsPath(path: string): boolean {
  return path === RECORDINGS_PATH || path.startsWith(`${RECORDINGS_PATH}/`);
}

/** Compares hashes, which have one length, so the time says nothing about the key. */
function isAuthorized(header: string | undefined, key: string): boolean {
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(header ?? ''), digest(`Bearer ${key}`));
}

async function sendList(res: ServerResponse, { dir, now }: FlightReadOptions): Promise<void> {
  const recordings = await listRecordings(dir, now());
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ recordings }));
}

/**
 * Streams the file as it is now. The sink may append while this runs, so the
 * size is read once and the stream ends there: the reader gets the length that
 * was announced.
 */
async function sendFile(res: ServerResponse, dir: string, name: string): Promise<void> {
  const file = await recordingFile(dir, name);
  if (file === null) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': 'application/x-ndjson', 'content-length': file.bytes });
  if (file.bytes === 0) { res.end(); return; }
  await pipeline(createReadStream(join(dir, name), { end: file.bytes - 1 }), res);
}

/** The hash in a confirmation body, or null when the body holds none. */
function sha256In(body: string): string | null {
  try {
    const sha256 = (JSON.parse(body) as { sha256?: unknown } | null)?.sha256;
    return typeof sha256 === 'string' && /^[0-9a-f]{64}$/i.test(sha256) ? sha256 : null;
  } catch {
    return null;
  }
}

async function receiveConfirmation(
  req: IncomingMessage, res: ServerResponse, dir: string, name: string,
): Promise<void> {
  const sha256 = sha256In(await readBody(req, MAX_CONFIRM_BYTES));
  if (sha256 === null) { res.writeHead(400).end(); return; }
  res.writeHead(CONFIRM_STATUS[await confirmCopy(dir, name, sha256)]).end();
}

/** Picks the route. The name is used as sent: every valid one is plain ASCII,
 * so an escaped name is not in the list and answers 404. */
async function route(
  path: string, req: IncomingMessage, res: ServerResponse, options: FlightReadOptions,
): Promise<void> {
  const [name, action, ...rest] = path.slice(RECORDINGS_PATH.length + 1).split('/');
  if (rest.length > 0 || (action !== undefined && action !== 'copied')) {
    res.writeHead(404).end();
    return;
  }
  if (req.method !== (action === 'copied' ? 'POST' : 'GET')) { res.writeHead(405).end(); return; }
  if (path === RECORDINGS_PATH) return sendList(res, options);
  if (action === 'copied') return receiveConfirmation(req, res, options.dir, name ?? '');
  return sendFile(res, options.dir, name ?? '');
}

/** Answers a request whose path passed isRecordingsPath. */
export function answerRecordings(
  path: string, req: IncomingMessage, res: ServerResponse, options: FlightReadOptions,
): void {
  if (!options.key) {
    res.writeHead(503, { 'content-type': 'text/plain' }).end('FLIGHT_READ_KEY is not set');
    return;
  }
  if (!isAuthorized(req.headers.authorization, options.key)) { res.writeHead(401).end(); return; }
  route(path, req, res, options).catch(() => {
    // Headers already out means a stream broke, by the disk or by the reader
    // leaving. Cutting the socket is what tells a reader the file is short.
    if (res.headersSent) res.destroy();
    else res.writeHead(500).end();
  });
}
