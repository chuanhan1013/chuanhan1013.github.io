/** Project pages, and what must hold on every page of the site. */
import { projects } from '../unit/projects';
import { allPages, expect, test } from './fixtures';

const published = projects.filter(({ data }) => !data.draft);

test('every project page shows its media and links to the code', async ({ page, request, pageErrors }) => {
  for (const { id, data } of published) {
    const path = `/projects/${id}.html`;
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }), path).toHaveText(data.title);
    await expect(page.locator('.gallery__slide.is-active :is(img, video)'), path).toBeVisible();
    const media = await page.$$eval('.gallery :is(img, video)', (els) =>
      els.flatMap((el) => [
        (el as HTMLElement).dataset['src'] ?? el.getAttribute('src') ?? '',
        el.getAttribute('poster') ?? '',
      ]),
    );
    for (const src of media.filter(Boolean)) {
      expect((await request.get(src)).status(), `${path} → ${src}`).toBe(200);
    }
    for (const { label, href } of data.links ?? []) {
      await expect(page.getByRole('link', { name: label }).first(), path).toHaveAttribute('href', href);
      expect(href, path).toMatch(/^https:\/\//);
    }
  }
  expect(pageErrors).toEqual([]);
});

test('a project page leads back into its room and on to its neighbour', async ({ page }) => {
  await page.goto('/projects/catchpoint.html');
  await page.getByRole('link', { name: /Next room/ }).click();
  await expect(page).toHaveURL(/\/projects\/g1-safe-pipeline\.html$/);
  await page.getByRole('link', { name: 'Room', exact: true }).click();
  await expect(page).toHaveURL(/#safe$/);
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'G1 Safe Pipeline' })).toBeVisible();
});

