// What the pages are given to render. The committed data files change every
// day, so they are replaced here with a small fixed set, and React's
// per-render cache is replaced with a plain call.

import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<object>()), cache: <T,>(fn: T) => fn }));

vi.mock('../../data/sites.json', () => ({
  default: {
    sectors: [
      {
        id: 'banks',
        name: 'Banks',
        short: 'Banks',
        sites: [
          { name: 'Zeta Bank', host: 'zeta.example' },
          { name: 'Alpha Bank', host: 'alpha.example' },
          { name: 'Beta Bank', host: 'beta.example' },
        ],
      },
      {
        id: 'states',
        name: 'U.S. states',
        short: 'States',
        sites: [
          { name: 'Utah', host: 'utah.example' },
          { name: 'Ohio', host: 'ohio.example' },
        ],
      },
    ],
  },
}));

vi.mock('../../data/latest.json', () => ({
  default: {
    scannedAt: '2026-12-20T15:21:24.452Z',
    scanner: { node: 'v24.24.0', openssl: '3.5.10' },
    results: [
      { sector: 'banks', name: 'Zeta Bank', host: 'zeta.example', status: 'pq', groups: ['X25519MLKEM768', 'SecP256r1MLKEM768'], protocol: 'TLSv1.3', refusal: null, error: null },
      { sector: 'banks', name: 'Alpha Bank', host: 'alpha.example', status: 'classical', groups: [], protocol: 'TLSv1.2', refusal: 'ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION', error: null },
      { sector: 'banks', name: 'Beta Bank', host: 'beta.example', status: 'pq', groups: ['X25519MLKEM768'], protocol: 'TLSv1.3', refusal: null, error: null },
      { sector: 'states', name: 'Utah', host: 'utah.example', status: 'unreachable', groups: [], protocol: null, refusal: null, error: 'ECONNREFUSED', lastKnown: null },
      { sector: 'states', name: 'Ohio', host: 'ohio.example', status: 'classical', groups: [], protocol: 'TLSv1.3', refusal: 'ECONNRESET', error: null },
    ],
  },
}));

vi.mock('../../data/disputed.json', () => ({
  default: [{ host: 'ohio.example', seen: 'pq', from: 'a second network', date: '2026-12-13', note: 'A second network saw it accept.' }],
}));

vi.mock('../../data/history.json', () => ({
  default: [
    { date: '2026-12-01T09:00:00.000Z', total: 4, pq: 1 },
    { date: '2026-12-05T09:00:00.000Z', total: 5, pq: 1 },
    { date: '2026-12-20T15:21:24.452Z', total: 5, pq: 2 },
  ],
}));

vi.mock('../../data/changes.json', () => ({
  default: [
    { date: '2026-12-08T09:00:00.000Z', sector: 'banks', name: 'Zeta Bank', host: 'zeta.example', from: 'classical', to: 'pq' },
    { date: '2026-12-09T09:00:00.000Z', sector: 'banks', name: 'Beta Bank', host: 'beta.example', from: 'classical', to: 'pq' },
    { date: '2026-12-10T09:00:00.000Z', sector: 'banks', name: 'Beta Bank', host: 'beta.example', from: 'pq', to: 'classical' },
    { date: '2026-12-11T09:00:00.000Z', sector: 'banks', name: 'Beta Bank', host: 'beta.example', from: 'classical', to: 'pq' },
    { date: '2026-12-12T09:00:00.000Z', sector: 'states', name: 'Ohio', host: 'ohio.example', from: 'pq', to: 'classical' },
  ],
}));

const data = await import('./data.ts');

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('getData', () => {
  test('reads the committed files when no platform is set, and asks nothing', async () => {
    vi.stubEnv('PLATFORM_URL', '');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const loaded = await data.getData();
    expect(loaded.from).toBe('files');
    expect(loaded.why).toBe('no platform address is set');
    expect(loaded.latest.scannedAt).toBe('2026-12-20T15:21:24.452Z');
    expect(fetch).not.toHaveBeenCalled();
  });

  test('uses the platform when it is set and has a newer scan', async () => {
    vi.stubEnv('PLATFORM_URL', 'https://platform.example');
    const newer = '2026-12-21T09:00:00.000Z';
    const answers: Record<string, unknown> = {
      latest: { scannedAt: newer, scanner: null, results: [{ sector: 'banks', name: 'Zeta Bank', host: 'zeta.example', status: 'pq', groups: ['X25519MLKEM768'], protocol: 'TLSv1.3', error: null }] },
      history: [{ date: newer, total: 1, pq: 1 }],
      changes: [],
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(answers[url.split('/').pop() as string]))));
    const loaded = await data.getData();
    expect(loaded.from).toBe('platform');
    expect(loaded.latest.scannedAt).toBe(newer);
  });

  test('falls back to the files when the platform does not answer', async () => {
    vi.stubEnv('PLATFORM_URL', 'https://platform.example');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('fetch failed'); }));
    const loaded = await data.getData();
    expect(loaded).toMatchObject({ from: 'files', why: 'fetch failed' });
  });
});

