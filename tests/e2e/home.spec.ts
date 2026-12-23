/** The building: what a visitor sees first, and every way in and out of its rooms. */
import type { Locator, Page } from '@playwright/test';
import { questions } from '../../src/data/guide';
import { availability, person, profile } from '../../src/data/site';
import { expect, hallKeys, roomKeys, scrollThrough, stopKeys, test } from './fixtures';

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
/** One swipe over the text of the open room: 1 goes on to the next one. */
async function swipe(page: Page, by: 1 | -1) {
  const touch = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
    touch.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: 560 }] });
  await send('touchStart', 200 + by * 140);
  for (let x = 120; x >= -140; x -= 20) await send('touchMove', 200 + by * x);
  await send('touchEnd');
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
    for (const key of stopKeys) {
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

  test('opened by address, listen to the keyboard at once', async ({ page }) => {
    await page.goto('/#court');
    await expect(page.locator('[data-sheet="court"] h2')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expectInside(page, stopKeys[stopKeys.indexOf('court') - 1] ?? '');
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
    await page.goto(`/#${stopKeys[0]}`);
    await expectInside(page, stopKeys[0] ?? '');
    const previous = rooms(page).getByRole('button', { name: 'Previous room' });
    const next = rooms(page).getByRole('button', { name: 'Next room' });
    await expect(previous).toBeDisabled();
    await next.click();
    await expectInside(page, stopKeys[1] ?? '');
    await page.keyboard.press('ArrowRight');
    await expectInside(page, stopKeys[2] ?? '');
    await previous.click();
    await expectInside(page, stopKeys[1] ?? '');

    await page.goto('about:blank');
    await page.goto(`/#${stopKeys.at(-1)}`);
    await expectInside(page, stopKeys.at(-1) ?? '');
    await expect(next).toBeDisabled();
  });

  test('can be swiped', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch only');
    await page.goto('/#drl');
    await expectInside(page, 'drl');
    await swipe(page, 1);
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

test.describe('after the last project the way leads on through the rest of the CV', () => {
  /** From the last project to the street door. */
  const way = stopKeys.slice(-hallKeys.length - 2);

  test('the stops have the order and the text of the page', async ({ page }) => {
    await page.goto('/');
    const onPage = await page
      .locator('[data-room], [data-hall]')
      .evaluateAll((all) => all.map((one) => one.dataset['room'] ?? one.dataset['hall']));
    // on the page the street door stands beside the title of its hall, Contact
    expect(onPage).toEqual(stopKeys);
    const words = (locator: Locator) =>
      locator.evaluate((one) => one.textContent.replace(/\s+/g, ' ').trim());
    for (const key of hallKeys)
      expect(await words(page.locator(`[data-sheet="${key}"]`))).toBe(
        await words(page.locator(`[data-hall="${key}"]`)),
      );
  });

  for (const by of ['keys', 'arrows', 'swipes'] as const)
    test(`there and back with ${by}`, async ({ page, isMobile, pageErrors }) => {
      test.skip(by === 'swipes' && !isMobile, 'touch only');
      const go = (side: 1 | -1) =>
        by === 'keys'
          ? page.keyboard.press(side === 1 ? 'ArrowRight' : 'ArrowLeft')
          : by === 'swipes'
            ? swipe(page, side)
            : rooms(page)
                .getByRole('button', { name: side === 1 ? 'Next room' : 'Previous room' })
                .click();
      await page.goto('/');
      await bay(page, way[0] ?? '').click();
      await expectInside(page, way[0] ?? '');
      const lit = rooms(page).locator('[data-cell][aria-current]');
      for (const side of [1, -1] as const)
        for (const key of side === 1 ? way.slice(1) : way.toReversed().slice(1)) {
          await go(side);
          await expectInside(page, key);
          await expect(lit).toHaveCount(1);
          await expect(lit).toHaveAttribute('data-cell', key);
          if (hallKeys.includes(key)) {
            const cv = rooms(page).locator('[data-room-action]');
            await expect(cv).toHaveText('CV');
            await expect(cv).toHaveAttribute('href', '/cv.html');
          }
          // whoever moves with the keyboard is told where he is
          if (by === 'keys') await expect(page.locator(`[data-sheet="${key}"] h2`)).toBeFocused();
        }
      expect(pageErrors).toEqual([]);
    });

  test('Back and Escape lead to the hall on the page', async ({ page }) => {
    await page.goto('/');
    for (const [i, key] of hallKeys.entries()) {
      await bay(page, way[0] ?? '').click();
      await expectInside(page, way[0] ?? '');
      for (const next of hallKeys.slice(0, i + 1)) {
        await page.keyboard.press('ArrowRight');
        await expectInside(page, next);
      }
      if (i === 0) await page.goBack();
      else await page.keyboard.press('Escape');
      await expectOutside(page);
      const title = page.locator(`[data-hall="${key}"] h2`);
      await expect(title).toBeInViewport();
      // and not under the header line
      const covered = await title.evaluate((h2) => {
        const { x, y } = h2.getBoundingClientRect();
        return document.elementFromPoint(x + 8, y + 8) !== h2;
      });
      expect(covered, key).toBe(false);
      await expect(title).toBeFocused();
    }
    await page.goForward();
    await expectInside(page, hallKeys.at(-1) ?? '');
  });

  test('nothing in a hall is out of reach', async ({ page }) => {
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [1366, 650],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const key of hallKeys) {
        await page.goto('about:blank');
        await page.goto(`/#${key}`);
        await expectInside(page, key);
        const last = page.locator(`[data-sheet="${key}"] .rows > :last-child > :last-child`);
        await last.scrollIntoViewIfNeeded();
        const text = await last.boundingBox();
        const dock = await rooms(page).locator('.rooms__dock').boundingBox();
        if (!text || !dock) throw new Error(`${key}: no text or no dock`);
        const under = text.x < dock.x + dock.width && text.x + text.width > dock.x;
        expect(text.x + text.width, `${key} ${width}×${height}`).toBeLessThanOrEqual(width);
        if (under) expect(text.y + text.height, `${key} ${width}×${height}`).toBeLessThanOrEqual(dock.y);
      }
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

test('sound is off until somebody switches it on, on the page or in a room', async ({ page }) => {
  const samples: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/assets/sound/')) samples.push(request.url());
  });
  await page.goto('/');
  const onPage = page.getByRole('button', { name: 'Music and sound' }).filter({ visible: true }).first();
  const inRoom = rooms(page).getByRole('button', { name: 'Music and sound' });
  // it is on the first screen, as large as a finger
  await expect(onPage).toBeInViewport({ ratio: 1 });
  const box = await onPage.boundingBox();
  expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
  await expect(onPage).toHaveAttribute('aria-pressed', 'false');

  await bay(page, 'shot').click();
  await expectInside(page, 'shot');
  await expect(inRoom).toHaveAttribute('aria-pressed', 'false');
  expect(samples).toEqual([]);
  await inRoom.click();
  await expect(inRoom).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expectOutside(page);
  await expect(onPage).toHaveAttribute('aria-pressed', 'true');
  await onPage.click();
  await expect(onPage).toHaveAttribute('aria-pressed', 'false');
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

test.describe('three rooms are lit, the others wake up on the way', () => {
  const asleep = (page: Page, key: string) => page.locator(`[data-room="${key}"][data-asleep]`);

  test('only those three when the visitor arrives', async ({ page }) => {
    await page.goto('/');
    const lit = await page.$$eval('.floor .bay:not([data-asleep])', (bays) => bays.map((bay) => bay.id));
    expect(lit).toEqual(['astar', 'drl', 'catch']);
  });

  test('with the mouse, the keyboard, or by scrolling there on a phone', async ({ page, isMobile }) => {
    await page.goto('/');
    await expect(asleep(page, 'vla')).toBeAttached();
    if (isMobile) await page.evaluate(() => window.scrollTo({ top: 3000, behavior: 'instant' }));
    else await bay(page, 'vla').hover();
    await expect(asleep(page, 'vla')).not.toBeAttached();
    if (isMobile) return;
    await expect(asleep(page, 'egg')).toBeAttached();
    await bay(page, 'egg').focus();
    await expect(asleep(page, 'egg')).not.toBeAttached();
  });

  test('a room leads on to a related one, and that is lit on the way back', async ({ page }) => {
    await page.goto('/');
    await bay(page, 'drl').click();
    await expectInside(page, 'drl');
    await page.locator('[data-sheet="drl"] .sheet__next').click();
    await expectInside(page, 'avoid');
    await expect(asleep(page, 'avoid')).not.toBeAttached();
  });
});