test('the gallery moves, enlarges and gives focus back', async ({ page }) => {
  await page.goto('/projects/visual-thermal-fertility.html');
  const slides = page.locator('.gallery__slide');
  await page.locator('.gallery__btn.next').click();
  await expect(slides.nth(1)).toHaveClass(/is-active/);
  await expect(slides.nth(0)).toHaveAttribute('inert');
  const image = slides.nth(1).locator('img');
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(1);

  await image.focus();
  await page.keyboard.press('Enter');
  const viewer = page.getByRole('dialog', { name: 'Media viewer' });
  await expect(viewer).toContainText('2 / 6');
  await page.keyboard.press('ArrowRight');
  await expect(viewer).toContainText('3 / 6');
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
  await expect(viewer.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(image).toBeFocused();
});

test('clips play while they are in view, but not with reduced motion', async ({ page }) => {
  const clip = page.locator('.gallery__slide.is-active video');
  const paused = () => clip.evaluate((video: HTMLVideoElement) => video.paused);
  await page.goto('/projects/humanoid-vla.html');
  await clip.scrollIntoViewIfNeeded();
  await expect.poll(paused).toBe(false);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await clip.scrollIntoViewIfNeeded();
  await expect(clip).toHaveJSProperty('controls', true);
  await page.waitForTimeout(500);
  expect(await paused()).toBe(true);
});

for (const width of [320, 390, 768, 1440]) {
  test(`nothing scrolls sideways at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/', '/projects/catchpoint.html', '/projects/humanoid-vla.html', '/cv.html']) {
      await page.goto(path);
      const wider = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(wider, path).toBeLessThanOrEqual(0);
    }
  });
}

test.describe('honest and private', () => {
  test('no page contains a phone number', async ({ page, request }) => {
    /** International numbers, and eight digits as they are written in Singapore. */
    const phone = /\+\d{1,3}[\s-]?\d[\d\s-]{6,}|\b[3689]\d{3}[\s-]?\d{4}\b|\btel:/i;
    for (const path of await allPages(page)) {
      const html = await (await request.get(path)).text();
      const text = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/https?:\/\/[^\s"<]+/g, '');
      expect(phone.exec(text)?.[0], path).toBeUndefined();
    }
  });

  test('a room that says "sim" on its label says so inside as well', async ({ page }) => {
    await page.goto('/');
    const labels = await page.locator('[data-room]:has(.label)').all();
    for (const label of labels) {
      if (!/\bsim/i.test((await label.locator('.label__result').textContent()) ?? '')) continue;
      const key = (await label.getAttribute('data-room')) ?? '';
      const inside = (await page.locator(`[data-sheet="${key}"] [data-card]`).textContent()) ?? '';
      expect.soft(inside, key).toMatch(/simulat|\bsim\b|MuJoCo/i);
    }
  });

  test('the avoidance work names no algorithm, and its rooms show no results', async ({ page, request }) => {
    const algorithm = /\b(SAC|PPO|TD3|DDPG|DQN|TRPO|A2C|A3C)\b|soft actor/i;
    for (const id of ['fr3avoid', 'dynamic-manipulator-planning']) {
      expect(
        algorithm.exec(await (await request.get(`/projects/${id}.html`)).text())?.[0],
        id,
      ).toBeUndefined();
    }
    await page.goto('/');
    for (const key of ['avoid', 'drl']) {
      const label = await page.locator(`[data-room="${key}"]`).innerText();
      const sheet = (await page.locator(`[data-sheet="${key}"]`).textContent()) ?? '';
      expect(algorithm.exec(label + sheet)?.[0], key).toBeUndefined();
      // names, the size of the team and the year are not results
      const rest = `${label} ${sheet}`.replace(
        /FR3\w*|7-DoF|[Tt]eam of \d|(Fall )?20\d\d|Franka Research 3/g,
        '',
      );
      expect(/\d.*/.exec(rest)?.[0], key).toBeUndefined();
    }
  });
});

test('a shared link shows a preview picture', async ({ page, request }) => {
  for (const path of ['/', '/projects/dynamic-manipulator-planning.html']) {
    await page.goto(path);
    const image = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect((await request.get(new URL(image ?? '').pathname)).status(), path).toBe(200);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
  }
});

test('a page kept from before an update loads itself again', async ({ page }) => {
  const [fresh, css] = await page.request.get('/').then(async (response) => {
    const html = await response.text();
    return [html, /\/_astro\/[\w.-]+\.css/.exec(html)?.[0] ?? ''] as const;
  });
  let loads = 0;
  await page.route('/', (route) => {
    const kept = route.request().isNavigationRequest() && !loads++;
    return route.fulfill({
      contentType: 'text/html',
      body: kept ? fresh.replaceAll(css, '/_astro/gone.css') : fresh,
    });
  });
  await page.goto('/');
  await expect(page.locator(`link[href="${css}"]`)).toBeAttached();
  await expect(page.locator('.building__facade')).toHaveCSS('display', /flex|grid|block/);
  expect(loads).toBe(2);
});

test('a missing file alone does not make the page load again', async ({ page }) => {
  let loads = 0;
  page.on('request', (request) => request.isNavigationRequest() && loads++);
  await page.route('**/_astro/*.css', (route) => route.fulfill({ status: 404 }));
  await page.goto('/');
  // like the links that the scripts add when they fetch a part of the page later
  await page.evaluate(() => {
    const link = Object.assign(document.createElement('link'), {
      rel: 'modulepreload',
      href: '/_astro/later.js',
    });
    document.head.append(link);
    window.dispatchEvent(new Event('vite:preloadError'));
  });
  await page.waitForTimeout(800);
  expect(loads).toBe(1);
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`the first visit is ${colorScheme === 'dark' ? 'night' : 'day'} on a ${colorScheme} device, later the visitor's choice counts`, async ({
    page,
  }) => {
    const night = () => page.evaluate(() => document.documentElement.classList.contains('is-night'));
    const dark = colorScheme === 'dark';
    await page.emulateMedia({ colorScheme });
    for (const path of ['/', '/cv.html', '/projects/catchpoint.html']) {
      await page.goto(path);
      expect(await night(), path).toBe(dark);
    }
    // the device changes its mind while the page is open
    await page.goto('/');
    await page.emulateMedia({ colorScheme: dark ? 'light' : 'dark' });
    await expect.poll(night).toBe(!dark);
    await page.locator('[data-lights]:visible').first().click();
    expect(await night()).toBe(dark);
    await page.emulateMedia({ colorScheme });
    await page.emulateMedia({ colorScheme: dark ? 'light' : 'dark' });
    await page.reload();
    expect(await night()).toBe(dark);
  });

test('a browser without popovers, like Safari 16, opens and closes the answers all the same', async ({
  page,
}) => {
  await page.addInitScript(() => {
    delete (HTMLElement.prototype as Partial<HTMLElement>).popover;
  });
  await page.route(/\/(\?.*)?$|\.css$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.text())
      .replace('@supports not selector(:popover-open)', '@supports (display: block)')
      .replace(/(id="guide") popover/, '$1');
    await route.fulfill({ response, body });
  });
  await page.goto('/');
  const answers = page.locator('#guide');
  await expect(answers).toBeHidden();
  await page.locator('.guide__button').click();
  await expect(answers).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(answers).toBeHidden();
  await page.locator('.guide__button').click();
  await answers.locator('summary').first().click();
  await expect(answers).toBeVisible();
  await page.mouse.click(4, 200);
  await expect(answers).toBeHidden();
});
