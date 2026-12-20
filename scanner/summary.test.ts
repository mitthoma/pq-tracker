import { test } from 'vitest';
import assert from 'node:assert/strict';
import { countReasons, reasonFor, tally } from './summary.ts';

const classical = (protocol: string | null, refusal?: string | null) =>
  refusal === undefined ? { status: 'classical', protocol } : { status: 'classical', protocol, refusal };

test('reasonFor gives each of the five reasons', () => {
  assert.equal(reasonFor(classical('TLSv1.2', null)), 'tls12');
  assert.equal(reasonFor(classical('TLSv1.3', 'error:0A000102:SSL routines::unsupported protocol PROTOCOL_VERSION')), 'tls12');
  assert.equal(reasonFor(classical('TLSv1.3', 'SSL alert number 40 HANDSHAKE_FAILURE')), 'refused');
  assert.equal(reasonFor(classical('TLSv1.3', 'ECONNRESET')), 'dropped');
  assert.equal(reasonFor(classical('TLSv1.3', 'TIMEOUT')), 'timeout');
  assert.equal(reasonFor(classical('TLSv1.3', 'EPIPE')), 'other');
});

test('a TLS 1.2 row that also says HANDSHAKE_FAILURE is tls12', () => {
  assert.equal(reasonFor(classical('TLSv1.2', 'HANDSHAKE_FAILURE')), 'tls12');
});

test('a TLS 1.3 classical row with no refusal is other', () => {
  assert.equal(reasonFor(classical('TLSv1.3')), 'other');
  assert.equal(reasonFor(classical('TLSv1.3', null)), 'other');
});

test('pq and unreachable rows have no reason and are not counted', () => {
  const pq = { status: 'pq', protocol: 'TLSv1.3', refusal: null };
  const unreachable = { status: 'unreachable', protocol: null, refusal: 'TIMEOUT' };
  const oldTls = { status: 'unreachable', protocol: 'TLSv1.2' };
  assert.equal(reasonFor(pq), null);
  assert.equal(reasonFor(unreachable), null);
  assert.equal(reasonFor(oldTls), null);
  assert.deepEqual(countReasons([pq, unreachable, oldTls]), { tls12: 0, refused: 0, dropped: 0, timeout: 0, other: 0 });
});

test('an empty list gives five zeros', () => {
  assert.deepEqual(countReasons([]), { tls12: 0, refused: 0, dropped: 0, timeout: 0, other: 0 });
});

test('countReasons counts classical rows by reason', () => {
  const rows = [
    classical('TLSv1.2', null),
    classical('TLSv1.2', 'HANDSHAKE_FAILURE'),
    classical('TLSv1.3', 'HANDSHAKE_FAILURE'),
    classical('TLSv1.3', 'ECONNRESET'),
    classical('TLSv1.3', 'TIMEOUT'),
    classical('TLSv1.3', 'TIMEOUT'),
    classical('TLSv1.3'),
    { status: 'pq', protocol: 'TLSv1.3', refusal: null },
    { status: 'unreachable', protocol: null, refusal: 'TIMEOUT' },
  ];
  assert.deepEqual(countReasons(rows), { tls12: 2, refused: 1, dropped: 1, timeout: 2, other: 1 });
});

test('tally counts every row and each status, with zeros for a status nobody has', () => {
  const rows = [{ status: 'pq' }, { status: 'pq' }, { status: 'classical' }, { status: 'unreachable' }, { status: 'something else' }];
  assert.deepEqual(tally(rows), { total: 5, pq: 2, classical: 1, unreachable: 1 });
  assert.deepEqual(tally([]), { total: 0, pq: 0, classical: 0, unreachable: 0 });
});

test('tally lists the counts in the order the history file writes them', () => {
  assert.deepEqual(Object.keys(tally([])), ['total', 'pq', 'classical', 'unreachable']);
});
