/**
 * The order of the text, by day and by night: names first, then results, then what you read, and last
 * place, date and unit. Each rank has to differ from the next one, and all have to be readable.
 *
 * The ground is measured in a screenshot, because the walls of the halls are pictures, on which axe
 * (a11y.spec.ts) cannot measure anything.
 */
import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { hallKey, halls } from '../../src/data/building';
import { expect, test } from './fixtures';

/** The least contrast of every rank. Results are only a rank of their own at night, in the light of the lamps. */
const least = { name: 12, figure: 9, text: 7, quiet: 4.5 };
type Rank = keyof typeof least;
type Ranks = Partial<Record<Rank, string>>;

/** The painted walls of the halls are coloured, and shaded at the edges: not even black gets to 12 there. */
const leastOnPaint = { ...least, name: 7 };

const surfaces: { what: string; path: string; ranks: Ranks; wall?: boolean }[] = [
  {
    what: 'the captions under the windows',
    path: '/',
    ranks: {
      name: '.bay .label__name',
      figure: '.bay .label__result b',
      text: '.bay--lit .label__what', // the others are for screen readers only
      quiet: '.bay .label__by, .bay .label__result span',
    },
  },
  ...halls.map(({ id }) => ({
    what: `the hall ${id} on the page`,
    path: '/',
    ranks: hallRanks(`#${id}`, id),
    wall: true,
  })),
  ...halls.map((hall) => ({
    what: `the hall ${hall.id} between the rooms`,
    path: `/#${hallKey(hall)}`,
    ranks: hallRanks('.sheet.is-current', hall.id),
    wall: true,
  })),
  {
    what: 'a room',
    path: '/#catch',
    ranks: {
      name: '.sheet.is-current h2',
      figure: '.sheet.is-current .facts > div:not(.facts__plain) dt',
      text: '.sheet.is-current .facts dd',
      quiet: '.sheet.is-current .sheet__sub, .sheet.is-current .facts__plain dt',
    },
  },
  {
    what: 'a project page',
    path: '/projects/catchpoint.html',
    ranks: {
      name: 'h1, .prose h2',
      figure: '.facts > div:not(.facts__plain) dt',
      text: '.prose p:not(blockquote *), .facts dd',
      quiet: '.facts__plain dt',
    },
  },
];
function hallRanks(hall: string, id: string): Ranks {
  const within = (selectors: string) =>
    selectors
      .split(', ')
      .map((selector) => `${hall} ${selector}`)
      .join(', ');
  const ranks = { name: within('.rows h3, .rows dt'), text: within('.rows__text, .rows__beside, .rows dd') };
  return id === 'skills' ? ranks : { ...ranks, quiet: within('.rows__when') };
}

interface Text {
  rank: Rank;
  text: string;
  size: number;
  weight: number;
  color: number[];
  box: { x: number; y: number; w: number; h: number };
  contrast: number;
}

/** Size, weight and contrast of everything on the screen that has one of these ranks. */
async function measure(page: Page, ranks: Ranks): Promise<Text[]> {
  // the whole page, or only the screen if a room lies over it
  const inside = await page.locator('dialog[open]').count();
  const style = await page.addStyleTag({
    content: `* { color: transparent !important; text-decoration-color: transparent !important; text-shadow: none !important; transition: none !important }
      .site-dock, .rooms__dock, .rooms__corner { visibility: hidden !important }`,
  });
  const png = await page.screenshot({ fullPage: !inside, animations: 'disabled', scale: 'css' });
  await style.evaluate((element) => (element as Element).remove());
  // after the screenshot, which ends the emulation of touch and so can move things on phones
  const found = await page.evaluate(
    ({ ranks, inside }) => {
      const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgb = (color: string) => {
        if (!pen) return [];
        pen.fillStyle = color;
        pen.fillRect(0, 0, 1, 1);
        return [...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)];
      };
      return Object.entries(ranks).flatMap(([rank, selector]) =>
        [...document.querySelectorAll<HTMLElement>(selector)].flatMap((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const box = range.getBoundingClientRect();
          const text = element.innerText.trim();
          if (!text || !box.width || !element.checkVisibility()) return [];
          if (inside && (box.top < 0 || box.bottom > innerHeight)) return [];
          const style = getComputedStyle(element);
          return [
            {
              rank: rank as 'name',
              text,
              size: parseFloat(style.fontSize),
              weight: Number(style.fontWeight),
              color: rgb(style.color),
              box: { x: box.x, y: box.y + (inside ? 0 : scrollY), w: box.width, h: box.height },
            },
          ];
        }),
      );
    },
    { ranks, inside },
  );
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });

  return found.map(({ box, ...text }) => {
    const ink = luminance(text.color);
    const ground: number[] = [];
    for (let y = Math.ceil(box.y); y < box.y + box.h; y++)
      for (let x = Math.ceil(box.x); x < box.x + box.w; x += 2) {
        const at = (y * info.width + x) * 3;
        if (at + 2 < data.length) ground.push(contrast(ink, luminance([...data.subarray(at, at + 3)])));
      }
    // nearly the worst place: single grains of the plaster and thin lines do not count
    ground.sort((a, b) => a - b);
    return { ...text, box, contrast: ground[Math.floor(ground.length * 0.05)] ?? 0 };
  });
}
function luminance(color: number[]): number {
  const [r = 0, g = 0, b = 0] = color.map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

for (const night of [false, true])
  for (const { what, path, ranks, wall } of surfaces)
    test(`${what}: readable and in a clear order, ${night ? 'night' : 'day'}`, async ({ page }) => {
      await page.addInitScript((on) => localStorage.setItem('night', on ? '1' : '0'), night);
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
      const texts = await measure(page, ranks);
      const of = (rank: Rank) => texts.filter((text) => text.rank === rank);

      const goal = wall ? leastOnPaint : least;
      const faint = texts.filter(({ rank, contrast }) => contrast < goal[rank]);
      expect(faint.map(({ rank, text, contrast }) => `${rank} “${text}” ${contrast.toFixed(1)}`)).toEqual([]);

      const smallest = (rank: Rank, value: 'size' | 'weight' | 'contrast') =>
        Math.min(...of(rank).map((text) => text[value]));
      const largest = (rank: Rank, value: 'size' | 'weight' | 'contrast') =>
        Math.max(...of(rank).map((text) => text[value]));
      for (const rank of Object.keys(ranks) as Rank[]) expect(of(rank).length, rank).toBeGreaterThan(0);

      expect(smallest('name', 'size')).toBeGreaterThan(largest('text', 'size'));
      expect(smallest('name', 'weight')).toBeGreaterThanOrEqual(largest('text', 'weight') + 200);
      if (!wall) expect(smallest('name', 'contrast')).toBeGreaterThan(largest('text', 'contrast') * 1.3);
      if (ranks.figure) {
        expect(smallest('figure', 'size')).toBeGreaterThan(largest('quiet', 'size'));
        expect(smallest('figure', 'weight')).toBeGreaterThanOrEqual(largest('text', 'weight') + 200);
        // its own colour at night
        if (night) expect(of('figure')[0]?.color).not.toEqual(of('name')[0]?.color);
      }
      if (ranks.quiet) {
        expect(largest('quiet', 'size')).toBeLessThanOrEqual(largest('text', 'size'));
        if (!wall) expect(largest('quiet', 'contrast') * 1.3).toBeLessThan(smallest('text', 'contrast'));
      }
    });
