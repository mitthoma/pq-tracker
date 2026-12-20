// The "check a site yourself" form on the home page. Most cases answer
// /api/check from the test (page.route), so they do not depend on any outside
// site. Two cases go to the real route for answers that need no network.
//
// The wording for a timeout and for an unexplained refusal is not checked
// here: pull request #30 changes it.

import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

// A failed fetch (4xx, 5xx, aborted) is logged by the browser itself. That is
// expected in these tests; anything else in the console still fails them.
test.use({ allowedConsoleErrors: [/Failed to load resource/] });

const form = (page: Page) => ({
  input: page.getByLabel('Domain name'),
  button: page.getByRole('button', { name: /^Check(ing)?$/ }),
  out: page.locator('.check-out'),
});

async function answerWith(page: Page, status: number, body: unknown) {
  const asked: string[] = [];
  await page.route(/\/api\/check\?/, async (route: Route) => {
    asked.push(route.request().url());
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return asked;
}

const result = (fields: Record<string, unknown>) => ({ host: 'example.com', groups: [], protocol: 'TLSv1.3', refusal: null, checkedAt: '2026-12-20T00:00:00.000Z', ...fields });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Check a site yourself' })).toBeVisible();
});

test('the button waits for a name', async ({ page }) => {
  const { input, button } = form(page);
  await expect(button).toBeDisabled();
  await input.fill('   ');
  await expect(button).toBeDisabled();
  await input.fill('example.com');
  await expect(button).toBeEnabled();
});

test('a site that accepts is named with its methods, and the name is sent encoded', async ({ page }) => {
  const asked = await answerWith(page, 200, result({ result: 'pq', groups: ['X25519MLKEM768', 'SecP256r1MLKEM768'] }));
  const { input, button, out } = form(page);
  await input.fill(' https://Example.com/a?b=c ');
  await button.click();
  await expect(out).toHaveText('example.com accepts a post-quantum key exchange (X25519MLKEM768, SecP256r1MLKEM768).');
  await expect(out.locator('.pip')).toHaveClass(/is-pq/);
  expect(new URL(asked[0]).searchParams.get('host')).toBe('https://Example.com/a?b=c');
});

test('Enter submits the form', async ({ page }) => {
  await answerWith(page, 200, result({ result: 'unreachable', protocol: null }));
  const { input, out } = form(page);
  await input.fill('example.com');
  await input.press('Enter');
  await expect(out).toHaveText('example.com could not be reached from this server. That is not a no.');
});

for (const [what, fields, text] of [
  ['a TLS 1.2 site', { result: 'classical', protocol: 'TLSv1.2', refusal: 'ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION' }, 'did not accept it. It does not offer TLS 1.3, which post-quantum key exchange requires.'],
  ['a site that dropped the connection', { result: 'classical', refusal: 'ECONNRESET' }, 'did not accept it. It dropped the connection when offered post-quantum.'],
  ['a site that refused the offer', { result: 'classical', refusal: 'ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE' }, 'did not accept it. It refused the post-quantum offer.'],
] as const) {
  test(`${what} is told why`, async ({ page }) => {
    await answerWith(page, 200, result(fields));
    const { input, button, out } = form(page);
    await input.fill('example.com');
    await button.click();
    await expect(out).toHaveText(`example.com ${text}`);
    await expect(out.locator('.pip')).toHaveClass(/is-classical/);
  });
}

for (const [status, error, text] of [
  [400, 'invalid_host', 'That does not look like a domain name. Try something like example.com.'],
  [400, 'cannot_check', 'That name could not be checked. It may not exist, or it does not point at a public address.'],
  [429, 'slow_down', 'Too many checks at once. Try again in a minute.'],
  [503, 'scanner_unavailable', 'The checker is not available right now.'],
  [500, 'something_else', 'The check did not finish. Try again.'],
] as const) {
  test(`${status} ${error} is explained in plain words`, async ({ page }) => {
    await answerWith(page, status, { error });
    const { input, button, out } = form(page);
    await input.fill('example.com');
    await button.click();
    await expect(out).toHaveText(text);
  });
}

test('a request that fails on the way is "did not finish", and the form can be used again', async ({ page }) => {
  await page.route(/\/api\/check\?/, (route) => route.abort('failed'));
  const { input, button, out } = form(page);
  await input.fill('example.com');
  await button.click();
  await expect(out).toHaveText('The check did not finish. Try again.');
  await expect(button).toBeEnabled();
});

test('while a check runs, the button says so and cannot be pressed again', async ({ page }) => {
  let release: () => void = () => {};
  const held = new Promise<void>((done) => (release = done));
  let calls = 0;
  await page.route(/\/api\/check\?/, async (route) => {
    calls += 1;
    await held;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(result({ result: 'pq', groups: ['X25519MLKEM768'] })) });
  });
  const { input, button, out } = form(page);
  await input.fill('example.com');
  await button.click();
  await expect(button).toHaveText('Checking');
  await expect(button).toBeDisabled();
  await expect(out).toHaveText('Offering it up to four connections. This can take a few seconds.');
  await input.press('Enter');
  release();
  await expect(out).toContainText('accepts a post-quantum key exchange');
  await expect(button).toHaveText('Check');
  expect(calls).toBe(1);
});

test('the real route refuses something that is not a domain name', async ({ page }) => {
  const { input, button, out } = form(page);
  await input.fill('not a domain');
  await button.click();
  await expect(out).toHaveText('That does not look like a domain name. Try something like example.com.');
});

test('the real route refuses a private address written as a name', async ({ page }) => {
  const { input, button, out } = form(page);
  await input.fill('192.168.1.1');
  await button.click();
  await expect(out).toHaveText('That does not look like a domain name. Try something like example.com.');
});
