/**
 * Deferred media: inactive carousel slides keep the real URL in `data-src` (images start with a
 * placeholder `src`; videos with none) until they are first shown.
 */
export function hydrate(media: HTMLImageElement | HTMLVideoElement | null | undefined): void {
  const src = media?.dataset['src'];
  if (!media || !src) return;
  media.src = src;
  delete media.dataset['src'];
}

/**
 * Plays a clip that lies on its still picture. The class lets the clip fade in (rooms.css): some start
 * dark, and where the browser refuses to play, the picture stays.
 */
export function playClip(clip: HTMLVideoElement | null): void {
  hydrate(clip);
  clip?.play().then(
    () => clip.classList.add('is-playing'),
    () => undefined,
  );
}
