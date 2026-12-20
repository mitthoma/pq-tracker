// The retry rules that send.ts and report.ts share, with fetch and the clock
// replaced: how many tries by default, how long between them, and what counts
// as worth another try.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { buildReport, postReport, type Report } from './report.ts';
import { sendScan } from './send.ts';

/** A fetch that answers from a list (the last answer repeats) and records each call. */
function answers(...replies: Array<number | Error | string>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const reply = replies[Math.min(calls.length, replies.length) - 1];
    if (typeof reply === 'number') return new Response('body', { status: reply });
    throw reply;
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}

const report: Report = { kind: 'scan', ranAt: '2026-12-20T15:21:24.452Z', ok: true, figures: {} };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('sendScan', () => {
  test('tries four times by default, waiting 5, 10 and 15 seconds between tries', async () => {
    const { fetch, calls } = answers(503);
    const sent = sendScan({ base: 'https://platform.example', token: 'tok', body: '{}', fetch });
    const settled = sent.catch((error: Error) => error);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(calls).toHaveLength(4);
    const error = await settled;
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('The scan was not saved: the API answered 503 body');
  });

  test('a redirect or another unexpected answer is tried again, not taken as saved', async () => {
    const { fetch, calls } = answers(302, 202, 201);
    const sent = sendScan({ base: 'https://platform.example', token: 'tok', body: '{}', fetch });
    await vi.runAllTimersAsync();
    await expect(sent).resolves.toBe('saved');
    expect(calls).toHaveLength(3);
  });

  test('every try is a POST with the token, a JSON type and a time limit', async () => {
    const { fetch, calls } = answers(201);
    await sendScan({ base: 'https://platform.example///', token: 'tok', body: '{"a":1}', fetch });
    expect(calls[0].url).toBe('https://platform.example/v1/checks/pq-key-exchange/runs');
    expect(calls[0].init).toMatchObject({ method: 'POST', headers: { authorization: 'Bearer tok', 'content-type': 'application/json' }, body: '{"a":1}' });
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
  });

  test('something thrown that is not an Error is still described', async () => {
    const { fetch } = answers('just a string' as unknown as Error);
    const sent = sendScan({ base: 'https://platform.example', token: 'tok', body: '{}', attempts: 1, fetch });
    await expect(sent).rejects.toThrow('The scan was not saved: no answer (just a string)');
  });

  test('a long error body is cut to 200 characters', async () => {
    const fetch = (async () => new Response('x'.repeat(500), { status: 400 })) as unknown as typeof globalThis.fetch;
    const error = await sendScan({ base: 'https://platform.example', token: 'tok', body: '{}', fetch }).catch((e: Error) => e);
    expect((error as Error).message).toBe(`The scan was not saved: the API answered 400 ${'x'.repeat(200)}`);
  });
});

describe('postReport', () => {
  test('tries three times by default, waiting 5 and then 10 seconds', async () => {
    const { fetch, calls } = answers(500);
    const line = postReport({ base: 'https://platform.example', token: 'tok', report, fetch });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(3);
    await expect(line).resolves.toBe('::warning::The report was not sent: the platform answered 500 body');
  });

  test('a report the platform already has counts as sent', async () => {
    const { fetch } = answers(200);
    await expect(postReport({ base: 'https://platform.example', token: 'tok', report, fetch })).resolves.toBe('Sent. The platform already had this report.');
  });

  test('a server error and then a save is sent', async () => {
    const { fetch, calls } = answers(502, 201);
    const line = postReport({ base: 'https://platform.example', token: 'tok', report, fetch });
    await vi.runAllTimersAsync();
    await expect(line).resolves.toBe('Sent. The platform saved the report.');
    expect(calls).toHaveLength(2);
  });

  test('a thrown value that is not an Error is still described', async () => {
    const { fetch } = answers('down' as unknown as Error);
    await expect(postReport({ base: 'https://platform.example', token: 'tok', report, attempts: 1, fetch })).resolves.toBe('::warning::The report was not sent: no answer (down)');
  });
});

describe('buildReport', () => {
  const now = new Date('2026-12-20T15:30:00.000Z');

  test('a scan time that is not a date is no scan', () => {
    const report = buildReport({ ok: true, latest: { scannedAt: 'yesterday', results: [] }, changes: null, now });
    expect(report).toEqual({ kind: 'scan', ranAt: now.toISOString(), ok: false, figures: {}, note: 'data/latest.json has no scan in it' });
  });

  test('results that are not a list are no scan', () => {
    const report = buildReport({ ok: true, latest: { scannedAt: '2026-12-20T15:21:24.452Z', results: 'many' }, changes: null, now });
    expect(report.ok).toBe(false);
  });

  test('an empty list of results is a scan of nothing, with no changes when there is no change log', () => {
    const report = buildReport({ ok: true, latest: { scannedAt: '2026-12-20T15:21:24.452Z', results: [] }, changes: null, now });
    expect(report.ok).toBe(true);
    expect(report.figures).toMatchObject({ hosts: 0, pq: 0, classical: 0, unreachable: 0, changes: 0 });
  });

  test('a note is trimmed, cut to 300 characters, and left out when blank', () => {
    const long = buildReport({ ok: false, latest: null, changes: null, note: `  ${'n'.repeat(400)}  `, now });
    expect(long.note).toBe('n'.repeat(300));
    const blank = buildReport({ ok: false, latest: null, changes: null, note: '   ', now });
    expect(blank).not.toHaveProperty('note');
  });

  test('a run that failed is dated now, and with no time given, now is the clock', () => {
    vi.setSystemTime(new Date('2026-12-21T01:02:03.000Z'));
    expect(buildReport({ ok: false, latest: null, changes: null }).ranAt).toBe('2026-12-21T01:02:03.000Z');
  });

  test('a scan time with an offset is reported in UTC', () => {
    const report = buildReport({ ok: true, latest: { scannedAt: '2026-12-20T10:21:24.452-05:00', results: [] }, changes: [], now });
    expect(report.ranAt).toBe('2026-12-20T15:21:24.452Z');
  });
});
