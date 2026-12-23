import { test as base, expect, type Page } from '@playwright/test';
import { door, floors, hallKey, halls } from '../../src/data/building';

/** Third-party hosts are blocked so tests are hermetic and never flaky on the network. */
const isLocal = (url: string) => /^(https?:\/\/localhost[:/]|data:|blob:)/.test(url);

export const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: async ({ page }, use) => {
    const errors: string[] = [];
    await page.route('**/*', (route) =>
      isLocal(route.request().url()) ? route.continue() : route.abort('blockedbyclient'),
    );
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('response', (res) => {
      if (res.status() >= 400) errors.push(`${res.status()} ${res.url()}`);
    });
    await use(errors);
  },
});

export { expect };

/** Keys of all rooms with a window on the page, the street door last. */
export const roomKeys = [...floors.flatMap((floor) => floor.rooms), door].map((room) => room.key);

/** Keys of all stops of the room view, in the order of the page: the halls lie before the street door. */
export const hallKeys = halls.map(hallKey);
export const stopKeys = [...roomKeys.slice(0, -1), ...hallKeys, door.key];

/** Every page a visitor can reach on this site. */
export async function allPages(page: Page): Promise<string[]> {
  await page.goto('/');
  const links = await page.$$eval('main a[href^="/"]', (as) => as.map((a) => a.getAttribute('href') ?? ''));
  return ['/', ...new Set(links.filter((href) => href.endsWith('.html')))];
}

/** Scroll the whole page so lazy images load, then return to the top. */
export async function scrollThrough(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 500) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 25));
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
}
