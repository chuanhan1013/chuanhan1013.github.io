/**
 * Takes the picture that LinkedIn, Slack and X show for a shared link (public/assets/og-image.jpg,
 * 1200 × 630) from the real page: the name on the roof and the rooms under it, without the small
 * print. LinkedIn cuts about 5% off each side, so the name keeps clear of the edges.
 *
 *   npm run dev            (in another terminal)
 *   node tools/building/card.mjs [http://localhost:4321] [public/assets/og-image.jpg]
 */
import { createRequire } from 'node:module';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');
const [base = 'http://localhost:4321', out = 'public/assets/og-image.jpg'] = process.argv.slice(2);
const SIZE = { width: 1200, height: 630 };

/** The page with nothing on it but the name, the figure and the rooms. */
const STYLE = `
  .dock, .roof__open, .floor__slab, .label, .credits, .guide__words { display: none !important; }
  .building__facade { --rail: 0px !important; --sign-size: 143px !important; --who: 0px !important;
    width: 1200px !important; padding: 34px 0 0 !important; }
  .roof { justify-content: flex-end; gap: 14px !important; padding: 0 0 0 78px !important; }
  .roof__who { display: none !important; }
  .parapet { margin: 0 !important; }
  .floor { display: block !important; margin-bottom: 9px; }
  .floor__bays { padding: 0 14px; }
  .floor .window { height: 212px !important; }
`;

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 2 });
await page.addInitScript((css) => {
  new MutationObserver((_, observer) => {
    if (!document.head) return;
    document.documentElement.dataset.force3d = '1';
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
    observer.disconnect();
  }).observe(document, { childList: true, subtree: true });
}, STYLE);
await page.goto(base);
await page.waitForFunction(() => window.building, null, { timeout: 60_000 });
await page.evaluate(() => {
  const scene = window.building;
  scene.stop();
  scene.start = () => {};
  for (let i = 0; i < 24; i++) scene.draw(0.05);
});
const picture = await page.screenshot({ animations: 'disabled', timeout: 100_000 });
await browser.close();
await sharp(picture)
  .resize(SIZE.width)
  .jpeg({ quality: 84, mozjpeg: true, chromaSubsampling: '4:4:4' })
  .toFile(out);
console.log(out);
