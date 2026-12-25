import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { APP_STATES, buildFlightSchema, schemaDrift, type FlightSchema } from './flight-schema';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
const built = buildFlightSchema(read('../sim/events.ts'));

describe('schema/flight-log.json', () => {
  it('matches the source lists. When this fails, run: npm run schema:flight', () => {
    const committed = JSON.parse(read('../../schema/flight-log.json')) as FlightSchema;
    expect(schemaDrift(committed, built)).toEqual([]);
  });

  it('holds every list, none of them empty', () => {
    expect(Object.keys(built.enums)).toEqual([
      'state', 'mode', 'map', 'char', 'boss', 'alarm_class', 'event',
    ]);
    for (const values of Object.values(built.enums)) expect(values.length).toBeGreaterThan(2);
  });

  it('reads each event once, in declaration order', () => {
    const src = "| { type: 'B_EVENT'; x: number }\n| { type: 'A_EVENT' }\n| { type: 'B_EVENT' }";
    expect(buildFlightSchema(src).enums.event).toEqual(['B_EVENT', 'A_EVENT']);
  });
});

describe('schemaDrift', () => {
  const withMaps = (map: string[]): FlightSchema => ({ ...built, enums: { ...built.enums, map } });

  it('names a value the file lacks', () => {
    expect(schemaDrift(withMaps(['forest']), withMaps(['forest', 'swamp'])))
      .toEqual(['map: the file lacks "swamp"']);
  });

  it('names a value the source no longer has', () => {
    expect(schemaDrift(withMaps(['forest', 'swamp']), withMaps(['forest'])))
      .toEqual(['map: the source lacks "swamp"']);
  });

  it('reports a changed order', () => {
    expect(schemaDrift(withMaps(['maze', 'forest']), withMaps(['forest', 'maze'])))
      .toEqual(['map: the order differs']);
  });

  it('reports a changed version', () => {
    expect(schemaDrift({ ...built, schemaVersion: 0 }, built))
      .toEqual(['schemaVersion: the file has 0, the source has 1']);
  });
});

describe('APP_STATES', () => {
  it('holds exactly the states game.js names', () => {
    // game.js is plain JavaScript and declares no list. Every state it knows
    // appears in a comparison, an assignment or a transition.
    const named = [...read('../legacy/game.js').matchAll(
      /(?:appState (?:=|===|!==) |transitionTo\()'([a-z_]+)'/g,
    )].map((m) => m[1]);
    expect([...new Set(named)].sort()).toEqual([...APP_STATES].sort());
  });
});
