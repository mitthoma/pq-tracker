// Every test watches the page it drives. A test fails if the page logs an
// error, throws, or asks anything of a server other than this site's own:
// the site promises no third-party requests (AGENTS.md, rule 7).

import { test as base, expect } from '@playwright/test';

export const test = base.extend<{ allowedConsoleErrors: RegExp[]; watch: void }>({
  allowedConsoleErrors: [[], { option: true }],
  watch: [
    async ({ page, baseURL, allowedConsoleErrors }, use) => {
      const problems: string[] = [];
      const origin = new URL(baseURL!).origin;
      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        if (allowedConsoleErrors.some((pattern) => pattern.test(message.text()))) return;
        problems.push(`console error: ${message.text()}`);
      });
      page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`));
      page.on('request', (request) => {
        const url = new URL(request.url());
        if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== origin) problems.push(`third-party request: ${request.url()}`);
      });
      await use();
      expect(problems, 'the page logged errors or reached another site').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Fails if the page is wider than the window, which on a phone means sideways scrolling. */
export async function expectNoSidewaysScroll(page: import('@playwright/test').Page) {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
  expect(scroll, 'the page scrolls sideways').toBeLessThanOrEqual(width);
}

/** One h1, a main landmark, and every link and button named. */
export async function expectBasicA11y(page: import('@playwright/test').Page) {
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.getByRole('main')).toHaveCount(1);
  const unnamed = await page.evaluate(() =>
    [...document.querySelectorAll('a, button')]
      .filter((el) => !(el.getAttribute('aria-label') || el.textContent?.trim() || el.getAttribute('title')))
      .map((el) => el.outerHTML.slice(0, 120)),
  );
  expect(unnamed, 'links and buttons with no accessible name').toEqual([]);
}
