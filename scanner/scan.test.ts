// scanner/scan.ts end to end: the real script, run as a child process, against
// TLS servers on this machine. A copy of scanner/ is run from a temporary
// folder with its own data/, so the repo's data files are never touched.
//
// The scanner always connects to port 443 of the listed name. A small preload
// (redirect.mjs, written below) sends each test name to a local port instead.
// Everything else the scan does is the code that runs in the daily job.

import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { cleanEnv, makeCert, runNode, type Cert } from '../test/support.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));

let cert: Cert;
let root: string;
let routes: Record<string, number>;
const servers: tls.Server[] = [];

function serve(options: tls.TlsOptions): Promise<number> {
  return new Promise((resolve) => {
    const server = tls.createServer({ key: cert.key, cert: cert.cert, ...options }, (socket) => socket.end());
    server.on('tlsClientError', () => {});
    servers.push(server);
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
  });
}

async function closedPort(): Promise<number> {
  const port = await serve({});
  await new Promise<void>((done) => servers.pop()!.close(() => done()));
  return port;
}

const REDIRECT = `
import tls from 'node:tls';
const routes = JSON.parse(process.env.PQ_TEST_ROUTES);
const connect = tls.connect;
tls.connect = (options, ...rest) => {
  const port = routes[options.host];
  if (port === undefined) throw new Error('scan.test.ts: no local server for ' + options.host);
  return connect({ ...options, host: '127.0.0.1', port, servername: 'localhost' }, ...rest);
};
`;

beforeAll(async () => {
  cert = makeCert();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-tracker-scan-'));
  fs.mkdirSync(path.join(root, 'scanner'));
  for (const file of fs.readdirSync(HERE)) {
    if (file.endsWith('.ts') && !file.endsWith('.test.ts')) fs.copyFileSync(path.join(HERE, file), path.join(root, 'scanner', file));
  }
  fs.writeFileSync(path.join(root, 'redirect.mjs'), REDIRECT);
  routes = {
    'pq.test': await serve({ ecdhCurve: 'X25519MLKEM768:SecP256r1MLKEM768:X25519' }),
    'classical.test': await serve({ ecdhCurve: 'X25519:prime256v1' }),
    'old.test': await serve({ ecdhCurve: 'X25519', maxVersion: 'TLSv1.2' }),
    'down.test': await closedPort(),
    'down2.test': await closedPort(),
  };
});

afterAll(() => {
  for (const server of servers) server.close();
  cert.remove();
  fs.rmSync(root, { recursive: true, force: true });
});

const data = (file: string) => path.join(root, 'data', file);
const read = (file: string) => JSON.parse(fs.readFileSync(data(file), 'utf8'));
const write = (file: string, value: unknown) => fs.writeFileSync(data(file), JSON.stringify(value, null, 2) + '\n');

function sites(...hosts: string[]) {
  return {
    sectors: [
      { id: 'one', name: 'Sector One', short: 'One', sites: hosts.slice(0, 2).map((host) => ({ name: host.split('.')[0], host })) },
      { id: 'two', name: 'Sector Two', short: 'Two', sites: hosts.slice(2).map((host) => ({ name: host.split('.')[0], host })) },
    ],
  };
}

function scan(args: string[], extraEnv: Record<string, string> = {}) {
  return runNode(['--import', pathToFileURL(path.join(root, 'redirect.mjs')).href, path.join(root, 'scanner', 'scan.ts'), ...args], {
    cwd: root,
    env: cleanEnv({ PQ_TEST_ROUTES: JSON.stringify(routes), ...extraEnv }),
    timeout: 60_000,
  });
}

beforeEach(() => {
  fs.rmSync(path.join(root, 'data'), { recursive: true, force: true });
  fs.rmSync(path.join(root, 'scan-result.json'), { force: true });
  fs.mkdirSync(path.join(root, 'data'));
  write('sites.json', sites('pq.test', 'classical.test', 'old.test', 'down.test'));
  write('history.json', []);
});

