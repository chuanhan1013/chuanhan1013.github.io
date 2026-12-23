/**
 * Which rooms have their light on. Three are lit when the visitor arrives (`lit` in data/building.ts);
 * the others wait in half-light and wake up when somebody comes near: with the mouse, with the
 * keyboard, or on phones by scrolling there. A light that has gone on stays on.
 *
 * The page says it with `data-asleep` on the bay; the still pictures (building.css) and the 3D rooms
 * (src/building) both follow that.
 */
export function initWaking(section: HTMLElement): (key: string) => void {
  const bay = (key: string) => section.querySelector<HTMLElement>(`[data-room="${key}"]`);
  const wake = (key: string) => bay(key)?.removeAttribute('data-asleep');

  const near = (event: Event) => {
    const room = (event.target as Element).closest<HTMLElement>('[data-room]')?.dataset['room'];
    if (room) wake(room);
  };
  section.addEventListener('focusin', near);
  section.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'mouse') near(event);
  });

  // where all floors fit on the first screen, scrolling says nothing about a room
  const narrow = matchMedia('(max-width: 839px)');
  const line = new IntersectionObserver(
    (entries) => {
      if (!narrow.matches || !window.scrollY) return;
      for (const { isIntersecting, target } of entries) {
        const key = target.closest<HTMLElement>('[data-room]')?.dataset['room'];
        if (isIntersecting && key) wake(key);
      }
    },
    // everything above a line a little below the middle, also what a quick scroll has jumped over
    { rootMargin: '100000px 0px -38% 0px', threshold: 0.5 },
  );
  for (const pane of section.querySelectorAll('[data-asleep] [data-window]')) line.observe(pane);
  return wake;
}
