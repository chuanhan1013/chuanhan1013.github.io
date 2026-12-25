/**
 * Takes the still pictures that stand in for the 3D rooms (public/assets/building/still/<room>.webp)
 * from the real renderer, so that the change from picture to 3D cannot be seen.
 *
 *   npm run dev            (in another terminal)
 *   node tools/building/stills.mjs [http://localhost:4321] [room ...]
 */
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { openRooms } from './rooms.mjs';

const [base = 'http://localhost:4321', ...only] = process.argv.slice(2);
const WIDTH = 640;

const { keys, draw, close } = await openRooms(base);
for (const key of keys) {
  if (only.length > 0 && !only.includes(key)) continue;
  // twice as large as needed, then scaled down: smoother edges
  const png = await draw(key, WIDTH * 2);
  const file = `public/assets/building/still/${key}.webp`;
  const picture = sharp(png).resize(WIDTH);
  // as good as fits into 15 KB: these pictures are what a phone loads first
  let quality = 78;
  let webp = await picture.webp({ quality, effort: 6 }).toBuffer();
  while (webp.length > 15_000 && quality > 40)
    webp = await picture.webp({ quality: (quality -= 4), effort: 6 }).toBuffer();
  await writeFile(file, webp);
  console.log(file, `${Math.round(webp.length / 1024)} KB, quality ${quality}`);
}
await close();