describe('getSnapshot', () => {
  test('counts every result, with disputed results moved to no clear answer', async () => {
    vi.stubEnv('PLATFORM_URL', '');
    const snap = await data.getSnapshot();
    expect(snap).toMatchObject({ scannedAt: '2026-12-20T15:21:24.452Z', scanner: { node: 'v24.24.0', openssl: '3.5.10' }, total: 5, pq: 2, classical: 1, unreachable: 2 });
  });

  test('groups rows by sector in list order, accepted first, then classical, then unreachable, by name within each', async () => {
    vi.stubEnv('PLATFORM_URL', '');
    const snap = await data.getSnapshot();
    expect(snap.sectors.map((s) => [s.id, s.name, s.short, s.total, s.pq])).toEqual([
      ['banks', 'Banks', 'Banks', 3, 2],
      ['states', 'U.S. states', 'States', 2, 0],
    ]);
    expect(snap.sectors[0].rows.map((r) => r.name)).toEqual(['Beta Bank', 'Zeta Bank', 'Alpha Bank']);
    expect(snap.sectors[1].rows.map((r) => [r.name, r.status])).toEqual([
      ['Ohio', 'unreachable'],
      ['Utah', 'unreachable'],
    ]);
    expect(snap.sectors[1].rows[0].disputed).toBe('A second network saw it accept.');
  });

  test('counts the sites that completed a handshake with each hybrid group', async () => {
    vi.stubEnv('PLATFORM_URL', '');
    const snap = await data.getSnapshot();
    expect(snap.byGroup).toEqual([
      { group: 'X25519MLKEM768', accepted: 2 },
      { group: 'SecP256r1MLKEM768', accepted: 1 },
      { group: 'SecP384r1MLKEM1024', accepted: 0 },
    ]);
  });
});

describe('the list', () => {
  test('trackedCount is every site on the list, and widestSector the longest sector', () => {
    expect(data.trackedCount).toBe(5);
    expect(data.widestSector).toBe(3);
  });
});

describe('getMovement', () => {
  test('one change is a switch, several are back and forth, and a disputed site never counts as a switch', async () => {
    vi.stubEnv('PLATFORM_URL', '');
    const moves = await data.getMovement();
    expect(moves.switched).toEqual([{ name: 'Zeta Bank', host: 'zeta.example', date: '2026-12-08T09:00:00.000Z', to: 'pq' }]);
    expect(moves.wavering.map((w) => [w.host, w.steps.length])).toEqual([
      ['ohio.example', 1],
      ['beta.example', 3],
    ]);
  });

  test('the trend starts at the first day with today’s number of sites', async () => {
    vi.stubEnv('PLATFORM_URL', '');
    const { trend } = await data.getMovement();
    expect(trend).toEqual({ from: { date: '2026-12-05T09:00:00.000Z', total: 5, pq: 1 }, to: { date: '2026-12-20T15:21:24.452Z', total: 5, pq: 2 } });
  });
});

describe('formatting', () => {
  test('a scan time is written out in UTC', () => {
    expect(data.formatScanTime('2026-12-20T15:21:24.452Z')).toMatch(/^December 20, 2026(,| at) 3:21\sPM UTC$/);
    expect(data.formatScanTime('2027-01-01T00:05:00.000Z')).toMatch(/^January 1, 2027(,| at) 12:05\sAM UTC$/);
  });

  test('a day leaves out the year when it is the year of the latest scan', () => {
    expect(data.formatDay('2026-12-08T09:00:00.000Z')).toBe('December 8');
    expect(data.formatDay('2025-12-08T09:00:00.000Z')).toBe('December 8, 2025');
  });

  test('a day is read in UTC, not in the local time zone', () => {
    expect(data.formatDay('2026-12-08T23:59:59.000Z')).toBe('December 8');
    expect(data.formatDay('2026-12-09T00:00:01.000Z')).toBe('December 9');
  });
});

describe('describe', () => {
  const base = { sector: 'banks', name: 'X', host: 'x.example', groups: [] as string[], protocol: null, error: null };

  test('an accepting site names the methods it accepted', () => {
    expect(data.describe({ ...base, status: 'pq', groups: ['X25519MLKEM768', 'SecP384r1MLKEM1024'], protocol: 'TLSv1.3' })).toBe('Accepts X25519MLKEM768, SecP384r1MLKEM1024');
  });

  test('a classical site gets the same reason as the table', () => {
    expect(data.describe({ ...base, status: 'classical', protocol: 'TLSv1.2' })).toBe('Does not offer TLS 1.3, which post-quantum key exchange requires');
    expect(data.describe({ ...base, status: 'classical', protocol: 'TLSv1.3', refusal: 'ECONNRESET' })).toBe('Dropped the connection when offered post-quantum');
  });

  test('a disputed site says that answers differ, with the note', () => {
    expect(data.describe({ ...base, status: 'unreachable', disputed: 'Seen accepting from elsewhere.' })).toBe('Answers differ by network. Seen accepting from elsewhere.');
  });

  test('an unreachable site says so, with the error when there is one', () => {
    expect(data.describe({ ...base, status: 'unreachable', error: 'ECONNREFUSED' })).toBe('Could not connect (ECONNREFUSED)');
    expect(data.describe({ ...base, status: 'unreachable' })).toBe('Could not connect');
  });

  test('explainRefusal is passed through for the pages', () => {
    expect(data.explainRefusal({ status: 'classical', protocol: 'TLSv1.3', refusal: 'TIMEOUT' })).toBe('Did not answer the post-quantum offer');
  });
});
