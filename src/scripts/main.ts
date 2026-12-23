/** Client entry point shared by all portfolio pages. */
import { initCarousels } from './carousel';
import { initLightbox } from './lightbox';
import { initNav } from './nav';
import { initReveal } from './reveal';
import { initVideos } from './video';
import { initWindows } from './windows';
import { initWork } from './work';

// Each feature initialises independently, so a failure in one cannot disable the others.
for (const init of [initNav, initCarousels, initLightbox, initReveal, initVideos, initWork, initWindows]) {
  try {
    init();
  } catch (error) {
    console.error(`${init.name} failed`, error);
  }
}
