/** Client entry point shared by all portfolio pages. */
import { initCarousels } from './carousel';
import { initLightbox } from './lightbox';
import { initNav } from './nav';
import { initReveal } from './reveal';
import { initStage } from './stage';
import { initVideos } from './video';
import { initWork } from './work';

// Each feature initialises independently, so a failure in one cannot disable the others.
for (const init of [initNav, initCarousels, initLightbox, initReveal, initVideos, initWork, initStage]) {
  try {
    init();
  } catch (error) {
    console.error(`${init.name} failed`, error);
  }
}
