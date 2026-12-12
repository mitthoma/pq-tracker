import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortChanges, trend, type Change } from './switches.ts';

const change = (date: string, host: string, from: 'pq' | 'classical', to: 'pq' | 'classical'): Change => ({ date, name: host.toUpperCase(), host, from, to });

test('a site with one change has switched, newest first', () => {
  const { switched, wavering } = sortChanges([change('2026-12-07T23:01:00Z', 'a.example', 'classical', 'pq'), change('2026-12-08T21:30:00Z', 'b.example', 'classical', 'pq')]);
  assert.deepEqual(switched.map((s) => [s.host, s.to, s.date.slice(0, 10)]), [['b.example', 'pq', '2026-12-08'], ['a.example', 'pq', '2026-12-07']]);
  assert.deepEqual(wavering, []);
});

test('a site that went back and forth is not a switch, and its steps are kept in order', () => {
  const { switched, wavering } = sortChanges([change('2026-12-10T00:14:00Z', 'tn.example', 'pq', 'classical'), change('2026-12-08T21:30:00Z', 'tn.example', 'classical', 'pq'), change('2026-12-08T21:30:00Z', 'w.example', 'classical', 'pq')]);
  assert.deepEqual(switched.map((s) => s.host), ['w.example']);
  assert.deepEqual(wavering, [{ name: 'TN.EXAMPLE', host: 'tn.example', steps: [{ date: '2026-12-08T21:30:00Z', to: 'pq' }, { date: '2026-12-10T00:14:00Z', to: 'classical' }] }]);
});

test('a site a second network has contradicted is never counted as a switch, even with one change', () => {
  const { switched, wavering } = sortChanges([change('2026-12-08T21:30:00Z', 'tn.example', 'classical', 'pq')], ['tn.example']);
  assert.deepEqual(switched, []);
  assert.deepEqual(wavering.map((w) => w.host), ['tn.example']);
});

test('a switch away from post-quantum is recorded as one', () => {
  assert.deepEqual(sortChanges([change('2026-12-09T00:00:00Z', 'x.example', 'pq', 'classical')]).switched.map((s) => s.to), ['classical']);
});

test('no changes gives two empty lists', () => {
  assert.deepEqual(sortChanges([]), { switched: [], wavering: [] });
});

test('trend compares the first and latest day, and only days with the same number of sites', () => {
  const day = (date: string, total: number, pq: number) => ({ date, total, pq });
  assert.deepEqual(trend([day('2026-12-08', 492, 439), day('2026-12-05', 492, 436), day('2026-12-12', 492, 438)]), { from: day('2026-12-05', 492, 436), to: day('2026-12-12', 492, 438) });
  assert.deepEqual(trend([day('2026-12-04', 155, 120), day('2026-12-05', 492, 436), day('2026-12-12', 492, 438)])?.from, day('2026-12-05', 492, 436), 'a day from before the list grew is left out');
  assert.equal(trend([day('2026-12-05', 492, 436)]), null);
  assert.equal(trend([day('2026-12-04', 155, 120), day('2026-12-05', 492, 436)]), null);
  assert.equal(trend([]), null);
});