describe('a full scan', () => {
  test('writes every result, in list order, with the scanner it ran on', async () => {
    const run = await scan([]);
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);

    const latest = read('latest.json');
    expect(Date.parse(latest.scannedAt)).not.toBeNaN();
    expect(latest.scanner).toEqual({ node: process.version, openssl: process.versions.openssl });
    expect(latest.results.map((r: { host: string; status: string }) => [r.host, r.status])).toEqual([
      ['pq.test', 'pq'],
      ['classical.test', 'classical'],
      ['old.test', 'classical'],
      ['down.test', 'unreachable'],
    ]);
    const [pq, classical, old, down] = latest.results;
    expect(pq).toEqual({ sector: 'one', name: 'pq', host: 'pq.test', status: 'pq', groups: ['X25519MLKEM768', 'SecP256r1MLKEM768'], protocol: 'TLSv1.3', refusal: null, error: null });
    expect(classical).toMatchObject({ sector: 'one', status: 'classical', groups: [], protocol: 'TLSv1.3', error: null });
    expect(classical.refusal).toMatch(/ALERT/);
    expect(old).toMatchObject({ sector: 'two', status: 'classical', protocol: 'TLSv1.2' });
    // An unreachable row with no earlier scan carries lastKnown: null.
    expect(down).toEqual({ sector: 'two', name: 'down', host: 'down.test', status: 'unreachable', groups: [], protocol: null, refusal: null, error: 'ECONNREFUSED', lastKnown: null });
  });

  test('adds one history entry with the counts, the reasons and each sector', async () => {
    await scan([]);
    const history = read('history.json');
    expect(history).toHaveLength(1);
    expect(history[0]).toEqual({
      date: read('latest.json').scannedAt,
      total: 4,
      pq: 1,
      classical: 2,
      unreachable: 1,
      reasons: { tls12: 1, refused: 0, dropped: 0, timeout: 0, other: expect.any(Number) },
      sectors: { one: { total: 2, pq: 1 }, two: { total: 2, pq: 0 } },
    });
    // The TLS 1.3 server's refusal is either a handshake failure or another alert, depending on OpenSSL.
    expect(history[0].reasons.refused + history[0].reasons.other).toBe(1);
  });

  test('prints a line per site and a summary', async () => {
    const { stdout } = await scan([]);
    expect(stdout).toContain(`${'pq'.padEnd(11)} pq.test  X25519MLKEM768, SecP256r1MLKEM768`);
    expect(stdout).toMatch(new RegExp(`${'classical'.padEnd(11)} classical\\.test  refused: \\S+`));
    expect(stdout).toContain(`${'unreachable'.padEnd(11)} down.test  ECONNREFUSED`);
    expect(stdout).toContain('Scanned 4 hosts at ');
    expect(stdout).toContain('  accept a hybrid post-quantum key exchange: 1');
    expect(stdout).toContain('  classical only: 2');
    expect(stdout).toContain('  could not connect: 1');
    expect(stdout).toContain('  Sector One: 1 of 2');
    expect(stdout).toContain('  Sector Two: 0 of 2');
    expect(stdout).toContain('No site changed.');
    expect(stdout).toContain('Wrote data/latest.json, data/history.json and data/changes.json.');
  });

  test('with no earlier change log, starts one with nothing in it', async () => {
    await scan([]);
    expect(read('changes.json')).toEqual([]);
  });

  test('records a site that switched, carries the last status of a site that dropped out, and logs no change for it', async () => {
    const before = '2026-12-01T09:00:00.000Z';
    write('latest.json', {
      scannedAt: before,
      scanner: { node: 'v24.0.0', openssl: '3.5.0' },
      results: [
        { sector: 'one', name: 'pq', host: 'pq.test', status: 'classical', groups: [], protocol: 'TLSv1.3', refusal: 'x', error: null },
        { sector: 'one', name: 'classical', host: 'classical.test', status: 'classical', groups: [], protocol: 'TLSv1.3', refusal: 'x', error: null },
        { sector: 'two', name: 'old', host: 'old.test', status: 'classical', groups: [], protocol: 'TLSv1.2', refusal: 'x', error: null },
        { sector: 'two', name: 'down', host: 'down.test', status: 'pq', groups: ['X25519MLKEM768'], protocol: 'TLSv1.3', refusal: null, error: null },
      ],
    });
    const earlier = { date: '2026-11-30T09:00:00.000Z', sector: 'one', name: 'x', host: 'x.test', from: 'classical', to: 'pq' };
    write('changes.json', [earlier]);

    const run = await scan([]);
    const latest = read('latest.json');
    expect(read('changes.json')).toEqual([earlier, { date: latest.scannedAt, sector: 'one', name: 'pq', host: 'pq.test', from: 'classical', to: 'pq' }]);
    expect(latest.results[3]).toMatchObject({ host: 'down.test', status: 'unreachable', lastKnown: 'pq' });
    expect(run.stdout).toContain(`${'changed'.padEnd(11)} pq.test  classical -> pq`);
  });

  test('keeps one history entry per UTC day: an earlier scan today is replaced, other days are kept', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const older = { date: '2026-01-01T09:00:00.000Z', total: 3, pq: 1, classical: 1, unreachable: 1, sectors: {} };
    write('history.json', [older, { date: `${today}T00:00:01.000Z`, total: 99, pq: 99, classical: 0, unreachable: 0, sectors: {} }]);
    await scan([]);
    const history = read('history.json');
    expect(history).toHaveLength(2);
    expect(history[0]).toEqual(older);
    expect(history[1]).toMatchObject({ total: 4, pq: 1 });
  });

  test('keeps only the last 1000 changes', async () => {
    write('latest.json', {
      scannedAt: '2026-12-01T09:00:00.000Z',
      scanner: null,
      results: [{ sector: 'one', name: 'pq', host: 'pq.test', status: 'classical', groups: [], protocol: 'TLSv1.3', refusal: 'x', error: null }],
    });
    const log = Array.from({ length: 1000 }, (_, i) => ({ date: `2026-01-01T00:00:${String(i % 60).padStart(2, '0')}.000Z`, sector: 'one', name: `n${i}`, host: `h${i}.test`, from: 'classical', to: 'pq' }));
    write('changes.json', log);
    await scan([]);
    const changes = read('changes.json');
    expect(changes).toHaveLength(1000);
    expect(changes[0].host).toBe('h1.test');
    expect(changes[999].host).toBe('pq.test');
  });

  test('a latest.json with no results list counts as no earlier scan', async () => {
    write('latest.json', { scannedAt: null, scanner: null });
    expect((await scan([])).status).toBe(0);
    expect(read('changes.json')).toEqual([]);
  });

  test('writes the summary to the GitHub job summary when there is one', async () => {
    const summary = path.join(root, 'summary.md');
    fs.writeFileSync(summary, '# before\n');
    await scan([], { GITHUB_STEP_SUMMARY: summary });
    const text = fs.readFileSync(summary, 'utf8');
    expect(text.startsWith('# before\n```\nScanned 4 hosts at ')).toBe(true);
    expect(text).toContain('  Sector Two: 0 of 2\n```\n');
  });
});

