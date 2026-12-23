/**
 * The home page's building: starts the 3D scene when it helps, and lets visitors enter rooms.
 * Rooms are links to ordinary pages; without JavaScript or WebGL they simply work as links.
 */
import type { Building } from '../building/building';
import { hydrate } from './lazy-media';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement;

function canRender(): boolean {
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return false;
  const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: !root.dataset['force3d'] });
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!gl;
}

export function initBuilding(): void {
  const section = document.querySelector<HTMLElement>('[data-building]');
  const facade = section?.querySelector<HTMLElement>('[data-facade]');
  const sign = section?.querySelector<HTMLElement>('[data-sign]');
  if (!section || !facade || !sign) return;

  const sheets = new Map(
    [...document.querySelectorAll<HTMLDialogElement>('dialog[data-sheet]')].map((d) => [d.dataset['sheet'] ?? '', d]),
  );
  const order = [...section.querySelectorAll<HTMLElement>('[data-enter]')].map((a) => a.dataset['enter'] ?? '');
  let building: Building | null = null;
  let open: string | null = null;

  /** The part of the viewport the sheet leaves free. */
  const stage = () => {
    const w = root.clientWidth;
    const h = window.innerHeight;
    return w >= 840 ? { x: 0, y: 0, w: w - Math.min(440, w * 0.42), h } : { x: 0, y: 0, w, h: h * 0.44 };
  };

  const show = (key: string, push: boolean) => {
    const sheet = sheets.get(key);
    if (!sheet || open === key) return;
    const before = open ? sheets.get(open) : undefined;
    before?.close();
    sheet.classList.toggle('is-swapped', !!before);
    root.classList.add('is-inside');
    sheet.showModal();
    sheet.querySelector('.sheet__body')?.scrollTo(0, 0);
    open = key;
    building?.enter(key, stage());
    building?.point(null);
    const clip = sheet.querySelector<HTMLVideoElement>('video');
    if (clip) {
      hydrate(clip);
      if (reduced()) clip.controls = true;
      else void clip.play().catch(() => undefined);
    }
    if (push) history[before ? 'replaceState' : 'pushState']({ room: key }, '', `#${key}`);
  };
  const hide = (back: boolean) => {
    if (!open) return;
    const key = open;
    const sheet = sheets.get(key);
    open = null;
    sheet?.querySelector('video')?.pause();
    sheet?.close();
    const done = () => root.classList.remove('is-inside');
    if (building) building.leave(done);
    else done();
    section.querySelector<HTMLElement>(`[data-enter='${key}']`)?.focus({ preventScroll: true });
    if (back && (history.state as { room?: string } | null)?.room) history.back();
  };
  const step = (by: number) => {
    if (open) show(order[(order.indexOf(open) + by + order.length) % order.length] ?? open, true);
  };

  section.addEventListener('click', (event) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('[data-enter]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // without the scene, the page itself says more than a card would
    if (!building) return;
    event.preventDefault();
    show(link.dataset['enter'] ?? '', true);
  });

  for (const [key, sheet] of sheets) {
    sheet.addEventListener('cancel', (event) => {
      event.preventDefault();
      hide(true);
    });
    sheet.addEventListener('click', (event) => {
      const target = event.target as Element;
      if (target.closest('[data-leave]')) hide(true);
      const button = target.closest<HTMLElement>('[data-step]');
      if (button) step(Number(button.dataset['step']));
      if (target !== sheet || !building) return;
      // the scene around the card: play inside the room, leave outside it
      if (building.point({ x: event.clientX, y: event.clientY }) === key) building.poke(key);
      else hide(true);
    });
    sheet.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight') step(1);
      else if (event.key === 'ArrowLeft') step(-1);
    });
  }
  window.addEventListener('popstate', (event) => {
    const room = (event.state as { room?: string } | null)?.room;
    if (room) show(room, false);
    else hide(false);
  });

  if (!canRender()) return;
  const start = async () => {
    const { Building: Scene } = await import('../building/building');
    building = await Scene.create({ section, facade, sign, reducedMotion: reduced() });
    const scene = building;
    root.classList.add('is-live');
    const point = (event: PointerEvent) => {
      const over = event.target instanceof Element && event.target.closest('.sheet__card, .site-header');
      const key = scene.point(over ? null : { x: event.clientX, y: event.clientY });
      if (open) sheets.get(open)?.style.setProperty('cursor', key ? 'pointer' : 'default');
    };
    window.addEventListener('pointermove', point, { passive: true });
    window.addEventListener('pointerdown', point, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => scene.point(null));
    window.addEventListener('scroll', () => scene.scroll(), { passive: true });
    new ResizeObserver(() => scene.layout()).observe(section);
    window.addEventListener('resize', () => scene.layout());
    void document.fonts.ready.then(() => scene.layout());
    // draw only while the building is on screen
    let visible = true;
    const sync = () => (visible && !document.hidden ? scene.start() : scene.stop());
    new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting || open !== null;
      sync();
    }).observe(section);
    document.addEventListener('visibilitychange', sync);
    sync();
    const wanted = location.hash.slice(1);
    if (sheets.has(wanted)) show(wanted, false);
    (window as { building?: Building }).building = scene;
  };
  start().catch((error: unknown) => {
    // the still pictures stay
    root.classList.remove('is-live');
    console.warn('The 3D view could not start', error);
  });
}
