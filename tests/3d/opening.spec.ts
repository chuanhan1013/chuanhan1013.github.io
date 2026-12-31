/**
 * What somebody sees who opens the link on a phone: 10 Mbit/s, 80 ms away, a processor half as fast, and
 * the 3D view drawn in software. These are the terms for a release, so time counts from the request, and
 * only what moves inside the screen counts.
 */
import type { Page } from '@playwright/test';
import { devices } from '@playwright/test';
import { expect, test } from '../e2e/fixtures';

const { viewport, userAgent } = devices['Pixel 7'];
test.use({ viewport, userAgent, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });

/** For every frame: its time, and the rooms of which at least half is on the screen, moving or not. */
interface Moment {
  ms: number;
  moving: string[];
  still: string[];
  live: number;
}
/** Seconds. */
const FIRST = 2.5;
const MOST_BYTES = 1_200_000;

async function visit(
  page: Page,
): Promise<{ bytes: () => number; touch: (type: string, y: number) => Promise<void> }> {
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.documentElement) return;
      document.documentElement.dataset['force3d'] = '1';
      observer.disconnect();
    }).observe(document, { childList: true });
    const moments: Moment[] = [];
    Object.assign(window, { moments });
    const look = () => {
      const moment: Moment = {
        ms: performance.now(),
        moving: [],
        still: [],
        live: document.querySelectorAll('.bay.is-live').length,
      };
      for (const bay of document.querySelectorAll<HTMLElement>('.bay[data-room]')) {
        const window_ = bay.querySelector('.window')?.getBoundingClientRect();
        if (!window_) continue;
        const { top, bottom, height } = window_;
        if (Math.min(innerHeight, bottom) - Math.max(0, top) < height / 2) continue;
        const clip = bay.querySelector<HTMLVideoElement>('video.is-playing');
        const moves = bay.classList.contains('is-live') || (!!clip && !clip.paused && clip.currentTime > 0);
        (moves ? moment.moving : moment.still).push(bay.dataset['room'] ?? '');
      }
      moments.push(moment);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 80,
    downloadThroughput: 1.25e6,
    uploadThroughput: 5e5,
  });
  await session.send('Emulation.setCPUThrottlingRate', { rate: 2 });
  let bytes = 0;
  session.on('Network.dataReceived', ({ dataLength }) => (bytes += dataLength));
  await page.goto('/', { waitUntil: 'commit' });
  return {
    bytes: () => bytes,
    touch: async (type, y) => {
      await session.send('Input.dispatchTouchEvent', {
        type: type as 'touchStart',
        touchPoints: type === 'touchEnd' ? [] : [{ x: 190, y }],
      });
    },
  };
}
const moments = (page: Page) => page.evaluate(() => (window as unknown as { moments: Moment[] }).moments);

test('a robot moves within 2.5 seconds, before the 3D view is there', async ({ page, pageErrors }) => {
  test.setTimeout(60_000);
  const { bytes } = await visit(page);
  await page.waitForFunction(() =>
    (window as unknown as { moments?: Moment[] }).moments?.some(({ moving }) => moving.length > 0),
  );
  const needed = bytes();
  const first = (await moments(page)).find(({ moving }) => moving.length > 0);
  expect((first?.ms ?? Infinity) / 1000).toBeLessThan(FIRST);
  expect(needed).toBeLessThan(MOST_BYTES);
  // from then on, a room in sight never stops for the change to 3D
  await expect(page.locator('.bay.is-live').first()).toBeAttached({ timeout: 40_000 });
  const after = (await moments(page)).filter(({ ms }) => ms > (first?.ms ?? 0) + 500);
  expect(after.filter(({ still }) => still.length > 0)).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('whoever scrolls down at once passes moving rooms', async ({ page, pageErrors }) => {
  test.setTimeout(60_000);
  const { touch } = await visit(page);
  await page.waitForTimeout(1500);
  for (let swipe = 0; swipe < 6; swipe++) {
    await touch('touchStart', 600);
    for (let i = 1; i <= 12; i++) {
      await touch('touchMove', 600 - i * 30);
      await page.waitForTimeout(16);
    }
    await touch('touchEnd', 0);
    await page.waitForTimeout(400);
  }
  const all = await moments(page);
  const since = new Map<string, number>();
  const waited = new Map<string, number>();
  for (const { ms, moving, still } of all) {
    for (const room of [...moving, ...still]) if (!since.has(room)) since.set(room, ms);
    for (const room of moving) if (!waited.has(room)) waited.set(room, ms - (since.get(room) ?? 0));
  }
  expect(since.size).toBeGreaterThan(9); // it did scroll
  const late = [...since.keys()].filter((room) => (waited.get(room) ?? Infinity) > 500);
  // the first two are on the screen before anything can be loaded
  expect(late.filter((room) => !['astar', 'drl'].includes(room))).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('nobody prepares the 3D view while a finger moves the page and clips play', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    const moving = setInterval(() => {
      const touches = [new Touch({ identifier: 1, target: document.documentElement })];
      document.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, touches }));
    }, 50);
    Object.assign(window, {
      letGo: () => {
        clearInterval(moving);
        document.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [] }));
      },
    });
  });
  const code: string[] = [];
  page.on('request', (request) => {
    if (/building\.json|three/.test(request.url())) code.push(request.url());
  });
  await visit(page);
  await expect(page.locator('video.is-playing').first()).toBeAttached();
  await page.waitForTimeout(3000);
  expect(code).toEqual([]);
  await page.evaluate(() => (window as unknown as { letGo: () => void }).letGo());
  await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 40_000 });
});

