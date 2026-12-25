/** Opens the real page with its rooms standing still, and draws single rooms; for stills.mjs and clips.mjs. */
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('@playwright/test');

/** The page at `base`, with every room open at the very start of its movement. */
export async function openRooms(base) {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 640, height: 800 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.documentElement) return;
      document.documentElement.dataset.force3d = '1';
      observer.disconnect();
    }).observe(document, { childList: true });
    // stop the scene the moment it exists: the pictures show how every room begins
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
  const keys = await page.evaluate(() => window.building.slots.map(({ room }) => room.key));

  /**
   * The front opening of a room from wall to wall, `width` pixels wide, seen from as far away as on the
   * page; `seconds` later than the picture before.
   */
  const draw = async (key, width, seconds = 0) => {
    const url = await page.evaluate(
      ([key, w, seconds]) => {
        const scene = window.building;
        const slot = scene.slot(key);
        const { spec, act } = slot.room;
        const h = Math.round((w * spec.h) / spec.w);
        const { renderer, canvas } = scene;
        renderer.setPixelRatio(1);
        renderer.setSize(w, h);
        renderer.setScissorTest(false);
        renderer.clear();
        const eye = { x: w / 2, y: h / 2, z: (w / spec.w) * 18 * 2.3 };
        const frame = { rect: { x: 0, y: 0, w, h }, eye, framing: { keep: [-1, 1], cut: 0 }, at: w / 2 };
        // in small steps, as on the page
        const steps = Math.max(1, Math.round(seconds * 60));
        for (let i = 0; i < steps; i++) {
          slot.t = (slot.t ?? 0) + seconds / steps;
          act.update({ t: slot.t, dt: seconds / steps, hover: false, inside: false, pointer: () => null });
        }
        slot.room.draw(renderer, { w, h, ratio: 1 }, frame, scene.sunFor(slot), true);
        return canvas.toDataURL('image/png');
      },
      [key, width, seconds],
    );
    return Buffer.from(url.split(',')[1], 'base64');
  };
  return { keys, draw, close: () => browser.close() };
}
