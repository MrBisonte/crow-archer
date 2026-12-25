import { createHash } from 'node:crypto';
import { appendFile, mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CLOSED_AFTER_MS } from '../dev/flight-files';
import {
  KEEP_MS, confirmCopy, deleteCopied, isRecordingName, listRecordings,
} from './flight-recordings';

const NOW = Date.parse('2026-12-25T12:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const NAME = 'session-2026-11-01T01-02-03-456Z_06c7a45a-a550-468f-836b-729691f60b54.jsonl';
const OLD_NAME = 'session-2026-11-01T01-02-03-456Z.jsonl';
const sha = (text: string): string => createHash('sha256').update(text).digest('hex');

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'crow-recordings-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

/** Sets the last write of a recording to `age` before NOW. Whole seconds only:
 * a file time is set as a fraction of a second, and Linux can read one back a
 * millisecond early. */
const setAge = (name: string, age: number) =>
  utimes(join(dir, name), new Date(NOW - age), new Date(NOW - age));

async function record(text: string, age: number, name = NAME): Promise<void> {
  await writeFile(join(dir, name), text);
  await setAge(name, age);
}

const recordingsLeft = async () => (await readdir(dir)).filter((n) => n.endsWith('.jsonl'));

describe('isRecordingName', () => {
  it('accepts the names the sink writes, before and after one file per page load', () => {
    expect(isRecordingName(NAME)).toBe(true);
    expect(isRecordingName(OLD_NAME)).toBe(true);
  });

  it.each([
    '', '.', '..', '.storage-band', `${NAME}.copied`, `../${NAME}`, `..%2F${NAME}`,
    'session-../../etc/passwd.jsonl', 'session-a\\b.jsonl', `${NAME}\n`, 'notes.jsonl',
  ])('refuses %j', (name) => {
    expect(isRecordingName(name)).toBe(false);
  });
});

describe('listRecordings', () => {
  it('reports size, last write and state', async () => {
    await record('a\n', 5000);
    expect(await listRecordings(dir, NOW)).toEqual([
      { name: NAME, bytes: 2, lastWrite: NOW - 5000, closed: false, copied: false },
    ]);
  });

  it('closes a recording 60 minutes after its last write', async () => {
    await record('a\n', CLOSED_AFTER_MS - 1000);
    expect((await listRecordings(dir, NOW))[0]?.closed).toBe(false);
    await setAge(NAME, CLOSED_AFTER_MS);
    expect((await listRecordings(dir, NOW))[0]?.closed).toBe(true);
  });

  it('lists nothing but recordings, in name order', async () => {
    await record('b', 0, NAME);
    await record('a', 0, OLD_NAME);
    await writeFile(join(dir, '.storage-band'), '0.6');
    await mkdir(join(dir, 'session-folder.jsonl'));
    expect((await listRecordings(dir, NOW)).map((r) => r.name)).toEqual([OLD_NAME, NAME]);
  });

  it('is empty when nothing was ever recorded', async () => {
    expect(await listRecordings(join(dir, 'missing'), NOW)).toEqual([]);
  });
});

describe('confirmCopy', () => {
  const copied = async () => (await listRecordings(dir, NOW))[0]?.copied;

  it('marks the recording copied when the hash is right', async () => {
    await record('a\n', 0);
    expect(await confirmCopy(dir, NAME, sha('a\n'))).toBe('confirmed');
    expect(await copied()).toBe(true);
  });

  it('refuses a wrong hash and marks nothing', async () => {
    await record('a\n', 0);
    expect(await confirmCopy(dir, NAME, sha('b\n'))).toBe('different');
    expect(await copied()).toBe(false);
  });

  it('is undone by a later write', async () => {
    await record('a\n', 0);
    await confirmCopy(dir, NAME, sha('a\n'));
    await appendFile(join(dir, NAME), 'b\n');
    expect(await copied()).toBe(false);
  });

  it('reports a recording that is not there', async () => {
    expect(await confirmCopy(dir, NAME, sha(''))).toBe('missing');
  });

  it('confirms an empty file', async () => {
    await record('', 0);
    expect(await confirmCopy(dir, NAME, sha(''))).toBe('confirmed');
  });

  it('reads a damaged confirmation as no confirmation', async () => {
    await record('a\n', 0);
    await confirmCopy(dir, NAME, sha('a\n'));
    for (const damaged of ['{"sha2', 'null', '{}']) {
      await writeFile(join(dir, `${NAME}.copied`), damaged);
      expect(await copied()).toBe(false);
    }
  });
});

describe('deleteCopied', () => {
  const confirm = (text: string) => confirmCopy(dir, NAME, sha(text));

  it('deletes a recording that is old and confirmed, and its confirmation', async () => {
    await record('a\n', KEEP_MS + 1000);
    await confirm('a\n');
    expect(await deleteCopied(dir, NOW)).toEqual({ deleted: [NAME], failed: [] });
    expect(await readdir(dir)).toEqual([]);
  });

  it('keeps an old recording nobody confirmed', async () => {
    await record('a\n', 365 * DAY_MS);
    expect(await deleteCopied(dir, NOW)).toEqual({ deleted: [], failed: [] });
    expect(await recordingsLeft()).toEqual([NAME]);
  });

  it('keeps a confirmed recording that was written to afterwards, however old', async () => {
    await record('a\n', KEEP_MS + DAY_MS);
    await confirm('a\n');
    await appendFile(join(dir, NAME), 'b\n');
    await setAge(NAME, KEEP_MS + 1000);
    expect((await deleteCopied(dir, NOW)).deleted).toEqual([]);
    expect(await recordingsLeft()).toEqual([NAME]);
  });

  it('keeps a recording whose content changed at the same size and time', async () => {
    await record('a\n', KEEP_MS + 1000);
    await confirm('a\n');
    await record('b\n', KEEP_MS + 1000);
    expect((await deleteCopied(dir, NOW)).deleted).toEqual([]);
  });

  it('keeps a confirmed recording for the whole 30 days', async () => {
    expect(KEEP_MS).toBe(30 * DAY_MS);
    await record('a\n', KEEP_MS);
    await confirm('a\n');
    expect((await deleteCopied(dir, NOW)).deleted).toEqual([]);
  });

  it('keeps an old recording whose confirmation is damaged', async () => {
    await record('a\n', KEEP_MS + 1000);
    await writeFile(join(dir, `${NAME}.copied`), '{"sha256":');
    expect((await deleteCopied(dir, NOW)).deleted).toEqual([]);
  });

  it('applies the same rule to a recording with the old name', async () => {
    await record('a\n', KEEP_MS + 1000, OLD_NAME);
    expect((await deleteCopied(dir, NOW)).deleted).toEqual([]);
    await confirmCopy(dir, OLD_NAME, sha('a\n'));
    expect((await deleteCopied(dir, NOW)).deleted).toEqual([OLD_NAME]);
  });
});
