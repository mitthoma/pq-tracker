import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carryLastKnown, diffScans, settledStatus, type Row } from './changes.ts';

const T1 = '2026-01-01T09:23:00.000Z';
const T2 = '2026-01-02T09:23:00.000Z';

function row(host: string, status: string, extra: Partial<Row> = {}): Row {
  return { sector: 'banks', name: host.toUpperCase(), host, status, ...extra };
}

/** Runs one scan step the way scan.ts does: carry lastKnown, then diff. */
function step(previous: Row[], current: Row[], date: string) {
  const rows = carryLastKnown(previous, current);
  return { rows, changes: diffScans(previous, rows, date) };
}

test('settledStatus follows status, then lastKnown when unreachable', () => {
  assert.equal(settledStatus({ status: 'pq' }), 'pq');
  assert.equal(settledStatus({ status: 'classical' }), 'classical');
  assert.equal(settledStatus({ status: 'pq', lastKnown: 'classical' }), 'pq');
  assert.equal(settledStatus({ status: 'unreachable', lastKnown: 'pq' }), 'pq');
  assert.equal(settledStatus({ status: 'unreachable', lastKnown: 'classical' }), 'classical');
  assert.equal(settledStatus({ status: 'unreachable', lastKnown: null }), null);
  assert.equal(settledStatus({ status: 'unreachable' }), null);
  assert.equal(settledStatus({ status: 'unreachable', lastKnown: 'unreachable' }), null);
});

test('a switch from classical to pq is one change', () => {
  const changes = diffScans([row('a.com', 'classical')], [row('a.com', 'pq')], T2);
  assert.deepEqual(changes, [{ date: T2, sector: 'banks', name: 'A.COM', host: 'a.com', from: 'classical', to: 'pq' }]);
});

test('a switch from pq to classical is one change', () => {
  const changes = diffScans([row('a.com', 'pq')], [row('a.com', 'classical')], T2);
  assert.deepEqual(changes, [{ date: T2, sector: 'banks', name: 'A.COM', host: 'a.com', from: 'pq', to: 'classical' }]);
});

test('no change in status produces nothing', () => {
  const previous = [row('a.com', 'pq'), row('b.com', 'classical')];
  const current = [row('a.com', 'pq'), row('b.com', 'classical')];
  assert.deepEqual(diffScans(previous, current, T2), []);
});

test('a host missing from either scan produces nothing', () => {
  assert.deepEqual(diffScans([row('a.com', 'classical')], [row('b.com', 'pq')], T2), []);
  assert.deepEqual(diffScans([], [row('a.com', 'pq')], T2), []);
  assert.deepEqual(diffScans([row('a.com', 'pq')], [], T2), []);
});

test('changes are ordered as in current', () => {
  const previous = [row('a.com', 'classical'), row('b.com', 'classical'), row('c.com', 'pq')];
  const current = [row('c.com', 'classical'), row('a.com', 'pq'), row('b.com', 'pq')];
  assert.deepEqual(diffScans(previous, current, T2).map((c) => c.host), ['c.com', 'a.com', 'b.com']);
});

test('pq -> unreachable -> pq produces nothing across the two diffs', () => {
  const s0 = [row('a.com', 'pq')];
  const s1 = step(s0, [row('a.com', 'unreachable')], T1);
  assert.deepEqual(s1.changes, []);
  assert.equal(s1.rows[0].lastKnown, 'pq');
  const s2 = step(s1.rows, [row('a.com', 'pq')], T2);
  assert.deepEqual(s2.changes, []);
});

test('pq -> unreachable -> classical produces exactly one change, on the second diff, from pq', () => {
  const s0 = [row('a.com', 'pq')];
  const s1 = step(s0, [row('a.com', 'unreachable')], T1);
  assert.deepEqual(s1.changes, []);
  const s2 = step(s1.rows, [row('a.com', 'classical')], T2);
  assert.deepEqual(s2.changes, [{ date: T2, sector: 'banks', name: 'A.COM', host: 'a.com', from: 'pq', to: 'classical' }]);
});

test('lastKnown survives several unreachable scans in a row', () => {
  const s1 = step([row('a.com', 'pq')], [row('a.com', 'unreachable')], T1);
  const s2 = step(s1.rows, [row('a.com', 'unreachable')], T2);
  assert.equal(s2.rows[0].lastKnown, 'pq');
  const s3 = step(s2.rows, [row('a.com', 'classical')], T2);
  assert.equal(s3.changes.length, 1);
  assert.equal(s3.changes[0].from, 'pq');
});

test('a site unreachable in both scans with no lastKnown produces nothing and stays null', () => {
  const s1 = step([row('a.com', 'unreachable')], [row('a.com', 'unreachable')], T2);
  assert.deepEqual(s1.changes, []);
  assert.equal(s1.rows[0].lastKnown, null);
  assert.deepEqual(diffScans([row('a.com', 'unreachable', { lastKnown: null })], [row('a.com', 'pq')], T2), []);
});

test('an unreachable host new to the list gets lastKnown null', () => {
  const rows = carryLastKnown([], [row('a.com', 'unreachable')]);
  assert.ok(Object.hasOwn(rows[0], 'lastKnown'));
  assert.equal(rows[0].lastKnown, null);
});

test('carryLastKnown leaves its inputs untouched and adds no lastKnown to reachable rows', () => {
  const previous = [row('a.com', 'pq'), row('b.com', 'classical'), row('c.com', 'unreachable', { lastKnown: 'pq' })];
  const current = [
    row('a.com', 'unreachable'),
    row('b.com', 'pq'),
    row('c.com', 'classical', { lastKnown: 'pq' }),
    row('d.com', 'classical'),
  ];
  const previousCopy = structuredClone(previous);
  const currentCopy = structuredClone(current);

  const result = carryLastKnown(previous, current);

  assert.deepEqual(previous, previousCopy);
  assert.deepEqual(current, currentCopy);
  for (let i = 0; i < current.length; i++) assert.notEqual(result[i], current[i]);

  assert.equal(result[0].lastKnown, 'pq');
  for (const r of result.slice(1)) assert.equal(Object.hasOwn(r, 'lastKnown'), false, r.host);
  assert.deepEqual(result.map((r) => r.status), ['unreachable', 'pq', 'classical', 'classical']);
});
