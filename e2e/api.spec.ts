// The routes that are not pages: /api/check, robots.txt, sitemap.xml and the
// 404. /api/check is only asked about names that need no outside network to
// answer, so these tests pass offline too, except the .invalid lookup, which
// needs a resolver to say "no such name".

import { expect, test } from './fixtures';

// Each test speaks from its own made-up address, so the per-address rate
// limit of one test (or one project) never trips another.
let next = 0;
const from = (projectName: string) => ({ 'x-forwarded-for': `198.51.100.${(projectName === 'mobile' ? 128 : 0) + (next++ % 120)}` });

test.describe('/api/check', () => {
  test('with no name, answers 400 invalid_host and is never cached', async ({ request }, info) => {
    const response = await request.get('/api/check', { headers: from(info.project.name) });
    expect(response.status()).toBe(400);
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'invalid_host' });
  });

  for (const host of ['localhost', '10.0.0.1', '[::1]', 'example.com:8443', 'exa mple.com', 'a'.repeat(64) + '.com']) {
    test(`refuses ${JSON.stringify(host.length > 40 ? host.slice(0, 12) + '…' : host)} as invalid_host`, async ({ request }, info) => {
      const response = await request.get(`/api/check?host=${encodeURIComponent(host)}`, { headers: from(info.project.name) });
      expect(response.status()).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalid_host' });
    });
  }

  test('a name that does not exist is 400 cannot_check', async ({ request }, info) => {
    const response = await request.get('/api/check?host=pq-tracker-e2e.invalid', { headers: from(info.project.name) });
    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ error: 'cannot_check' });
  });

  test('allows ten checks a minute from one address, then answers 429 with Retry-After', async ({ request }, info) => {
    const ip = { 'x-forwarded-for': info.project.name === 'mobile' ? '203.0.113.201' : '203.0.113.200' };
    for (let i = 0; i < 10; i++) {
      expect((await request.get('/api/check?host=nope', { headers: ip })).status()).toBe(400);
    }
    const limited = await request.get('/api/check?host=nope', { headers: ip });
    expect(limited.status()).toBe(429);
    expect(limited.headers()['retry-after']).toBe('60');
    expect(await limited.json()).toEqual({ error: 'slow_down' });
  });

  test('only GET is allowed', async ({ request }, info) => {
    const response = await request.post('/api/check?host=example.com', { headers: from(info.project.name) });
    expect(response.status()).toBe(405);
  });
});

test('robots.txt allows everything and names the sitemap', async ({ request }) => {
  const response = await request.get('/robots.txt');
  expect(response.status()).toBe(200);
  const text = await response.text();
  expect(text).toMatch(/User-Agent: \*/i);
  expect(text).toContain('Allow: /');
  expect(text).toMatch(/Sitemap: https?:\/\/\S+\/sitemap\.xml/);
});

test('sitemap.xml lists the three pages', async ({ request }) => {
  const response = await request.get('/sitemap.xml');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('xml');
  const locations = [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  expect(locations).toEqual(['/', '/explained', '/method']);
});

test.describe('a page that does not exist', () => {
  // The browser logs the 404 of the page itself.
  test.use({ allowedConsoleErrors: [/404/] });

  test('is a 404 with the site around it and a way back', async ({ page }) => {
    const response = await page.goto('/no-such-page');
    expect(response?.status()).toBe(404);
    await expect(page.getByText('This page could not be found.')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
    await page.getByRole('link', { name: 'Post-Quantum Tracker' }).first().click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('tracked sites accept');
  });
});
