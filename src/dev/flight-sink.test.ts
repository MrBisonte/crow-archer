import { describe, expect, it } from 'vitest';

import { toRecord } from './flight-path';

describe('toRecord', () => {
  it('wraps a payload object with the server receive time', () => {
    expect(JSON.parse(toRecord('{"kind":"beat","raf":42}', 1234).line)).toEqual({
      srv: 1234,
      kind: 'beat',
      raf: 42,
    });
  });

  it('keeps the server stamp when the client sends its own srv key', () => {
    const line = JSON.parse(toRecord('{"srv":1,"kind":"beat"}', 999).line) as { srv: number };
    expect(line.srv).toBe(999);
  });

  it('reads the page load id, and reads any other type as none', () => {
    expect(toRecord('{"cid":"abcdefgh"}', 0).cid).toBe('abcdefgh');
    expect(toRecord('{"cid":42}', 0).cid).toBeNull();
    expect(toRecord('{}', 0).cid).toBeNull();
  });

  it('refuses a JSON array', () => {
    expect(() => toRecord('[1,2]', 0)).toThrow();
  });

  it('refuses a JSON primitive', () => {
    expect(() => toRecord('"beat"', 0)).toThrow();
  });

  it('refuses a body that is not JSON', () => {
    expect(() => toRecord('beat', 0)).toThrow();
  });
});
