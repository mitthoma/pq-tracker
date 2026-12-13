import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyDisputes, type Dispute } from './disputed.ts';

const dispute: Dispute = { host: 'a.example', seen: 'pq', from: 'a second network', date: '2026-12-05', note: 'Accepted from a second network.' };
const row = (host: string, status: 'pq' | 'classical' | 'unreachable') => ({ host, status, name: host });

test('a disputed no is no longer published as a no, and carries the note', () => {
  const [out] = applyDisputes([row('a.example', 'classical')], [dispute]);
  assert.equal(out.status, 'unreachable');
  assert.equal(out.disputed, dispute.note);
});

test('a dispute does nothing while the scan agrees with it, to an unreachable result, or to another host', () => {
  const rows = [row('a.example', 'pq'), row('a.example', 'unreachable'), row('b.example', 'classical')];
  const out = applyDisputes(rows, [dispute]);
  assert.deepEqual(out.map((r) => r.status), ['pq', 'unreachable', 'classical']);
  assert.ok(out.every((r) => r.disputed === undefined));
});

test('a disputed yes is no longer published as a yes either', () => {
  const refused: Dispute = { ...dispute, seen: 'classical', note: 'Refused from a second network.' };
  const [yes, no] = applyDisputes([row('a.example', 'pq'), row('a.example', 'classical')], [refused]);
  assert.equal(yes.status, 'unreachable');
  assert.equal(yes.disputed, refused.note);
  assert.equal(no.status, 'classical', 'the scan and the second network agree, so the no stands');
  assert.equal(no.disputed, undefined);
});

test('the input rows are left untouched', () => {
  const rows = [row('a.example', 'classical')];
  applyDisputes(rows, [dispute]);
  assert.equal(rows[0].status, 'classical');
});

test('data/disputed.json is well formed and names only tracked hosts', () => {
  const disputes: Dispute[] = JSON.parse(readFileSync(new URL('../../data/disputed.json', import.meta.url), 'utf8'));
  const sites = JSON.parse(readFileSync(new URL('../../data/sites.json', import.meta.url), 'utf8'));
  const tracked = new Set(sites.sectors.flatMap((s: { sites: Array<{ host: string }> }) => s.sites.map((x) => x.host)));
  assert.equal(new Set(disputes.map((d) => d.host)).size, disputes.length, 'a host is listed twice');
  for (const d of disputes) {
    assert.ok(tracked.has(d.host), `${d.host} is not a tracked host`);
    assert.ok(d.seen === 'pq' || d.seen === 'classical');
    assert.match(d.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(d.from.length > 3 && d.note.length > 20);
  }
});
