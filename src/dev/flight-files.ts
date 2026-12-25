/**
 * Which file a flight record goes to. Shared by both sinks, the vite dev
 * server and the deployed one, so a log has one shape wherever it was written.
 *
 * One file per page load, `session-<ISO of the first record>_<cid>.jsonl`. A
 * restart continues the file a page load already has. The page load id comes
 * from the network, so it reaches a file name only when it matches CID, which
 * has no dot, no separator and no control character. Everything else goes to
 * one file per process, `session-<ISO of the process start>.jsonl`.
 *
 * At most MAX_PAGE_LOADS page load files exist at a time. Past that a new page
 * load goes to the per-process file. A sender that makes up ids can therefore
 * fill the limit and nothing more: it cannot use up the inodes of the volume
 * or the memory this index takes. The bytes are the storage guard's to stop.
 */

import { appendFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import type { FlightRecord } from './flight-path';

/** Four kilobytes of disk block each, so 8 MB at the limit. */
export const MAX_PAGE_LOADS = 2000;

const CID = /^[0-9A-Za-z-]{8,64}$/;
const PAGE_LOAD_FILE = /^session-[0-9TZ-]+_([0-9A-Za-z-]{8,64})\.jsonl$/;

const iso = (ms: number): string => new Date(ms).toISOString().replace(/[:.]/g, '-');

export interface FlightLog {
  /** Appends one record to the file it belongs to. */
  append(record: FlightRecord, receivedAt: number): Promise<void>;
  /** Drops a deleted file from the index, which frees its place in the limit. */
  forget(name: string): void;
}

/** The page load files in `dir`, by page load id. A missing `dir` has none. */
async function pageLoadFiles(dir: string): Promise<Map<string, string>> {
  const names = await readdir(dir).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return [];
    throw err;
  });
  const index = new Map<string, string>();
  for (const name of names.sort()) {
    const cid = PAGE_LOAD_FILE.exec(name)?.[1];
    if (cid !== undefined) index.set(cid, name);
  }
  return index;
}

export function openFlightLog(
  dir: string, startedAt: number, maxPageLoads = MAX_PAGE_LOADS,
): FlightLog {
  const processFile = `session-${iso(startedAt)}.jsonl`;
  // Read on the first record rather than at startup, so a server nobody
  // records against leaves no directory behind.
  let opening: Promise<Map<string, string>> | null = null;
  let index: Map<string, string> | null = null;

  const open = async (): Promise<Map<string, string>> => {
    await mkdir(dir, { recursive: true });
    index = await pageLoadFiles(dir);
    return index;
  };

  // No await in here: two first records of one page load must agree on a name.
  const fileFor = (files: Map<string, string>, cid: string | null, at: number): string => {
    if (cid === null || !CID.test(cid)) return processFile;
    const known = files.get(cid);
    if (known !== undefined) return known;
    if (files.size >= maxPageLoads) return processFile;
    const name = `session-${iso(at)}_${cid}.jsonl`;
    files.set(cid, name);
    return name;
  };

  return {
    async append({ line, cid }, receivedAt) {
      // A failed open is not kept, so a volume that comes back is used again.
      opening ??= open().catch((err: unknown) => { opening = null; throw err; });
      const files = await opening;
      await appendFile(join(dir, fileFor(files, cid, receivedAt)), `${line}\n`);
    },
    forget(name) {
      const cid = PAGE_LOAD_FILE.exec(name)?.[1];
      if (cid !== undefined) index?.delete(cid);
    },
  };
}
