/**
 * Which file a flight record goes to. Shared by both sinks, the vite dev
 * server and the deployed one, so a log has one shape wherever it was written.
 *
 * One file per page load, `session-<ISO of the first record>_<cid>.jsonl`. A
 * restart continues the file a page load already has, until that file has had
 * no write for CLOSED_AFTER_MS. It is closed then, somebody may hold a copy, and
 * the next record starts a new file. The page load id comes from the network,
 * so it reaches a file name only when it matches CID, which has no dot, no
 * separator and no control character. Everything else goes to one file per
 * process, `session-<ISO of the process start>.jsonl`.
 *
 * At most MAX_PAGE_LOADS page load files exist at a time. Past that a new page
 * load goes to the per-process file. A sender that makes up ids can therefore
 * fill the limit and nothing more: it cannot use up the inodes of the volume
 * or the memory this index takes. The bytes are the storage guard's to stop.
 */

import { appendFile, mkdir, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { FlightRecord } from './flight-path';

/** Four kilobytes of disk block each, so 8 MB at the limit. */
export const MAX_PAGE_LOADS = 2000;

/** A page load file with no write for this long is closed and gets no more. */
export const CLOSED_AFTER_MS = 60 * 60 * 1000;

const CID = /^[0-9A-Za-z-]{8,64}$/;
const PAGE_LOAD_FILE = /^session-[0-9TZ-]+_([0-9A-Za-z-]{8,64})\.jsonl$/;

/** Whether this id gets a file of its own. */
export function isPageLoadId(cid: string | null): cid is string {
  return cid !== null && CID.test(cid);
}

const iso = (ms: number): string => new Date(ms).toISOString().replace(/[:.]/g, '-');

export interface FlightLog {
  /** Appends one record to the file it belongs to. */
  append(record: FlightRecord, receivedAt: number): Promise<void>;
  /** Drops a deleted file from the index, which frees its place in the limit. */
  forget(name: string): void;
}

/** The file a page load writes to now. */
interface OpenFile {
  readonly name: string;
  lastWrite: number;
}

/** The page load files of one directory. */
interface Index {
  /** Every one of them, closed ones included. This is what the limit counts. */
  readonly names: Set<string>;
  /** The newest file of each page load. */
  readonly byPageLoad: Map<string, OpenFile>;
}

/** Reads the index of `dir`. A missing `dir` has none. */
async function readIndex(dir: string): Promise<Index> {
  const found = await readdir(dir).catch((err: NodeJS.ErrnoException) => {
    if (err.code === 'ENOENT') return [];
    throw err;
  });
  const index: Index = { names: new Set(), byPageLoad: new Map() };
  // In name order, which is time order, so the newest file of a page load wins.
  for (const name of found.sort()) {
    const cid = PAGE_LOAD_FILE.exec(name)?.[1];
    if (cid === undefined) continue;
    index.names.add(name);
    index.byPageLoad.set(cid, { name, lastWrite: (await stat(join(dir, name))).mtimeMs });
  }
  return index;
}

export function openFlightLog(
  dir: string, startedAt: number, maxPageLoads = MAX_PAGE_LOADS,
): FlightLog {
  const processFile = `session-${iso(startedAt)}.jsonl`;
  // Read on the first record rather than at startup, so a server nobody
  // records against leaves no directory behind.
  let opening: Promise<Index> | null = null;
  let index: Index | null = null;

  const open = async (): Promise<Index> => {
    await mkdir(dir, { recursive: true });
    index = await readIndex(dir);
    return index;
  };

  // No await in here: two first records of one page load must agree on a name.
  const fileFor = ({ names, byPageLoad }: Index, cid: string | null, at: number): string => {
    if (!isPageLoadId(cid)) return processFile;
    const known = byPageLoad.get(cid);
    if (known !== undefined && at - known.lastWrite < CLOSED_AFTER_MS) {
      known.lastWrite = at;
      return known.name;
    }
    if (names.size >= maxPageLoads) return processFile;
    const name = `session-${iso(at)}_${cid}.jsonl`;
    names.add(name);
    byPageLoad.set(cid, { name, lastWrite: at });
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
      index?.names.delete(name);
      const cid = PAGE_LOAD_FILE.exec(name)?.[1];
      if (cid !== undefined && index?.byPageLoad.get(cid)?.name === name) index.byPageLoad.delete(cid);
    },
  };
}
