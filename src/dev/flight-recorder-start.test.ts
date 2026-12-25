/**
 * Starting the recorder in a page: the notice comes first, and no record holds
 * the player's name. A page is stubbed, because this suite runs in node.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { noticeText, recordingCode } from './recording-notice';

const SEARCH = '?rec=1&name=Zed%20Realname';
const HREF = `https://example.test/play/${SEARCH}#top`;

type Listener = (e: unknown) => void;

/** What the page did, in order: the notice it showed and the records it sent. */
let did: { notice?: string; record?: Record<string, unknown> }[];
let listeners: Map<string, Listener>;

const records = () => did.flatMap((d) => (d.record === undefined ? [] : [d.record]));

beforeEach(async () => {
  did = [];
  listeners = new Map();
  const listen = (type: string, fn: Listener): void => { listeners.set(type, fn); };
  const box = { textContent: '', style: { cssText: '', display: '' }, setAttribute() {} };
  vi.stubGlobal('window', { addEventListener: listen });
  vi.stubGlobal('document', {
    title: 'CROW ARCHER', visibilityState: 'visible', addEventListener: listen,
    createElement: () => box,
    body: { append: () => { did.push({ notice: box.textContent }); } },
  });
  vi.stubGlobal('location', {
    href: HREF, search: SEARCH, hash: '#top', protocol: 'https:', host: 'example.test',
  });
  vi.stubGlobal('navigator', { userAgent: 'agent' });
  vi.stubGlobal('screen', { width: 1920 });
  vi.stubGlobal('innerWidth', 1920);
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    did.push({ record: JSON.parse(init.body) as Record<string, unknown> });
    return { ok: true };
  });
  vi.useFakeTimers();
  vi.resetModules();
  const recorder = await import('./flight-recorder');
  recorder.startFlightRecorder();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('starting the flight recorder', () => {
  it('shows the full notice before it sends anything', () => {
    const [first, second] = did;
    const cid = second?.record?.['cid'] as string;
    expect(first?.notice).toBe(noticeText(recordingCode(cid)));
    expect(second?.record?.['kind']).toBe('hello');
  });

  it('sends the address without the name in it', () => {
    expect(records()[0]?.['href']).toBe('https://example.test/play/?rec=1');
  });

  it('sends an error without the name in its file, message or stack', () => {
    // The build is one inlined page, so every frame names the page address.
    const error = new Error(`failed at ${HREF}`);
    error.stack = `Error: failed\n    at https://example.test/play/${SEARCH}:66:657791`;
    listeners.get('error')?.({ message: error.message, filename: HREF, lineno: 66, error });
    vi.advanceTimersByTime(1000);
    const sent = JSON.stringify(records());
    expect(records().map((r) => r['kind'])).toEqual(['hello', 'err', 'beat']);
    expect(sent).toContain('https://example.test/play/?rec=1:66:657791');
    expect(sent).not.toMatch(/Zed|Realname/);
  });
});
