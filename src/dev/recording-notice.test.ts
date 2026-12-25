import { describe, expect, it } from 'vitest';

import { APP_STATES } from './flight-schema';
import {
  NOTICE_MS, noticeFontPx, noticeText, noticeView, recordingCode, showRecordingNotice,
} from './recording-notice';

const CID = '06c7a45a-a550-468f-836b-729691f60b54';

describe('recordingCode', () => {
  it('is the first 8 characters of the page load id', () => {
    expect(recordingCode(CID)).toBe('06c7a45a');
  });
});

describe('noticeText', () => {
  const text = noticeText('06c7a45a');

  it('says the play is recorded and published, where, and without a name', () => {
    expect(text).toContain('recorded and published');
    expect(text).toContain('flightdeck');
    expect(text).toContain('without a name');
  });

  it('says how to ask for deletion, with the code', () => {
    expect(text).toContain('https://github.com/MrBisonte/flightdeck/issues');
    expect(text).toContain('06c7a45a');
  });

  it('says how to stop it', () => {
    expect(text).toContain('Remove ?rec=1 from the address');
  });
});

describe('noticeFontPx', () => {
  it('is 12 px where the page is as wide as the screen or narrower', () => {
    expect(noticeFontPx(1280, 1920)).toBe(12);
    expect(noticeFontPx(375, 375)).toBe(12);
  });

  it('grows on a phone, which lays this page out at 980 px and shrinks it', () => {
    // 980 px on a 375 px screen draws every CSS pixel at 0.38 of its size.
    expect(noticeFontPx(980, 375) * (375 / 980)).toBeCloseTo(12);
  });

  it('falls back to 12 px when the screen reports no width', () => {
    expect(noticeFontPx(1280, 0)).toBe(12);
  });
});

describe('noticeView', () => {
  it('shows the full notice for at least 10 seconds on every screen', () => {
    expect(NOTICE_MS).toBeGreaterThanOrEqual(10_000);
    for (const state of [null, ...APP_STATES]) {
      expect(noticeView(10_000, state)).toBe('full');
    }
  });

  it('gets out of the way of a run after that', () => {
    for (const state of ['playing', 'boss_fight', 'boss_entrance', 'multiplayer']) {
      expect(noticeView(NOTICE_MS, state)).toBe('hidden');
    }
  });

  it('shows the code again on the screens around a run', () => {
    for (const state of ['menu', 'paused', 'gameover', 'win']) {
      expect(noticeView(NOTICE_MS, state)).toBe('code');
    }
  });
});

/** The few members of Document the notice touches. */
function fakePage() {
  const box = { textContent: '', style: { cssText: '', display: '' }, setAttribute() {} };
  const appended: unknown[] = [];
  const page = {
    title: 'CROW ARCHER',
    createElement: () => box,
    body: { append: (el: unknown) => { appended.push(el); } },
  };
  return { box, appended, page, doc: page as unknown as Document };
}

describe('showRecordingNotice', () => {
  it('puts the full notice on the page at once', () => {
    const { box, appended, doc } = fakePage();
    showRecordingNotice(doc, '06c7a45a', 12);
    expect(appended).toEqual([box]);
    expect(box.textContent).toBe(noticeText('06c7a45a'));
  });

  it('never takes a click or a tap from the game', () => {
    const { box, doc } = fakePage();
    showRecordingNotice(doc, '06c7a45a', 12);
    expect(box.style.cssText).toContain('pointer-events:none');
    expect(box.style.cssText).toContain('font:12px');
  });

  it('keeps the code in the page title for the life of the page', () => {
    const { page, doc } = fakePage();
    showRecordingNotice(doc, '06c7a45a', 12);
    expect(page.title).toBe('CROW ARCHER (REC 06c7a45a)');
  });

  it('counts only the time it was given, so a hidden tab does not use it up', () => {
    const { box, doc } = fakePage();
    const update = showRecordingNotice(doc, '06c7a45a', 12);
    update('playing', 0);
    update('playing', NOTICE_MS - 1);
    expect(box.style.display).toBe('block');
    update('playing', 1);
    expect(box.style.display).toBe('none');
    update('paused', 500);
    expect(box.style.display).toBe('block');
    expect(box.textContent).toBe('REC 06c7a45a');
  });
});
