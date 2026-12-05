import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLimiter } from './limiter.ts';

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => { t += ms; } };
}

test('the limit is enforced per key', () => {
  const c = clock();
  const limiter = createLimiter({ limit: 3, windowMs: 60_000, maxKeys: 10, now: c.now });
  assert.deepEqual([1, 2, 3, 4, 5].map(() => limiter.take('a')), [true, true, true, false, false]);
});

test('a key is allowed again once the window has passed', () => {
  const c = clock();
  const limiter = createLimiter({ limit: 2, windowMs: 60_000, maxKeys: 10, now: c.now });
  assert.equal(limiter.take('a'), true);
  c.advance(30_000);
  assert.equal(limiter.take('a'), true);
  assert.equal(limiter.take('a'), false);
  c.advance(29_999);
  assert.equal(limiter.take('a'), false, 'still inside the window of the first request');
  c.advance(1);
  assert.equal(limiter.take('a'), true, 'the first request has left the window');
  assert.equal(limiter.take('a'), false, 'the second request is still inside it');
  c.advance(60_000);
  assert.equal(limiter.take('a'), true);
  assert.equal(limiter.take('a'), true);
});

test('two keys do not affect each other', () => {
  const c = clock();
  const limiter = createLimiter({ limit: 2, windowMs: 60_000, maxKeys: 10, now: c.now });
  assert.equal(limiter.take('a'), true);
  assert.equal(limiter.take('a'), true);
  assert.equal(limiter.take('a'), false);
  assert.equal(limiter.take('b'), true);
  assert.equal(limiter.take('b'), true);
  assert.equal(limiter.take('b'), false);
});

test('it never holds more than maxKeys keys, and drops the one idle longest', () => {
  const c = clock();
  const limiter = createLimiter({ limit: 1, windowMs: 60_000, maxKeys: 3, now: c.now });

  // A key that is still held stays limited; a key that was dropped is forgotten
  // and allowed again. That is how the test sees which keys are held.
  const held = (key: string) => !limiter.take(key);

  for (const key of ['a', 'b', 'c']) { limiter.take(key); c.advance(1); }
  limiter.take('a'); // a is now the most recent; b has gone longest without a request
  c.advance(1);
  limiter.take('d'); // full: b is dropped
  c.advance(1);

  assert.equal(held('a'), true);
  assert.equal(held('c'), true);
  assert.equal(held('d'), true);
  assert.equal(held('b'), false, 'b was dropped, so it is allowed again');

  // With many distinct keys, no more than maxKeys are ever remembered. Probing
  // a key records it too, so probe newest first: a held key is re-recorded
  // without dropping anything, and a dropped one only displaces a key that
  // has already been counted.
  for (let i = 0; i < 100; i++) limiter.take(`k${i}`);
  const newestFirst = Array.from({ length: 100 }, (_, i) => `k${99 - i}`);
  const remembered = newestFirst.filter(held);
  assert.deepEqual(remembered, ['k99', 'k98', 'k97']);
});
