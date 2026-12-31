/**
 * The home page's building: the light that follows the scroll position, the sun buttons, and the
 * start of the 3D scene. Rooms open in rooms.ts, sound is in sound.ts.
 *
 * Everything here is an extra. Without JavaScript the bays are links to ordinary pages; without
 * WebGL, or with "save data" on, the still pictures stay and the rooms open just the same.
 */
import type { Building } from '../building/building';
import { Calm } from '../building/calm';
import { Clips } from './clips';
import { initGuide } from './guide';
import type { Handles } from './handles';
import { reducedMotion, Rooms } from './rooms';
import { DOOR, ShakeButton } from './shake-button';
import type { Sound } from './sound';

const root = document.documentElement;
type Connection = { saveData?: boolean };

/** Remembered until the tab is closed, so that the next page does not try again. */
const SLOW = 'slow';
function tooSlow(): boolean {
  try {
    return sessionStorage.getItem(SLOW) === '1';
  } catch {
    return false;
  }
}

/** The tests draw in software. */
const forced = () => !!root.dataset['force3d'];
/**
 * The visitor has asked for less data. The browser's guess about the network (effectiveType) says little:
 * Chrome makes it from all pages somebody has open, and one slow server or a VPN turns a fast line into
 * "3g" for a while.
 */
const saveData = () => !!(navigator as { connection?: Connection }).connection?.saveData;
/** A canvas for the 3D view; or the reason why the pictures are better. */
function openCanvas(): WebGL2RenderingContext | string {
  if (saveData()) return 'the visitor saves data';
  if (tooSlow()) return 'it was too slow on the last page';
  // Safari before 16.4 cannot unpack the shapes
  if (!('DecompressionStream' in window)) return 'this browser is too old';
  return (
    document.createElement('canvas').getContext('webgl2', {
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: !forced(),
    }) ?? 'the browser has no graphics card for it'
  );
}

const chosenNight = (): string | null => {
  try {
    return localStorage.getItem('night');
  } catch {
    return null; // private mode
  }
};
/**
 * Sun buttons, on every page. The page's head sets the class before the first paint: the visitor's own
 * choice, or else the device's.
 */
function initLights(changed: (night: boolean) => void): void {
  const buttons = [...document.querySelectorAll<HTMLElement>('[data-lights]')];
  const show = () => {
    const night = root.classList.contains('is-night');
    for (const button of buttons) button.setAttribute('aria-pressed', String(night));
    // the browser's own bar takes the colour of the sky
    const sky = getComputedStyle(root).getPropertyValue('--sky-top').trim();
    if (sky) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', sky);
  };
  show();
  for (const button of buttons)
    button.addEventListener('click', () => {
      const night = root.classList.toggle('is-night');
      try {
        localStorage.setItem('night', night ? '1' : '0');
      } catch {
        // private mode: the choice lasts for this page
      }
      show();
      changed(night);
    });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', ({ matches }) => {
    if (chosenNight()) return;
    root.classList.toggle('is-night', matches);
    show();
    changed(matches);
  });
}

const clamp = (x: number) => Math.min(Math.max(x, 0), 1);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Time of day for a scroll position. The shadow of the evening crosses the screen from below while
 * the last project floor is in view, so the visitor sees the lamps go on; on a laptop, where the
 * whole building fits the first screen, that is right at the start of scrolling.
 */
export function daylight(
  scroll: number,
  { top, floors, end, screen }: { top: number; floors: number; end: number; screen: number },
): { day: number; line: number } {
  const from = Math.max(0.06 * screen, floors - 1.35 * screen);
  const to = from + (floors > 1.2 * screen ? 0.6 : 0.32) * screen;
  const t = (scroll - from) / (to - from);
  return {
    day: 0.8 * clamp(scroll / to) + 0.2 * clamp((scroll - to) / Math.max(1, end - to)),
    // before `from` the line waits below the screen; after `to` it goes on up to the roof
    line: t <= 0 ? Infinity : Math.max(mix(from + screen, to, t), top - 200),
  };
}

