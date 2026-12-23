import { cv } from '../../src/data/cv';
import { availability } from '../../src/data/site';
import { expect, test } from './fixtures';

test('the CV shows every entry, can be downloaded and leads back', async ({ page, request, pageErrors }) => {
  await page.goto('/cv.html');
  await expect(page).toHaveTitle(cv.title);
  await expect(page.locator('main h2')).toHaveText([
    ...cv.sections.map((s) => s.heading),
    'Technical Skills',
  ]);
  const entries = cv.sections.flatMap((section) => section.entries);
  await expect(page.locator('.entry-head strong')).toHaveText(entries.map((e) => e.title));
  await expect(page.locator('main')).toContainText(availability.open);

  const pdf = page.getByRole('link', { name: 'Download PDF' });
  await expect(pdf).toBeInViewport();
  const file = await request.get((await pdf.getAttribute('href')) ?? '');
  expect(file.status()).toBe(200);
  expect((await file.body()).subarray(0, 5).toString()).toBe('%PDF-');

  await page.getByRole('link', { name: '← Portfolio' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  expect(pageErrors).toEqual([]);
});
