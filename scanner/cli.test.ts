// The command-line entry points of send.ts, report.ts and verify.ts, run as
// child processes the way the scan workflow runs them. The platform is a
// server on this machine, and verify.ts gets a stand-in for fetch, so nothing
// leaves the machine.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { cleanEnv, makeCert, type Cert } from '../test/tls.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const script = (name: string) => path.join(HERE, name);

let cert: Cert;
let work: string;
const closers: Array<() => void> = [];

beforeAll(() => {
  cert = makeCert();
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-tracker-cli-'));
  fs.mkdirSync(path.join(work, 'data'));
});

afterAll(() => {
  for (const close of closers) close();
  cert.remove();
  fs.rmSync(work, { recursive: true, force: true });
});

interface Seen {
  method: string;
  url: string;
  auth: string;
  type: string;
  body: string;
}

/** A local stand-in for the platform. Every request is answered with `status`. */
async function platform(kind: 'http' | 'https', status: number) {
  const seen: Seen[] = [];
  const handler: http.RequestListener = (req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      seen.push({ method: req.method ?? '', url: req.url ?? '', auth: req.headers.authorization ?? '', type: req.headers['content-type'] ?? '', body: Buffer.concat(chunks).toString('utf8') });
      res.writeHead(status, { 'content-type': 'application/json' }).end('{"error":"said why"}');
    });
  };
  const server = kind === 'https' ? https.createServer({ key: cert.key, cert: cert.cert }, handler) : http.createServer(handler);
  await new Promise<void>((done) => server.listen(0, done));
  closers.push(() => server.close());
  return { base: `${kind}://localhost:${(server.address() as AddressInfo).port}`, seen };
}

