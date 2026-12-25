// Writes schema/flight-log.json from the TypeScript lists.
// Usage: npm run schema:flight
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { buildFlightSchema } from '../src/dev/flight-schema';

const events = readFileSync(new URL('../src/sim/events.ts', import.meta.url), 'utf8');
const target = new URL('../schema/flight-log.json', import.meta.url);

mkdirSync(new URL('.', target), { recursive: true });
writeFileSync(target, `${JSON.stringify(buildFlightSchema(events), null, 2)}\n`);
console.log('wrote schema/flight-log.json');
