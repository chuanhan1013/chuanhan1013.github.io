/** The same building with WebGL (drawn in software here, so slowly): the 3D view must not break the page. */
import { readFileSync, statSync } from 'node:fs';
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

/** Waits until all rooms are open; without drawing meanwhile, which takes most of the time here. */
const allRooms = (page: Page) =>
  page.evaluate(async () => {
    interface View {
      stop: () => void;
      start: () => void;
      openAll: () => Promise<void>;
    }
    const { building } = window as unknown as { building: View };
    building.stop();
    await building.openAll();
    building.start();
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
    await allRooms(page);
    // a room may wait for one round of its clip, 6.5 s at most
    for (const key of roomKeys.filter((name) => name in sets))
      await expect(page.locator(`[data-room="${key}"]`)).toHaveClass(/is-live/, { timeout: 15_000 });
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

  test('the 3D view also comes for somebody who keeps moving the page', async ({ page }) => {
    test.setTimeout(60_000);
    await force3d(page);
    await page.addInitScript(() => {
      setInterval(() => {
        const touches = [new Touch({ identifier: 1, target: document.documentElement })];
        document.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, touches }));
      }, 50);
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 40_000 });
  });

  test('the rooms in sight do not wait for the others, and a late room comes to life around its visitor', async ({
    page,
    pageErrors,
  }) => {
    test.setTimeout(90_000);
    await force3d(page);
    let send: () => void = () => undefined;
    const late = new Promise<void>((done) => (send = done));
    await page.route(/shapes-open\.bin/, async (route) => {
      await late;
      await route.continue();
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 30_000 });
    await expect(page.locator('[data-room="astar"]')).toHaveClass(/is-live/);
    const [room, sheet] = [page.locator('[data-room="open"]'), page.locator('[data-sheet="open"]')];
    await room.locator('[data-enter]').click();
    await expect(sheet.locator('.still')).toBeVisible();
    await expect(room).not.toHaveClass(/is-live/);
    send();
    await expect(room).toHaveClass(/is-live/, { timeout: 40_000 });
    await expect(sheet.locator('.still')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Shake hands' })).toBeAttached();
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).not.toHaveClass(/is-inside/, { timeout: 30_000 });
    expect(pageErrors).toEqual([]);
  });

  test('a room whose file is missing keeps its picture, the others come to life', async ({
    page,
    pageErrors,
  }) => {
    test.setTimeout(90_000);
    await force3d(page);
    // one of the first two rooms, and a later one
    await page.route(/shapes-(drl|han)\.bin/, (route) => route.abort());
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 30_000 });
    await allRooms(page);
    const live = page.locator('.bay.is-live');
    await expect(live).toHaveCount(roomKeys.filter((name) => name in sets).length - 2);
    for (const key of ['drl', 'han'])
      await expect(page.locator(`[data-room="${key}"]`)).not.toHaveClass(/is-live/);
    expect(pageErrors).toEqual([]);
  });

  test('whoever comes back to the building while rooms open finds it whole', async ({ page }) => {
    test.setTimeout(60_000);
    await force3d(page);
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 30_000 });
    // as while the building is out of sight: after every portion of work the canvas shows a whole picture
    const pictures = await page.evaluate(async () => {
      interface View {
        stop: () => void;
        openAll: () => Promise<void>;
        canvas: HTMLCanvasElement;
        hide: (draw: () => void) => Promise<void>;
      }
      const { building } = window as unknown as { building: View };
      building.stop();
      const small = document.createElement('canvas');
      small.width = small.height = 1;
      const context = small.getContext('2d');
      const seen: number[] = [];
      const hide = building.hide.bind(building);
      building.hide = (draw) => {
        const done = hide(draw);
        const { canvas } = building;
        context?.clearRect(0, 0, 1, 1);
        context?.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, 1, 1);
        seen.push(context?.getImageData(0, 0, 1, 1).data[3] ?? 0);
        return done;
      };
      await building.openAll();
      return seen;
    });
    expect(pictures.length).toBeGreaterThan(10);
    // an almost empty canvas would be almost transparent
    expect(Math.min(...pictures)).toBeGreaterThan(100);
  });

  test.describe('with a sharp screen', () => {
    test.use({ deviceScaleFactor: 2 });

    test('30 frames a second cost pixels only when the browser could do more', async ({ page }) => {
      test.setTimeout(60_000);
      await force3d(page);
      // as in the Low Power Mode of iPhones
      await page.addInitScript(() => {
        const frame = window.requestAnimationFrame.bind(window);
        let [seen, time] = [0, 0];
        window.requestAnimationFrame = (draw) =>
          frame((now) => {
            if (now !== seen) time += 1000 / 30;
            seen = now;
            draw(time);
          });
      });
      await page.goto('/');
      await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 40_000 });
      const sharpness = (pace?: number) =>
        page.evaluate((pace) => {
          interface View {
            stop: () => void;
            draw: () => void;
            tick: (now: number) => void;
            busy: number;
            pace: number;
            renderer: { getPixelRatio: () => number };
          }
          const { building } = window as unknown as { building: View };
          building.stop();
          building.draw = () => undefined;
          if (pace) building.pace = pace;
          for (let i = 1; i < 200; i++) {
            building.busy = 0;
            building.tick(1e6 + (i * 1000) / 30);
          }
          return building.renderer.getPixelRatio();
        }, pace);
      expect(await sharpness()).toBe(2);
      expect(await sharpness(1 / 60)).toBe(1);
    });
  });

  test('the name is there at every moment of the change to 3D', async ({ page }) => {
    test.setTimeout(60_000);
    // with the fades, which the other tests here do without
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await force3d(page);
    await page.addInitScript(() => {
      const moments: { letters: number; canvas: number }[] = [];
      Object.assign(window, { moments });
      const look = () => {
        const [sign, canvas] = ['.sign', '.building__canvas'].map((name) => document.querySelector(name));
        if (sign && canvas) {
          const alpha = /^rgba\(.*, ([\d.]+)\)$/.exec(getComputedStyle(sign).color)?.[1];
          moments.push({
            letters: Number(alpha ?? 1),
            canvas: Number(getComputedStyle(canvas).opacity),
          });
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 40_000 });
    await expect(page.locator('.sign')).toHaveCSS('color', 'rgba(0, 0, 0, 0)');
    const moments = await page.evaluate(
      () => (window as unknown as { moments: { letters: number; canvas: number }[] }).moments,
    );
    expect(moments.filter(({ letters, canvas }) => letters < 1 && canvas < 1)).toEqual([]);
    expect(moments.some(({ letters }) => letters < 1)).toBe(true);
  });

  test('the figure says hello when it has come, and covers no name of a room', async ({ page }) => {
    test.setTimeout(60_000);
    await force3d(page);
    await page.goto('/');
    const greeting = page.locator('[data-greeting]');
    await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 40_000 });
    await expect(greeting).toBeVisible({ timeout: 40_000 });
    await expect(page.locator('[data-guide]')).toHaveClass(/is-live/);
    const covered = await page.evaluate(() => {
      const { top, bottom } =
        document.querySelector('[data-greeting]')?.getBoundingClientRect() ?? new DOMRect();
      return [...document.querySelectorAll('.bay .label__name')]
        .filter((name) => {
          const place = name.getBoundingClientRect();
          return place.bottom > top && place.top < bottom;
        })
        .map((name) => name.textContent?.trim());
    });
    expect(covered).toEqual([]);
  });

  test('a file that does not arrive holds up its own room only', async ({ page }) => {
    test.setTimeout(60_000);
    await force3d(page);
    await page.route(/shapes-(drl|figure)\.bin/, () => undefined);
    await page.goto('/');
    await expect.poll(() => page.locator('.bay.is-live').count(), { timeout: 40_000 }).toBeGreaterThan(3);
    await expect(page.locator('[data-room="drl"]')).not.toHaveClass(/is-live/);
  });

  test('?timing shows how long this device takes', async ({ page }) => {
    test.setTimeout(60_000);
    await force3d(page);
    await page.goto('/?timing');
    await expect(page.locator('body > pre')).toContainText('ROOM astar', { timeout: 30_000 });
  });

  test('the 3D view starts with little: at most 2 MB before the first rooms come to life', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await force3d(page);
    const files: string[] = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      if (/^\/assets\/building\/[^/]+$/.test(pathname)) files.push(pathname);
    });
    await page.goto('/');
    // what has been asked for when the class appears, not some time later
    await page.exposeFunction('note', () => files.push('LIVE'));
    await page.evaluate(() => {
      const root = document.documentElement;
      const { note } = window as unknown as { note: () => void };
      const look = () => root.classList.contains('is-live') && (watch.disconnect(), note());
      const watch = new MutationObserver(look);
      watch.observe(root, { attributes: true });
      look();
    });
    await expect.poll(() => files.includes('LIVE'), { timeout: 40_000 }).toBe(true);
    const first = files.slice(0, files.indexOf('LIVE'));
    // the rooms that follow are asked for in the same moment
    const rooms = first.filter((name) => name.includes('shapes-')).slice(0, 5);
    expect(rooms.map((name) => name.split('/').pop()).sort()).toEqual(
      ['astar', 'drl', 'fr3', 'sign', 'ur5e'].map((name) => `shapes-${name}.bin`),
    );
    const size = [...first.filter((name) => !name.includes('shapes-')), ...rooms]
      .filter((name) => !name.includes('figure'))
      .reduce((sum, name) => sum + statSync(`public${name}`).size, 0);
    expect(size).toBeLessThan(2_000_000);
  });

  test('nothing is left to prepare once the rooms are open, so scrolling does not get stuck', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await force3d(page);
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 30_000 });
    await allRooms(page);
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
    await allRooms(page);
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
    await allRooms(page);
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
