/**
 * How much the flight sink takes in an hour, from one sender and in all.
 *
 * The sink answers anybody on the internet, so without this one sender fills
 * the volume or uses up the page load files in seconds, and then nobody is
 * recorded. One recorded page sends about 3.6 MB an hour.
 *
 * Two limits, because an address is only as good as what reports it. The one
 * per sender keeps one visitor from spending what the others need. The total
 * holds however many addresses a sender has, or claims to have. At the total,
 * an empty 1 GB volume takes over a day to reach the stop in flight-storage.ts,
 * and the daily alert comes before that.
 *
 * A sender's address is kept in memory for the hour and never written.
 */

import { isIPv6 } from 'node:net';

import { isPageLoadId } from '../dev/flight-files';
import type { FlightRecord } from '../dev/flight-path';

/** What is allowed in one window. */
export interface Allowance {
  readonly bytes: number;
  /** Different page loads, so files. */
  readonly pageLoads: number;
}

export const WINDOW_MS = 60 * 60 * 1000;
export const PER_SENDER: Allowance = { bytes: 10_000_000, pageLoads: 30 };
export const IN_ALL: Allowance = { bytes: 30_000_000, pageLoads: 90 };

/** The least a record counts for, so the smallest ones cannot fill this index. */
export const MIN_CHARGE_BYTES = 1000;

interface Spent {
  bytes: number;
  readonly pageLoads: Set<string>;
}

export class FlightBudget {
  #windowStart = 0;
  #bytes = 0;
  #pageLoads = 0;
  readonly #senders = new Map<string, Spent>();

  /** Whether this record is within both limits. Counts it when it is. */
  takes(sender: string, record: FlightRecord, now: number): boolean {
    this.#startWindow(now);
    const spent = this.#senders.get(sender) ?? { bytes: 0, pageLoads: new Set<string>() };
    const bytes = Math.max(MIN_CHARGE_BYTES, Buffer.byteLength(record.line));
    const cid = isPageLoadId(record.cid) && !spent.pageLoads.has(record.cid) ? record.cid : null;
    const pageLoads = cid === null ? 0 : 1;

    if (spent.bytes + bytes > PER_SENDER.bytes || this.#bytes + bytes > IN_ALL.bytes) return false;
    if (spent.pageLoads.size + pageLoads > PER_SENDER.pageLoads
        || this.#pageLoads + pageLoads > IN_ALL.pageLoads) return false;

    spent.bytes += bytes;
    this.#bytes += bytes;
    this.#pageLoads += pageLoads;
    if (cid !== null) spent.pageLoads.add(cid);
    this.#senders.set(sender, spent);
    return true;
  }

  /** Starts a new window when the last one is over, or the clock went back. */
  #startWindow(now: number): void {
    const age = now - this.#windowStart;
    if (age >= 0 && age < WINDOW_MS) return;
    this.#windowStart = now;
    this.#bytes = 0;
    this.#pageLoads = 0;
    this.#senders.clear();
  }
}

/**
 * The sender an address stands for. An IPv6 customer holds a whole /64, so the
 * first four groups are the sender and the rest is theirs to vary.
 */
export function senderOf(address: string): string {
  if (!isIPv6(address)) return address;
  // An IPv4 client of a dual-stack socket: ::ffff:192.0.2.1
  if (address.includes('.')) return address.slice(address.lastIndexOf(':') + 1);
  const [head = '', tail] = address.split('::');
  const groups = (part: string): string[] => (part === '' ? [] : part.split(':'));
  const left = groups(head);
  const right = groups(tail ?? '');
  const zeros = Array.from({ length: 8 - left.length - right.length }, () => '0');
  return [...left, ...zeros, ...right].slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':');
}
