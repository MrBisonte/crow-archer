import { mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CLOSED_AFTER_MS, openFlightLog } from './flight-files';

const CID = '06c7a45a-a550-468f-836b-729691f60b54';
const START = Date.parse('2026-12-25T00:00:00.000Z');
const FIRST = Date.parse('2026-12-25T01:02:03.456Z');
const PER_LOAD = `session-2026-12-25T01-02-03-456Z_${CID}.jsonl`;
const PER_PROCESS = 'session-2026-12-25T00-00-00-000Z.jsonl';

describe('openFlightLog', () => {
  let dir: string;
  const files = async () => (await readdir(dir)).sort();
  const text = (name: string) => readFile(join(dir, name), 'utf8');

  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'crow-files-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('names the file after the first record and the page load', async () => {
    const log = openFlightLog(dir, START);
    await log.append({ line: 'a', cid: CID }, FIRST);
    await log.append({ line: 'b', cid: CID }, FIRST + 1000);
    expect(await files()).toEqual([PER_LOAD]);
    expect(await text(PER_LOAD)).toBe('a\nb\n');
  });

  it('gives two page loads two files', async () => {
    const log = openFlightLog(dir, START);
    await log.append({ line: 'a', cid: 'aaaaaaaa' }, FIRST);
    await log.append({ line: 'b', cid: 'bbbbbbbb' }, FIRST);
    expect(await files()).toHaveLength(2);
  });

  it('opens one file when the first records arrive together', async () => {
    const log = openFlightLog(dir, START);
    await Promise.all([0, 1, 2, 3].map((i) => log.append({ line: String(i), cid: CID }, FIRST + i)));
    expect(await files()).toEqual([PER_LOAD]);
  });

  it('continues the same file after a restart', async () => {
    await openFlightLog(dir, START).append({ line: 'a', cid: CID }, FIRST);
    await openFlightLog(dir, FIRST + 5000).append({ line: 'b', cid: CID }, FIRST + 6000);
    expect(await files()).toEqual([PER_LOAD]);
    expect(await text(PER_LOAD)).toBe('a\nb\n');
  });

  describe('a page load whose file is closed', () => {
    const LATER = FIRST + 1000 + CLOSED_AFTER_MS;
    const SECOND = `session-2026-12-25T02-02-04-456Z_${CID}.jsonl`;

    it('gets a new file, and the closed one stays as it is', async () => {
      const log = openFlightLog(dir, START);
      await log.append({ line: 'a', cid: CID }, FIRST);
      await log.append({ line: 'b', cid: CID }, FIRST + 1000);
      await log.append({ line: 'c', cid: CID }, LATER);
      await log.append({ line: 'd', cid: CID }, LATER + 1);
      expect(await files()).toEqual([PER_LOAD, SECOND]);
      expect(await text(PER_LOAD)).toBe('a\nb\n');
      expect(await text(SECOND)).toBe('c\nd\n');
    });

    it('keeps the file it has up to the last moment', async () => {
      const log = openFlightLog(dir, START);
      await log.append({ line: 'a', cid: CID }, FIRST + 1000);
      await log.append({ line: 'b', cid: CID }, LATER - 1);
      expect(await files()).toHaveLength(1);
    });

    it('is told from the file time after a restart', async () => {
      await writeFile(join(dir, PER_LOAD), 'a\n');
      await utimes(join(dir, PER_LOAD), new Date(FIRST + 1000), new Date(FIRST + 1000));
      await openFlightLog(dir, START).append({ line: 'b', cid: CID }, LATER);
      expect(await files()).toEqual([PER_LOAD, SECOND]);
    });

    it('counts both files toward the limit, until the old one is forgotten', async () => {
      const log = openFlightLog(dir, START, 2);
      await log.append({ line: 'a', cid: CID }, FIRST + 1000);
      await log.append({ line: 'b', cid: CID }, LATER);
      await log.append({ line: 'c', cid: 'cccccccc' }, LATER);
      expect(await text(PER_PROCESS)).toBe('c\n');
      log.forget(PER_LOAD.replace('03-456Z', '04-456Z'));
      await log.append({ line: 'd', cid: CID }, LATER + 1);
      await log.append({ line: 'e', cid: 'cccccccc' }, LATER);
      expect(await text(SECOND)).toBe('b\nd\n');
      expect(await files()).toHaveLength(4);
    });
  });

  it.each([
    ['no id', null],
    ['a path', '../../../../etc/passwd'],
    ['a Windows path', '..\\..\\evil-file'],
    ['a dot', 'aaaa.bbbb'],
    ['a trailing newline', 'aaaaaaaa\n'],
    ['a NUL', 'aaaaaaaa\0'],
    ['too short', 'aaaaaaa'],
    ['too long', 'a'.repeat(65)],
  ])('writes a record with %s to the per-process file', async (_name, cid) => {
    await openFlightLog(dir, START).append({ line: 'x', cid }, FIRST);
    expect(await files()).toEqual([PER_PROCESS]);
  });

  it('stops opening files at the limit, and loses no record', async () => {
    const log = openFlightLog(dir, START, 2);
    for (const cid of ['aaaaaaaa', 'bbbbbbbb', 'cccccccc', 'dddddddd']) {
      await log.append({ line: cid, cid }, FIRST);
    }
    await log.append({ line: 'again', cid: 'aaaaaaaa' }, FIRST);
    expect(await files()).toHaveLength(3);
    expect(await text(PER_PROCESS)).toBe('cccccccc\ndddddddd\n');
    expect(await text('session-2026-12-25T01-02-03-456Z_aaaaaaaa.jsonl')).toBe('aaaaaaaa\nagain\n');
  });

  it('counts the files already on disk toward the limit', async () => {
    await writeFile(join(dir, PER_LOAD), 'a\n');
    await openFlightLog(dir, START, 1).append({ line: 'x', cid: 'bbbbbbbb' }, FIRST);
    expect(await files()).toEqual([PER_PROCESS, PER_LOAD].sort());
  });

  it('frees a place when a file is forgotten', async () => {
    const log = openFlightLog(dir, START, 1);
    await log.append({ line: 'a', cid: CID }, FIRST);
    await rm(join(dir, PER_LOAD));
    log.forget(PER_LOAD);
    await log.append({ line: 'b', cid: 'bbbbbbbb' }, FIRST);
    expect(await files()).toEqual(['session-2026-12-25T01-02-03-456Z_bbbbbbbb.jsonl']);
  });

  it('makes no directory before the first record', async () => {
    const missing = join(dir, 'later');
    const log = openFlightLog(missing, START);
    expect(await files()).toEqual([]);
    await log.append({ line: 'a', cid: CID }, FIRST);
    expect(await readdir(missing)).toEqual([PER_LOAD]);
  });
});
