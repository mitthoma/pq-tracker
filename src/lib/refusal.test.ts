import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explainCheck, explainRefusal } from './refusal.ts';

test('explainRefusal returns the same sentence as before for each reason', () => {
  const row = (protocol: string | null, refusal: string | null) => ({ status: 'classical', protocol, refusal });
  assert.equal(explainRefusal(row('TLSv1.2', null)), 'Does not offer TLS 1.3, which post-quantum key exchange requires');
  assert.equal(explainRefusal(row('TLSv1.3', 'SSL alert number 40 HANDSHAKE_FAILURE')), 'Refused the post-quantum offer');
  assert.equal(explainRefusal(row('TLSv1.3', 'ECONNRESET')), 'Dropped the connection when offered post-quantum');
  assert.equal(explainRefusal(row('TLSv1.3', 'TIMEOUT')), 'Did not answer the post-quantum offer');
  assert.equal(explainRefusal(row('TLSv1.3', null)), 'No post-quantum key exchange completed');
});

test('the checker gives the same reason as the table, including a timeout', () => {
  const answer = (protocol: string | null, refusal: string | null) => ({ result: 'classical', groups: [], protocol, refusal });
  assert.equal(explainCheck(answer('TLSv1.2', 'ERR_SSL_SSL/TLS_ALERT_HANDSHAKE_FAILURE')), 'did not accept it. It does not offer TLS 1.3, which post-quantum key exchange requires.');
  assert.equal(explainCheck(answer('TLSv1.3', 'ERR_SSL_SSL/TLS_ALERT_HANDSHAKE_FAILURE')), 'did not accept it. It refused the post-quantum offer.');
  assert.equal(explainCheck(answer('TLSv1.3', 'ECONNRESET')), 'did not accept it. It dropped the connection when offered post-quantum.');
  assert.equal(explainCheck(answer('TLSv1.3', 'TIMEOUT')), 'did not accept it. It did not answer the post-quantum offer.');
  assert.equal(explainCheck(answer('TLSv1.3', 'EPIPE')), 'did not accept it. No post-quantum key exchange completed.');
  assert.equal(explainCheck({ result: 'pq', groups: ['X25519MLKEM768'], protocol: 'TLSv1.3', refusal: null }), 'accepts a post-quantum key exchange (X25519MLKEM768).');
  assert.equal(explainCheck({ result: 'unreachable', groups: [], protocol: null, refusal: null }), 'could not be reached from this server. That is not a no.');
});
