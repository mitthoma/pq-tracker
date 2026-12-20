// Helpers shared by the unit tests: a throwaway certificate for localhost,
// TLS and HTTP servers on this machine, a fetch that answers from a script, a
// clean environment, and a way to run node without blocking the servers.

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { vi } from 'vitest';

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

/**
 * Starts a TLS server on 127.0.0.1 that completes the handshake and hangs up.
 * Resolves to its port. The server is added to `servers` for the caller to close.
 */
export function serveTls(cert: Pick<Cert, 'key' | 'cert'>, servers: tls.Server[], options: tls.TlsOptions = {}): Promise<number> {
  return new Promise((resolve) => {
    const server = tls.createServer({ key: cert.key, cert: cert.cert, ...options }, (socket) => socket.end());
    server.on('tlsClientError', () => {});
    servers.push(server);
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
  });
}

/**
 * A local stand-in for the platform, over plain HTTP, closed when the test
 * finishes. `answers` are status codes given out in order; the last one repeats.
 */
export async function fakePlatform(t: { onTestFinished: (fn: () => Promise<void>) => void }, answers: number[]) {
  const seen: { url: string; auth: string; body: string }[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      seen.push({ url: req.url ?? '', auth: req.headers.authorization ?? '', body: Buffer.concat(chunks).toString('utf8') });
      res.writeHead(answers[Math.min(seen.length, answers.length) - 1]).end('{"error":"said why"}');
    });
  });
  await new Promise<void>((done) => server.listen(0, done));
  t.onTestFinished(() => new Promise<void>((done) => server.close(() => done())));
  return { base: `http://localhost:${(server.address() as AddressInfo).port}`, seen };
}

/**
 * A fetch that answers from a script and records each call. A number is
 * answered as that status with the body "body"; anything else is thrown.
 * The last reply repeats.
 */
export function scriptedFetch(...replies: unknown[]) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const reply = replies[Math.min(calls.length, replies.length) - 1];
    if (typeof reply === 'number') return new Response('body', { status: reply });
    throw reply;
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}
