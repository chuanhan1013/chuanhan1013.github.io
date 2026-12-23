/**
 * The work index: pointing at (or tabbing to) a line shows its footage in the viewer. Until the
 * visitor does, the viewer goes through the entries by itself, so nothing has to be scrolled or
 * clicked to see them. When the live arm runs it listens for `work:show` and holds the footage.
 */
const TOUR_MS = 6000;
/** A pointer crossing the list on its way elsewhere should not flick through every entry. */
const HOVER_MS = 70;

export function initWork(): void {
  const section = document.querySelector<HTMLElement>('.work');
  const viewer = section?.querySelector<HTMLElement>('[data-viewer]');
  const image = viewer?.querySelector('img');
  const video = viewer?.querySelector('video');
  const rows = [...(section?.querySelectorAll<HTMLElement>('[data-work]') ?? [])];
  if (!section || !viewer || !image || !video || !rows.length) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wide = matchMedia('(min-width: 840px)');

  let active: HTMLElement | undefined;
  const show = (row: HTMLElement) => {
    if (row === active) return;
    active?.classList.remove('is-active');
    row.classList.add('is-active');
    active = row;
    viewer.querySelectorAll<HTMLElement>('[data-caption]').forEach((caption) => {
      caption.classList.toggle('is-active', caption.dataset['caption'] === row.id);
    });
    if (!document.documentElement.classList.contains('is-live')) picture(row);
    section.dispatchEvent(new CustomEvent('work:show', { detail: row }));
  };

  /** Without the arm, the viewer is an ordinary picture that becomes a clip. */
  const picture = (row: HTMLElement) => {
    const { still = '', video: clip, fit, position, background } = row.dataset;
    for (const el of [image, video]) {
      el.style.objectFit = fit ?? 'cover';
      el.style.objectPosition = position ?? '';
    }
    image.style.background = background ?? '';
    image.src = still;
    video.classList.remove('is-playing');
    video.pause();
    if (!clip || calm || !visible || !wide.matches) return;
    video.src = clip;
    video.play().then(
      () => video.classList.toggle('is-playing', active === row),
      () => undefined,
    );
  };

  // ---- Tour
  const pause = section.querySelector<HTMLButtonElement>('[data-tour]');
  let timer: number | undefined;
  let visible = false;
  let touring = !calm;
  const schedule = () => {
    clearInterval(timer);
    if (!touring || !visible || !wide.matches) return;
    timer = window.setInterval(() => {
      const next = rows[(active ? rows.indexOf(active) + 1 : 0) % rows.length];
      if (next && !document.hidden) show(next);
    }, TOUR_MS);
  };
  const setTouring = (on: boolean) => {
    touring = on;
    if (pause) pause.textContent = on ? 'Pause preview' : 'Play preview';
    schedule();
  };
  if (pause && !calm) {
    pause.hidden = false;
    pause.addEventListener('click', () => setTouring(!touring));
  }
  new IntersectionObserver(
    ([entry]) => {
      visible = !!entry?.isIntersecting;
      if (visible && active && !document.documentElement.classList.contains('is-live')) picture(active);
      if (!visible) video.pause();
      schedule();
    },
    { threshold: 0.3 },
  ).observe(section);

  // ---- The visitor takes over
  let hover: number | undefined;
  for (const row of rows) {
    row.addEventListener('pointerenter', (event) => {
      if (event.pointerType !== 'mouse') return;
      hover = window.setTimeout(() => {
        setTouring(false);
        show(row);
      }, HOVER_MS);
    });
    row.addEventListener('pointerleave', () => clearTimeout(hover));
    row.addEventListener('focus', () => {
      if (!row.matches(':focus-visible')) return;
      setTouring(false);
      show(row);
    });
  }
  const [first] = rows;
  if (first) show(first);
}
