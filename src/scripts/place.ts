/**
 * Where the visitor is on the page: lights that floor in the dock's house and names it. On laptops the
 * header becomes solid once the name on the roof has left the screen.
 */
export function initPlace(): void {
  const dock = document.querySelector<HTMLElement>('[data-dock]');
  const here = dock?.querySelector<HTMLElement>('[data-here]');
  const places = [...document.querySelectorAll<HTMLElement>('[data-place]')];
  if (!dock || !here || !places.length) return;

  const show = (place: HTMLElement) => {
    here.textContent = place.dataset['place'] ?? '';
    for (const level of dock.querySelectorAll<HTMLElement>('[data-level]')) {
      level.classList.toggle('is-here', level.dataset['level'] === (place.dataset['level'] ?? 'ground'));
    }
  };
  const [first] = places;
  if (first) show(first);

  // the place that crosses a line a little above the middle of the screen
  const line = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) if (entry.isIntersecting) show(entry.target as HTMLElement);
    },
    { rootMargin: '-45% 0px -55% 0px' },
  );
  places.forEach((place) => line.observe(place));

  const sign = document.querySelector('[data-sign]');
  if (sign) {
    new IntersectionObserver(([entry]) => dock.classList.toggle('is-solid', !entry?.isIntersecting)).observe(
      sign,
    );
  }
}
