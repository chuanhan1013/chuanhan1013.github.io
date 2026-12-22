/** Client entry point shared by all portfolio pages. */
import { initCarousels } from './carousel';
import { initLightbox } from './lightbox';
import { initNav } from './nav';
import { initPreview } from './preview';
import { initReveal } from './reveal';
import { initCardClips, initVideos } from './video';
import { initWindows } from './windows';

// Each feature initialises independently, so a failure in one cannot disable the others.
for (const init of [
  initNav,
  initCarousels,
  initLightbox,
  initReveal,
  initVideos,
  initCardClips,
  initPreview,
  initWindows,
]) {
  try {
    init();
  } catch (error) {
    console.error(`${init.name} failed`, error);
  }
}
