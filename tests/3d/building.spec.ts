/** The same building with WebGL (drawn in software here, so slowly): the 3D view must not break the page. */
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, roomKeys, stopKeys, test } from '../e2e/fixtures';

/** Rooms with a 3D set; the others keep their picture. */
const sets = (JSON.parse(readFileSync('public/assets/building/building.json', 'utf8')) as { rooms: object })
  .rooms;

/** Keeps the 3D view on, although this renderer is as slow as the machines that get the pictures. */
const force3d = (page: Page) =>
  page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.documentElement) return;
      document.documentElement.dataset['force3d'] = '1';
      observer.disconnect();
    }).observe(document, { childList: true });
  });

for (const [name, width, height] of [
  ['phone', 390, 664],
  ['laptop', 1280, 720],
] as const) {
  test(`the rooms come alive on a ${name} and still open`, async ({ page, pageErrors }) => {
    // fifteen rooms on a machine with two cores and no graphics card
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    await force3d(page);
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

test.describe('on a phone', () => {
  // without the flights, which take seconds with this renderer
  test.use({
    viewport: { width: 390, height: 664 },
    isMobile: true,
    hasTouch: true,
    contextOptions: { reducedMotion: 'reduce' },
  });

  test('the 3D view waits while a finger moves the page', async ({ page }) => {
    test.setTimeout(60_000);
    await force3d(page);
    await page.goto('/');
    const finger = (type: 'touchstart' | 'touchend') =>
      page.evaluate((type) => {
        const touch = new Touch({ identifier: 1, target: document.body });
        document.body.dispatchEvent(
          new TouchEvent(type, { bubbles: true, touches: type === 'touchstart' ? [touch] : [] }),
        );
      }, type);
    await page.locator('.building__canvas').waitFor({ state: 'attached', timeout: 30_000 });
    await finger('touchstart');
    await page.waitForTimeout(5000);
    await expect(page.locator('html')).not.toHaveClass(/is-live/);
    await finger('touchend');
    await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 30_000 });
  });

  test('nothing is left to prepare when the 3D view appears, so scrolling does not get stuck', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await force3d(page);
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 30_000 });
    const [before, after] = await page.evaluate(() => {
      interface View {
        stop: () => void;
        draw: (dt: number) => void;
        renderer: { info: { programs: unknown[]; memory: { geometries: number; textures: number } } };
      }
      const { building } = window as unknown as { building: View };
      building.stop();
      const count = () => {
        const { programs, memory } = building.renderer.info;
        return { programs: programs.length, geometries: memory.geometries, textures: memory.textures };
      };
      const start = count();
      for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight) {
        window.scrollTo({ top: y, behavior: 'instant' });
        building.draw(0);
      }
      return [start, count()];
    });
    expect(before.programs).toBeGreaterThan(0);
    expect(after).toEqual(before);
  });

  test('whoever walks on inside comes out where he is, in a room or in a hall', async ({
    page,
    pageErrors,
  }) => {
    test.setTimeout(90_000);
    // the 3D view zooms the page around the open room, so the way back has to be measured without it
    await force3d(page);
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 30_000 });
    const start = stopKeys.indexOf('court');
    for (const [from, to] of [
      [0, stopKeys.indexOf('catch')],
      [start, start + 2],
    ] as const) {
      await page.locator(`[data-room="${stopKeys[from]}"] [data-enter]`).click();
      for (const key of stopKeys.slice(from + 1, to + 1)) {
        await page.keyboard.press('ArrowRight');
        await expect(page).toHaveURL(new RegExp(`#${key}$`));
      }
      await page.keyboard.press('Escape');
      await expect(page.locator('html')).not.toHaveClass(/is-inside/, { timeout: 30_000 });
      const key = stopKeys[to];
      await expect(
        page.locator(`[data-room="${key}"] [data-window], [data-hall="${key}"] h2`),
      ).toBeInViewport({
        ratio: 1,
      });
    }
    expect(pageErrors).toEqual([]);
  });
});

test.describe('the figure', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' }, viewport: { width: 1280, height: 720 } });

  test('plays basketball only while somebody is in the room', async ({ page, pageErrors }) => {
    test.setTimeout(60_000);
    await force3d(page);
    /** The rooms in which the figure can be seen. */
    const seen = () =>
      page.evaluate(() => {
        interface Place {
          room: { key: string; scene: { children: { bones?: object[]; visible: boolean }[] } };
        }
        const { slots } = (window as unknown as { building: { slots: Place[] } }).building;
        return slots
          .filter(({ room }) => ['court', 'shot'].includes(room.key))
          .filter(({ room }) => room.scene.children.some((thing) => thing.bones && thing.visible))
          .map(({ room }) => room.key);
      });
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 30_000 });
    expect(await seen()).toEqual([]);
    await page.locator('[data-room="shot"] [data-enter]').click();
    await expect.poll(seen, { timeout: 15_000 }).toEqual(['shot']);
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/#court$/);
    await expect.poll(seen, { timeout: 15_000 }).toEqual(['court']);
    await page.keyboard.press('Escape');
    await expect.poll(seen, { timeout: 15_000 }).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

test('a machine that is too slow gets the pictures back, also in an open room', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 664 });
  await page.addInitScript(() => {
    window.requestAnimationFrame = (draw) => window.setTimeout(() => draw(performance.now()), 200);
    window.cancelAnimationFrame = (id) => window.clearTimeout(id);
  });
  await page.goto('/#drl');
  await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 30_000 });
  await expect(page.locator('html')).not.toHaveClass(/is-live/, { timeout: 30_000 });
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(page.locator('.sheet.is-live, .bay.is-live')).toHaveCount(0);
  await expect(page.locator('[data-sheet="drl"]').getByRole('heading', { level: 2 })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Rooms' })).toBeHidden();
  await expect(page.locator('html')).not.toHaveClass(/is-inside/);
  // and the next page does not try again
  await page.reload();
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});
