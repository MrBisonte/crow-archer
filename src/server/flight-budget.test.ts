import { describe, expect, it } from 'vitest';

import { FlightBudget, IN_ALL, MIN_CHARGE_BYTES, PER_SENDER, WINDOW_MS, senderOf } from './flight-budget';

const NOW = Date.parse('2026-12-25T12:00:00.000Z');
const MB = 1_000_000;
const lineOf = (bytes: number): string => 'x'.repeat(bytes);
const ONE_MB = lineOf(MB);

/** How many of `count` records are taken. */
function taken(count: number, take: (i: number) => boolean): number {
  return Array.from({ length: count }, (_, i) => take(i)).filter(Boolean).length;
}

describe('FlightBudget', () => {
  it('takes an hour of two recorded pages from one address', () => {
    // Each sends a record a second, of about a kilobyte.
    const budget = new FlightBudget();
    expect(taken(2 * 3600, (i) =>
      budget.takes('home', { line: lineOf(1000), cid: `page-000${i % 2}` }, NOW + i))).toBe(2 * 3600);
  });

  it('stops one sender at its bytes, and nobody else', () => {
    const budget = new FlightBudget();
    const send = (who: string) => budget.takes(who, { line: ONE_MB, cid: null }, NOW);
    expect(taken(20, () => send('a'))).toBe(PER_SENDER.bytes / MB);
    expect(send('b')).toBe(true);
  });

  it('stops one sender at its page loads, and not the ones it already has', () => {
    const budget = new FlightBudget();
    const send = (who: string, cid: string) => budget.takes(who, { line: 'x', cid }, NOW);
    expect(taken(100, (i) => send('a', `made-up-${i}`))).toBe(PER_SENDER.pageLoads);
    expect(send('a', 'made-up-0')).toBe(true);
    expect(send('b', 'aaaaaaaa')).toBe(true);
  });

  it('holds the total however many addresses a sender has', () => {
    const files = new FlightBudget();
    expect(taken(500, (i) => files.takes(`s${i}`, { line: 'x', cid: `made-up-${i}` }, NOW)))
      .toBe(IN_ALL.pageLoads);
    const bytes = new FlightBudget();
    expect(taken(50, (i) => bytes.takes(`s${i}`, { line: ONE_MB, cid: null }, NOW)))
      .toBe(IN_ALL.bytes / MB);
  });

  it('counts an empty record for the least, so the index stays small', () => {
    const budget = new FlightBudget();
    const most = IN_ALL.bytes / MIN_CHARGE_BYTES;
    expect(taken(most + 10, (i) => budget.takes(`s${i}`, { line: '{}', cid: null }, NOW))).toBe(most);
  });

  it('counts a page load id that gets no file as bytes only', () => {
    const budget = new FlightBudget();
    expect(taken(100, (i) => budget.takes('a', { line: 'x', cid: `../${i}` }, NOW))).toBe(100);
  });

  it('starts over when the hour is over', () => {
    const budget = new FlightBudget();
    const send = (at: number) => budget.takes('a', { line: ONE_MB, cid: null }, at);
    taken(20, () => send(NOW));
    expect(send(NOW + WINDOW_MS - 1)).toBe(false);
    expect(taken(20, () => send(NOW + WINDOW_MS))).toBe(PER_SENDER.bytes / MB);
  });
});

describe('senderOf', () => {
  it.each([
    ['192.0.2.1', '192.0.2.1'],
    ['::ffff:192.0.2.1', '192.0.2.1'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2'],
    ['2001:0DB8:0001:0002::1', '2001:db8:1:2'],
    ['2001:db8::1', '2001:db8:0:0'],
    ['::1', '0:0:0:0'],
    ['', ''],
  ])('reads %s as %s', (address, sender) => {
    expect(senderOf(address)).toBe(sender);
  });
});
