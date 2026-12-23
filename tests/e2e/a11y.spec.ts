import AxeBuilder from '@axe-core/playwright';
import { expect, scrollThrough, test } from './fixtures';

/** Automated accessibility scan (WCAG 2.x A/AA, including colour contrast), by day and by night. */
for (const night of [false, true]) {
  for (const path of [
    '/',
    '/#catch',
    '/#hall-experience',
    '/#hall-education',
    '/#hall-skills',
    '/#open',
    '/projects/catchpoint.html',
    '/cv.html',
  ]) {
    test(`no detectable a11y violations on ${path}, ${night ? 'night' : 'day'}`, async ({ page }) => {
      await page.addInitScript((on) => localStorage.setItem('night', on ? '1' : '0'), night);
      await page.goto(path);
      if (!path.includes('#')) await scrollThrough(page);
      // Measure contrast on settled content, not on something that is still fading in.
      await page.waitForFunction(() =>
        document
          .getAnimations()
          .every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity),
      );
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
    });
  }
}