test('a room that is opened early moves, too, and touches do not keep the 3D view away', async ({ page }) => {
  test.setTimeout(90_000);
  const { touch } = await visit(page);
  await expect(page.locator('[data-room="drl"] video.is-playing')).toBeAttached();
  await page.locator('[data-room="drl"] [data-enter]').click();
  const sheet = page.locator('[data-sheet="drl"]');
  await expect(sheet.locator('video.is-playing')).toBeAttached();
  await expect
    .poll(
      async () => {
        await touch('touchStart', 620);
        for (let i = 1; i <= 5; i++) await touch('touchMove', 620 - i * 8);
        await touch('touchEnd', 0);
        return sheet.getAttribute('class');
      },
      { timeout: 30_000, intervals: [700] },
    )
    .toContain('is-live');
  await expect(sheet.locator('video')).toHaveCount(0);

  // the room itself lives, and so does the next one, whose 3D view came while the visitor was in here
  const time = (key: string) =>
    page.evaluate((wanted) => {
      interface View {
        slots: { room: { key: string }; live: boolean; time: number }[];
      }
      const { building } = window as unknown as { building?: View };
      const slot = building?.slots.find(({ room }) => room.key === wanted);
      return slot?.live ? slot.time : 0;
    }, key);
  for (const key of ['drl', 'han']) {
    if (key === 'han') {
      await expect(page.locator('[data-sheet="han"]')).toHaveClass(/is-live/, { timeout: 30_000 });
      await page.keyboard.press('ArrowRight');
      await expect(page).toHaveURL(/#han$/);
      await page.waitForTimeout(1000);
    }
    const before = await time(key);
    await expect.poll(() => time(key), { timeout: 10_000 }).toBeGreaterThan(before + 1);
  }
});

test('a phone that plays nothing by itself keeps the pictures, and gets the 3D view', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(60_000);
  // like an iPhone in Low Power Mode
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('', 'NotAllowedError'));
  });
  await visit(page);
  await expect(page.locator('.bay .still').first()).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 40_000 });
  await expect(page.locator('.bay video')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test('every 3D room carries on where its clip is, also when the clip has begun again', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const takeovers: [clip: number, room: number][] = [];
    Object.assign(window, { takeovers });
    // the page pauses a clip in the moment in which its room takes over
    const { pause } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.pause = function () {
      const key = this.closest<HTMLElement>('.bay')?.dataset['room'];
      const { currentTime, paused } = this;
      if (key && !paused)
        // when this frame is drawn
        queueMicrotask(() => {
          interface View {
            slots: { room: { key: string }; live: boolean; time: number }[];
          }
          const { building } = window as unknown as { building?: View };
          const slot = building?.slots.find(({ room }) => room.key === key);
          if (slot?.live) takeovers.push([currentTime, slot.time]);
        });
      pause.call(this);
    };
  });
  await visit(page);
  const takeovers = () =>
    page.evaluate(() => (window as unknown as { takeovers: [number, number][] }).takeovers);
  await expect.poll(async () => (await takeovers()).length, { timeout: 60_000 }).toBeGreaterThan(4);
  for (const [clip, room] of await takeovers()) {
    expect(clip).toBeGreaterThan(0);
    expect(Math.abs(room - clip)).toBeLessThan(0.1);
  }
  // and moves at its own speed, however slowly this machine draws. A frame makes up for 0.3 s at most:
  // a device that needs longer gets the pictures back.
  const speed = await page.evaluate(async () => {
    const { building } = window as unknown as { building: { slots: { time: number }[] } };
    const time = () => building.slots[0]?.time ?? 0;
    const frame = () => new Promise<number>((done) => requestAnimationFrame(done));
    let last = await frame();
    const [start, before] = [last, time()];
    let due = 0;
    while (last - start < 6000) {
      const now = await frame();
      due += Math.min((now - last) / 1000, 0.3);
      last = now;
    }
    return (time() - before) / due;
  });
  expect(speed).toBeGreaterThan(0.7);
  expect(speed).toBeLessThan(1.3);
});

