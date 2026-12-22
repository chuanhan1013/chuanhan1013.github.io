/**
 * The letters of the name lean out of the way of the ball and the arm. A grace note: offsets are
 * small, so the name stays readable at all times.
 */
export interface Disc {
  x: number;
  y: number;
  r: number;
}
interface Letter {
  el: HTMLElement;
  cx: number;
  cy: number;
  size: number;
  x: number;
  y: number;
  f: number;
}
/** Largest offset of a letter, as a fraction of its height. */
const SHIFT = 0.1;

export function splitName(name: HTMLElement): (discs: Disc[]) => void {
  const text = name.textContent?.trim() ?? '';
  name.setAttribute('aria-label', text);
  name.textContent = '';
  const letters: Letter[] = [...text].map((ch) => {
    const el = document.createElement('span');
    el.className = 'hero__ch';
    el.setAttribute('aria-hidden', 'true');
    el.textContent = ch === ' ' ? '\u00a0' : ch;
    name.append(el);
    return { el, cx: 0, cy: 0, size: 0, x: 0, y: 0, f: 0 };
  });
  name.classList.add('is-split');
  const measure = () => {
    for (const l of letters) {
      l.cx = l.el.offsetLeft + l.el.offsetWidth / 2;
      l.cy = l.el.offsetTop + l.el.offsetHeight / 2;
      l.size = l.el.offsetHeight;
    }
  };
  measure();
  addEventListener('resize', measure);
  void document.fonts?.ready.then(measure);

  return (discs) => {
    const origin = name.getBoundingClientRect();
    if (origin.bottom < 0) return;
    for (const l of letters) {
      let tx = 0;
      let ty = 0;
      let tf = 0;
      for (const d of discs) {
        const dx = origin.left + l.cx - d.x;
        const dy = origin.top + l.cy - d.y;
        const reach = d.r + l.size * 0.62;
        const dist = Math.hypot(dx, dy) || 1;
        const push = dist < reach ? (1 - dist / reach) ** 1.5 : 0;
        if (push > tf) {
          tf = push;
          tx = (dx / dist) * push;
          ty = (dy / dist) * push;
        }
      }
      l.x += (tx - l.x) * 0.16;
      l.y += (ty - l.y) * 0.16;
      l.f += (tf - l.f) * 0.16;
      if (l.f < 0.002) {
        l.el.style.transform = '';
        continue;
      }
      const s = l.size * SHIFT;
      l.el.style.transform =
        `translate3d(${(l.x * s).toFixed(2)}px, ${(l.y * s).toFixed(2)}px, ${(-l.f * 60).toFixed(1)}px) ` +
        `rotateY(${(l.x * 26).toFixed(2)}deg) rotateX(${(-l.y * 26).toFixed(2)}deg)`;
    }
  };
}
