/** Client entry point shared by all portfolio pages. */
import { initBuilding } from './building';
import { initCarousels } from './carousel';
import { initDirectory } from './directory';
import { initDoubleClick } from './double-click';
import { initFootage } from './footage';
import { initLightbox } from './lightbox';
import { initPlace } from './place';
import { initVideos } from './video';

// Each feature initialises independently, so a failure in one cannot disable the others.
for (const init of [
  initDoubleClick, // before all others that listen for clicks
  initPlace,
  initDirectory,
  initFootage,
  initCarousels,
  initLightbox,
  initVideos,
  initBuilding,
]) {
  try {
    init();
  } catch (error) {
    console.error(`${init.name} failed`, error);
  }
}
