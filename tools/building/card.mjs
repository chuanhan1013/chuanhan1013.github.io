/**
 * Takes the picture that LinkedIn, Slack and X show for a shared link (public/assets/og-image.jpg,
 * 1200 × 630) from the real page: the name on the roof and three rooms under it, without the small
 * print. More rooms cannot be made out at the size of a phone. LinkedIn cuts about 5% off each side,
 * so the name keeps clear of the edges.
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

/** The rooms from left to right, each with its share of the width. */
const ROOMS = { astar: 1.12, drl: 1.05, catch: 1 };

/** The page with nothing on it but the name, the figure and the three rooms; the others wait below. */
const STYLE = `
  .dock, .roof__open, .floor__slab, .label, .credits, .guide__words { display: none !important; }
  .building__facade { --rail: 0px !important; --sign-size: 134px !important; --who: 0px !important;
    width: 1200px !important; padding: 44px 0 0 !important; }
  .roof { justify-content: flex-end; gap: 14px !important; padding: 0 0 0 106px !important; }
  .roof__who { display: none !important; }
  .parapet { margin: 0 !important; }
  #projects { display: grid !important; column-gap: 14px; padding: 0 14px !important;
    grid-template-columns: ${Object.values(ROOMS)
      .map((share) => `${share}fr`)
      .join(' ')} !important; }
  .floor, .floor__bays { display: contents !important; }
  .floor .window { display: block !important; height: 457px !important; }
  .bay { position: absolute !important; left: 0; top: 3000px; width: 300px; }
  .bay > a { display: block !important; }
  ${Object.keys(ROOMS)
    .map(
      (key, i) => `#${key} { display: block !important; position: static !important;
        width: auto !important; grid-area: 1 / ${i + 1} !important; }`,
    )
    .join('')}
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
await page.evaluate(() => window.building.openAll());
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
