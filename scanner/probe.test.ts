// Runs the probe against TLS servers started on this machine, so the test
// needs no network. Each server is configured to accept a known set of key
// exchange groups, and the probe has to report exactly that.

import { afterAll, beforeAll, test } from 'vitest';
import assert from 'node:assert/strict';
import tls from 'node:tls';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import { probeHost } from './probe.ts';

let dir: string;
let key: Buffer;
let cert: Buffer;
const servers: tls.Server[] = [];

beforeAll(() => {
  // A throwaway self-signed certificate, made fresh for each test run.
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-tracker-test-'));
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes',
    '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem'),
    '-days', '1', '-subj', '/CN=localhost',
  ], { stdio: 'ignore' });
  key = fs.readFileSync(path.join(dir, 'key.pem'));
  cert = fs.readFileSync(path.join(dir, 'cert.pem'));
});

afterAll(() => {
  for (const s of servers) s.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

function serve(options: tls.TlsOptions): Promise<number> {
  return new Promise((resolve) => {
    const server = tls.createServer({ key, cert, ...options }, (socket) => socket.end());
    server.on('tlsClientError', () => {});
    servers.push(server);
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
  });
}

const local = (port: number) => ({ host: '127.0.0.1', port, servername: 'localhost' });

test('a server offering X25519MLKEM768 is reported as accepting it, and only it', async () => {
  const port = await serve({ ecdhCurve: 'X25519MLKEM768:X25519' });
  const result = await probeHost(local(port), 2000);
  assert.equal(result.status, 'pq');
  assert.deepEqual(result.groups, ['X25519MLKEM768']);
  assert.equal(result.protocol, 'TLSv1.3');
  assert.equal(result.error, null);
});

test('a server offering all three hybrid groups is reported with all three', async () => {
  const port = await serve({ ecdhCurve: 'X25519MLKEM768:SecP256r1MLKEM768:SecP384r1MLKEM1024:X25519' });
  const result = await probeHost(local(port), 2000);
  assert.equal(result.status, 'pq');
  assert.deepEqual(result.groups, ['X25519MLKEM768', 'SecP256r1MLKEM768', 'SecP384r1MLKEM1024']);
});

test('a TLS 1.3 server with classical groups only is "classical"', async () => {
  const port = await serve({ ecdhCurve: 'X25519:prime256v1' });
  const result = await probeHost(local(port), 2000);
  assert.equal(result.status, 'classical');
  assert.deepEqual(result.groups, []);
  assert.equal(result.protocol, 'TLSv1.3');
  // The server answered with a TLS alert. That is a refusal, not a network failure.
  assert.match(result.refusal ?? '', /ALERT/);
});

test('a TLS 1.2 server is "classical" and its version is recorded', async () => {
  const port = await serve({ ecdhCurve: 'X25519', maxVersion: 'TLSv1.2' });
  const result = await probeHost(local(port), 2000);
  assert.equal(result.status, 'classical');
  assert.equal(result.protocol, 'TLSv1.2');
});

test('nothing listening is "unreachable", not "classical"', async () => {
  const port = await serve({ ecdhCurve: 'X25519' });
  servers.pop()!.close();
  const result = await probeHost(local(port), 2000);
  assert.equal(result.status, 'unreachable');
  assert.equal(result.error, 'ECONNREFUSED');
});

test('a name that does not resolve is "unreachable"', async () => {
  const result = await probeHost({ host: 'does-not-exist.invalid' }, 2000);
  assert.equal(result.status, 'unreachable');
  assert.ok(result.error);
});

test('scan.ts --host reports input that cannot be a hostname as "invalid" without probing it', () => {
  // Only invalid values, so nothing is looked up or connected to.
  const out = execFileSync(process.execPath, [
    path.join(import.meta.dirname, 'scan.ts'), '--host', 'not_a_host', 'example.com:8443',
  ], { encoding: 'utf8' });
  assert.deepEqual(out.trim().split('\n'), [
    `${'invalid'.padEnd(11)} not_a_host  not a public hostname`,
    `${'invalid'.padEnd(11)} example.com:8443  not a public hostname`,
  ]);
});
