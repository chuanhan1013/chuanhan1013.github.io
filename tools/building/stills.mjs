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
const WIDTH = 640;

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
// stop the scene the moment it exists: the pictures show how every room begins
await page.addInitScript(() => {
  let scene;
  Object.defineProperty(window, 'building', {
    get: () => scene,
    set: (value) => {
      scene = value;
      scene.stop();
      scene.start = () => {};
    },
  });
});
await page.goto(base);
await page.waitForFunction(() => window.building, null, { timeout: 60_000 });
await page.evaluate(() => window.building.openAll());
const rooms = await page.evaluate(() => window.building.slots.map(({ room }) => room.key));
for (const key of rooms) {
  if (only.length > 0 && !only.includes(key)) continue;
  // twice as large as needed, then scaled down: smoother edges
  const url = await page.evaluate(
    ([key, w]) => {
      const scene = window.building;
      const slot = scene.slot(key);
      const { spec } = slot.room;
      const h = Math.round((w * spec.h) / spec.w);
      const { renderer, canvas } = scene;
      renderer.setPixelRatio(1);
      renderer.setSize(w, h);
      renderer.setScissorTest(false);
      renderer.clear();
      // the front opening from wall to wall, seen from as far away as on the page
      const eye = { x: w / 2, y: h / 2, z: (w / spec.w) * 18 * 2.3 };
      const frame = { rect: { x: 0, y: 0, w, h }, eye, framing: { keep: [-1, 1], cut: 0 }, at: w / 2 };
      slot.room.act.update({ t: 0, dt: 0, hover: false, inside: false, pointer: () => null });
      slot.room.draw(renderer, { w, h, ratio: 1 }, frame, scene.sunFor(slot), true);
      return canvas.toDataURL('image/png');
    },
    [key, WIDTH * 2],
  );
  const file = `public/assets/building/still/${key}.webp`;
  const picture = sharp(Buffer.from(url.split(',')[1], 'base64')).resize(WIDTH);
  // as good as fits into 15 KB: these pictures are what a phone loads first
  let quality = 78;
  let webp = await picture.webp({ quality, effort: 6 }).toBuffer();
  while (webp.length > 15_000 && quality > 40)
    webp = await picture.webp({ quality: (quality -= 4), effort: 6 }).toBuffer();
  await writeFile(file, webp);
  console.log(file, `${Math.round(webp.length / 1024)} KB, quality ${quality}`);
}
await browser.close();
