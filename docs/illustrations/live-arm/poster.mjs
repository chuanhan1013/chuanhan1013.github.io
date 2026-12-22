/**
 * Renders the still pictures of the opening (public/assets/media/stage) from the live stage.
 * Run `npm run build && npx astro preview --port 4350`, then `node docs/illustrations/live-arm/poster.mjs <out dir>`
 * and convert the PNGs to WebP.
 */
import { chromium } from '@playwright/test';

const SHOTS = [
  { name: 'hero', width: 1600, height: 1000, deviceScaleFactor: 1 },
  { name: 'hero-narrow', width: 420, height: 900, deviceScaleFactor: 2 },
];

const out = process.argv[2] ?? '.';
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
await Promise.all(
  SHOTS.map(async ({ name, width, height, deviceScaleFactor }) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
    await page.addInitScript(() => (window.__liveArm = 'force'));
    await page.goto(process.env.BASE ?? 'http://localhost:4350/');
    await page.waitForSelector('html.is-live');
    await page.addStyleTag({
      content: `.site-header, .hero > *, .stage__gap, .stage__distance { visibility: hidden !important }`,
    });
    await page.evaluate(() => {
      document.querySelector('[data-pause]').click();
      const stage = window.__stage;
      for (let i = 0; i < 300; i++) {
        stage.ballGoal = [0.44, -0.22, 0.74];
        stage.update(1 / 60);
      }
    });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${name}.png` });
  }),
);
await browser.close();
