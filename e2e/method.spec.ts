import { HYBRID_GROUPS, expected } from './data';
import { expect, expectBasicA11y, expectNoSidewaysScroll, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/method');
});

test('has its own title and the basics', async ({ page }) => {
  await expect(page).toHaveTitle('How the scan works | Post-Quantum Tracker');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('How the scan works');
  await expectBasicA11y(page);
});

test('covers what the scan does, what the results mean and what it cannot tell you', async ({ page }) => {
  const headings = await page.getByRole('heading', { level: 2 }).allTextContents();
  expect(headings).toEqual([
    'What a scan does',
    'What “hybrid post-quantum” means',
    'The three results',
    'What it cannot tell you',
    'How the list is chosen',
    'Check it yourself',
    'Corrections',
    'Sources',
  ]);
});

test('names how many addresses are scanned and the three methods offered', async ({ page }) => {
  await expect(page.getByText(`opens secure connections to ${expected.tracked} public web addresses`)).toBeVisible();
  await expect(page.locator('ol li').filter({ hasText: HYBRID_GROUPS.join(', ') })).toHaveCount(1);
});

test('says which Node and OpenSSL the last scan ran on', async ({ page }) => {
  await expect(page.getByText(`The last scan ran on Node ${expected.scanner.node.replace('v', '')} with OpenSSL ${expected.scanner.openssl}.`)).toBeVisible();
});

test('shows how to run the scanner yourself', async ({ page }) => {
  await expect(page.locator('pre code')).toHaveText('git clone https://github.com/mitthoma/pq-tracker\ncd pq-tracker\nnode scanner/scan.ts --host example.com');
});

test('links to the files in the repo it talks about', async ({ page }) => {
  await expect(page.getByRole('link', { name: 'one file', exact: true })).toHaveAttribute('href', 'https://github.com/mitthoma/pq-tracker/blob/main/data/disputed.json');
  await expect(page.getByRole('link', { name: 'one file in the repo' })).toHaveAttribute('href', 'https://github.com/mitthoma/pq-tracker/blob/main/data/sites.json');
});

test('every footnote points at a source listed at the foot of the page', async ({ page }) => {
  const sources = page.getByRole('region', { name: 'Sources' });
  await expect(sources.getByRole('listitem')).toHaveCount(6);
  for (const href of await page.locator('sup.cite a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))) {
    await expect(page.locator(href!)).toHaveCount(1);
  }
});

test('fits the screen without scrolling sideways', async ({ page }) => {
  await expectNoSidewaysScroll(page);
});
