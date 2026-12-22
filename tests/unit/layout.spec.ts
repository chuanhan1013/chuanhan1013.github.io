/** Layout rules from tokens.css: spacing on a 4px grid, and one shared set of breakpoints. */
import { expect, test } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(process.cwd(), 'src/styles');
/** cv.css is a print sheet with its own measurements; logo-mark.css fits artwork into fixed boxes. */
const sheets = readdirSync(dir)
  .filter((file) => file.endsWith('.css') && !['cv.css', 'logo-mark.css'].includes(file))
  .map((file) => ({ file, css: readFileSync(join(dir, file), 'utf8') }));

/** 1px is a hairline; 2, 6 and 10px are for optical alignment inside small controls. */
const onGrid = (px: number) => px % 4 === 0 || [1, 2, 6, 10].includes(px);

test('margins, padding and gaps sit on the 4px grid', () => {
  const stray = sheets.flatMap(({ file, css }) =>
    [...css.matchAll(/(?:^|[\s;{])((?:margin|padding|(?:row-|column-)?gap)[a-z-]*):([^;}]+)/g)].flatMap(
      ([, property, value]) =>
        [...(value ?? '').matchAll(/(\d*\.?\d+)px/g)]
          .filter(([, px]) => !onGrid(Number(px)))
          .map(([px]) => `${file}: ${property} ${px}`),
    ),
  );
  expect(stray).toEqual([]);
});

test('layout changes only at the shared breakpoints', () => {
  const widths = readdirSync(dir)
    .filter((file) => file.endsWith('.css'))
    .flatMap((file) =>
      [...readFileSync(join(dir, file), 'utf8').matchAll(/\((min|max)-width: *(\d+)px\)/g)].map(
        ([, side, px]) => `${file}: ${side} ${px}`,
      ),
    );
  const shared = ['max 599', 'min 600', 'max 839', 'min 840'];
  /** The project grid changes where its tiles fit, so tablets keep the results on every tile. */
  const projectGrid = ['cards.css: max 719', 'cards.css: min 720', 'cards.css: max 1199'];
  const stray = widths.filter(
    (width) => !shared.includes(width.split(': ')[1] ?? '') && !projectGrid.includes(width),
  );
  expect([...new Set(stray)]).toEqual([]);
});
