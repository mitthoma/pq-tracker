import { expected, scanTime } from './data';
import { expect, expectBasicA11y, expectNoSidewaysScroll, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('has the site title, one h1 and named links', async ({ page }) => {
  await expect(page).toHaveTitle('Post-Quantum Tracker');
  await expectBasicA11y(page);
});

test('the headline gives the count from the latest scan', async ({ page }) => {
  const sentence = `${expected.pq} of ${expected.total} tracked sites accept a post-quantum key exchange.`;
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(sentence);
  await expect(page.locator('.hero .count')).toHaveText(String(expected.pq));
  await expect(page.locator('.stamp')).toHaveText(`Last scan ${scanTime(expected.scannedAt)}`);
});

test('the numbers come from the committed files when no platform is set', async ({ page }) => {
  await expect(page.locator('.wrap[data-source]')).toHaveAttribute('data-source', 'files');
});

test('the lattice has one point per site and says how many are lit', async ({ page }) => {
  const lattice = page.getByRole('img', { name: `A rotating lattice of ${expected.total} points, one per tracked site. ${expected.pq} are lit.` });
  await expect(lattice).toBeVisible();
  await expect(page.locator('.stage circle.dot')).toHaveCount(expected.total);
  await expect(page.locator('.stage circle.dot.is-pq')).toHaveCount(expected.pq);
});

test('each layer of the lattice is a link to its sector', async ({ page }) => {
  const layers = page.locator('.stage .layers a');
  await expect(layers).toHaveCount(expected.sectors.length);
  for (const [i, sector] of expected.sectors.entries()) {
    await expect(layers.nth(i)).toHaveAttribute('href', `#${sector.id}`);
    await expect(layers.nth(i)).toContainText(`${sector.pq}/${sector.total}`);
  }
  const last = expected.sectors[expected.sectors.length - 1];
  await layers.last().click();
  await expect(page).toHaveURL(new RegExp(`#${last.id}$`));
  await expect(page.locator(`section#${last.id}`)).toBeInViewport();
});

test('pointing at a point in the lattice names it', async ({ page, isMobile }) => {
  test.skip(isMobile, 'There is no pointer to hover with on a phone.');
  const dot = page.locator('.stage circle.dot').first();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  const box = await dot.boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await expect(page.locator('.stage .tip')).toBeVisible();
  await expect(page.locator('.stage .tip strong')).not.toBeEmpty();
  await page.mouse.move(0, 0);
  await expect(page.locator('.stage .tip')).toHaveCount(0);
});

test('the sites that did not accept are listed with the reason, counted by reason', async ({ page }) => {
  test.skip(expected.holdouts.length === 0, 'Every site accepted in the latest scan.');
  const section = page.locator('section.block').filter({ has: page.getByRole('heading', { name: `${expected.holdouts.length} that did not` }) });
  await expect(section).toBeVisible();
  await expect(section.locator('table.holdouts tbody tr')).toHaveCount(expected.holdouts.length);
  const counted = await section.locator('dl.why dd b').allTextContents();
  expect(counted.map(Number).reduce((a, b) => a + b, 0)).toBe(expected.holdouts.length);
  for (const row of expected.holdouts.slice(0, 5)) {
    await expect(section.locator('table.holdouts tbody tr').filter({ hasText: row.host })).toHaveCount(1);
  }
});

test('every sector lists its sites with its tally', async ({ page }) => {
  await expect(page.getByRole('list', { name: 'Legend' })).toContainText('Accepts');
  for (const sector of expected.sectors) {
    const roll = page.locator(`section.roll#${sector.id}`);
    await expect(roll.getByRole('heading', { level: 3 })).toHaveText(sector.name);
    await expect(roll.locator('.tally')).toHaveText(`${sector.pq}/${sector.total}`);
    await expect(roll.locator('li')).toHaveCount(sector.total);
    await expect(roll.locator('li.is-pq')).toHaveCount(sector.pq);
  }
});

test('each hybrid method is counted', async ({ page }) => {
  const asked = page.locator('section.block').filter({ has: page.getByRole('heading', { name: 'What they said yes to' }) });
  for (const { group, accepted } of expected.byGroup) {
    const item = asked.locator('dl.asked > div').filter({ has: page.locator('dt', { hasText: group }) });
    await expect(item.locator('dd')).toHaveText(`${accepted} of ${expected.total}`);
  }
});

test('the full table opens on request and has a row per site', async ({ page }) => {
  const details = page.locator('details.table-view');
  await expect(details).not.toHaveAttribute('open', '');
  await expect(details.locator('table')).toBeHidden();
  await details.locator('summary').click();
  await expect(details.locator('table')).toBeVisible();
  await expect(details.locator('tbody tr')).toHaveCount(expected.total);
  await expect(details.getByRole('link', { name: 'data/latest.json' })).toHaveAttribute('href', 'https://github.com/mitthoma/pq-tracker/blob/main/data/latest.json');
});

test('the movement since tracking began is shown when there are two comparable days', async ({ page }) => {
  const moves = page.locator('section.moves');
  if (!expected.trend) {
    await expect(moves).toHaveCount(0);
    return;
  }
  await expect(moves).toBeVisible();
  await expect(moves.locator('.moves-trend')).toContainText(`${expected.trend.from.pq} of ${expected.trend.from.total} accepted on`);
  await expect(moves.locator('.moves-trend')).toContainText(`${expected.trend.to.pq} did in the latest scan.`);
  await expect(moves.getByRole('link', { name: 'data/changes.json' })).toBeVisible();
});

test('the footnotes jump to the sources at the foot of the page', async ({ page }) => {
  const sources = page.getByRole('region', { name: 'Sources' });
  await expect(sources.getByRole('listitem')).toHaveCount(4);
  const note = page.locator('sup.cite a').first();
  const href = await note.getAttribute('href');
  await note.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.locator(href!)).toBeInViewport();
});

test('the header and footer link to the other pages, the code and the issue tracker', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await expect(nav.getByRole('link', { name: 'Code and data' })).toHaveAttribute('href', 'https://github.com/mitthoma/pq-tracker');
  await expect(page.locator('footer').getByRole('link', { name: 'Open an issue' })).toHaveAttribute('href', 'https://github.com/mitthoma/pq-tracker/issues/new');

  await nav.getByRole('link', { name: 'How the scan works' }).click();
  await expect(page).toHaveURL(/\/method$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('How the scan works');

  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'What is post-quantum?' }).click();
  await expect(page).toHaveURL(/\/explained$/);

  await page.getByRole('link', { name: 'Post-Quantum Tracker' }).first().click();
  await expect(page).toHaveURL(/\/$/);
});

test('the first Tab reaches "Skip to content", which moves past the header', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Keyboard navigation is tested on desktop.');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
});

test('fits the screen without scrolling sideways', async ({ page }) => {
  await expectNoSidewaysScroll(page);
});

test('shares with a picture of the count', async ({ page, request }) => {
  const image = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(image).toBeTruthy();
  const url = new URL(image!);
  const response = await request.get(url.pathname + url.search);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('image/png');
  expect((await response.body()).subarray(1, 4).toString()).toBe('PNG');
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
});
