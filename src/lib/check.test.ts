import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Resolved } from '../../scanner/address.ts';
import type { ProbeResult, Target } from '../../scanner/probe.ts';
import { check, type CheckDeps } from './check.ts';

const PQ: ProbeResult = { status: 'pq', groups: ['X25519MLKEM768'], protocol: 'TLSv1.3', refusal: null, error: null };

function fakes(overrides: { resolved?: Resolved; probed?: ProbeResult; opensslVersion?: string } = {}) {
  const resolveCalls: string[] = [];
  const probeCalls: Target[] = [];
  const deps: CheckDeps = {
    resolve: async (host) => {
      resolveCalls.push(host);
      return overrides.resolved ?? { ok: true, address: '93.184.215.14', family: 4 };
    },
    probe: async (target) => {
      probeCalls.push(target);
      return overrides.probed ?? PQ;
    },
    opensslVersion: overrides.opensslVersion ?? '3.5.0',
    now: () => new Date('2026-12-05T12:00:00.000Z'),
  };
  return { deps, resolveCalls, probeCalls };
}

test('an OpenSSL older than 3.5.0 returns 503 and calls neither fake', async () => {
  for (const version of ['3.0.13', '3.4.1']) {
    const { deps, resolveCalls, probeCalls } = fakes({ opensslVersion: version });
    assert.deepEqual(await check('example.com', deps), { status: 503, body: { error: 'scanner_unavailable' } }, version);
    assert.equal(resolveCalls.length, 0, version);
    assert.equal(probeCalls.length, 0, version);
  }
});

test('an OpenSSL version that cannot be read returns 503', async () => {
  for (const version of ['', 'unknown']) {
    const { deps, resolveCalls } = fakes({ opensslVersion: version });
    assert.equal((await check('example.com', deps)).status, 503, version);
    assert.equal(resolveCalls.length, 0, version);
  }
});

test('OpenSSL 3.5.0 and 3.5.9 proceed to a result', async () => {
  for (const version of ['3.5.0', '3.5.9']) {
    const { deps, probeCalls } = fakes({ opensslVersion: version });
    assert.equal((await check('example.com', deps)).status, 200, version);
    assert.equal(probeCalls.length, 1, version);
  }
});

test('null, empty and localhost return 400 invalid_host without calling resolve', async () => {
  for (const input of [null, '', 'localhost']) {
    const { deps, resolveCalls, probeCalls } = fakes();
    assert.deepEqual(await check(input, deps), { status: 400, body: { error: 'invalid_host' } }, String(input));
    assert.equal(resolveCalls.length, 0, String(input));
    assert.equal(probeCalls.length, 0, String(input));
  }
});

test('not_found and not_public both return 400 cannot_check without calling probe', async () => {
  for (const reason of ['not_found', 'not_public'] as const) {
    const { deps, resolveCalls, probeCalls } = fakes({ resolved: { ok: false, reason } });
    assert.deepEqual(await check('example.com', deps), { status: 400, body: { error: 'cannot_check' } }, reason);
    assert.equal(resolveCalls.length, 1, reason);
    assert.equal(probeCalls.length, 0, reason);
  }
});

test('the probe connects to the resolved address and sends the hostname as servername', async () => {
  const { deps, probeCalls } = fakes({ resolved: { ok: true, address: '2606:2800:21f:cb07:6820:80da:af6b:8b2c', family: 6 } });
  await check('example.com', deps);
  assert.deepEqual(probeCalls, [{ host: '2606:2800:21f:cb07:6820:80da:af6b:8b2c', servername: 'example.com' }]);
});

test('a pasted URL is checked as the bare hostname', async () => {
  const { deps, resolveCalls, probeCalls } = fakes();
  const outcome = await check('https://Example.com/path', deps);
  assert.deepEqual(resolveCalls, ['example.com']);
  assert.equal(probeCalls[0].servername, 'example.com');
  assert.equal(outcome.status, 200);
  assert.equal(outcome.status === 200 && outcome.body.host, 'example.com');
});

test('a 200 carries the probe result and the time of the check', async () => {
  const { deps } = fakes();
  assert.deepEqual(await check('example.com', deps), {
    status: 200,
    body: {
      host: 'example.com',
      result: 'pq',
      groups: ['X25519MLKEM768'],
      protocol: 'TLSv1.3',
      refusal: null,
      checkedAt: '2026-12-05T12:00:00.000Z',
    },
  });
});

test('a probe error string never reaches the body', async () => {
  const probed: ProbeResult = { status: 'unreachable', groups: [], protocol: null, refusal: null, error: 'ECONNREFUSED 10.0.0.1:443' };
  const { deps } = fakes({ probed });
  const outcome = await check('example.com', deps);
  assert.equal(outcome.status, 200);
  assert.equal('error' in outcome.body, false);
  assert.equal(outcome.status === 200 && outcome.body.result, 'unreachable');
});
