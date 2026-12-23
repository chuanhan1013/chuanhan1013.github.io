// @ts-check
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';

/** Changes whenever one of the building's files does. */
function fingerprint() {
  const folder = new URL('./public/assets/building/', import.meta.url);
  const hash = createHash('sha256');
  for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)))
    if (entry.isFile()) hash.update(entry.name).update(readFileSync(new URL(entry.name, folder)));
  return hash.digest('hex').slice(0, 10);
}

// https://docs.astro.build/en/reference/configuration-reference/
export default defineConfig({
  site: 'https://chuanhan1013.github.io',
  // Emit `cv.html` instead of `cv/index.html` so existing links keep working.
  build: { format: 'file', assets: '_astro' },
  trailingSlash: 'never',
  devToolbar: { enabled: false },
  vite: {
    define: { 'import.meta.env.BUILDING': JSON.stringify(fingerprint()) },
    // Always emit icons as cacheable files instead of inlining them as data URIs.
    build: { assetsInlineLimit: 0 },
  },
});
