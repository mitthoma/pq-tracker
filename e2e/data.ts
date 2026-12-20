// What the pages should show, worked out here from the same committed data
// files the build read. The files change every day, so no test hard-codes a
// count. The rules repeat the site's own (disputes, one entry per day, the
// trend) in a few lines, so a page that drifts from the data is caught.

import fs from 'node:fs';
import path from 'node:path';

type Status = 'pq' | 'classical' | 'unreachable';

interface Row {
  sector: string;
  name: string;
  host: string;
  status: Status;
  groups: string[];
  protocol: string | null;
  refusal?: string | null;
}

interface Day {
  date: string;
  total: number;
  pq: number;
}

const read = <T>(file: string): T => JSON.parse(fs.readFileSync(path.resolve('data', file), 'utf8')) as T;

const latest = read<{ scannedAt: string; scanner: { node: string; openssl: string }; results: Row[] }>('latest.json');
const sites = read<{ sectors: Array<{ id: string; name: string; short: string; sites: Array<{ name: string; host: string }> }> }>('sites.json');
const disputed = read<Array<{ host: string; seen: Status }>>('disputed.json');
const history = read<Day[]>('history.json');

const disputeFor = new Map(disputed.map((d) => [d.host, d]));
const rows: Row[] = latest.results.map((row) => {
  const dispute = disputeFor.get(row.host);
  return dispute && row.status !== 'unreachable' && row.status !== dispute.seen ? { ...row, status: 'unreachable' } : row;
});

const count = (list: Row[], status: Status) => list.filter((r) => r.status === status).length;

export const HYBRID_GROUPS = ['X25519MLKEM768', 'SecP256r1MLKEM768', 'SecP384r1MLKEM1024'];

export const expected = {
  scannedAt: latest.scannedAt,
  scanner: latest.scanner,
  total: rows.length,
  pq: count(rows, 'pq'),
  holdouts: rows.filter((r) => r.status === 'classical'),
  tracked: sites.sectors.reduce((n, s) => n + s.sites.length, 0),
  sectors: sites.sectors.map((s) => {
    const mine = rows.filter((r) => r.sector === s.id);
    return { id: s.id, name: s.name, short: s.short, total: mine.length, pq: count(mine, 'pq') };
  }),
  byGroup: HYBRID_GROUPS.map((group) => ({ group, accepted: rows.filter((r) => r.groups.includes(group)).length })),
  trend: (() => {
    const days = [...history].sort((a, b) => a.date.localeCompare(b.date));
    const to = days[days.length - 1];
    const from = days.find((d) => d.total === to?.total);
    return to && from && from !== to ? { from, to } : null;
  })(),
};

/** The scan time as the home page writes it. */
export function scanTime(iso: string): string {
  return `${new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(iso))} UTC`;
}
