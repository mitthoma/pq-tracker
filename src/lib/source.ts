// Where the site's numbers come from.
//
// The scan commits its results to data/ and then sends the same scan to the
// platform API, which keeps every scan in a database. The site asks the
// platform first and uses the committed files whenever the platform is not
// set, does not answer, answers with something that does not look like a
// scan, or is behind the files. The files are never wrong, only possibly
// older, so falling back is always safe.
//
// Nothing here imports Next or the data files, so it is tested without either.

import type { Settled } from '../../scanner/changes.ts';
import type { Status } from '../../scanner/probe.ts';
import type { Change, Day } from './switches.ts';

export interface ScanRow {
  sector: string;
  name: string;
  host: string;
  status: Status;
  groups: string[];
  protocol: string | null;
  refusal?: string | null;
  error: string | null;
  lastKnown?: Settled | null;
}

export interface Scan {
  scannedAt: string | null;
  scanner: { node: string; openssl: string } | null;
  results: ScanRow[];
}

export interface Bundle {
  latest: Scan;
  history: Day[];
  changes: Change[];
}

export interface Loaded extends Bundle {
  from: 'platform' | 'files';
  /** Why the files were used, when they were. */
  why?: string;
}

const STATUS = new Set(['pq', 'classical', 'unreachable']);
const SETTLED = new Set(['pq', 'classical']);
const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isDate = (v: unknown): v is string => isText(v) && !Number.isNaN(Date.parse(v));

/** Null when the answer is a usable scan, otherwise what is wrong with it. */
export function problemWith(bundle: unknown): string | null {
  const b = bundle as Partial<Bundle> | null;
  if (!b || typeof b !== 'object') return 'no answer';
  const { latest, history, changes } = b;
  if (!latest || !isDate(latest.scannedAt) || !Array.isArray(latest.results) || latest.results.length === 0) return 'the latest scan is empty or has no time';
  for (const row of latest.results) {
    if (!row || !isText(row.sector) || !isText(row.name) || !isText(row.host) || !STATUS.has(row.status) || !Array.isArray(row.groups) || !row.groups.every(isText)) {
      return 'a row of the latest scan is not a scan result';
    }
  }
  if (!Array.isArray(history) || history.length === 0) return 'the history is empty';
  for (const day of history) {
    if (!day || !isDate(day.date) || !isCount(day.total) || !isCount(day.pq) || day.pq > day.total) return 'a day of the history is not a count';
  }
  if (!Array.isArray(changes)) return 'the changes are not a list';
  for (const change of changes) {
    if (!change || !isDate(change.date) || !isText(change.name) || !isText(change.host) || !SETTLED.has(change.from) || !SETTLED.has(change.to)) return 'a change is not a change';
  }
  return null;
}

/**
 * The platform keeps every scan. The site's history is one entry per UTC day,
 * and a second scan on the same day replaces the first. That is the rule
 * scanner/scan.ts applies to data/history.json, repeated here so both sources
 * draw the same trend.
 */
export function onePerDay(history: Day[]): Day[] {
  const byDay = new Map<string, Day>();
  for (const entry of [...history].sort((a, b) => a.date.localeCompare(b.date))) byDay.set(entry.date.slice(0, 10), entry);
  return [...byDay.values()];
}

/** Platform data when it is a usable scan at least as new as the files. Otherwise the files. */
export function choose(files: Bundle, platform: unknown, failure?: string): Loaded {
  if (failure) return { ...files, from: 'files', why: failure };
  const problem = problemWith(platform);
  if (problem) return { ...files, from: 'files', why: problem };
  const fetched = platform as Bundle;
  const history = onePerDay(fetched.history);
  if (history[history.length - 1].date !== fetched.latest.scannedAt) return { ...files, from: 'files', why: 'the history does not end at the latest scan' };
  if (files.latest.scannedAt && Date.parse(fetched.latest.scannedAt as string) < Date.parse(files.latest.scannedAt)) {
    return { ...files, from: 'files', why: 'the platform is behind the committed scan' };
  }
  return { latest: { scannedAt: fetched.latest.scannedAt, scanner: fetched.latest.scanner ?? null, results: fetched.latest.results }, history, changes: fetched.changes, from: 'platform' };
}

export const REVALIDATE_SECONDS = 3600;
const PATHS = { latest: 'latest', history: 'history', changes: 'changes' } as const;

/** Asks the platform for the three things the site shows. Throws with a plain reason when any of them fails. */
export async function fetchBundle(base: string, send: typeof fetch = fetch): Promise<unknown> {
  const root = `${base.replace(/\/+$/, '')}/v1/checks/pq-key-exchange`;
  const get = async (name: keyof typeof PATHS) => {
    // `next` is read by Next.js to cache the answer for an hour. Plain Node ignores it.
    const response = await send(`${root}/${PATHS[name]}`, { signal: AbortSignal.timeout(5_000), next: { revalidate: REVALIDATE_SECONDS } } as RequestInit);
    if (!response.ok) throw new Error(`the platform answered ${response.status} for ${name}`);
    return response.json();
  };
  const [latest, history, changes] = await Promise.all([get('latest'), get('history'), get('changes')]);
  return { latest, history, changes };
}

/** Never throws. With no address set it does not ask at all. */
export async function load(files: Bundle, base: string | undefined, send: typeof fetch = fetch): Promise<Loaded> {
  if (!base) return { ...files, from: 'files', why: 'no platform address is set' };
  try {
    return choose(files, await fetchBundle(base, send));
  } catch (error) {
    return choose(files, null, error instanceof Error ? error.message : String(error));
  }
}
