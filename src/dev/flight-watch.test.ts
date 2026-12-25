import { spawn, type ChildProcess } from 'node:child_process';
import { appendFile, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Drives the real script. A sink writes one file per page load, so two open
 * pages are two files that both grow, and the watcher has to follow both.
 */
const SCRIPT = fileURLToPath(new URL('../../scripts/flight-watch.mjs', import.meta.url));

const line = (record: object): string => `${JSON.stringify({ srv: Date.now(), ...record })}\n`;
const moved = (message: string): string =>
  line({ kind: 'beat', events: [{ source: 'transitionTo', message }] });
const fileOf = (cid: string): string => `session-2026-12-25T01-02-03-456Z_${cid}.jsonl`;

describe('flight-watch', () => {
  let dir: string;
  let watcher: ChildProcess;
  let output: string;

  const watch = (): void => {
    output = '';
    watcher = spawn(process.execPath, [SCRIPT, dir]);
    watcher.stdout?.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  };
  const seen = (text: string) => vi.waitFor(() => { expect(output).toContain(text); }, 10_000);
  const count = (text: string): number => output.split(text).length - 1;

  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'crow-watch-')); });
  afterEach(async () => {
    watcher.kill();
    await rm(dir, { recursive: true, force: true });
  });

  it('follows two pages at once and says each line one time', async () => {
    watch();
    await writeFile(join(dir, fileOf('aaaaaaaa')), moved('a-one'));
    await seen('a-one');
    await writeFile(join(dir, fileOf('bbbbbbbb')), moved('b-one'));
    await seen('b-one');
    await appendFile(join(dir, fileOf('aaaaaaaa')), moved('a-two'));
    await seen('a-two');
    await appendFile(join(dir, fileOf('bbbbbbbb')), moved('b-two'));
    await seen('b-two');

    for (const text of ['a-one', 'a-two', 'b-one', 'b-two']) expect(count(text)).toBe(1);
    expect(output).toMatch(/aaaaaaaa state a-two/);
    expect(output).toMatch(/bbbbbbbb state b-two/);
  });

  it('replays only the newest file when it attaches', async () => {
    await writeFile(join(dir, fileOf('aaaaaaaa')), moved('old-history'));
    await utimes(join(dir, fileOf('aaaaaaaa')), new Date(0), new Date(0));
    await writeFile(join(dir, fileOf('bbbbbbbb')), moved('newest-history'));
    watch();
    await seen('newest-history');
    await appendFile(join(dir, fileOf('aaaaaaaa')), moved('old-page-is-back'));
    await seen('old-page-is-back');
    expect(output).not.toContain('old-history');
  });

  it('still reads a file with no page load id in its name', async () => {
    await writeFile(join(dir, 'session-2026-12-25T01-02-03-456Z.jsonl'), moved('per-process'));
    watch();
    await seen('state per-process');
  });
});
