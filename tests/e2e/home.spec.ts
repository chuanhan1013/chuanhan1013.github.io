/** The building: what a visitor sees first, and every way in and out of its rooms. */
import type { Page } from '@playwright/test';
import { questions } from '../../src/data/guide';
import { availability, person, profile } from '../../src/data/site';
import { expect, roomKeys, scrollThrough, test } from './fixtures';

/** The window of a room on the page, and the open room. */
const bay = (page: Page, key: string) => page.locator(`[data-room="${key}"] [data-enter]`);
const rooms = (page: Page) => page.getByRole('dialog', { name: 'Rooms' });

async function expectInside(page: Page, key: string) {
  const sheet = page.locator(`[data-sheet="${key}"]`);
  await expect(rooms(page), key).toBeVisible();
  await expect(sheet, key).not.toHaveAttribute('inert');
  await expect(sheet.getByRole('heading', { level: 2 }), key).toBeInViewport();
  await expect(page, key).toHaveURL(new RegExp(`#${key}$`));
}
async function expectOutside(page: Page) {
  await expect(rooms(page)).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
}

test('the whole page loads without errors', async ({ page, pageErrors }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Chuan-Han Li — Robotics & Embodied AI');
  await scrollThrough(page);
  const broken = await page.$$eval('main img', (images) =>
    images
      .filter((img) => img.checkVisibility() && !(img as HTMLImageElement).naturalWidth)
      .map((img) => img.outerHTML),
  );
  expect(broken).toEqual([]);
  expect(pageErrors).toEqual([]);
});

for (const [width, height] of [
  [390, 664],
  [360, 640],
] as const) {
  test(`who, when, CV and email are on the first phone screen, ${width}×${height}`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'phones only');
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const whole = { ratio: 1 };
    await expect(page.getByRole('heading', { level: 1, name: person.name })).toBeInViewport(whole);
    for (const line of profile.role) await expect(page.locator('.roof__role')).toContainText(line);
    await expect(page.locator('.roof__role')).toBeInViewport(whole);
    await expect(page.getByText(availability.short)).toBeInViewport(whole);
    await expect(page.getByRole('link', { name: 'CV', exact: true }).first()).toBeInViewport(whole);
    await expect(page.locator(`a[href="mailto:${person.email}"]`).first()).toBeInViewport(whole);
    // and the first piece of work, with its name
    await expect(bay(page, roomKeys[0] ?? '').locator('strong')).toBeInViewport(whole);
  });
}

test.describe('rooms', () => {
  test('each opens with a tap and closes with Back', async ({ page, pageErrors }) => {
    await page.goto('/');
    for (const key of roomKeys) {
      await bay(page, key).click();
      await expectInside(page, key);
      await page.goBack();
      await expectOutside(page);
      await expect(bay(page, key)).toBeInViewport();
    }
    expect(pageErrors).toEqual([]);
  });

  test('each has its own address', async ({ page }) => {
    for (const key of roomKeys) {
      await page.goto('about:blank');
      await page.goto(`/#${key}`);
      await expectInside(page, key);
    }
    await rooms(page)
      .getByRole('button', { name: 'Building', exact: true })
      .or(rooms(page).getByRole('button', { name: 'Back to the building' }))
      .filter({ visible: true })
      .first()
      .click();
    await expectOutside(page);
  });

  test('open and close with the keyboard, and focus comes back', async ({ page }) => {
    await page.goto('/');
    for (const key of ['astar', 'catch', 'open']) {
      await bay(page, key).focus();
      await page.keyboard.press('Enter');
      await expectInside(page, key);
      await page.keyboard.press('Escape');
      await expectOutside(page);
      await expect(bay(page, key)).toBeFocused();
    }
  });

  test('lead from one to the next, up to both ends', async ({ page }) => {
    await page.goto(`/#${roomKeys[0]}`);
    await expectInside(page, roomKeys[0] ?? '');
    const previous = rooms(page).getByRole('button', { name: 'Previous room' });
    const next = rooms(page).getByRole('button', { name: 'Next room' });
    await expect(previous).toBeDisabled();
    await next.click();
    await expectInside(page, roomKeys[1] ?? '');
    await page.keyboard.press('ArrowRight');
    await expectInside(page, roomKeys[2] ?? '');
    await previous.click();
    await expectInside(page, roomKeys[1] ?? '');

    await page.goto('about:blank');
    await page.goto(`/#${roomKeys.at(-1)}`);
    await expectInside(page, roomKeys.at(-1) ?? '');
    await expect(next).toBeDisabled();
  });

  test('can be swiped', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch only');
    await page.goto('/#drl');
    await expectInside(page, 'drl');
    const touch = await page.context().newCDPSession(page);
    const y = 560;
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] });
    await send('touchStart', 340);
    for (let x = 320; x >= 60; x -= 20) await send('touchMove', x);
    await send('touchEnd');
    await expectInside(page, 'han');
  });

  test('invite to touch only what can move', async ({ page }) => {
    // these tests run without WebGL: the rooms are pictures
    for (const key of ['drl', 'catch']) {
      await page.goto('about:blank');
      await page.goto(`/#${key}`);
      await expectInside(page, key);
      await expect(rooms(page).locator('[data-hint]').filter({ visible: true }), key).toHaveCount(0);
    }
  });

  test('offer the write-up, or the CV and an email address', async ({ page }) => {
    await page.goto('/#catch');
    await rooms(page).getByRole('link', { name: 'Full write-up' }).click();
    await expect(page).toHaveURL(/\/projects\/catchpoint\.html$/);
    for (const key of ['astar', 'open']) {
      await page.goto(`/#${key}`);
      const sheet = page.locator(`[data-sheet="${key}"]`);
      await expect(sheet.locator(`a[href="mailto:${person.email}"]`)).toBeVisible();
      await expect(sheet.getByRole('link', { name: 'CV', exact: true })).toBeVisible();
    }
  });
});

