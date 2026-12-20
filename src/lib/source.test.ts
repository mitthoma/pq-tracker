import assert from 'node:assert/strict';
import { test } from 'vitest';
import { choose, load, onePerDay, problemWith, type Bundle } from './source.ts';

const row = (host: string, status: 'pq' | 'classical' | 'unreachable' = 'pq') => ({ sector: 'banks', name: host, host, status, groups: status === 'pq' ? ['X25519MLKEM768'] : [], protocol: 'TLSv1.3', error: null });
const bundle = (scannedAt: string, extra: Partial<Bundle> = {}): Bundle => ({
  latest: { scannedAt, scanner: { node: 'v24', openssl: '3.5' }, results: [row('a.example'), row('b.example', 'classical')] },
  history: [{ date: '2026-12-05T21:29:39.119Z', total: 2, pq: 1 }, { date: scannedAt, total: 2, pq: 1 }],
  changes: [{ date: '2026-12-07T23:01:34.259Z', name: 'a', host: 'a.example', from: 'classical', to: 'pq' }],
  ...extra,
});
const FILES = bundle('2026-12-13T01:19:18.867Z');
const NEWER = bundle('2026-12-14T01:07:38.604Z');

test('the platform is used when it is the same scan as the files or a newer one', () => {
  assert.equal(choose(FILES, bundle('2026-12-13T01:19:18.867Z')).from, 'platform');
  const newer = choose(FILES, NEWER);
  assert.equal(newer.from, 'platform');
  assert.equal(newer.latest.scannedAt, '2026-12-14T01:07:38.604Z');
  assert.equal(newer.why, undefined);
});

test('the files are used when the platform is behind them', () => {
  const out = choose(NEWER, FILES);
  assert.equal(out.from, 'files');
  assert.equal(out.latest.scannedAt, '2026-12-14T01:07:38.604Z');
  assert.match(out.why ?? '', /behind/);
});

test('an answer that is not a scan falls back to the files and says what was wrong', () => {
  const bad: Array<[unknown, RegExp]> = [
    [null, /no answer/],
    [{ error: 'No database is connected to this deployment yet.' }, /latest scan is empty/],
    [{ ...NEWER, latest: { ...NEWER.latest, results: [] } }, /empty/],
    [{ ...NEWER, latest: { ...NEWER.latest, scannedAt: 'yesterday' } }, /no time/],
    [{ ...NEWER, latest: { ...NEWER.latest, results: [{ ...row('a.example'), status: 'maybe' }] } }, /not a scan result/],
    [{ ...NEWER, latest: { ...NEWER.latest, results: [{ ...row('a.example'), groups: 'X25519MLKEM768' }] } }, /not a scan result/],
    [{ ...NEWER, history: [] }, /history is empty/],
    [{ ...NEWER, history: [{ date: NEWER.latest.scannedAt, total: 2, pq: 3 }] }, /not a count/],
    [{ ...NEWER, changes: {} }, /not a list/],
    [{ ...NEWER, changes: [{ date: '2026-12-07T23:01:34.259Z', name: 'a', host: 'a.example', from: 'classical', to: 'unreachable' }] }, /not a change/],
    [{ ...NEWER, history: [{ date: '2026-12-12T02:37:50.945Z', total: 2, pq: 1 }] }, /does not end at the latest scan/],
  ];
  for (const [answer, why] of bad) {
    const out = choose(FILES, answer);
    assert.equal(out.from, 'files');
    assert.equal(out.latest, FILES.latest);
    assert.match(out.why ?? '', why);
  }
  assert.equal(problemWith(NEWER), null);
});

test('the history is cut to one entry per day, the later scan winning, as the scan does for its own file', () => {
  const days = onePerDay([
    { date: '2026-12-06T18:01:01.562Z', total: 492, pq: 436 },
    { date: '2026-12-05T18:51:37.130Z', total: 155, pq: 143 },
    { date: '2026-12-05T21:29:39.119Z', total: 492, pq: 436 },
    { date: '2026-12-06T16:49:43.772Z', total: 492, pq: 435 },
  ]);
  assert.deepEqual(days.map((d) => d.date), ['2026-12-05T21:29:39.119Z', '2026-12-06T18:01:01.562Z']);
});

test('with no address nothing is asked, and a failure of any of the three requests means the files', async () => {
  let asked = 0;
  const never = (async () => { asked += 1; throw new Error('should not be called'); }) as unknown as typeof fetch;
  const unset = await load(FILES, undefined, never);
  assert.deepEqual([unset.from, asked], ['files', 0]);

  const answers: Record<string, unknown> = { latest: NEWER.latest, history: NEWER.history, changes: NEWER.changes };
  const urls: string[] = [];
  const good = (async (url: string) => { urls.push(url); return new Response(JSON.stringify(answers[url.split('/').pop() as string])); }) as unknown as typeof fetch;
  const ok = await load(FILES, 'https://platform.example/', good);
  assert.equal(ok.from, 'platform');
  assert.deepEqual(urls.sort(), ['changes', 'history', 'latest'].map((p) => `https://platform.example/v1/checks/pq-key-exchange/${p}`));

  const oneFails = (async (url: string) => (url.endsWith('/changes') ? new Response('{}', { status: 503 }) : new Response(JSON.stringify(answers[url.split('/').pop() as string])))) as unknown as typeof fetch;
  const failed = await load(FILES, 'https://platform.example', oneFails);
  assert.equal(failed.from, 'files');
  assert.match(failed.why ?? '', /answered 503 for changes/);

  const down = (async () => { throw new Error('fetch failed'); }) as unknown as typeof fetch;
  assert.equal((await load(FILES, 'https://platform.example', down)).why, 'fetch failed');
});
