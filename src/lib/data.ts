import sitesFile from '../../data/sites.json';
import latestFile from '../../data/latest.json';
import disputedFile from '../../data/disputed.json';
import changesFile from '../../data/changes.json';
import historyFile from '../../data/history.json';
import { HYBRID_GROUPS } from '../../scanner/groups.ts';
import { applyDisputes, type Dispute } from './disputed.ts';
import { cache } from 'react';
import { explainRefusal } from './refusal.ts';
import { load, type Loaded } from './source.ts';
import { sortChanges, trend, type Change, type Day } from './switches.ts';

export { explainRefusal };

export type Status = 'pq' | 'classical' | 'unreachable';

export interface Row {
  sector: string;
  name: string;
  host: string;
  status: Status;
  groups: string[];
  protocol: string | null;
  refusal?: string | null;
  error: string | null;
  /** On an unreachable row: the last status seen when it did connect, or null. */
  lastKnown?: 'pq' | 'classical' | null;
  /** Set when a second network saw this site accept. The row is then shown as having no clear answer. */
  disputed?: string;
}

interface Latest {
  scannedAt: string | null;
  scanner: { node: string; openssl: string } | null;
  results: Row[];
}

export interface SectorView {
  id: string;
  name: string;
  short: string;
  total: number;
  pq: number;
  rows: Row[];
}

export interface Snapshot {
  scannedAt: string | null;
  scanner: Latest['scanner'];
  total: number;
  pq: number;
  classical: number;
  unreachable: number;
  /** How many sites completed a handshake with each hybrid group. */
  byGroup: Array<{ group: string; accepted: number }>;
  sectors: SectorView[];
}

const ORDER: Record<Status, number> = { pq: 0, classical: 1, unreachable: 2 };

/**
 * The scan data for this render: from the platform API when PLATFORM_URL is
 * set and it answers with a scan at least as new as the committed files,
 * otherwise from the files. See src/lib/source.ts. Asked once per render.
 */
export const getData: () => Promise<Loaded> = cache(() =>
  load(
    { latest: latestFile as unknown as Latest, history: historyFile as Day[], changes: changesFile as Change[] },
    process.env.PLATFORM_URL,
  ),
);

export async function getSnapshot(): Promise<Snapshot> {
  const latest = (await getData()).latest as Latest;
  // A result that a second network contradicts is shown as no clear answer. See src/lib/disputed.ts.
  const rows: Row[] = applyDisputes(latest.results, disputedFile as Dispute[]);
  const count = (list: Row[], status: Status) => list.filter((r) => r.status === status).length;

  const sectors = sitesFile.sectors.map((sector) => {
    const mine = rows
      .filter((r) => r.sector === sector.id)
      .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name));
    return { id: sector.id, name: sector.name, short: sector.short, total: mine.length, pq: count(mine, 'pq'), rows: mine };
  });

  return {
    scannedAt: latest.scannedAt,
    scanner: latest.scanner,
    total: rows.length,
    pq: count(rows, 'pq'),
    classical: count(rows, 'classical'),
    unreachable: count(rows, 'unreachable'),
    byGroup: HYBRID_GROUPS.map((group) => ({
      group,
      accepted: rows.filter((r) => r.groups.includes(group)).length,
    })),
    sectors,
  };
}

/** The widest sector, so every row of the lattice has the same number of columns. */
export const widestSector = Math.max(...sitesFile.sectors.map((s) => s.sites.length));

export const trackedCount = sitesFile.sectors.reduce((n, s) => n + s.sites.length, 0);

export function formatScanTime(iso: string): string {
  const formatted = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(new Date(iso));
  return `${formatted} UTC`;
}

/** A day, written out: "December 8". The year is added only when it is not the year of the latest scan. */
export function formatDay(iso: string): string {
  const latest = (latestFile as unknown as Latest).scannedAt ?? iso;
  const sameYear = latest.slice(0, 4) === iso.slice(0, 4);
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: sameYear ? undefined : 'numeric', timeZone: 'UTC' }).format(new Date(iso));
}

/** Who has switched since tracking began, who keeps flipping, and how the count has moved. */
export async function getMovement() {
  const { changes, history } = await getData();
  const disputed = (disputedFile as Dispute[]).map((d) => d.host);
  return { ...sortChanges(changes, disputed), trend: trend(history) };
}

export function describe(row: Row): string {
  if (row.status === 'pq') return `Accepts ${row.groups.join(', ')}`;
  if (row.status === 'classical') return explainRefusal(row);
  if (row.disputed) return `Answers differ by network. ${row.disputed}`;
  return `Could not connect${row.error ? ` (${row.error})` : ''}`;
}
