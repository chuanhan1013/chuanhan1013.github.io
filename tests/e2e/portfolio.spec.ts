import { expect, scrollThrough, test } from './fixtures';

const EGG_PAGE = '/projects/visual-thermal-fertility.html';
const EGG = 'Multimodal Visual–Thermal Fertility Detection media';

test.describe('home page', () => {
  test('renders every section without runtime or network errors', async ({ page, pageErrors }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Chuan-Han Li — Robotics & Embodied AI');
    for (const id of ['about', 'projects', 'experience', 'education', 'skills', 'contact']) {
      await expect(page.locator(`section#${id}`)).toBeAttached();
    }
    await scrollThrough(page);
    expect(pageErrors).toEqual([]);
  });

  test('every entry links to a working project page', async ({ page, request }) => {
    await page.goto('/');
    const links = await page.$$eval('a.work-row', (as) => as.map((a) => a.getAttribute('href') ?? ''));
    expect(links.length).toBe(12);
    expect(new Set(links).size).toBe(links.length);
    for (const href of links) {
      expect(href).toMatch(/^\/projects\/[\w-]+\.html$/);
      expect((await request.get(href)).status(), href).toBe(200);
    }
  });

  test('all work fits on one screen, one line per entry', async ({ page, isMobile }) => {
    test.skip(isMobile, 'phones list the entries with pictures');
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await page.getByRole('link', { name: 'Research & Projects' }).click();
    const rows = page.locator('a.work-row');
    await expect(rows).toHaveCount(12);
    await expect(rows.first()).toBeInViewport({ ratio: 1 });
    await expect(rows.last()).toBeInViewport({ ratio: 1 });
    const wrapped = await rows.evaluateAll((els) =>
      els.flatMap((row) =>
        [...row.querySelectorAll('strong, span')]
          .filter((cell) => {
            const range = document.createRange();
            range.selectNodeContents(cell);
            const tops = [...range.getClientRects()].map((r) => r.bottom);
            return Math.max(...tops) - Math.min(...tops) > 8;
          })
          .map((cell) => `${row.id}: ${cell.textContent}`),
      ),
    );
    expect(wrapped).toEqual([]);
  });

  test('background and contact are on the first screen', async ({ page, isMobile }) => {
    test.skip(isMobile, 'the row starts just under the first screen of a phone');
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    await expect(page.getByRole('list', { name: 'Background' }).getByRole('link')).toHaveCount(4);
    for (const link of await page.getByRole('list', { name: 'Background' }).getByRole('link').all()) {
      await expect(link).toBeInViewport({ ratio: 1 });
    }
    await expect(page.locator('.hero').getByRole('link', { name: 'Email' })).toBeInViewport({ ratio: 1 });
  });

  test('each letter of the name opens a different project', async ({ page, request }) => {
    await page.goto('/');
    const name = page.getByRole('heading', { level: 1, name: 'Chuan-Han Li', exact: true });
    const targets = await name
      .locator('[data-href]')
      .evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset['href'] ?? ''));
    expect(new Set(targets).size).toBe(await page.locator('#all-projects .work-row').count());
    for (const href of targets) expect((await request.get(href)).status(), href).toBe(200);
    await expect(page.locator('html')).toHaveClass(/has-windows/);
    await expect(page.locator('[data-caption] strong')).not.toBeEmpty();
    const letter = await name.locator('[data-href]').first().boundingBox();
    if (!letter) throw new Error('letter not laid out');
    await page.mouse.click(letter.x + letter.width / 2, letter.y + letter.height / 2);
    await expect(page).toHaveURL(new RegExp((targets[0] ?? '').replace('.html', '')));
  });

  test('scrolling through the name ends on solid blue', async ({ page, isMobile }) => {
    test.skip(isMobile, 'phones scroll straight on to the work');
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/has-windows/);
    await page.evaluate(() => {
      document.documentElement.style.scrollBehavior = 'auto';
      const hero = document.querySelector<HTMLElement>('.hero');
      scrollTo(0, (hero?.offsetHeight ?? 0) - innerHeight);
    });
    const corners = () =>
      page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>('.hero__canvas');
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return [];
        const { width: w, height: h } = canvas;
        return [
          [2, 2],
          [w - 3, 2],
          [2, h - 3],
          [w - 3, h - 3],
        ].map(([x = 0, y = 0]) => [...ctx.getImageData(x, y, 1, 1).data].join());
      });
    await expect.poll(corners).toEqual(Array(4).fill('27,44,240,255'));
  });

  test('nothing in the opening is cut off, from small phones to laptops', async ({ page }) => {
    for (const [width, height] of [
      [360, 640],
      [390, 700],
      [768, 1024],
      [1024, 768],
      [1280, 650],
      [1440, 820],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await expect(page.locator('html')).toHaveClass(/has-windows/);
      const cut = await page.evaluate(() => {
        const pin = document.querySelector('.hero__pin')?.getBoundingClientRect();
        if (!pin) return ['no opening'];
        return [...document.querySelectorAll<HTMLElement>('.hero__ch, .hero a')]
          .filter((el) => {
            const box = el.getBoundingClientRect();
            return box.left < 0 || box.right > innerWidth || box.bottom > pin.bottom;
          })
          .map((el) => el.textContent.trim());
      });
      expect(cut, `${width} × ${height}`).toEqual([]);
    }
  });

  test('in-page navigation targets exist and the CV link works', async ({ page, isMobile }) => {
    await page.goto('/');
    const hrefs = await page.$$eval('.site-nav a', (links) => links.map((a) => a.getAttribute('href') ?? ''));
    for (const href of hrefs.filter((h) => h.startsWith('#'))) {
      await expect(page.locator(href)).toBeAttached();
    }
    if (isMobile) await page.getByRole('button', { name: 'Toggle navigation' }).click();
    await page.locator('.site-nav .nav-cta').click();
    await expect(page).toHaveURL(/\/cv(\.html)?$/);
    await expect(page.locator('h1')).toHaveText('Chuan-Han Li');
  });
});

