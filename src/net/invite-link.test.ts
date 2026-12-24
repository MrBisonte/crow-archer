import { describe, expect, it } from 'vitest';

import { inviteLink, invitedRoom, joinsUnasked } from './invite-link';

describe('inviteLink', () => {
  it('names the room on the page the host is playing', () => {
    expect(inviteLink('https://crow-archer.fly.dev/', 'QRTZ'))
      .toBe('https://crow-archer.fly.dev/?room=QRTZ');
    expect(inviteLink('https://mrbisonte.github.io/crow-archer/', 'QRTZ'))
      .toBe('https://mrbisonte.github.io/crow-archer/?room=QRTZ');
  });

  it('carries the server the host is on and nothing else from the page', () => {
    const link = new URL(
      inviteLink('https://a.test/?name=ALEX&server=wss://b.test/ws&room=OLDD&rec=1#x', 'QRTZ')!,
    );
    expect([...link.searchParams]).toEqual([['server', 'wss://b.test/ws'], ['room', 'QRTZ']]);
    expect(link.hash).toBe('');
  });

  it('has no link for a page opened from disk, which nobody else can open', () => {
    expect(inviteLink('file:///C:/games/crow-archer.html', 'QRTZ')).toBeNull();
  });
});

describe('invitedRoom', () => {
  it('reads back the room a link names', () => {
    expect(invitedRoom(new URL(inviteLink('https://a.test/', 'QRTZ')!).search)).toBe('QRTZ');
  });

  it('accepts a code typed by hand in lower case', () => {
    expect(invitedRoom('?room=qrtz')).toBe('QRTZ');
  });

  it.each(['', '?room=', '?room=QRT', '?room=QRTZZ', '?room=QR7Z', '?pace=calm'])(
    'finds no invite in "%s"',
    (search) => {
      expect(invitedRoom(search)).toBeNull();
    },
  );
});

describe('joinsUnasked', () => {
  it.each([
    ['?room=QRTZ', true],
    ['?room=QRTZ&server=wss://b.test/ws', false],
    ['?server=wss://b.test/ws', false],
    ['', false],
  ])('for "%s" is %s', (search, expected) => {
    expect(joinsUnasked(search)).toBe(expected);
  });
});
