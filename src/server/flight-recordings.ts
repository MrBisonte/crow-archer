/**
 * The recordings on the volume: listing them, confirming a copy, and deleting
 * the ones that are old and have a copy.
 *
 * A confirmation says somebody holds the same bytes. It is a file beside the
 * recording, `<name>.copied`, so it survives a restart. It stores the hash and
 * the size and time of the file it was made from: the list compares those two
 * and does not hash every file on each request. Deletion does not trust them.
 * It hashes the file again, because a recording deleted without a copy is gone.
 *
 * Every doubt keeps the file: a confirmation that is missing or damaged, a
 * hash that differs, a write during the check.
 */

import { createHash } from 'node:crypto';
import { createReadStream, statSync, unlinkSync } from 'node:fs';
import { readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const MINUTE_MS = 60 * 1000;

/** A recording with no write for this long gets no more. */
export const CLOSED_AFTER_MS = 60 * MINUTE_MS;

/** How long a copied recording stays after its last write. */
export const KEEP_MS = 30 * 24 * 60 * MINUTE_MS;

/** One file on the volume. */
interface RecordingFile {
  readonly name: string;
  readonly bytes: number;
  /** Milliseconds since the epoch, whole. */
  readonly lastWrite: number;
}

/** One row of `GET /__flight/recordings`. */
export interface Recording extends RecordingFile {
  readonly closed: boolean;
  readonly copied: boolean;
}

interface Confirmation {
  readonly sha256: string;
  readonly bytes: number;
  readonly lastWrite: number;
}

export type ConfirmResult = 'confirmed' | 'different' | 'missing';

/**
 * Whether this is a name a sink writes, with or without a page load id. No
 * dot but the one before `jsonl` and no separator, so a name that passes stays
 * in the directory.
 */
export function isRecordingName(name: string): boolean {
  return /^session-[0-9A-Za-z_-]+\.jsonl$/.test(name);
}

const isMissing = (err: unknown): boolean => (err as NodeJS.ErrnoException).code === 'ENOENT';

/** What is on disk under this name, or null when it is not a recording. */
export async function recordingFile(dir: string, name: string): Promise<RecordingFile | null> {
  if (!isRecordingName(name)) return null;
  try {
    const s = await stat(join(dir, name));
    return s.isFile() ? { name, bytes: s.size, lastWrite: Math.trunc(s.mtimeMs) } : null;
  } catch (err) {
    if (isMissing(err)) return null;
    throw err;
  }
}

/** Every recording in `dir`, by name. One stat at a time, so a long list costs
 * time and not memory. */
async function recordingFiles(dir: string): Promise<RecordingFile[]> {
  const names = await readdir(dir).catch((err: unknown) => {
    if (isMissing(err)) return [];
    throw err;
  });
  const files: RecordingFile[] = [];
  for (const name of names.sort()) {
    const file = await recordingFile(dir, name);
    if (file !== null) files.push(file);
  }
  return files;
}

const confirmationPath = (dir: string, name: string): string => join(dir, `${name}.copied`);

/** The stored confirmation, or null when there is none that can be read. */
async function readConfirmation(dir: string, name: string): Promise<Confirmation | null> {
  try {
    const stored = JSON.parse(await readFile(confirmationPath(dir, name), 'utf8')) as Confirmation | null;
    return typeof stored?.sha256 === 'string' ? stored : null;
  } catch {
    return null;
  }
}

const sameVersion = (
  a: Pick<RecordingFile, 'bytes' | 'lastWrite'>, b: Pick<RecordingFile, 'bytes' | 'lastWrite'>,
): boolean => a.bytes === b.bytes && a.lastWrite === b.lastWrite;

export async function listRecordings(dir: string, now: number): Promise<Recording[]> {
  const rows: Recording[] = [];
  for (const file of await recordingFiles(dir)) {
    const confirmation = await readConfirmation(dir, file.name);
    rows.push({
      ...file,
      closed: now - file.lastWrite >= CLOSED_AFTER_MS,
      copied: confirmation !== null && sameVersion(confirmation, file),
    });
  }
  return rows;
}

/** The hash of the first `bytes` bytes, read in chunks. */
async function sha256Of(dir: string, { name, bytes }: RecordingFile): Promise<string> {
  const hash = createHash('sha256');
  if (bytes > 0) {
    for await (const chunk of createReadStream(join(dir, name), { end: bytes - 1 })) {
      hash.update(chunk as Buffer);
    }
  }
  return hash.digest('hex');
}

/** Stores that somebody holds a copy with this hash, if the file has it now. */
export async function confirmCopy(dir: string, name: string, sha256: string): Promise<ConfirmResult> {
  const file = await recordingFile(dir, name);
  if (file === null) return 'missing';
  if (await sha256Of(dir, file) !== sha256.toLowerCase()) return 'different';
  // A write during the hash leaves `file` behind the disk. What is stored is
  // then an old version, and the list says so by itself.
  const after = await recordingFile(dir, name);
  if (after === null || !sameVersion(after, file)) return 'different';
  const confirmation: Confirmation = {
    sha256: sha256.toLowerCase(), bytes: file.bytes, lastWrite: file.lastWrite,
  };
  await writeFile(confirmationPath(dir, name), JSON.stringify(confirmation), 'utf8');
  return 'confirmed';
}

/** Deletes one recording if the rule allows it. Returns whether it did. */
async function deleteIfCopied(dir: string, file: RecordingFile, now: number): Promise<boolean> {
  if (now - file.lastWrite <= KEEP_MS) return false;
  const confirmation = await readConfirmation(dir, file.name);
  if (confirmation === null) return false;
  if (await sha256Of(dir, file) !== confirmation.sha256) return false;
  const path = join(dir, file.name);
  // Synchronous, so this process cannot start a write between the last look
  // and the delete.
  const last = statSync(path);
  if (!sameVersion({ bytes: last.size, lastWrite: Math.trunc(last.mtimeMs) }, file)) return false;
  unlinkSync(path);
  await rm(confirmationPath(dir, file.name), { force: true });
  return true;
}

/**
 * Deletes every recording that is over 30 days old and has a copy with the
 * same hash. One file that cannot be read does not stop the others.
 */
export async function deleteCopied(
  dir: string, now: number,
): Promise<{ deleted: string[]; failed: string[] }> {
  const deleted: string[] = [];
  const failed: string[] = [];
  for (const file of await recordingFiles(dir)) {
    try {
      if (await deleteIfCopied(dir, file, now)) deleted.push(file.name);
    } catch {
      failed.push(file.name);
    }
  }
  return { deleted, failed };
}
