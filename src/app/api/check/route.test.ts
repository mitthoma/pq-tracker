// GET /api/check with the network replaced at the boundary: the lookup and
// the TLS probe are fakes, and everything between them and the response is
// the real route. The rate limiter lives in the module, so every test loads
// a fresh copy.

import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { ProbeResult, Target } from '../../../../scanner/probe.ts';

const fakes = vi.hoisted(() => ({
  resolvePublic: vi.fn(),
  probeHost: vi.fn(),
}));
vi.mock('../../../../scanner/address.ts', () => ({ resolvePublic: fakes.resolvePublic }));
vi.mock('../../../../scanner/probe.ts', () => ({ probeHost: fakes.probeHost }));

const PQ: ProbeResult = { status: 'pq', groups: ['X25519MLKEM768'], protocol: 'TLSv1.3', refusal: null, error: null };

async function route() {
  vi.resetModules();
  return import('./route');
}

const ask = (query: string, ip = '203.0.113.7') => new Request(`http://localhost/api/check${query}`, { headers: { 'x-forwarded-for': ip } });

beforeEach(() => {
  fakes.resolvePublic.mockReset().mockResolvedValue({ ok: true, address: '93.184.215.14', family: 4 });
  fakes.probeHost.mockReset().mockResolvedValue(PQ);
});

describe('GET /api/check', () => {
  test('is a dynamic Node.js route with a 30 second limit', async () => {
    const mod = await route();
    expect(mod.runtime).toBe('nodejs');
    expect(mod.dynamic).toBe('force-dynamic');
    expect(mod.maxDuration).toBe(30);
  });

  test('checks the name given and answers with the result, never cached', async () => {
    const { GET } = await route();
    const response = await GET(ask('?host=https://Example.com/path'));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.json();
    expect(body).toMatchObject({ host: 'example.com', result: 'pq', groups: ['X25519MLKEM768'], protocol: 'TLSv1.3', refusal: null });
    expect(Date.parse(body.checkedAt)).not.toBeNaN();
    expect(body).not.toHaveProperty('error');
  });

  test('looks the name up once and connects to that address, with a 4 second limit per handshake', async () => {
    const { GET } = await route();
    await GET(ask('?host=example.com'));
    expect(fakes.resolvePublic).toHaveBeenCalledTimes(1);
    expect(fakes.resolvePublic).toHaveBeenCalledWith('example.com');
    expect(fakes.probeHost).toHaveBeenCalledWith({ host: '93.184.215.14', servername: 'example.com' } satisfies Target, 4000);
  });

  test('a missing or malformed name is 400 invalid_host, and nothing is looked up', async () => {
    const { GET } = await route();
    for (const query of ['', '?host=', '?host=localhost', '?host=10.0.0.1', '?host=a%20b.com']) {
      const response = await GET(ask(query));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalid_host' });
    }
    expect(fakes.resolvePublic).not.toHaveBeenCalled();
  });

  test('a name that does not resolve, or resolves to a private address, is 400 cannot_check without saying which', async () => {
    const { GET } = await route();
    for (const reason of ['not_found', 'not_public']) {
      fakes.resolvePublic.mockResolvedValueOnce({ ok: false, reason });
      const response = await GET(ask('?host=example.com'));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'cannot_check' });
    }
    expect(fakes.probeHost).not.toHaveBeenCalled();
  });

  test('allows ten checks a minute from one address, then answers 429 with Retry-After', async () => {
    const { GET } = await route();
    for (let i = 0; i < 10; i++) expect((await GET(ask('?host=example.com', '198.51.100.1'))).status).toBe(200);
    const limited = await GET(ask('?host=example.com', '198.51.100.1'));
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBe('60');
    expect(limited.headers.get('cache-control')).toBe('no-store');
    expect(await limited.json()).toEqual({ error: 'slow_down' });
    // Another address is not affected.
    expect((await GET(ask('?host=example.com', '198.51.100.2'))).status).toBe(200);
  });

  test('counts a bad request toward the limit too', async () => {
    const { GET } = await route();
    for (let i = 0; i < 10; i++) await GET(ask('?host=nope', '198.51.100.3'));
    expect((await GET(ask('?host=example.com', '198.51.100.3'))).status).toBe(429);
  });

  test('keys the limit on the first address in X-Forwarded-For', async () => {
    const { GET } = await route();
    for (let i = 0; i < 10; i++) await GET(ask('?host=example.com', `192.0.2.9, 10.0.0.${i}`));
    expect((await GET(ask('?host=example.com', ' 192.0.2.9 , 10.9.9.9'))).status).toBe(429);
  });

  test('a request with no X-Forwarded-For shares one bucket with the others like it', async () => {
    const { GET } = await route();
    const bare = () => new Request('http://localhost/api/check?host=example.com');
    for (let i = 0; i < 10; i++) expect((await GET(bare())).status).toBe(200);
    expect((await GET(bare())).status).toBe(429);
  });

  test('no more than eight checks run at once; the ninth is told to slow down', async () => {
    const { GET } = await route();
    const release: Array<() => void> = [];
    fakes.probeHost.mockImplementation(() => new Promise((done) => release.push(() => done(PQ))));
    const running = Array.from({ length: 8 }, (_, i) => GET(ask('?host=example.com', `192.0.2.${i}`)));
    await vi.waitFor(() => expect(release).toHaveLength(8));
    expect((await GET(ask('?host=example.com', '192.0.2.200'))).status).toBe(429);
    for (const done of release) done();
    expect((await Promise.all(running)).map((r) => r.status)).toEqual(Array(8).fill(200));
    // With those finished, there is room again.
    fakes.probeHost.mockResolvedValue(PQ);
    expect((await GET(ask('?host=example.com', '192.0.2.201'))).status).toBe(200);
  });

  test('a check that throws still frees its place', async () => {
    const { GET } = await route();
    fakes.probeHost.mockRejectedValue(new Error('boom'));
    for (let i = 0; i < 8; i++) await expect(GET(ask('?host=example.com', `192.0.2.${100 + i}`))).rejects.toThrow('boom');
    fakes.probeHost.mockResolvedValue(PQ);
    expect((await GET(ask('?host=example.com', '192.0.2.150'))).status).toBe(200);
  });

  test('the probe’s own error text never reaches the visitor', async () => {
    const { GET } = await route();
    fakes.probeHost.mockResolvedValue({ status: 'unreachable', groups: [], protocol: null, refusal: null, error: 'connect ECONNREFUSED 10.0.0.1:443' });
    const body = await (await GET(ask('?host=example.com'))).json();
    expect(body.result).toBe('unreachable');
    expect(JSON.stringify(body)).not.toContain('ECONNREFUSED');
  });
});