test('the Directory lists every room and opens it', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'on a laptop the whole building is in view');
  await page.goto('/');
  await page.getByRole('link', { name: 'Directory' }).click();
  const directory = page.getByRole('dialog', { name: 'Directory' });
  // the street door stands in it as "Contact"
  const listed = await directory
    .locator('[data-enter]')
    .evaluateAll((as) => as.map((a) => a.dataset['enter']));
  expect(listed).toEqual(roomKeys.slice(0, -1));
  await directory.getByRole('link', { name: 'CatchPoint' }).click();
  await expectInside(page, 'catch');
  await page.goBack();
  await expectOutside(page);

  await page.getByRole('link', { name: 'Directory' }).click();
  await directory.getByRole('link', { name: 'Skills' }).click();
  await expect(directory).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Skills', exact: true })).toBeInViewport();
});

test('the guide answers its questions and shows the way', async ({ page }) => {
  await page.goto('/');
  for (const { q, a, links } of questions) {
    for (const [i, { room, text }] of links.entries()) {
      await page.getByRole('button', { name: 'Ask me', exact: true }).click();
      // an answer stays unfolded until the visitor asks something else
      if (i === 0) await page.getByText(q, { exact: true }).click();
      await expect(page.getByText(a, { exact: true })).toBeVisible();
      await page.locator('#guide').getByRole('link', { name: text }).click();
      await expectInside(page, room);
      await page.goBack();
      await expectOutside(page);
    }
  }
});

test('night stays on: after a reload and on other pages', async ({ page }) => {
  const sky = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sky-top'));
  const night = page.getByRole('button', { name: 'Night' }).filter({ visible: true }).first();
  await page.goto('/');
  const day = await sky();
  await expect(night).toHaveAttribute('aria-pressed', 'false');
  await night.click();
  await expect(night).toHaveAttribute('aria-pressed', 'true');
  const dark = await sky();
  expect(dark).not.toBe(day);
  for (const path of ['/', '/projects/catchpoint.html']) {
    await page.goto(path);
    await expect(night).toHaveAttribute('aria-pressed', 'true');
    expect(await sky()).toBe(dark);
  }
  await night.click();
  await page.goto('/');
  expect(await sky()).toBe(day);
});

test('sound is off until somebody switches it on', async ({ page }) => {
  const samples: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/assets/sound/')) samples.push(request.url());
  });
  await page.goto('/#shot');
  await expectInside(page, 'shot');
  const sound = rooms(page).getByRole('button', { name: 'Sound' });
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  expect(samples).toEqual([]);
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('every room is a link that works, and the guide still answers', async ({ page, request }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(person.name);
    for (const key of roomKeys) {
      const href = (await bay(page, key).getAttribute('href')) ?? '';
      if (href.startsWith('#')) await expect(page.locator(href), key).toBeVisible();
      else if (!href.startsWith('mailto:')) expect((await request.get(href)).status(), href).toBe(200);
    }
    await page.getByRole('button', { name: 'Ask me', exact: true }).click();
    await page.getByText(questions[0]?.q ?? '').click();
    await expect(page.getByText(questions[0]?.a ?? '', { exact: true })).toBeVisible();
  });
});

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('rooms open and step at once, and footage waits for a click', async ({ page }) => {
    await page.goto('/');
    await bay(page, 'catch').click();
    await expectInside(page, 'catch');
    const clip = page.locator('[data-sheet="catch"] video');
    await expect(clip).toHaveJSProperty('controls', true);
    await page.waitForTimeout(500);
    expect(await clip.evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
    await rooms(page).getByRole('button', { name: 'Next room' }).click();
    await expectInside(page, 'safe');
    await page.keyboard.press('Escape');
    await expectOutside(page);
  });
});
