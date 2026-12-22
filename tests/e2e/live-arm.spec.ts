/** The live arm behind the home page. CI has no GPU, so these tests ask for software rendering. */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

test.use({
  launchOptions: {
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  },
});
test.describe.configure({ timeout: 60_000 });

const isLive = (page: Page) => page.evaluate(() => document.documentElement.classList.contains('is-live'));

async function startArm(page: Page) {
  await page.addInitScript(() => (window.__liveArm = 'force'));
  await page.goto('/');
  await expect.poll(() => isLive(page), { timeout: 30_000 }).toBe(true);
}

test('runs without errors, keeps the name accessible and can be paused', async ({ page, pageErrors }) => {
  await startArm(page);
  const name = page.getByRole('heading', { level: 1 });
  await expect(name).toHaveAttribute('aria-label', 'Chuan-Han Li');
  await expect(name.locator('.hero__ch')).toHaveCount('Chuan-Han Li'.length);

  const pose = () => page.evaluate(() => [...(window.__stage?.arm.q ?? [])].join());
  const before = await pose();
  await expect.poll(pose).not.toBe(before);
  const pause = page.getByRole('button', { name: 'Pause' });
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  const held = await pose();
  await page.waitForTimeout(600);
  expect(await pose()).toBe(held);
  expect(pageErrors).toEqual([]);
});

test('the display shows the entry being read and opens it', async ({ page, isMobile }) => {
  await startArm(page);
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const row = document.getElementById('catchpoint');
    const top = (row?.getBoundingClientRect().top ?? 0) + scrollY;
    scrollTo(0, top - innerHeight * (innerWidth < 840 ? 0.56 : 0.25));
  });
  await expect(page.locator('.work-row.is-active')).toHaveAttribute('id', 'catchpoint');
  await expect(page.locator('#catchpoint .work-row__media')).toBeHidden();
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  const [x, y] = isMobile ? [width * 0.45, height * 0.33] : [width * 0.65, height * 0.53];
  await expect
    .poll(() => page.evaluate(([a, b]) => window.__stage?.hitsPanel(a, b), [x, y] as const), {
      timeout: 20_000,
    })
    .toBe(true);
  await page.mouse.click(x, y);
  await expect(page).toHaveURL(/\/projects\/catchpoint(\.html)?$/);
});

test('stays off without a GPU, and with reduced motion', async ({ browser }) => {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    const context = await browser.newContext({ reducedMotion });
    const page = await context.newPage();
    const models: string[] = [];
    page.on('request', (r) => r.url().endsWith('.glb') && models.push(r.url()));
    await page.goto('/');
    await page.waitForTimeout(2500);
    expect(await isLive(page), reducedMotion).toBe(false);
    expect(models, reducedMotion).toEqual([]);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Chuan-Han Li');
    await expect(page.locator('.hero__live')).toBeHidden();
    await expect(page.locator('#catchpoint .work-row__media')).toBeVisible();
    await context.close();
  }
});
