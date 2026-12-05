import sitesFile from '../../data/sites.json';
import latestFile from '../../data/latest.json';

export type Status = 'pq' | 'classical' | 'unreachable';

export interface Row {
  sector: string;
  name: string;
  host: string;
  status: Status;
  groups: string[];
  protocol: string | null;
  error: string | null;
}

interface Latest {
  scannedAt: string | null;
  scanner: { node: string; openssl: string } | null;
  results: Row[];
}

export interface SectorView {
  id: string;
  name: string;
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
  sectors: SectorView[];
}

const ORDER: Record<Status, number> = { pq: 0, classical: 1, unreachable: 2 };

export function getSnapshot(): Snapshot {
  const latest = latestFile as unknown as Latest;
  const rows = latest.results;
  const count = (list: Row[], status: Status) => list.filter((r) => r.status === status).length;

  const sectors = sitesFile.sectors.map((sector) => {
    const mine = rows
      .filter((r) => r.sector === sector.id)
      .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name));
    return { id: sector.id, name: sector.name, total: mine.length, pq: count(mine, 'pq'), rows: mine };
  });

  return {
    scannedAt: latest.scannedAt,
    scanner: latest.scanner,
    total: rows.length,
    pq: count(rows, 'pq'),
    classical: count(rows, 'classical'),
    unreachable: count(rows, 'unreachable'),
    sectors,
  };
}

export const trackedCount = sitesFile.sectors.reduce((n, s) => n + s.sites.length, 0);

export function formatScanTime(iso: string): string {
  const formatted = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(new Date(iso));
  return `${formatted} UTC`;
}

export function describe(row: Row): string {
  if (row.status === 'pq') return `Accepts ${row.groups.join(', ')}`;
  if (row.status === 'classical') return `Classical key exchange only, ${row.protocol?.replace('TLSv', 'TLS ')}`;
  return `Could not connect${row.error ? ` (${row.error})` : ''}`;
}
