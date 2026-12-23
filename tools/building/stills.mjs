/**
 * Takes the still pictures that stand in for the 3D rooms (public/assets/building/still/<room>.webp)
 * from the real renderer, so that the change from picture to 3D cannot be seen.
 *
 *   npm run dev            (in another terminal)
 *   node tools/building/stills.mjs [http://localhost:4321] [room ...]
 */
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');
const [base = 'http://localhost:4321', ...only] = process.argv.slice(2);
const WIDTH = 960;

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: WIDTH, height: 800 }, deviceScaleFactor: 1 });
await page.addInitScript(() => {
  new MutationObserver((_, observer) => {
    if (!document.documentElement) return;
    document.documentElement.dataset.force3d = '1';
    observer.disconnect();
  }).observe(document, { childList: true });
});
await page.goto(base);
await page.waitForFunction(() => window.building, null, { timeout: 60_000 });
const rooms = await page.evaluate(() => window.building.slots.map(({ room }) => [room.key, room.spec.w, room.spec.h]));
await page.addStyleTag({ content: 'body * { visibility: hidden !important } .building__canvas { visibility: visible !important }' });
for (const [key, w, h] of rooms) {
  if (only.length > 0 && !only.includes(key)) continue;
  const height = Math.round((WIDTH * h) / w);
  await page.evaluate(
    ([key, width, height]) => {
      const scene = window.building;
      scene.stop();
      scene.setView(key, null);
      scene.slot(key).framing = { keep: [-1, 1], cut: 0 };
      scene.approach(key, 1, { x: 0, y: 0, w: width, h: height, at: width / 2 });
      for (let i = 0; i < 12; i++) scene.draw(0.05);
    },
    [key, WIDTH, height],
  );
  await page.waitForTimeout(150);
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: WIDTH, height } });
  const file = `public/assets/building/still/${key}.webp`;
  const webp = await sharp(png).webp({ quality: 74, effort: 6 }).toBuffer();
  await writeFile(file, webp);
  console.log(file, `${WIDTH}x${height}`, `${Math.round(webp.length / 1024)} KB`);
}
await browser.close();
