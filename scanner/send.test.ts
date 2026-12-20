import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'vitest';
import { sendScan } from './send.ts';

/** A local stand-in for the API. `answers` are given out in order; the last one repeats. */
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

const waits: number[] = [];
const wait = async (ms: number) => { waits.push(ms); };

test('a new scan is saved, with the token and the file as it is', async (t) => {
  const { base, seen } = await api(t, [201]);
  assert.equal(await sendScan({ base: `${base}/`, token: 'tok', body: '{"scannedAt":"x"}', wait }), 'saved');
  assert.deepEqual(seen, [{ url: '/v1/checks/pq-key-exchange/runs', auth: 'Bearer tok', body: '{"scannedAt":"x"}' }]);
});

test('a scan the API already has is not an error', async (t) => {
  const { base } = await api(t, [200]);
  assert.equal(await sendScan({ base, token: 'tok', body: '{}', wait }), 'already there');
});

test('a server error is tried again, with a longer wait each time', async (t) => {
  waits.length = 0;
  const { base, seen } = await api(t, [503, 500, 201]);
  assert.equal(await sendScan({ base, token: 'tok', body: '{}', wait }), 'saved');
  assert.equal(seen.length, 3);
  assert.deepEqual(waits, [5000, 10000]);
});

test('a wrong token is not tried again, and the error says what the API said', async (t) => {
  const { base, seen } = await api(t, [401]);
  await assert.rejects(sendScan({ base, token: 'bad', body: '{}', wait }), /not saved: the API answered 401 \{"error":"said why"\}/);
  assert.equal(seen.length, 1);
});

test('it gives up after the last try, and the token is not in the error', async (t) => {
  const { base, seen } = await api(t, [503]);
  const error = await sendScan({ base, token: 'secret-token', body: '{}', attempts: 3, wait }).catch((e: Error) => e);
  assert.ok(error instanceof Error);
  assert.match(error.message, /answered 503/);
  assert.ok(!error.message.includes('secret-token'));
  assert.equal(seen.length, 3);
});

test('no answer at all is tried again too', async () => {
  let calls = 0;
  const failing = (async () => { calls += 1; throw new Error('connect ECONNREFUSED'); }) as unknown as typeof fetch;
  await assert.rejects(sendScan({ base: 'http://localhost:1', token: 'tok', body: '{}', attempts: 2, wait, fetch: failing }), /no answer \(connect ECONNREFUSED\)/);
  assert.equal(calls, 2);
});
