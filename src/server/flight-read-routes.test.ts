import { createHash } from 'node:crypto';
import { appendFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { PAGES_ORIGIN } from '../net/server-url';
import { startServer, type RunningServer } from './index';

const KEY = 'fake-key-for-tests';
const NAME = 'session-2026-12-25T01-02-03-456Z_06c7a45a-a550-468f-836b-729691f60b54.jsonl';
const AUTH = { authorization: `Bearer ${KEY}` };
const sha = (text: string): string => createHash('sha256').update(text).digest('hex');

let dir: string;
let server: RunningServer;
const start = (flightReadKey?: string) => startServer({ port: 0, flightDir: dir, flightReadKey });
const url = (path = ''): string => `http://127.0.0.1:${server.port}/__flight/recordings${path}`;
const get = (path = '', headers: Record<string, string> = AUTH) => fetch(url(path), { headers });
const confirm = (name: string, body: string) =>
  fetch(url(`/${name}/copied`), { method: 'POST', headers: AUTH, body });

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'crow-read-'));
  await writeFile(join(dir, NAME), '{"kind":"hello"}\n');
  server = await start(KEY);
});
afterEach(async () => {
  await server.close();
  await rm(dir, { recursive: true, force: true });
});

describe('access to the recordings', () => {
  it.each([undefined, ''])('answers 503 on all three routes when the key is %j', async (key) => {
    await server.close();
    server = await start(key);
    expect((await get()).status).toBe(503);
    expect((await get(`/${NAME}`)).status).toBe(503);
    expect((await confirm(NAME, '{}')).status).toBe(503);
    expect((await get('', { authorization: 'Bearer ' })).status).toBe(503);
  });

  it.each([
    ['no header', {}],
    ['a wrong key', { authorization: 'Bearer wrong' }],
    ['a longer key', { authorization: `Bearer ${KEY}x` }],
    ['another scheme', { authorization: `Basic ${KEY}` }],
    ['the bare key', { authorization: KEY }],
  ])('answers 401 to %s', async (_name, headers) => {
    expect((await get('', headers)).status).toBe(401);
    expect((await get(`/${NAME}`, headers)).status).toBe(401);
    expect((await fetch(url(`/${NAME}/copied`), { method: 'POST', headers })).status).toBe(401);
  });

  it('sends no CORS header, since no page reads these', async () => {
    const res = await get('', { ...AUTH, origin: PAGES_ORIGIN });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('GET /__flight/recordings', () => {
  it('lists the recordings', async () => {
    const { recordings } = await (await get()).json() as { recordings: unknown[] };
    expect(recordings).toEqual([{
      name: NAME, bytes: 17, lastWrite: expect.any(Number), closed: false, copied: false,
    }]);
  });

  it('answers 405 to a POST', async () => {
    expect((await fetch(url(), { method: 'POST', headers: AUTH })).status).toBe(405);
  });
});

describe('GET /__flight/recordings/<name>', () => {
  it('sends the file', async () => {
    const res = await get(`/${NAME}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/x-ndjson');
    expect(await res.text()).toBe('{"kind":"hello"}\n');
  });

  it('sends an empty file', async () => {
    await writeFile(join(dir, NAME), '');
    const res = await get(`/${NAME}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('');
  });

  it('sends the size it announced while the file grows', async () => {
    await writeFile(join(dir, NAME), 'x'.repeat(5_000_000));
    const res = await get(`/${NAME}`);
    await appendFile(join(dir, NAME), 'later\n');
    expect(Number(res.headers.get('content-length'))).toBe(5_000_000);
    expect((await res.text()).length).toBe(5_000_000);
  });

  it('answers 404 to a name that is not in the list', async () => {
    expect((await get('/session-2020.jsonl')).status).toBe(404);
    expect((await get('/.storage-band')).status).toBe(404);
  });

  it.each([
    `/../${NAME}`, '/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/etc/passwd',
    '/..\\..\\package.json', '/session-%00.jsonl', '/%', `//${NAME}`,
  ])('never leaves the directory for %j', async (path) => {
    // Sent raw: fetch resolves the dots before the request leaves.
    const status = await new Promise((resolve, reject) => {
      request({
        host: '127.0.0.1', port: server.port, path: `/__flight/recordings${path}`, headers: AUTH,
      }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject).end();
    });
    expect(status).toBe(404);
  });
});

describe('POST /__flight/recordings/<name>/copied', () => {
  it('answers 204 to the right hash, and the list then says copied', async () => {
    const res = await confirm(NAME, JSON.stringify({ sha256: sha('{"kind":"hello"}\n') }));
    expect(res.status).toBe(204);
    const { recordings } = await (await get()).json() as { recordings: { copied: boolean }[] };
    expect(recordings[0]?.copied).toBe(true);
  });

  it('answers 409 to the hash of another content', async () => {
    expect((await confirm(NAME, JSON.stringify({ sha256: sha('other') }))).status).toBe(409);
  });

  it('answers 404 to a name that is not in the list', async () => {
    const body = JSON.stringify({ sha256: sha('') });
    expect((await confirm('session-2020.jsonl', body)).status).toBe(404);
  });

  it.each(['', 'not json', '{}', 'null', '{"sha256":"abc"}', '{"sha256":7}'])(
    'answers 400 to the body %j', async (body) => {
      expect((await confirm(NAME, body)).status).toBe(400);
    },
  );

  it('answers 405 to a GET', async () => {
    expect((await get(`/${NAME}/copied`)).status).toBe(405);
  });
});
