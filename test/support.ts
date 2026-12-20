// Helpers for tests that start servers on this machine and run the scanner's
// scripts as child processes: a throwaway certificate for localhost, a clean
// environment, and a way to run node without blocking the servers.

import { execFileSync, spawn } from 'node:child_process';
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

export interface Ran {
  status: number | null;
  stdout: string;
  stderr: string;
}

/**
 * Runs `node` with these arguments and waits for it without blocking this
 * process, so servers that the test started here can still answer the child.
 */
export function runNode(args: string[], options: { cwd: string; env: NodeJS.ProcessEnv; timeout?: number }): Promise<Ran> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: options.cwd, env: options.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    const timer = setTimeout(() => child.kill('SIGKILL'), options.timeout ?? 30_000);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}