test.describe('project pages', () => {
  test('load all media and link to neighbours', async ({ page, request, pageErrors }) => {
    await page.goto('/');
    const pages = await page.$$eval('a.work-row', (as) => as.map((a) => a.getAttribute('href') ?? ''));
    for (const href of pages) {
      await page.goto(href);
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('.gallery')).toBeVisible();
      await expect(page.locator('.project-pager a').first()).toBeVisible();
      const media = await page.$$eval('.gallery img, .gallery video', (els) =>
        els.flatMap((el) => [
          el.dataset['src'] ?? el.getAttribute('src') ?? '',
          el instanceof HTMLVideoElement ? el.poster.replace(location.origin, '') : '',
        ]),
      );
      for (const src of media.filter((s) => s.startsWith('/'))) {
        expect((await request.get(src)).status(), `${href} → ${src}`).toBe(200);
      }
    }
    expect(pageErrors).toEqual([]);
  });

  test('pager navigates to the next project', async ({ page }) => {
    await page.goto('/projects/catchpoint.html');
    const next = page.locator('.project-pager a.next');
    // The pager shows the short name; the destination's <h1> is the full title.
    const href = await next.getAttribute('href');
    await next.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.project-pager a.prev')).toContainText('CatchPoint');
  });

  test('clips play while visible and carry a poster', async ({ page }) => {
    await page.goto('/projects/humanoid-vla.html');
    const video = page.locator('.gallery__slide.is-active video');
    await expect(video).toHaveAttribute('poster', /\.webp$/);
    await video.scrollIntoViewIfNeeded();
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
  });
});

