// Works out which tracked sites switched between accepting a hybrid
// post-quantum key exchange and not accepting it, from one scan to the next.
//
// A site that could not be reached has not changed: it keeps the last status
// it was seen with (carried in `lastKnown`), and `unreachable` is never a
// `from` or `to`.

import type { Status } from './probe.ts';

/** A status that says something about the site: it answered, one way or the other. */
export type Settled = Exclude<Status, 'unreachable'>;

export interface Row {
  sector: string;
  name: string;
  host: string;
  status: string;
  lastKnown?: string | null;
}

export interface Change {
  /** ISO time of the scan that saw the new status. */
  date: string;
  sector: string;
  name: string;
  host: string;
  from: Settled;
  to: Settled;
}

function isSettled(value: unknown): value is Settled {
  return value === 'pq' || value === 'classical';
}

/** The status a site counts as having, looking through an unreachable scan to the last one that connected. */
export function settledStatus(row: { status: string; lastKnown?: string | null }): Settled | null {
  if (isSettled(row.status)) return row.status;
  if (row.status === 'unreachable' && isSettled(row.lastKnown)) return row.lastKnown;
  return null;
}

/** One Change per host whose settled status is known in both scans and differs. Ordered as in `current`. */
export function diffScans(previous: Row[], current: Row[], date: string): Change[] {
  const before = new Map(previous.map((row) => [row.host, row]));
  const changes: Change[] = [];
  for (const row of current) {
    const old = before.get(row.host);
    if (old === undefined) continue;
    const from = settledStatus(old);
    const to = settledStatus(row);
    if (from === null || to === null || from === to) continue;
    changes.push({ date, sector: row.sector, name: row.name, host: row.host, from, to });
  }
  return changes;
}

/**
 * `current`, with `lastKnown` set on every unreachable row to the matching
 * previous row's settled status (or null). Reachable rows carry no `lastKnown`.
 * Returns new objects and leaves both arguments untouched.
 */
export function carryLastKnown<T extends Row>(previous: Row[], current: T[]): T[] {
  const before = new Map(previous.map((row) => [row.host, row]));
  return current.map((row) => {
    const { lastKnown: _drop, ...rest } = row;
    if (row.status !== 'unreachable') return rest as T;
    const old = before.get(row.host);
    return { ...rest, lastKnown: old === undefined ? null : settledStatus(old) } as T;
  });
}
