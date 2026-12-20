// A throwaway self-signed certificate for localhost, for tests that start
// TLS or HTTPS servers on this machine. Made fresh for each test file.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface Cert {
  dir: string;
  key: Buffer;
  cert: Buffer;
  certPath: string;
  remove: () => void;
}

export function makeCert(): Cert {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-tracker-cert-'));
  const keyPath = path.join(dir, 'key.pem');
  const certPath = path.join(dir, 'cert.pem');
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes',
    '-keyout', keyPath, '-out', certPath,
    '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
  ], { stdio: 'ignore' });
  return {
    dir,
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
    certPath,
    remove: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

/** An environment for a child process with nothing from CI that a script reads. */
export function cleanEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of [
    'GITHUB_STEP_SUMMARY', 'GITHUB_RUN_ID', 'GITHUB_SERVER_URL', 'GITHUB_REPOSITORY',
    'PLATFORM_URL', 'PLATFORM_REPORT_TOKEN', 'INGEST_TOKEN', 'COMMIT',
  ]) {
    delete env[name];
  }
  return { ...env, ...extra };
}
