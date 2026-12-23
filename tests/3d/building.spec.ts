/** The same building with WebGL (drawn in software here, so slowly): the 3D view must not break the page. */
import { readFileSync } from 'node:fs';
import { expect, roomKeys, test } from '../e2e/fixtures';

/** Rooms with a 3D set; the others keep their picture. */
const sets = (JSON.parse(readFileSync('public/assets/building/building.json', 'utf8')) as { rooms: object })
  .rooms;

for (const [name, width, height] of [
  ['phone', 390, 664],
  ['laptop', 1280, 720],
] as const) {
  test(`the rooms come alive on a ${name} and still open`, async ({ page, pageErrors }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 30_000 });
    for (const key of roomKeys.filter((name) => name in sets))
      await expect(page.locator(`[data-room="${key}"]`)).toHaveClass(/is-live/);
    await page.locator('[data-room="open"] [data-enter]').click();
    await expect(page.locator('[data-sheet="open"]').getByRole('heading', { level: 2 })).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Rooms' })).toBeHidden();
    // the page scrolls again after the flight back, which takes seconds at the few frames of this renderer
    await expect(page.locator('html')).not.toHaveClass(/is-inside/, { timeout: 30_000 });
    expect(pageErrors).toEqual([]);
  });
}
