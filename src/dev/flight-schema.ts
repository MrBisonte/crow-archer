/**
 * The closed value sets of the flight log, for readers outside this repository.
 *
 * `schema/flight-log.json` is this module's output, written by
 * `npm run schema:flight`. flightdeck keeps a copy and flags a value that is
 * not in it, so a new map or event has to reach the file: the test beside this
 * module fails, and names the value, when the two differ.
 */

import { CHARACTERS } from '../net/protocol';
import { MAP_KINDS } from '../sim/arena-map';
import { BOSS_KINDS } from '../sim/bestiary';
import { SINGLE_PLAYER_MODES } from '../sim/game-mode';

import { ALARM_KINDS } from './flight-recorder';

/** Raised when the file's shape changes. A new value is not a new shape. */
const SCHEMA_VERSION = 1;

/**
 * Every value `pulse.state` can hold. game.js keeps its state in a plain
 * variable and exports no list, so the list is here and a test holds it to the
 * states game.js names.
 */
export const APP_STATES = [
  'menu', 'charselect', 'mapselect', 'controls', 'playing', 'stage_intro',
  'boss_entrance', 'boss_fight', 'paused', 'chooser', 'inventory', 'talents',
  'gameover', 'win', 'multiplayer',
] as const;

type EnumName = 'state' | 'mode' | 'map' | 'char' | 'boss' | 'alarm_class' | 'event';

export interface FlightSchema {
  readonly schemaVersion: number;
  readonly enums: Readonly<Record<EnumName, readonly string[]>>;
}

/**
 * Event names in the GameEvent union, in declaration order. A type union does
 * not exist at runtime, so the names are read from the source text of
 * src/sim/events.ts.
 */
export function declaredEvents(eventsSource: string): string[] {
  return [...new Set(
    [...eventsSource.matchAll(/\{ type: '([A-Z_]+)'/g)].map((m) => m[1] as string),
  )];
}

/** The schema as the source declares it. */
export function buildFlightSchema(eventsSource: string): FlightSchema {
  return {
    schemaVersion: SCHEMA_VERSION,
    enums: {
      state: APP_STATES,
      mode: SINGLE_PLAYER_MODES,
      map: MAP_KINDS,
      char: CHARACTERS,
      boss: BOSS_KINDS,
      alarm_class: ALARM_KINDS,
      event: declaredEvents(eventsSource),
    },
  };
}

/** One line per difference between the committed file and the source. */
export function schemaDrift(file: FlightSchema, source: FlightSchema): string[] {
  const drift: string[] = [];
  if (file.schemaVersion !== source.schemaVersion) {
    drift.push(`schemaVersion: the file has ${file.schemaVersion}, the source has ${source.schemaVersion}`);
  }
  for (const name of Object.keys(source.enums) as EnumName[]) {
    const inFile = file.enums[name] ?? [];
    const inSource = source.enums[name];
    const missing = inSource.filter((v) => !inFile.includes(v));
    const stale = inFile.filter((v) => !inSource.includes(v));
    drift.push(...missing.map((v) => `${name}: the file lacks "${v}"`));
    drift.push(...stale.map((v) => `${name}: the source lacks "${v}"`));
    if (missing.length + stale.length === 0 && inFile.join() !== inSource.join()) {
      drift.push(`${name}: the order differs`);
    }
  }
  return drift;
}
