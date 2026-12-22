/**
 * With a mouse, the picture of the work entry under the cursor opens in a window that follows it,
 * under the line being read so the text stays clear. Touch screens, narrow windows and reduced
 * motion keep the pictures in the rows.
 */
import { hydrate } from './lazy-media';

const GAP = 16;

export function initPreview(): void {
  const box = document.querySelector<HTMLElement>('[data-preview]');
  const rows = [...document.querySelectorAll<HTMLElement>('[data-work]')];
  const fits = matchMedia(
    '(min-width: 840px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
  );
  if (!box || !rows.length || !fits.matches) return;
  document.documentElement.classList.add('has-preview');

  // The pictures move from the rows into the window.
  const layers = new Map<HTMLElement, HTMLElement>();
  for (const row of rows) {
    const media = row.querySelector<HTMLElement>('.work-row__media');
    if (!media) continue;
    box.append(media);
    media.querySelector('video')?.classList.remove('card-clip');
    layers.set(row, media);
  }

  let active: HTMLElement | null = null;
  const pos = { x: innerWidth / 2, y: 0 };
  const goal = { x: innerWidth / 2, y: 0 };
  let pointer = { x: innerWidth / 2, y: innerHeight / 2 };
  let order = 0;
  let moving = false;

  const show = (row: HTMLElement | null) => {
    if (row === active) return;
    const from = active;
    active?.classList.remove('is-active');
    row?.classList.add('is-active');
    active = row;
    document.documentElement.classList.toggle('is-previewing', !!row);
    layers.forEach((layer, key) => {
      const video = layer.querySelector('video');
      if (key === row) {
        layer.style.zIndex = String(++order);
        // Opens upwards or downwards, following the direction of travel.
        const down = !from || rows.indexOf(from) < rows.indexOf(key);
        layer.animate(
          [{ clipPath: down ? 'inset(100% 0 0 0)' : 'inset(0 0 100% 0)' }, { clipPath: 'inset(0)' }],
          { duration: from ? 480 : 0, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
        hydrate(video);
        void video?.play().catch(() => undefined);
      } else video?.pause();
    });
    if (row && !from) place(true);
    if (!moving) {
      moving = true;
      requestAnimationFrame(follow);
    }
  };

  const place = (jump = false) => {
    if (!active) return;
    const row = active.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = box;
    goal.x = Math.min(Math.max(pointer.x - w * 0.35, GAP), innerWidth - w - GAP);
    const below = row.bottom + GAP;
    goal.y = below + h < innerHeight - GAP || row.top - GAP - h < 60 ? below : row.top - GAP - h;
    if (jump) Object.assign(pos, goal);
  };

  const follow = () => {
    place();
    const lag = goal.x - pos.x;
    pos.x += lag * 0.14;
    pos.y += (goal.y - pos.y) * 0.2;
    box.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0) rotate(${Math.max(-5, Math.min(5, lag * 0.02)).toFixed(2)}deg)`;
    moving = !!active;
    if (moving) requestAnimationFrame(follow);
  };

  addEventListener('pointermove', (event) => (pointer = { x: event.clientX, y: event.clientY }), {
    passive: true,
  });
  for (const row of rows) {
    row.addEventListener('pointerenter', () => show(row));
    row.addEventListener('pointerleave', () => show(null));
    row.addEventListener('focusin', () => {
      pointer = { x: innerWidth * 0.7, y: 0 };
      show(row);
    });
    row.addEventListener('focusout', () => show(null));
  }
}