export function initBuilding(): void {
  let building: Building | null = null;
  let sound: Sound | null = null;
  const section = document.querySelector<HTMLElement>('[data-building]');
  const facade = section?.querySelector<HTMLElement>('[data-facade]');
  initLights((night) => {
    building?.setNight(night);
  });
  if (!section || !facade) return;

  const dialog = document.querySelector<HTMLDialogElement>('dialog[data-rooms]');
  const track = dialog?.querySelector<HTMLElement>('[data-track]');
  let shake: ShakeButton | null = null;
  let handles: Handles | null = null;
  const clips = reducedMotion() || saveData() ? null : new Clips(section, dialog);
  const rooms =
    dialog && track
      ? new Rooms(dialog, track, {
          enter: (key) => {
            if (clips) clips.inside = true;
            placeButtons();
            sound?.enter(key);
          },
          walk: (key, side) => (placeButtons(), sound?.walk(key, side)),
          leave: (key) => {
            if (clips) clips.inside = false;
            clips?.stage(null);
            placeButtons();
            sound?.leave(key);
          },
          poke: (key) => sound?.poke(key),
          still: (key) => clips?.stage(key),
        })
      : null;

  /**
   * The buttons over what can be touched: the things in the open room, and the hand to shake, which is
   * also there in the door's own window on the ground floor.
   */
  const placeButtons = () => {
    const inside = rooms?.current;
    if (!inside) {
      handles?.unmount();
      const bay = section.querySelector<HTMLElement>(`[data-room="${DOOR}"]`);
      const pane = bay?.querySelector<HTMLElement>('[data-window]');
      if (bay && pane) shake?.mount(bay, pane, true);
      return;
    }
    const wide = dialog?.querySelector<HTMLElement>('[data-stage-wide]');
    const own = dialog?.querySelector<HTMLElement>(`[data-sheet="${inside}"] [data-stage]`);
    const stage = wide?.offsetWidth ? wide : own;
    if (stage) handles?.mount(inside, stage);
    if (inside === DOOR && stage) shake?.mount(stage, stage, false);
    else shake?.unmount();
  };

  document.addEventListener('click', (event) => {
    const link = (event.target as Element).closest<HTMLElement>('[data-enter]');
    if (!link || !rooms || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const key = link.dataset['enter'] ?? '';
    if (!rooms.has(key)) return;
    event.preventDefault();
    rooms.open(key);
  });
  const wanted = location.hash.slice(1);
  if (rooms?.has(wanted)) rooms.open(wanted, { push: false, jump: true });

  initGuide(() => !!rooms?.current);

  /** The page lists the floors from the top; the scale starts at the bottom, and ends at the door. */
  const scale = () => {
    const floors = [...section.querySelectorAll('[data-level]')].reverse();
    const bays = floors.flatMap((floor) => [...floor.querySelectorAll<HTMLElement>('[data-room]')]);
    return [...bays.map((bay) => bay.dataset['room'] ?? ''), DOOR];
  };
  let context: AudioContext | undefined;
  const switchSound = async () => {
    // before anything is awaited: later the browser would not count this as the visitor's click
    context ??= new AudioContext({ latencyHint: 'interactive' });
    void context.resume();
    const { Sound: Synth } = await import('./sound');
    sound ??= new Synth(context, scale());
    const on = await sound.toggle();
    for (const button of document.querySelectorAll('[data-sound]'))
      button.setAttribute('aria-pressed', String(on));
  };
  for (const button of document.querySelectorAll('[data-sound]'))
    button.addEventListener('click', () => {
      switchSound().catch((error: unknown) => console.warn('No sound', error));
    });

  const start = async () => {
    // first the page itself, then the clips, which are small, then the scene
    for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done));
    const timing = new URLSearchParams(location.search).has('timing')
      ? new (await import('./timing')).Timing()
      : null;
    timing?.add(`less motion: ${reducedMotion()}, less data: ${saveData()}`);
    void clips?.started.then(() => timing?.add(clips.playing ? 'CLIPS move' : 'the clips do not play'));
    const calm = new Calm();
    calm.patient = () => !rooms?.current && !!clips?.playing;
    if (document.readyState !== 'complete')
      await new Promise((done) => window.addEventListener('load', done, { once: true }));
    if (clips) await Promise.race([clips.started, new Promise((done) => setTimeout(done, 1500))]);
    timing?.add('page loaded');
    await calm.moment();
    const context = openCanvas();
    if (typeof context === 'string') {
      timing?.add(`no 3D view: ${context}`);
      return;
    }
    timing?.about(context);
    const code = Promise.all([import('../building/building'), import('./handles')]);
    const [{ Building: Scene }, { Handles: Buttons }] = await code;
    const scene = await Scene.create({
      context,
      checked: import.meta.env.DEV || forced(),
      calm,
      section,
      facade,
      sign: section.querySelector<HTMLElement>('[data-sign]'),
      reducedMotion: reducedMotion(),
      small: root.clientWidth < 840,
      onWork: timing ? (name, ms) => timing.add(name, ms) : undefined,
      clipTime: (key) => clips?.time(key) ?? null,
      onWait: (key) => clips?.finish(key),
      wanted: () => rooms?.current ?? null,
      onRoom: (key) => {
        clips?.end(key);
        timing?.add(`ROOM ${key}`);
        rooms?.ready(key);
        if (key === DOOR && building)
          shake = new ShakeButton(
            building,
            (event) => sound?.shake(event),
            (effort) => sound?.motor(effort),
          );
        if (key === DOOR || key === rooms?.current) placeButtons();
      },
      onLamp: (key) => sound?.lamp(key),
      onEnd: (reason) => {
        timing?.add(`the 3D view is over: ${reason}`);
        root.classList.remove('is-live');
        clips?.resume();
        building = null;
        shake?.unmount();
        shake = null;
        handles?.unmount();
        handles = null;
        if (rooms) rooms.building = null;
        if (reason !== 'slow') return;
        try {
          sessionStorage.setItem(SLOW, '1');
        } catch {
          // private mode: the next page finds out for itself
        }
      },
    });
    building = scene;
    scene.setNight(root.classList.contains('is-night'), true);

    // ---- light from the scroll position
    let place = { top: 0, floors: 0, end: 1, screen: 1 };
    const light = () => {
      if (rooms?.current) return; // the light stays as it was when the visitor went in
      const { day, line } = daylight(reducedMotion() ? 0 : window.scrollY, place);
      scene.setDay(day, line);
    };
    const measure = () => {
      scene.layout();
      const wall = section.querySelector('[data-wall]')?.getBoundingClientRect();
      const bays = [...section.querySelectorAll(`[data-room]:not([data-room="${DOOR}"])`)];
      const origin = section.getBoundingClientRect().top;
      place = {
        top: (wall?.top ?? origin) - origin,
        floors: Math.max(...bays.map((bay) => bay.getBoundingClientRect().bottom)) - origin,
        end: root.scrollHeight - window.innerHeight,
        screen: window.innerHeight,
      };
      light();
    };
    measure();
    window.addEventListener(
      'scroll',
      () => {
        scene.scroll();
        light();
      },
      { passive: true },
    );
    new ResizeObserver(measure).observe(section);
    window.addEventListener('resize', measure);
    void document.fonts.ready.then(measure);

    // ---- the pointer looks into the rooms; fingers do that inside a room only
    let over: string | undefined;
    window.addEventListener(
      'pointermove',
      (event) => {
        if (rooms?.current || event.pointerType !== 'mouse') return;
        const key = scene.point({ x: event.clientX, y: event.clientY });
        if (key && key !== over) sound?.hover(key);
        over = key;
      },
      { passive: true },
    );
    root.addEventListener('pointerleave', () => scene.point(null));

    // ---- draw only while the building can be seen
    let visible = true;
    const sync = () => (visible && !document.hidden ? scene.start() : scene.stop());
    new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      sync();
    }).observe(section);
    document.addEventListener('visibilitychange', sync);
    sync();

    root.classList.add('is-live');
    if (rooms) rooms.building = scene;
    handles = new Buttons(scene, (name, strength) => sound?.contact(name, strength));
    placeButtons();
    (window as { building?: Building }).building = scene;
    void scene.openAll();
  };
  void start().catch((error: unknown) => {
    // the still pictures stay
    root.classList.remove('is-live');
    console.warn('The 3D view could not start', error);
  });
}
