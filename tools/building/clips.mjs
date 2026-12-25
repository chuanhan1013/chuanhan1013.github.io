/**
 * Films the rooms with the real renderer (public/assets/building/clip/<room>.mp4). The clips play in the
 * windows until a room is there in 3D, and stay where a browser cannot do that. Each begins exactly like
 * the still picture of its room, and at its end goes back to that. Needs ffmpeg.
 *
 *   npm run dev            (in another terminal)
 *   node tools/building/clips.mjs [http://localhost:4321] [room ...]
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { openRooms } from './rooms.mjs';

const [base = 'http://localhost:4321', ...only] = process.argv.slice(2);
const FPS = 24;
const WIDTH = 640;
/** A clip takes this many seconds, whatever fits the movement best. */
const [SHORT, LONG] = [3, 6.5];
/** Frames which blend into the beginning. */
const BLEND = 3;
const MOST_BYTES = 90_000;
/** The door is not among the windows. */
const WITHOUT = ['open'];

/** Share of the pixels that differ clearly. */
function difference(a, b) {
  let count = 0;
  for (let i = 0; i < a.length; i += 3 * 7)
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) count++;
  return (count * 3 * 7) / a.length;
}

const { keys, draw, close } = await openRooms(base);
mkdirSync('public/assets/building/clip', { recursive: true });
for (const key of keys) {
  if (only.length > 0 ? !only.includes(key) : WITHOUT.includes(key)) continue;
  const frames = [];
  let height = 0;
  for (let i = 0; i <= LONG * FPS; i++) {
    const png = await draw(key, WIDTH * 1.5, i ? 1 / FPS : 0);
    const { data, info } = await sharp(png)
      .resize(WIDTH)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    height = info.height;
    frames.push(data);
  }
  const [first] = frames;
  // the moment that looks most like the beginning; a long clip may jump more, because it does so less often
  let length = SHORT * FPS;
  let least = Infinity;
  for (let i = length; i < frames.length; i++) {
    const d = difference(frames[i], first) / i;
    if (d < least) [least, length] = [d, i];
  }
  const loop = frames.slice(0, length);
  for (let k = 1; k <= BLEND; k++) {
    const frame = loop[length - BLEND + k - 1];
    const part = k / (BLEND + 1);
    for (let i = 0; i < frame.length; i++) frame[i] += (first[i] - frame[i]) * part;
  }

  const file = `public/assets/building/clip/${key}.mp4`;
  let quality = 26;
  do {
    const { status, stderr } = spawnSync(
      'ffmpeg',
      `-v error -y -f rawvideo -pix_fmt rgb24 -s ${WIDTH}x${height} -r ${FPS} -i -
       -vf pad=ceil(iw/2)*2:ceil(ih/2)*2,scale=out_color_matrix=bt709:out_range=tv
       -c:v libx264 -preset veryslow -crf ${quality} -pix_fmt yuv420p
       -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart -an ${file}`.split(
        /\s+/,
      ),
      { input: Buffer.concat(loop), maxBuffer: 1e8 },
    );
    if (status !== 0) throw new Error(String(stderr));
    quality++;
  } while (statSync(file).size > MOST_BYTES && quality < 36);
  const [kb, seconds] = [Math.round(statSync(file).size / 1024), (length / FPS).toFixed(1)];
  console.log(
    `${file}: ${seconds} s, ${kb} KB, quality ${quality - 1}, jump ${(least * length * 100).toFixed(1)} %`,
  );
}
await close();
