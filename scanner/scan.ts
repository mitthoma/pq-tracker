// Scans every host in data/sites.json and writes data/latest.json,
// data/history.json and data/changes.json.
//
//   node scanner/scan.ts                 scan everything, write the data files
//   node scanner/scan.ts --dry           scan everything, write nothing
//   node scanner/scan.ts --host a.com b.com    check the hosts named and print one line each

import fs from 'node:fs';
import path from 'node:path';
import { probeHost, type ProbeResult } from './probe.ts';
import { normalizeHost } from './host.ts';
import { carryLastKnown, diffScans, type Change } from './changes.ts';
import { countReasons } from './summary.ts';

interface Site { name: string; host: string }
interface Sector { id: string; name: string; sites: Site[] }
interface Row extends ProbeResult { sector: string; name: string; host: string; lastKnown?: 'pq' | 'classical' | null }

const ROOT = path.resolve(import.meta.dirname, '..');
const SITES = path.join(ROOT, 'data', 'sites.json');
const LATEST = path.join(ROOT, 'data', 'latest.json');
const HISTORY = path.join(ROOT, 'data', 'history.json');
const CHANGES = path.join(ROOT, 'data', 'changes.json');
const MAX_CHANGES = 1000;

const CONCURRENCY = 6;
// If this share of hosts cannot be reached, the problem is the machine running
// the scan, not the hosts. Keep the previous data instead of publishing that.
const MAX_UNREACHABLE_SHARE = 0.25;

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const hostFlag = args.indexOf('--host');

async function main() {
  if (hostFlag !== -1) {
    // Everything after --host, up to the next flag, is a host to check.
    const hosts = args.slice(hostFlag + 1).filter((a, i, rest) => rest.slice(0, i + 1).every((x) => !x.startsWith('--')));
    if (hosts.length === 0) throw new Error('Usage: node scanner/scan.ts --host example.com [another.com ...]');
    for (const input of hosts) {
      const host = normalizeHost(input);
      if (host === null) {
        console.log(`${'invalid'.padEnd(11)} ${input}  not a public hostname`);
        continue;
      }
      const r = await probeHost({ host });
      const detail = r.status === 'pq' ? r.groups.join(', ') : r.status === 'classical' ? `${r.protocol}, hybrid attempt: ${r.refusal}` : r.error;
      console.log(`${r.status.padEnd(11)} ${host}  ${detail}`);
    }
    return;
  }

  const sectors: Sector[] = JSON.parse(fs.readFileSync(SITES, 'utf8')).sectors;
  const queue = sectors.flatMap((sector) => sector.sites.map((site) => ({ sector: sector.id, ...site })));
  const rows: Row[] = new Array(queue.length);

  let next = 0;
  async function worker() {
    while (next < queue.length) {
      const index = next++;
      const item = queue[index];
      rows[index] = { ...item, ...(await probeHost({ host: item.host })) };
      const r = rows[index];
      console.log(`${r.status.padEnd(11)} ${r.host}${r.groups.length ? '  ' + r.groups.join(', ') : ''}${r.refusal ? '  refused: ' + r.refusal : ''}${r.error ? '  ' + r.error : ''}`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const count = (list: Row[], status: string) => list.filter((r) => r.status === status).length;
  const scannedAt = new Date().toISOString();
  const summary = {
    date: scannedAt,
    total: rows.length,
    pq: count(rows, 'pq'),
    classical: count(rows, 'classical'),
    unreachable: count(rows, 'unreachable'),
    reasons: countReasons(rows),
    sectors: Object.fromEntries(
      sectors.map((s) => {
        const mine = rows.filter((r) => r.sector === s.id);
        return [s.id, { total: mine.length, pq: count(mine, 'pq') }];
      }),
    ),
  };

  const lines = [
    `Scanned ${summary.total} hosts at ${scannedAt}`,
    `  accept a hybrid post-quantum key exchange: ${summary.pq}`,
    `  classical only: ${summary.classical}`,
    `  could not connect: ${summary.unreachable}`,
    '',
    ...sectors.map((s) => `  ${s.name}: ${summary.sectors[s.id].pq} of ${summary.sectors[s.id].total}`),
  ];
  console.log('\n' + lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '```\n' + lines.join('\n') + '\n```\n');
  }

  if (summary.unreachable / summary.total > MAX_UNREACHABLE_SHARE) {
    console.error(`\nRefusing to write: ${summary.unreachable} of ${summary.total} hosts were unreachable. That points at this machine's network, not at them.`);
    process.exit(1);
  }
  if (dry) {
    fs.writeFileSync(path.join(ROOT, 'scan-result.json'), JSON.stringify({ scannedAt, results: rows }, null, 2) + '\n');
    console.log('\nDry run. Wrote scan-result.json only.');
    return;
  }

  // The results this scan replaces. Unreachable rows carry the last status
  // seen, so a site that drops out for a scan is not counted as a change.
  const previous = readPreviousResults();
  const results = carryLastKnown(previous, rows);
  const latest = {
    scannedAt,
    scanner: { node: process.version, openssl: process.versions.openssl },
    results,
  };
  fs.writeFileSync(LATEST, JSON.stringify(latest, null, 2) + '\n');

  const changes = diffScans(previous, results, scannedAt);
  const log: Change[] = fs.existsSync(CHANGES) ? JSON.parse(fs.readFileSync(CHANGES, 'utf8')) : [];
  log.push(...changes);
  fs.writeFileSync(CHANGES, JSON.stringify(log.slice(-MAX_CHANGES), null, 2) + '\n');
  console.log('');
  if (changes.length === 0) console.log('No site changed.');
  for (const c of changes) console.log(`${'changed'.padEnd(11)} ${c.host}  ${c.from} -> ${c.to}`);

  // One history entry per UTC day. A second scan on the same day replaces the first.
  // Entries written before reasons were recorded do not have the field.
  const history: Array<Omit<typeof summary, 'reasons'> & Partial<Pick<typeof summary, 'reasons'>>> =JSON.parse(fs.readFileSync(HISTORY, 'utf8'));
  const day = scannedAt.slice(0, 10);
  const kept = history.filter((entry) => entry.date.slice(0, 10) !== day);
  kept.push(summary);
  fs.writeFileSync(HISTORY, JSON.stringify(kept, null, 2) + '\n');
  console.log('\nWrote data/latest.json, data/history.json and data/changes.json.');
}

/** The results in data/latest.json before this scan overwrites it, or [] if there are none. */
function readPreviousResults(): Row[] {
  if (!fs.existsSync(LATEST)) return [];
  const results = JSON.parse(fs.readFileSync(LATEST, 'utf8')).results;
  return Array.isArray(results) ? results : [];
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
