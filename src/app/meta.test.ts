// The site's address, robots.txt and sitemap.xml. The address is read from
// the environment when the module loads, so each case loads it afresh.

import { afterEach, describe, expect, test, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.doUnmock('@/lib/data');
});

async function siteUrl(env: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  vi.resetModules();
  return (await import('@/lib/site')).SITE_URL;
}

describe('SITE_URL', () => {
  test('NEXT_PUBLIC_SITE_URL wins when it is set', async () => {
    expect(await siteUrl({ NEXT_PUBLIC_SITE_URL: 'https://pq.example', VERCEL_PROJECT_PRODUCTION_URL: 'pq.vercel.app' })).toBe('https://pq.example');
  });

  test('otherwise the Vercel production address, over https', async () => {
    expect(await siteUrl({ NEXT_PUBLIC_SITE_URL: undefined, VERCEL_PROJECT_PRODUCTION_URL: 'pq.vercel.app' })).toBe('https://pq.vercel.app');
  });

  test('otherwise the local dev server', async () => {
    expect(await siteUrl({ NEXT_PUBLIC_SITE_URL: undefined, VERCEL_PROJECT_PRODUCTION_URL: undefined })).toBe('http://localhost:3000');
  });

  test('the name and the repo are fixed', async () => {
    const site = await import('@/lib/site');
    expect(site.SITE_NAME).toBe('Post-Quantum Tracker');
    expect(site.REPO_URL).toBe('https://github.com/mitthoma/pq-tracker');
  });
});

describe('robots.txt', () => {
  test('allows everything and points at the sitemap', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://pq.example');
    vi.resetModules();
    const robots = (await import('./robots')).default;
    expect(robots()).toEqual({ rules: [{ userAgent: '*', allow: '/' }], sitemap: 'https://pq.example/sitemap.xml' });
  });
});

describe('sitemap.xml', () => {
  async function sitemapWith(scannedAt: string | null) {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://pq.example');
    vi.resetModules();
    vi.doMock('@/lib/data', () => ({ getSnapshot: async () => ({ scannedAt }) }));
    return (await import('./sitemap')).default();
  }

  test('lists the three pages, dated by the latest scan', async () => {
    const entries = await sitemapWith('2026-12-20T15:21:24.452Z');
    expect(entries.map((e) => [e.url, e.changeFrequency, e.priority])).toEqual([
      ['https://pq.example', 'daily', 1],
      ['https://pq.example/explained', 'monthly', 0.8],
      ['https://pq.example/method', 'monthly', 0.6],
    ]);
    for (const entry of entries) expect(entry.lastModified).toEqual(new Date('2026-12-20T15:21:24.452Z'));
  });

  test('before the first scan, is dated now', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-21T00:00:00.000Z') });
    try {
      const entries = await sitemapWith(null);
      expect(entries[0].lastModified).toEqual(new Date('2026-12-21T00:00:00.000Z'));
    } finally {
      vi.useRealTimers();
    }
  });
});
