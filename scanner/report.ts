// Tells the platform how today's scan job went, so "did last night's scan run"
// has an answer outside this repo's Actions log.
//
//   PLATFORM_URL=https://... PLATFORM_REPORT_TOKEN=... node scanner/report.ts [--ok] [--note "..."]
//
// The scan job runs this last, whether the scan worked or not. Without --ok it
// reports a failed run with no figures. It never fails the job: a missing
// token or address, or a platform that does not answer, is logged and that is
// all. The committed files in data/ are what the site reads either way.

import fs from 'node:fs';
import { countReasons } from './summary.ts';

interface ScanRow { status: string; protocol: string | null; refusal?: string | null }
interface LatestFile { scannedAt?: unknown; results?: unknown }
interface ChangeEntry { date?: unknown }

export interface Report {
  kind: 'scan';
  ranAt: string;
  ok: boolean;
  commit?: string;
  url?: string;
  figures: Record<string, number>;
  note?: string;
}

export interface ReportInput {
  ok: boolean;
  /** data/latest.json as parsed. Only read when ok. */
  latest: LatestFile | null;
  /** data/changes.json as parsed, or null if there is none. */
  changes: ChangeEntry[] | null;
  commit?: string;
  url?: string;
  note?: string;
  now?: Date;
}

/**
 * The report for one run. A run that worked is dated by the scan it wrote, so
 * sending it twice is one report. A run that failed is dated now and carries
 * no figures: data/latest.json is then yesterday's scan, not this one.
 */
export function buildReport(input: ReportInput): Report {
  const now = input.now ?? new Date();
  const rows = input.latest && Array.isArray(input.latest.results) ? (input.latest.results as ScanRow[]) : null;
  const scannedAt = input.latest && typeof input.latest.scannedAt === 'string' && !Number.isNaN(Date.parse(input.latest.scannedAt)) ? input.latest.scannedAt : null;
  const ok = input.ok && rows !== null && scannedAt !== null;

  const report: Report = { kind: 'scan', ranAt: ok ? new Date(scannedAt).toISOString() : now.toISOString(), ok, figures: {} };
  if (input.commit && /^[0-9a-f]{7,40}$/.test(input.commit)) report.commit = input.commit;
  if (input.url && input.url.startsWith('https://')) report.url = input.url;

  let note = input.note?.trim() ?? '';
  if (input.ok && !ok) note = ['data/latest.json has no scan in it', note].filter(Boolean).join('. ');
  if (note) report.note = note.slice(0, 300);

  if (ok) {
    const count = (status: string) => rows.filter((r) => r.status === status).length;
    report.figures = {
      hosts: rows.length,
      pq: count('pq'),
      classical: count('classical'),
      unreachable: count('unreachable'),
      ...Object.fromEntries(Object.entries(countReasons(rows)).map(([reason, n]) => [`reason.${reason}`, n])),
      // Sites this scan saw switch, as written to data/changes.json under the scan's own time.
      changes: (input.changes ?? []).filter((c) => c.date === scannedAt).length,
    };
  }
  return report;
}

export interface PostOptions {
  base: string;
  token: string;
  report: Report;
  attempts?: number;
  wait?: (ms: number) => Promise<void>;
  fetch?: typeof fetch;
}

/** Sends the report. Returns one line saying what happened. Never throws. */
export async function postReport(options: PostOptions): Promise<string> {
  const { base, token, report, attempts = 3 } = options;
  const wait = options.wait ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  const send = options.fetch ?? fetch;
  const url = `${base.replace(/\/+$/, '')}/v1/products/pq-tracker/reports`;
  let last = '';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await send(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(report),
        signal: AbortSignal.timeout(20_000),
      });
      if (response.status === 201) return 'Sent. The platform saved the report.';
      if (response.status === 200) return 'Sent. The platform already had this report.';
      last = `the platform answered ${response.status} ${(await response.text()).slice(0, 200)}`;
      // A 4xx will not get better by asking again: the token is wrong or the report was refused.
      if (response.status >= 400 && response.status < 500) break;
    } catch (error) {
      last = `no answer (${error instanceof Error ? error.message : String(error)})`;
    }
    if (attempt < attempts) await wait(attempt * 5_000);
  }
  return `::warning::The report was not sent: ${last}`;
}

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

if (import.meta.main) {
  const args = process.argv.slice(2);
  const noteAt = args.indexOf('--note');
  const runUrl = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : undefined;
  const changes = readJson('data/changes.json');
  const report = buildReport({
    ok: args.includes('--ok'),
    latest: readJson('data/latest.json') as LatestFile | null,
    changes: Array.isArray(changes) ? changes : null,
    commit: process.env.COMMIT,
    url: runUrl,
    note: noteAt === -1 ? undefined : args[noteAt + 1],
  });
  const base = process.env.PLATFORM_URL ?? '';
  const token = process.env.PLATFORM_REPORT_TOKEN ?? '';
  if (!base || !token) {
    console.log('PLATFORM_URL or PLATFORM_REPORT_TOKEN is not set, so the report was not sent. It would have been:');
    console.log(JSON.stringify(report, null, 1));
  } else if (!base.startsWith('https://')) {
    console.log('PLATFORM_URL is not https, so the report was not sent.');
  } else {
    console.log(await postReport({ base, token, report }));
  }
}
