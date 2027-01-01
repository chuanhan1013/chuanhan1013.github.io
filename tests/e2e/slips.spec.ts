/** What people do who are not at home on a computer: Back at any time, two clicks for one, a turned phone. */
import type { Page } from '@playwright/test';
import { person } from '../../src/data/site';
import { expect, test } from './fixtures';

const rooms = (page: Page) => page.getByRole('dialog', { name: 'Rooms' });
const questions = (page: Page) => page.locator('#guide');
const ask = (page: Page) => page.getByRole('button', { name: 'Ask me', exact: true });
const enter = (page: Page, key: string) => page.locator(`[data-room="${key}"] [data-enter]`).click();

test.beforeEach(async ({ page }) => {
  // somewhere to fall back to: Back must not lead there too early
  await page.goto('/cv.html');
  await page.goto('/');
});

test('Back closes the questions, and nothing is left of them in the history', async ({ page }) => {
  await ask(page).click();
  await expect(questions(page)).toBeVisible();
  await page.goBack();
  await expect(questions(page)).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  for (const close of [
    () => page.keyboard.press('Escape'),
    () => page.getByRole('button', { name: 'Close the questions' }).click(),
    () => ask(page).click(),
  ]) {
    await ask(page).click();
    await expect(questions(page)).toBeVisible();
    await page.waitForTimeout(600); // or it would be a double click
    await close();
    await expect(questions(page)).toBeHidden();
    await expect.poll(() => page.evaluate(() => history.state as unknown)).toBeNull();
  }
  // a room opened from there takes its place
  await page.waitForTimeout(600);
  await ask(page).click();
  await page.getByText('When can you start?').click();
  await questions(page).getByRole('link').filter({ visible: true }).first().click();
  await expect(rooms(page)).toBeVisible();
  await page.goBack();
  await expect(rooms(page)).toBeHidden();
  await expect(questions(page)).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/cv\.html$/);
});

test('a press beside the questions only closes them', async ({ page }) => {
  await ask(page).click();
  const box = await questions(page).boundingBox();
  const view = page.viewportSize();
  if (!box || !view) throw new Error('no questions');
  const beside = await page.evaluate(
    ([left, top, right, bottom]) => {
      // the middle of a window that the panel does not cover
      for (const link of document.querySelectorAll('.bay [data-enter]')) {
        const r = link.getBoundingClientRect();
        for (const [x, y] of [
          [r.left + 20, r.top + 20],
          [r.right - 20, r.bottom - 20],
        ] as const) {
          const free = x < left || x > right || y < top || y > bottom;
          if (free && document.elementFromPoint(x, y)?.closest('[data-enter]') === link) return { x, y };
        }
      }
      return null;
    },
    [box.x, box.y, box.x + box.width, box.y + box.height] as const,
  );
  if (!beside) throw new Error('no window beside the questions');
  await page.mouse.click(beside.x, beside.y);
  await expect(questions(page)).toBeHidden();
  await page.waitForTimeout(400);
  await expect(rooms(page)).toBeHidden();
  await page.mouse.click(beside.x, beside.y);
  await expect(rooms(page)).toBeVisible();
});

test('two clicks for one open a room, and leave it open', async ({ page }) => {
  for (const key of ['court', 'shot', 'drl']) {
    const name = page.locator(`[data-room="${key}"] .label__name`);
    await name.scrollIntoViewIfNeeded();
    const box = await name.boundingBox();
    if (!box) throw new Error(key);
    for (let i = 0; i < 2; i++) {
      await page.mouse.click(box.x + 20, box.y + box.height / 2, { clickCount: 1 });
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(600);
    await expect(rooms(page), key).toBeVisible();
    await expect(page, key).toHaveURL(new RegExp(`#${key}$`));
    await page.goBack();
    await expect(rooms(page)).toBeHidden();
  }
});

test('quick clicks on "next" all count', async ({ page }) => {
  await enter(page, 'drl');
  await expect(page).toHaveURL(/#drl$/);
  await page.waitForTimeout(600);
  const box = await rooms(page).getByRole('button', { name: 'Next' }).boundingBox();
  if (!box) throw new Error('no button');
  for (let i = 0; i < 2; i++) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/#egg$/);
});

test('a room that is closed after a visit to its project page leaves one step to go back', async ({
  page,
}) => {
  await enter(page, 'catch');
  await expect(rooms(page)).toBeVisible();
  await rooms(page).getByRole('link', { name: 'Full write-up' }).click();
  await expect(page).toHaveURL(/catchpoint\.html$/);
  await page.goBack();
  await expect(rooms(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(rooms(page)).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page).toHaveURL(/cv\.html$/);
});

test('an enlarged picture is larger, and Back closes it', async ({ page, isMobile }) => {
  await page.goto('/projects/han-agents.html');
  const picture = page.locator('.gallery img').first();
  const viewer = page.getByRole('dialog', { name: 'Media viewer' });
  const width = async () => (await viewer.locator('img').boundingBox())?.width ?? 0;
  await picture.scrollIntoViewIfNeeded();
  const before = (await picture.boundingBox())?.width ?? 0;
  await picture.click();
  await expect(viewer).toBeVisible();
  await expect.poll(width).toBeGreaterThan(before);
  if (isMobile) {
    await viewer.locator('img').click();
    await expect.poll(width).toBeGreaterThan(before * 2);
  }
  await page.goBack();
  await expect(viewer).toBeHidden();
  await expect(page).toHaveURL(/han-agents\.html$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
});

test('the robot goes on when the phone is turned', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await enter(page, 'sata');
  const moves = () =>
    page.evaluate(async () => {
      const seen = [...document.querySelectorAll<HTMLVideoElement>('dialog[open] .still--clip')].filter(
        (video) => video.getClientRects().length > 0,
      );
      const times = seen.map((video) => video.currentTime);
      await new Promise((done) => setTimeout(done, 300));
      return seen.some((video, i) => video.currentTime !== times[i]);
    });
  await expect.poll(moves).toBe(true);
  await page.setViewportSize({ width: 860, height: 412 });
  await expect.poll(moves).toBe(true);
  await page.setViewportSize({ width: 412, height: 860 });
  await expect.poll(moves).toBe(true);
});

test('held sideways, a room shows its title and the ways to get in touch', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  for (const key of ['tri', 'sata', 'open']) {
    await enter(page, key);
    await expect(rooms(page)).toBeVisible();
    const sheet = page.locator(`[data-sheet="${key}"]`);
    await page.waitForTimeout(600);
    const dock = await page.locator('.rooms__dock').boundingBox();
    const shown = [sheet.getByRole('heading', { level: 2 })];
    if (key === 'open')
      for (const name of [person.email, 'CV', 'GitHub', 'LinkedIn'])
        shown.push(sheet.getByRole('link', { name, exact: true }));
    for (const one of shown) {
      const bottom = async () => {
        const box = await one.boundingBox();
        return (box?.y ?? 999) + (box?.height ?? 0);
      };
      await expect.poll(bottom, key).toBeLessThanOrEqual(dock?.y ?? 0); // once the sheet has come in
    }
    await page.keyboard.press('Escape');
    await expect(rooms(page)).toBeHidden();
  }
});
