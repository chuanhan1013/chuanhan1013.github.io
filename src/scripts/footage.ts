import { playClip } from './lazy-media';
import { reducedMotion } from './rooms';

/** On phones the footage in a room starts small beside the title; a tap shows it over the full width. */
export function initFootage(): void {
  document.addEventListener('click', (event) => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>('[data-enlarge]');
    if (!button) return;
    const large = button.ariaExpanded !== 'true';
    button.ariaExpanded = String(large);
    if (!large) return;
    // whole, and clear of the dock (scroll-padding in rooms.css)
    button
      .closest('figure')
      ?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'instant' : 'smooth' });
    // browsers that refuse to start clips by themselves, e.g. to save power, do so after a tap
    playClip(button.querySelector('video'));
  });
}