test('a room takes over after one round of its clip at most, however seldom a frame is drawn', async ({
  page,
}) => {
  test.setTimeout(90_000);
  // from the moment in which the first rooms are there, only this test draws frames
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      new MutationObserver((_, observer) => {
        if (!document.documentElement.classList.contains('is-live')) return;
        observer.disconnect();
        interface View {
          stop: () => void;
          draw: (dt: number) => void;
          drawUnseen: () => void;
        }
        const { building } = window as unknown as { building: View };
        building.stop();
        Object.assign(window, { drawFrame: building.draw.bind(building) });
        building.draw = () => building.drawUnseen();
      }).observe(document.documentElement, { attributeFilter: ['class'] });
    });
  });
  await visit(page);
  await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 40_000 });
  const live = await page.evaluate(async () => {
    interface View {
      slots: { element: HTMLElement; live: boolean; time: number }[];
      openAll: () => Promise<void>;
    }
    const { building, drawFrame } = window as unknown as {
      building: View;
      drawFrame: (dt: number) => void;
    };
    await building.openAll();
    const clipOf = (element: HTMLElement) => element.querySelector<HTMLVideoElement>('video.is-playing');
    const slot = building.slots.find((one) => !one.live && clipOf(one.element)?.paused === false);
    const clip = slot && clipOf(slot.element);
    if (!clip) return 'no room is waiting';
    // the room is where its clip nearly ends, and no frame comes just then
    slot.time = clip.duration - 0.3;
    const start = performance.now();
    while (!slot.live && performance.now() - start < clip.duration * 2500) {
      if (clip.ended || clip.currentTime < slot.time - 0.4) drawFrame(0);
      await new Promise((done) => setTimeout(done, 50));
    }
    return slot.live;
  });
  expect(live).toBe(true);
});

test.describe('on a computer', () => {
  test.use({
    viewport: { width: 1440, height: 810 },
    userAgent: devices['Desktop Chrome'].userAgent,
    isMobile: false,
    hasTouch: false,
  });
  /** What the browser says about the network. */
  const network = (page: Page, says: { effectiveType?: string; saveData?: boolean }) =>
    page.addInitScript((values) => {
      for (const [name, value] of Object.entries(values))
        Object.defineProperty((navigator as unknown as { connection: object }).connection, name, {
          get: () => value,
        });
    }, says);

  test('the robots move, also when the browser takes the network for a slow one', async ({ page }) => {
    // Chrome guesses that from all pages somebody has open, and is often wrong
    await network(page, { effectiveType: '3g' });
    await page.goto('/');
    await expect(page.locator('.bay video.is-playing').first()).toBeAttached();
    await expect(page.locator('html')).toHaveClass(/is-live/, { timeout: 30_000 });
  });

  test('whoever saves data gets the pictures', async ({ page }) => {
    await network(page, { saveData: true });
    await page.goto('/?timing');
    await expect(page.locator('body > pre')).toContainText('no 3D view: the visitor saves data');
    await expect(page.locator('.bay video')).toHaveCount(0);
  });

  test('an opened room moves before its 3D view is there', async ({ page }) => {
    // the 3D view never comes
    await page.route('**/building.json*', () => undefined);
    await page.goto('/');
    await expect(page.locator('[data-room="drl"] video.is-playing')).toBeAttached();
    await page.locator('[data-room="drl"] [data-enter]').click();
    const clip = page.locator('[data-stage-wide] video');
    const moves = async (file: RegExp) => {
      await expect(clip).toHaveCount(1);
      await expect(clip).toHaveAttribute('src', file);
      await expect(clip).toHaveClass(/is-playing/);
      await expect(clip).toBeInViewport({ ratio: 0.9 });
      const time = () => clip.evaluate((video: HTMLVideoElement) => video.currentTime);
      const before = await time();
      await expect.poll(time).not.toBe(before);
    };
    await moves(/drl/);
    await page.keyboard.press('ArrowRight');
    await moves(/han/);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Rooms' })).toBeHidden();
    await expect(clip).toHaveCount(0);
    await expect
      .poll(() =>
        page
          .locator('[data-room="han"] video')
          .evaluate((video: HTMLVideoElement) => !video.paused && video.currentTime > 0),
      )
      .toBe(true);
  });
});