test('no horizontal overflow on any page type', async ({ page }) => {
  for (const path of ['/', '/projects/catchpoint.html', '/cv.html']) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test.describe('carousel', () => {
  test('next/prev/dots cycle slides, lazy-load images and keep hidden slides inert', async ({ page }) => {
    await page.goto(EGG_PAGE);
    const carousel = page.getByRole('region', { name: EGG });
    await carousel.scrollIntoViewIfNeeded();
    const slides = carousel.locator('.gallery__slide');
    const count = await slides.count();
    expect(count).toBeGreaterThan(2);

    const second = slides.nth(1).locator('img');
    await expect(second).toHaveAttribute('data-src', /egg/);
    await expect(slides.nth(1)).toHaveAttribute('inert');

    await carousel.locator('.gallery__btn.next').dispatchEvent('click');
    await expect(slides.nth(1)).toHaveClass(/is-active/);
    await expect(slides.nth(1)).not.toHaveAttribute('inert');
    await expect(slides.nth(0)).toHaveAttribute('inert');
    await expect(second).not.toHaveAttribute('data-src');
    await expect.poll(() => second.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(1);

    await carousel.locator('.gallery__btn.prev').dispatchEvent('click');
    await carousel.locator('.gallery__btn.prev').dispatchEvent('click');
    await expect(slides.nth(count - 1)).toHaveClass(/is-active/);

    await carousel.locator('.gallery__dot').nth(2).dispatchEvent('click');
    await expect(slides.nth(2)).toHaveClass(/is-active/);
    await expect(carousel.locator('.gallery__dot').nth(2)).toHaveAttribute('aria-current', 'true');
  });

  test('the cross-page transition name follows the visible slide', async ({ page }) => {
    await page.goto(EGG_PAGE);
    const carousel = page.getByRole('region', { name: EGG });
    const name = await carousel.getAttribute('data-vt-name');
    expect(name).toBeTruthy();
    const media = carousel.locator('.gallery__slide img');
    await expect(media.nth(0)).toHaveCSS('view-transition-name', name ?? '');
    await carousel.locator('.gallery__btn.next').dispatchEvent('click');
    await expect(media.nth(1)).toHaveCSS('view-transition-name', name ?? '');
    await expect(media.nth(0)).toHaveCSS('view-transition-name', 'none');
  });

  test('horizontal swipes change slides; vertical scrolling gestures do not', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch gestures');
    await page.goto(EGG_PAGE);
    const carousel = page.getByRole('region', { name: EGG });
    await carousel.scrollIntoViewIfNeeded();
    const swipe = (dx: number, dy: number) =>
      carousel.evaluate(
        (el, { dx, dy }) => {
          const r = el.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          const touch = (cx: number, cy: number) =>
            new Touch({ identifier: 1, target: el, clientX: cx, clientY: cy });
          el.dispatchEvent(new TouchEvent('touchstart', { touches: [touch(x, y)], bubbles: true }));
          el.dispatchEvent(
            new TouchEvent('touchend', { changedTouches: [touch(x + dx, y + dy)], bubbles: true }),
          );
        },
        { dx, dy },
      );
    const slides = carousel.locator('.gallery__slide');
    await swipe(-60, 120);
    await expect(slides.nth(0)).toHaveClass(/is-active/);
    await swipe(-80, 10);
    await expect(slides.nth(1)).toHaveClass(/is-active/);
    await swipe(80, -10);
    await expect(slides.nth(0)).toHaveClass(/is-active/);
  });
});

test.describe('lightbox', () => {
  test('opens from a gallery image, navigates, and closes with focus restored', async ({ page }) => {
    await page.goto(EGG_PAGE);
    const carousel = page.getByRole('region', { name: EGG });
    await carousel.scrollIntoViewIfNeeded();
    const first = carousel.locator('.gallery__slide.is-active img');
    await first.focus();
    await page.keyboard.press('Enter');

    const lightbox = page.getByRole('dialog', { name: 'Media viewer' });
    await expect(lightbox).toBeVisible();
    await expect(lightbox.locator('.lb-caption')).toHaveText(
      'Imaging setup · visible + thermal acquisition · 1 / 6',
    );
    await expect(page.locator('body')).toHaveClass(/lightbox-open/);
    await page.keyboard.press('ArrowRight');
    await expect(lightbox.locator('.lb-caption')).toHaveText(/· 2 \/ 6$/);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(lightbox.locator('.lb-caption')).toHaveText(/· 6 \/ 6$/);
    await page.keyboard.press('Escape');
    await expect(lightbox).toBeHidden();
    await expect(first).toBeFocused();
  });

  test('shows the real image for slides never displayed in the gallery', async ({ page }) => {
    await page.route(/\/assets\/media\/basketball-/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.continue();
    });
    await page.goto('/projects/basketball-sensing.html');
    // The gallery opens on a clip, so the first image is itself a slide that was never shown.
    await page.locator('.gallery__slide img').first().dispatchEvent('click');
    const lbImg = page.getByRole('dialog', { name: 'Media viewer' }).locator('.lb-stage img');
    await expect.poll(() => lbImg.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(1);
    await page.keyboard.press('ArrowRight');
    await expect(lbImg).toHaveAttribute('src', /basketball-wearable\.webp$/);
    await expect.poll(() => lbImg.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(1);
  });

  test('keeps keyboard focus inside the open dialog', async ({ page }) => {
    await page.goto(EGG_PAGE);
    const carousel = page.getByRole('region', { name: EGG });
    await carousel.scrollIntoViewIfNeeded();
    await carousel.locator('.gallery__slide.is-active img').dispatchEvent('click');
    const lightbox = page.getByRole('dialog', { name: 'Media viewer' });
    await expect(lightbox.locator('.lb-close')).toBeFocused();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() => !!document.activeElement?.closest('.media-lightbox'));
      expect(inside, `focus escaped after ${i + 1} Tab presses`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('main')).not.toHaveAttribute('inert');
  });

  test('counts clips and images in carousel order', async ({ page }) => {
    await page.goto('/projects/catchpoint.html');
    const slides = await page.locator('.gallery__slide').count();
    await page.locator('.gallery__slide.is-active img').dispatchEvent('click');
    const lightbox = page.getByRole('dialog', { name: 'Media viewer' });
    await expect(lightbox.locator('.lb-caption')).toHaveText(new RegExp(`· 1 / ${slides}$`));
    await page.keyboard.press('ArrowRight');
    await expect(lightbox.locator('.lb-stage video')).toBeVisible();
    await expect(lightbox.locator('.lb-stage img')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(lightbox).toBeHidden();
  });

  test('single-image media hides gallery arrows', async ({ page }) => {
    await page.goto('/projects/han-agents.html');
    await page.locator('.gallery img').dispatchEvent('click');
    const lightbox = page.getByRole('dialog', { name: 'Media viewer' });
    await expect(lightbox).toHaveClass(/is-single/);
    await lightbox.locator('.lb-close').click();
    await expect(lightbox).toBeHidden();
  });
});

test.describe('motion', () => {
  test('cards fade in on scroll when the page script runs', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/reveal-ready/);
    await expect(page.locator('html')).toHaveAttribute('data-reveal-active');
    const card = page.locator('.reveal').last();
    await expect(card).not.toHaveClass(/is-visible/);
    await card.scrollIntoViewIfNeeded();
    await expect(card).toHaveClass(/is-visible/);
    await expect.poll(() => card.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  });

  test('content stays visible when the page script fails to load', async ({ page }) => {
    await page.route(/\/_astro\/.*\.js$/, (route) => route.abort());
    await page.goto('/');
    const card = page.locator('.reveal').first();
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => card.evaluate((el) => getComputedStyle(el).opacity), { timeout: 5000 }).toBe('1');
  });

  test('with reduced motion, nothing is hidden and clips do not autoplay', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto('/projects/humanoid-vla.html');
    await expect(page.locator('html')).not.toHaveClass(/reveal-ready/);
    const video = page.locator('.gallery__slide.is-active video');
    await expect(video).toHaveJSProperty('controls', true);
    await page.waitForTimeout(500);
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    await context.close();
  });
});

