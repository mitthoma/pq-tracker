import { expected } from './data';
import { expect, expectBasicA11y, expectNoSidewaysScroll, test } from './fixtures';

const STEP_TITLES = [
  'Two strangers, one open line',
  'They agree on a secret, in public',
  'Everything after that is locked',
  'The catch: record now, open later',
  'The fix: two exchanges at once',
];

test.beforeEach(async ({ page }) => {
  await page.goto('/explained');
});

const stepTitle = (page: import('@playwright/test').Page) => page.locator('.ex-step-copy h2');

test('has its own title and the basics', async ({ page }) => {
  await expect(page).toHaveTitle('Post-quantum encryption, explained | Post-Quantum Tracker');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Post-quantum encryption, without the math');
  await expectBasicA11y(page);
});

test('choosing who is asking changes the advice and the address, and both pickers agree', async ({ page }) => {
  const top = page.getByRole('group', { name: 'Who is asking?' });
  const lower = page.getByRole('group', { name: 'Change who is asking' });
  await expect(top.getByRole('button', { name: 'I use the internet' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'If you just use the internet' })).toBeVisible();

  await top.getByRole('button', { name: 'I run a business' }).click();
  await expect(page).toHaveURL(/#business$/);
  await expect(page.getByRole('heading', { name: 'If you run a business' })).toBeVisible();
  await expect(lower.getByRole('button', { name: 'I run a business' })).toHaveAttribute('aria-pressed', 'true');

  await lower.getByRole('button', { name: 'I write software' }).click();
  await expect(page).toHaveURL(/#developer$/);
  await expect(page.locator('.ex-doskip code').first()).toHaveText('node scanner/scan.ts --host yourdomain.com');
});

test('a link straight to a reader opens their advice', async ({ page }) => {
  // A fresh load: a hash change alone does not reload the page.
  await page.goto('about:blank');
  await page.goto('/explained#developer');
  await expect(page.getByRole('heading', { name: 'If you write software' })).toBeVisible();
  if (expected.holdouts.length > 0) {
    await expect(page.getByText(`Of the ${expected.holdouts.length} tracked sites that do not accept one`)).toBeVisible();
  }
});

test('Next and Back walk the five steps, and stop at the ends', async ({ page }) => {
  const next = page.getByRole('button', { name: 'Next' });
  const back = page.getByRole('button', { name: 'Back' });
  await expect(stepTitle(page)).toHaveText(STEP_TITLES[0]);
  await expect(back).toBeDisabled();
  for (const title of STEP_TITLES.slice(1)) {
    await next.click();
    await expect(stepTitle(page)).toHaveText(title);
    await expect(page.getByRole('img', { name: new RegExp(`: ${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) })).toBeVisible();
  }
  await expect(next).toBeDisabled();
  await back.click();
  await expect(stepTitle(page)).toHaveText(STEP_TITLES[3]);
});

test('the dots jump to a step and mark the current one', async ({ page }) => {
  await page.getByRole('button', { name: `Step 3: ${STEP_TITLES[2]}` }).click();
  await expect(stepTitle(page)).toHaveText(STEP_TITLES[2]);
  await expect(page.getByRole('button', { name: `Step 3: ${STEP_TITLES[2]}` })).toHaveAttribute('aria-current', 'step');
});

test('the arrow keys move between steps', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Keyboard navigation is tested on desktop.');
  await page.getByRole('button', { name: 'Next' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(stepTitle(page)).toHaveText(STEP_TITLES[1]);
  await page.keyboard.press('ArrowRight');
  await expect(stepTitle(page)).toHaveText(STEP_TITLES[2]);
  await page.keyboard.press('ArrowLeft');
  await expect(stepTitle(page)).toHaveText(STEP_TITLES[1]);
});

test('the lattice toy answers a guess, shows the answer and picks a new point', async ({ page }) => {
  const say = page.locator('.ex-toy-say');
  await expect(say).toHaveText('The ringed point was a lattice point until someone nudged it. Click the one it came from.');
  await page.getByRole('button', { name: 'Show the answer' }).click();
  await expect(say).toHaveText('That is the one. On a flat page, anyone can do this.');
  await page.getByRole('button', { name: 'Pick a new point' }).click();
  await expect(say).toHaveText(/Click the one it came from\.$/);
  await page.getByLabel('Size of the nudge').fill('0.9');
  await expect(say).toHaveText(/Click the one it came from\.$/);
  // A guess, right or wrong, always gets an answer.
  await page.locator('.ex-toy g.ex-pt').first().click({ force: true });
  await expect(say).toHaveText(/^(That is the one\.|Not that one\.)/);
});

test('ends with the scan’s numbers and a link back to the tracker', async ({ page }) => {
  await expect(page.locator('.ex-cta-count')).toHaveText(`${expected.pq}/${expected.total}`);
  await page.getByRole('link', { name: 'Open the tracker' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('every footnote points at a source listed at the foot of the page', async ({ page }) => {
  for (const href of await page.locator('sup.cite a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))) {
    await expect(page.locator(href!)).toHaveCount(1);
  }
});

test('fits the screen without scrolling sideways', async ({ page }) => {
  await expectNoSidewaysScroll(page);
});