describe('a dry run', () => {
  test('writes scan-result.json and leaves the data files alone', async () => {
    const run = await scan(['--dry']);
    expect(run.status).toBe(0);
    expect(run.stdout).toContain('Dry run. Wrote scan-result.json only.');
    const result = JSON.parse(fs.readFileSync(path.join(root, 'scan-result.json'), 'utf8'));
    expect(Date.parse(result.scannedAt)).not.toBeNaN();
    expect(result.results.map((r: { status: string }) => r.status)).toEqual(['pq', 'classical', 'classical', 'unreachable']);
    expect(fs.existsSync(data('latest.json'))).toBe(false);
    expect(fs.existsSync(data('changes.json'))).toBe(false);
    expect(read('history.json')).toEqual([]);
  });
});

describe('a bad day on the runner', () => {
  test('more than a quarter of the list unreachable writes nothing and fails', async () => {
    write('sites.json', sites('pq.test', 'down2.test', 'old.test', 'down.test'));
    const run = await scan([]);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('Refusing to write: 2 of 4 hosts were unreachable.');
    expect(fs.existsSync(data('latest.json'))).toBe(false);
    expect(read('history.json')).toEqual([]);
  });

  test('the same holds for a dry run', async () => {
    write('sites.json', sites('pq.test', 'down2.test', 'old.test', 'down.test'));
    const run = await scan(['--dry']);
    expect(run.status).toBe(1);
    expect(fs.existsSync(path.join(root, 'scan-result.json'))).toBe(false);
  });

  test('exactly a quarter unreachable is still written', async () => {
    expect((await scan([])).status).toBe(0);
    expect(fs.existsSync(data('latest.json'))).toBe(true);
  });
});

describe('--host', () => {
  test('checks each name given and prints one line for each, writing nothing', async () => {
    const run = await scan(['--host', 'https://PQ.test/path', 'old.test', 'down.test']);
    expect(run.status).toBe(0);
    const lines = run.stdout.trim().split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(`${'pq'.padEnd(11)} pq.test  X25519MLKEM768, SecP256r1MLKEM768`);
    expect(lines[1]).toMatch(new RegExp(`^${'classical'.padEnd(11)} old\\.test  TLSv1\\.2, hybrid attempt: \\S+`));
    expect(lines[2]).toBe(`${'unreachable'.padEnd(11)} down.test  ECONNREFUSED`);
    expect(fs.readdirSync(path.join(root, 'data')).sort()).toEqual(['history.json', 'sites.json']);
  });

  test('stops at the next flag', async () => {
    const run = await scan(['--host', 'pq.test', '--dry', 'old.test']);
    expect(run.stdout.trim().split('\n')).toHaveLength(1);
    expect(fs.existsSync(path.join(root, 'scan-result.json'))).toBe(false);
  });

  test('with no name after it, prints the usage and fails', async () => {
    const run = await scan(['--host']);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('Usage: node scanner/scan.ts --host example.com');
  });
});