test.describe('mobile navigation', () => {
  test('menu toggles open and closes after choosing a link', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'menu button only shows on narrow screens');
    await page.goto('/');
    const toggle = page.getByRole('button', { name: 'Toggle navigation' });
    const nav = page.getByRole('navigation', { name: 'Primary navigation' });
    await expect(nav).toBeHidden();
    await toggle.click();
    await expect(nav).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await nav.getByRole('link', { name: 'Experience' }).click();
    await expect(nav).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });
});

test.describe('viewer', () => {
  test('goes through the work until the visitor points at a line', async ({ page, isMobile }) => {
    test.skip(isMobile, 'phones have pictures in the list instead');
    await page.goto('/');
    const clip = page.locator('.viewer video');
    expect(await clip.getAttribute('src')).toBeNull();
    await page.locator('#projects').scrollIntoViewIfNeeded();
    await expect(page.locator('.work-row.is-active')).toHaveAttribute('id', 'dynamic-manipulator-planning');
    await expect(page.locator('.work-row.is-active')).toHaveAttribute('id', 'visual-thermal-fertility', {
      timeout: 9000,
    });
    await page.locator('#catchpoint').hover();
    await expect(page.locator('.work-row.is-active')).toHaveAttribute('id', 'catchpoint');
    await expect(page.locator('.viewer__caption.is-active')).toContainText('walker safety layer');
    await expect(clip).toHaveClass(/is-playing/);
    await expect(clip).toHaveAttribute('src', /catchpoint.*\.mp4$/);
    await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible();
  });

  test('follows the keyboard, and stays still with reduced motion', async ({ browser }) => {
    const context = await browser.newContext({
      reducedMotion: 'reduce',
      viewport: { width: 1280, height: 720 },
    });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('.work__pause')).toBeHidden();
    await page.locator('#catchpoint').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('.work-row.is-active')).toHaveAttribute('id', 'basketball-sensing');
    expect(await page.locator('.viewer video').getAttribute('src')).toBeNull();
    // The opening is not pinned either.
    const { hero, view } = await page.evaluate(() => ({
      hero: document.querySelector<HTMLElement>('.hero')?.offsetHeight ?? 0,
      view: innerHeight,
    }));
    expect(hero).toBeLessThan(view * 1.2);
    await context.close();
  });
});

test('every page declares a social preview image that exists', async ({ page, request }) => {
  for (const path of ['/', '/projects/dynamic-manipulator-planning.html']) {
    await page.goto(path);
    const image = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(image).toBe('https://chuanhan1013.github.io/assets/og-image.jpg');
    const local = await request.get(new URL(image ?? '').pathname);
    expect(local.ok()).toBe(true);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
  }
});
