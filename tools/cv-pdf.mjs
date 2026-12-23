/**
 * Prints /cv.html to public/assets/chuan-han-li-cv.pdf: `npm run cv:pdf`, after `npm run build`.
 * The text is that of the public web CV (src/data/cv.ts) and nothing else.
 */
import { chromium } from '@playwright/test';
import { preview } from 'astro';

const file = 'public/assets/chuan-han-li-cv.pdf';

const server = await preview({ root: process.cwd(), server: { port: 4399 }, logLevel: 'error' });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto('http://localhost:4399/cv.html', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const pdf = await page.pdf({ path: file, preferCSSPageSize: true, tagged: true });
  const pages = pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 0;
  console.log(`${file}: ${Math.round(pdf.length / 1024)} KB, ${pages} page(s)`);
  if (pages !== 1) {
    console.error(
      'The CV should fit on one A4 page: shorten it, or tighten @media print in src/styles/cv.css.',
    );
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  await server.stop();
}
