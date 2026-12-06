import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explainRefusal } from './refusal.ts';

test('explainRefusal returns the same sentence as before for each reason', () => {
  const row = (protocol: string | null, refusal: string | null) => ({ status: 'classical', protocol, refusal });
  assert.equal(explainRefusal(row('TLSv1.2', null)), 'Does not offer TLS 1.3, which post-quantum key exchange requires');
  assert.equal(explainRefusal(row('TLSv1.3', 'SSL alert number 40 HANDSHAKE_FAILURE')), 'Refused the post-quantum offer');
  assert.equal(explainRefusal(row('TLSv1.3', 'ECONNRESET')), 'Dropped the connection when offered post-quantum');
  assert.equal(explainRefusal(row('TLSv1.3', 'TIMEOUT')), 'Did not answer the post-quantum offer');
  assert.equal(explainRefusal(row('TLSv1.3', null)), 'No post-quantum key exchange completed');
});