function run(file: string, args: string[], env: Record<string, string> = {}, options: { preload?: string } = {}) {
  const result = spawnSync(process.execPath, [...(options.preload ? ['--import', options.preload] : []), script(file), ...args], {
    cwd: work,
    encoding: 'utf8',
    env: cleanEnv(env),
    timeout: 30_000,
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const LATEST = {
  scannedAt: '2026-12-20T15:21:24.452Z',
  scanner: { node: 'v24.0.0', openssl: '3.5.0' },
  results: [
    { sector: 'banks', name: 'A', host: 'a.example', status: 'pq', groups: ['X25519MLKEM768'], protocol: 'TLSv1.3', refusal: null, error: null },
    { sector: 'banks', name: 'B', host: 'b.example', status: 'classical', groups: [], protocol: 'TLSv1.2', refusal: 'ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION', error: null },
    { sector: 'banks', name: 'C', host: 'c.example', status: 'unreachable', groups: [], protocol: null, refusal: null, error: 'ECONNREFUSED', lastKnown: null },
  ],
};
const CHANGES = [{ date: '2026-12-20T15:21:24.452Z', sector: 'banks', name: 'A', host: 'a.example', from: 'classical', to: 'pq' }];

describe('send.ts', () => {
  test('refuses to run without an address and a token', () => {
    const out = run('send.ts', [], { PLATFORM_URL: 'http://localhost:1' });
    expect(out.status).toBe(2);
    expect(out.stderr).toContain('Set PLATFORM_URL and INGEST_TOKEN.');
  });

  test('sends the file named, as it is, and says the platform saved it', async () => {
    const { base, seen } = await platform('http', 201);
    const file = path.join(work, 'scan.json');
    const body = JSON.stringify(LATEST, null, 2) + '\n';
    fs.writeFileSync(file, body);
    const out = run('send.ts', [file], { PLATFORM_URL: base, INGEST_TOKEN: 'ingest-token' });
    expect(out.stderr).toBe('');
    expect(out.status).toBe(0);
    expect(out.stdout.trim()).toBe('2026-12-20T15:21:24.452Z: saved');
    expect(seen).toEqual([{ method: 'POST', url: '/v1/checks/pq-key-exchange/runs', auth: 'Bearer ingest-token', type: 'application/json', body }]);
  });

  test('reads data/latest.json when no file is named', async () => {
    const { base, seen } = await platform('http', 200);
    fs.writeFileSync(path.join(work, 'data', 'latest.json'), JSON.stringify(LATEST));
    const out = run('send.ts', [], { PLATFORM_URL: base, INGEST_TOKEN: 'tok' });
    expect(out.stdout.trim()).toBe('2026-12-20T15:21:24.452Z: already there');
    expect(JSON.parse(seen[0].body)).toEqual(LATEST);
  });

  test('fails the step when the platform refuses the scan, without printing the token', async () => {
    const { base, seen } = await platform('http', 401);
    fs.writeFileSync(path.join(work, 'data', 'latest.json'), JSON.stringify(LATEST));
    const out = run('send.ts', [], { PLATFORM_URL: base, INGEST_TOKEN: 'secret-ingest-token' });
    expect(out.status).toBe(1);
    expect(out.stderr).toContain('The scan was not saved: the API answered 401 {"error":"said why"}');
    expect(out.stderr + out.stdout).not.toContain('secret-ingest-token');
    expect(seen).toHaveLength(1);
  });
});

describe('report.ts', () => {
  test('with no address or token, prints the report it would have sent and succeeds', () => {
    fs.writeFileSync(path.join(work, 'data', 'latest.json'), JSON.stringify(LATEST));
    fs.writeFileSync(path.join(work, 'data', 'changes.json'), JSON.stringify(CHANGES));
    const out = run('report.ts', ['--ok', '--note', 'sent to the platform: success'], {
      COMMIT: 'a1af4a8',
      GITHUB_SERVER_URL: 'https://github.com',
      GITHUB_REPOSITORY: 'mitthoma/pq-tracker',
      GITHUB_RUN_ID: '42',
    });
    expect(out.status).toBe(0);
    expect(out.stdout).toContain('PLATFORM_URL or PLATFORM_REPORT_TOKEN is not set, so the report was not sent. It would have been:');
    const printed = JSON.parse(out.stdout.slice(out.stdout.indexOf('{')));
    expect(printed).toEqual({
      kind: 'scan',
      ranAt: '2026-12-20T15:21:24.452Z',
      ok: true,
      commit: 'a1af4a8',
      url: 'https://github.com/mitthoma/pq-tracker/actions/runs/42',
      figures: {
        hosts: 3,
        pq: 1,
        classical: 1,
        unreachable: 1,
        'reason.tls12': 1,
        'reason.refused': 0,
        'reason.dropped': 0,
        'reason.timeout': 0,
        'reason.other': 0,
        changes: 1,
      },
      note: 'sent to the platform: success',
    });
  });

  test('without --ok, reports a failed run with no figures and no link when not in Actions', () => {
    const out = run('report.ts', [], {});
    const printed = JSON.parse(out.stdout.slice(out.stdout.indexOf('{')));
    expect(printed.ok).toBe(false);
    expect(printed.figures).toEqual({});
    expect(printed.url).toBeUndefined();
    expect(printed.commit).toBeUndefined();
  });

  test('with unreadable data files, still reports and still succeeds', () => {
    fs.writeFileSync(path.join(work, 'data', 'latest.json'), '{ not json');
    fs.writeFileSync(path.join(work, 'data', 'changes.json'), '"not a list"');
    const out = run('report.ts', ['--ok'], {});
    expect(out.status).toBe(0);
    const printed = JSON.parse(out.stdout.slice(out.stdout.indexOf('{')));
    expect(printed.ok).toBe(false);
    expect(printed.note).toBe('data/latest.json has no scan in it');
  });

  test('will not send the token to an address that is not https', () => {
    const out = run('report.ts', ['--ok'], { PLATFORM_URL: 'http://localhost:1', PLATFORM_REPORT_TOKEN: 'tok' });
    expect(out.status).toBe(0);
    expect(out.stdout.trim()).toBe('PLATFORM_URL is not https, so the report was not sent.');
  });

  test('sends the report over https with its token', async () => {
    const { base, seen } = await platform('https', 201);
    fs.writeFileSync(path.join(work, 'data', 'latest.json'), JSON.stringify(LATEST));
    fs.writeFileSync(path.join(work, 'data', 'changes.json'), JSON.stringify(CHANGES));
    const out = run('report.ts', ['--ok'], { PLATFORM_URL: `${base}/`, PLATFORM_REPORT_TOKEN: 'report-token', NODE_EXTRA_CA_CERTS: cert.certPath });
    expect(out.stderr).toBe('');
    expect(out.stdout.trim()).toBe('Sent. The platform saved the report.');
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ method: 'POST', url: '/v1/products/pq-tracker/reports', auth: 'Bearer report-token', type: 'application/json' });
    expect(JSON.parse(seen[0].body)).toMatchObject({ kind: 'scan', ok: true, ranAt: LATEST.scannedAt, figures: { hosts: 3, changes: 1 } });
  });

  test('a platform that refuses the report is a warning, and the step still succeeds', async () => {
    const { base } = await platform('https', 403);
    const out = run('report.ts', ['--ok'], { PLATFORM_URL: base, PLATFORM_REPORT_TOKEN: 'secret-report-token', NODE_EXTRA_CA_CERTS: cert.certPath });
    expect(out.status).toBe(0);
    expect(out.stdout).toContain('::warning::The report was not sent: the platform answered 403');
    expect(out.stdout).not.toContain('secret-report-token');
  });
});

describe('verify.ts', () => {
  const FAKE_FETCH = `
const routes = JSON.parse(process.env.PQ_TEST_FETCH);
globalThis.fetch = async (url, init) => {
  if (init.redirect !== 'manual') throw new Error('verify.ts must not follow redirects by itself');
  if (!String(init.headers['user-agent']).startsWith('pq-tracker-verify')) throw new Error('verify.ts must name itself');
  const reply = routes[url];
  if (!reply) throw new Error('no route for ' + url);
  return new Response(reply.body ?? '', { status: reply.status, headers: reply.location ? { location: reply.location } : {} });
};
`;
  let preload: string;

  beforeAll(() => {
    const file = path.join(work, 'fake-fetch.mjs');
    fs.writeFileSync(file, FAKE_FETCH);
    preload = pathToFileURL(file).href;
  });

  const routes = {
    'https://www.example.org/': { status: 301, location: '/home' },
    'https://www.example.org/home': { status: 200, body: '<title>Example Org | Home</title>' },
    'https://bank.example/': { status: 302, location: 'https://other.example/' },
    'https://other.example/': { status: 200, body: '<title>Someone else</title>' },
  };

  test('with nothing to check, prints the usage and fails', () => {
    const out = run('verify.ts', []);
    expect(out.status).toBe(1);
    expect(out.stderr).toContain('usage: node scanner/verify.ts "Name=host"');
  });

  test('prints one line per site: verdict, name, host, where it ended up, status and title', () => {
    const out = run('verify.ts', ['Example Org=www.example.org', 'Some Bank=bank.example', 'Nobody=gone.example'], { PQ_TEST_FETCH: JSON.stringify(routes) }, { preload });
    expect(out.stderr).toBe('');
    expect(out.status).toBe(0);
    expect(out.stdout.trim().split('\n')).toEqual([
      ['ok    ', 'Example Org', 'www.example.org', 'www.example.org', 200, 'Example Org | Home'].join('  '),
      ['moved ', 'Some Bank', 'bank.example', 'other.example', 200, 'Someone else'].join('  '),
      ['review', 'Nobody', 'gone.example', '-', '-', '-'].join('  '),
    ]);
  });

  test('an argument that is not "Name=host" is reported and fails the run, and the rest are still checked', () => {
    const out = run('verify.ts', ['no-equals-sign', '=host.example', 'Name=', 'Example Org=www.example.org'], { PQ_TEST_FETCH: JSON.stringify(routes) }, { preload });
    expect(out.status).toBe(1);
    expect(out.stderr.trim().split('\n')).toEqual(['not "Name=host": no-equals-sign', 'not "Name=host": =host.example', 'not "Name=host": Name=']);
    expect(out.stdout).toContain('ok      Example Org  www.example.org');
  });

  test('a name that contains "=" is split at the last one', () => {
    const out = run('verify.ts', ['A=B Org=www.example.org'], { PQ_TEST_FETCH: JSON.stringify(routes) }, { preload });
    expect(out.stdout).toContain('A=B Org  www.example.org');
  });
});
