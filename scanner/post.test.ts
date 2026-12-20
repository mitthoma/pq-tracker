// The POST that send.ts and report.ts share, with fetch replaced. The rules
// each of them adds on top (default tries, wording) are in retry.test.ts.

import { describe, expect, test } from 'vitest';
import { scriptedFetch } from '../test/support.ts';
import { postJson, type PostOptions } from './post.ts';

const waits: number[] = [];
const options = (fetch: typeof globalThis.fetch, extra: Partial<PostOptions> = {}): PostOptions => ({
  url: 'https://platform.example/v1/x',
  token: 'tok',
  body: '{"a":1}',
  attempts: 3,
  timeoutMs: 1_000,
  answerer: 'the thing',
  wait: async (ms) => {
    waits.push(ms);
  },
  fetch,
  ...extra,
});

describe('postJson', () => {
  test('201 and 200 are both success, told apart', async () => {
    await expect(postJson(options(scriptedFetch(201).fetch))).resolves.toEqual({ ok: true, status: 201 });
    await expect(postJson(options(scriptedFetch(200).fetch))).resolves.toEqual({ ok: true, status: 200 });
  });

  test('sends the body as it is, with the token, to the address as given', async () => {
    const { fetch, calls } = scriptedFetch(201);
    await postJson(options(fetch));
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://platform.example/v1/x');
    expect(calls[0].init).toMatchObject({ method: 'POST', body: '{"a":1}', headers: { authorization: 'Bearer tok', 'content-type': 'application/json' } });
    expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
  });

  test('a 5xx is tried again with a longer wait each time, and the last failure names who answered', async () => {
    waits.length = 0;
    const { fetch, calls } = scriptedFetch(503);
    await expect(postJson(options(fetch))).resolves.toEqual({ ok: false, failure: 'the thing answered 503 body' });
    expect(calls).toHaveLength(3);
    expect(waits).toEqual([5_000, 10_000]);
  });

  test('a 4xx stops at once', async () => {
    waits.length = 0;
    const { fetch, calls } = scriptedFetch(401, 201);
    await expect(postJson(options(fetch))).resolves.toEqual({ ok: false, failure: 'the thing answered 401 body' });
    expect(calls).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  test('no answer is tried again and then described', async () => {
    const { fetch, calls } = scriptedFetch(new Error('connection refused'), 201);
    await expect(postJson(options(fetch))).resolves.toEqual({ ok: true, status: 201 });
    expect(calls).toHaveLength(2);
    await expect(postJson(options(scriptedFetch(new Error('down')).fetch, { attempts: 1 }))).resolves.toEqual({ ok: false, failure: 'no answer (down)' });
  });
});
