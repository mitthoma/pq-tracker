import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'vitest';
import { buildReport, postReport, type Report } from './report.ts';

const latest = {
  scannedAt: '2026-12-20T15:21:24.452Z',
  results: [
    { status: 'pq', protocol: 'TLSv1.3', refusal: null },
    { status: 'pq', protocol: 'TLSv1.3', refusal: null },
    { status: 'classical', protocol: 'TLSv1.2', refusal: 'ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION' },
    { status: 'classical', protocol: 'TLSv1.3', refusal: 'ECONNRESET' },
    { status: 'classical', protocol: 'TLSv1.3', refusal: 'TIMEOUT' },
    { status: 'unreachable', protocol: null, refusal: null },
  ],
};
const changes = [
  { date: '2026-12-19T15:05:00.000Z' },
  { date: '2026-12-20T15:21:24.452Z' },
  { date: '2026-12-20T15:21:24.452Z' },
];
const now = new Date('2026-12-20T15:30:00.000Z');

test('a run that worked is dated by its scan and counts what the scan saw', () => {
  const report = buildReport({ ok: true, latest, changes, commit: 'a1af4a8', url: 'https://github.com/x/y/actions/runs/1', now });
  assert.deepEqual(report, {
    kind: 'scan',
    ranAt: '2026-12-20T15:21:24.452Z',
    ok: true,
    commit: 'a1af4a8',
    url: 'https://github.com/x/y/actions/runs/1',
    figures: {
      hosts: 6,
      pq: 2,
      classical: 3,
      unreachable: 1,
      'reason.tls12': 1,
      'reason.refused': 0,
      'reason.dropped': 1,
      'reason.timeout': 1,
      'reason.other': 0,
      changes: 2,
    },
  });
});

test('a run that failed is dated now and carries no figures, since the file is the previous scan', () => {
  const report = buildReport({ ok: false, latest, changes, note: 'sent to the platform: skipped', now });
  assert.equal(report.ok, false);
  assert.equal(report.ranAt, '2026-12-20T15:30:00.000Z');
  assert.deepEqual(report.figures, {});
  assert.equal(report.note, 'sent to the platform: skipped');
});

test('a run said to have worked, with no scan in the file, is reported as failed', () => {
  const report = buildReport({ ok: true, latest: null, changes: null, now });
  assert.equal(report.ok, false);
  assert.equal(report.ranAt, now.toISOString());
  assert.match(report.note ?? '', /no scan in it/);
});

test('a commit or address the platform would refuse is left out instead of sinking the report', () => {
  const report = buildReport({ ok: true, latest, changes: null, commit: 'not-a-sha', url: 'http://insecure', now });
  assert.equal(report.commit, undefined);
  assert.equal(report.url, undefined);
  assert.equal(report.figures.changes, 0);
});

/** A local stand-in for the platform. `answers` are given out in order; the last one repeats. */
async function api(t: { onTestFinished: (fn: () => Promise<void>) => void }, answers: number[]) {
  const seen: { url: string; auth: string; body: string }[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      seen.push({ url: req.url ?? '', auth: req.headers.authorization ?? '', body: Buffer.concat(chunks).toString('utf8') });
      res.writeHead(answers[Math.min(seen.length, answers.length) - 1]).end('{"error":"said why"}');
    });
  });
  await new Promise<void>((done) => server.listen(0, done));
  t.onTestFinished(() => new Promise<void>((done) => server.close(() => done())));
  return { base: `http://localhost:${(server.address() as { port: number }).port}`, seen };
}

const wait = async () => {};
const report: Report = { kind: 'scan', ranAt: '2026-12-20T15:21:24.452Z', ok: true, figures: { hosts: 1 } };

test('the report goes to the pq-tracker product with its token', async (t) => {
  const { base, seen } = await api(t, [201]);
  assert.match(await postReport({ base: `${base}/`, token: 'tok', report, wait }), /^Sent/);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, '/v1/products/pq-tracker/reports');
  assert.equal(seen[0].auth, 'Bearer tok');
  assert.deepEqual(JSON.parse(seen[0].body), report);
});

test('a refused report is a warning, not an error, and is not sent again', async (t) => {
  const { base, seen } = await api(t, [401]);
  const line = await postReport({ base, token: 'secret-token', report, wait });
  assert.match(line, /^::warning::The report was not sent: the platform answered 401/);
  assert.ok(!line.includes('secret-token'));
  assert.equal(seen.length, 1);
});

test('a platform that is down is tried again, then given up on without throwing', async () => {
  let calls = 0;
  const failing = (async () => { calls += 1; throw new Error('connect ECONNREFUSED'); }) as unknown as typeof fetch;
  const line = await postReport({ base: 'http://localhost:1', token: 'tok', report, attempts: 3, wait, fetch: failing });
  assert.match(line, /no answer \(connect ECONNREFUSED\)/);
  assert.equal(calls, 3);
});
