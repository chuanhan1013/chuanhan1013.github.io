import type { MediaItem } from '@/data/schemas';

/**
 * 1×1 transparent GIF. Inactive carousel slides start with this and swap in their real
 * `data-src` only when shown, so large GIFs are not downloaded up front.
 */
export const PLACEHOLDER_SRC =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** CSS custom properties consumed by `.gallery__slide`. */
export function slideStyle(item: MediaItem): string | undefined {
  const vars: string[] = [];
  if (item.background) vars.push(`--slide-bg:${item.background}`);
  if (item.position) vars.push(`--slide-position:${item.position}`);
  return vars.length ? vars.join(';') : undefined;
}

/** Short clips are rendered as muted, looping <video> elements. */
export const isVideo = (item: { src: string }) => /\.(mp4|webm)$/i.test(item.src);

/** The still image that represents an item (poster for clips). */
export const stillOf = (item: MediaItem) => (isVideo(item) ? (item.poster ?? item.src) : item.src);
