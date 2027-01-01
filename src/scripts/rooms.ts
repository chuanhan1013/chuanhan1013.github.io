/**
 * The room view: one <dialog> with all rooms side by side in a native scroll-snap track. Swiping,
 * momentum and direction lock are the browser's; the 3D camera only follows the track's position.
 *
 * It works the same without 3D (`building` is null): then the still pictures stay in the stage.
 *
 * The halls of the ground floor (experience, education, skills) are stops in the same track, but have
 * no room in the stage: their wall covers it. The project next to them stays behind the wall, and is
 * pushed aside by it.
 */
import type { Building, Stage } from '../building/building';
import { enterRoom } from './history';
import { hydrate, playClip } from './lazy-media';
import { onSwipe } from './swipe';

const root = document.documentElement;
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Width of the cut wall that passes by between two rooms (the engine draws it). */
const WALL = 14;
/** The card and the dock leave first, then the camera. */
const LEAVE_MS = 180;
const clamp = (x: number, low: number, high: number) => Math.min(Math.max(x, low), high);

export interface RoomsEvents {
  enter?: (key: string) => void;
  /** The visitor passed into the next room; `side` is 1 to the right. */
  walk?: (key: string, side: 1 | -1) => void;
  leave?: (key: string) => void;
  poke?: (key: string) => void;
  /** The large stage shows the still picture of this room; null: it shows 3D. */
  still?: (key: string | null) => void;
}

export class Rooms {
  readonly order: string[];
  private readonly sheets: HTMLElement[];
  /** The wall of every sheet that is a hall. */
  private readonly walls: (HTMLElement | null)[];
  private readonly wide: HTMLElement | null;
  private index = -1;
  /** The room in the stage: the open one, or the last one before a hall. */
  private shown = 0;
  /** Where a running step is heading, so quick key presses add up. */
  private goal = -1;
  /** The large stage beside the sheet is in use. */
  private beside = false;
  private live: Building | null = null;
  private touchTimer = 0;

  constructor(
    private readonly dialog: HTMLDialogElement,
    private readonly track: HTMLElement,
    private readonly events: RoomsEvents,
  ) {
    this.sheets = [...track.querySelectorAll<HTMLElement>('[data-sheet]')];
    this.order = this.sheets.map((sheet) => sheet.dataset['sheet'] ?? '');
    this.walls = this.sheets.map((sheet) => sheet.querySelector<HTMLElement>('[data-wall-text]'));
    this.wide = dialog.querySelector('[data-stage-wide]');
    for (const sheet of this.sheets) sheet.inert = true;
    this.listen();
  }

  /** Key of the open room, or null. */
  get current(): string | null {
    return this.order[this.index] ?? null;
  }
  has(key: string): boolean {
    return this.order.includes(key);
  }

  /** The 3D is ready; it takes over from the still pictures, also in the middle of a visit. */
  set building(building: Building | null) {
    this.live = building;
    this.sheets.forEach((sheet, i) =>
      sheet.classList.toggle('is-live', !!building?.has(this.order[i] ?? '')),
    );
    if (!this.current) return;
    const room = this.order[this.shown] ?? '';
    if (building?.has(room)) building.approach(room, 1, this.stage());
    this.dress();
    this.follow();
  }

  /** One more room is ready; it takes over from its still picture, also in the middle of a visit. */
  ready(key: string): void {
    const i = this.order.indexOf(key);
    const sheet = this.sheets[i];
    if (!sheet || !this.live || sheet.classList.contains('is-live')) return;
    sheet.classList.add('is-live');
    if (!this.current || i !== this.shown) return;
    this.live.approach(key, 1, this.stage());
    this.dress();
    this.follow();
  }

  // ---------------------------------------------------------------- open, move, leave

  /** Opens a room. `jump`: without a flight, for links from other pages. */
  open(key: string, { push = true, jump = false } = {}): void {
    const i = this.order.indexOf(key);
    if (i < 0) return;
    if (this.dialog.open && this.index >= 0) {
      this.go(i);
      return;
    }
    for (const other of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) other.close();
    this.reveal(key);
    this.dialog.classList.remove('is-leaving');
    this.dialog.classList.toggle('is-jump', jump || reducedMotion());
    root.classList.add('is-inside');
    this.dialog.showModal();
    this.beside = !!this.wide?.offsetWidth;
    if (this.beside) this.hideFooter();
    // a hall has nothing to fly into; the last room before it waits behind its wall
    this.shown = i;
    while (this.shown > 0 && this.walls[this.shown]) this.shown--;
    this.arrive(i);
    this.scrollTo(i, 'instant');
    this.toTop(i);
    this.focus();
    // while the page loads, the browser still goes to the address itself: to the window behind the dialog
    if (document.readyState !== 'complete')
      window.addEventListener('load', () => requestAnimationFrame(this.refocus), { once: true });
    if (jump || this.shown !== i) this.live?.approach(this.order[this.shown] ?? null, 1, this.stage());
    else if (this.live?.has(key)) this.live.enter(key, this.stage());
    this.live?.point(null);
    this.follow();
    if (push) enterRoom(key);
    this.events.enter?.(key);
  }

  /** `back`: the visitor closed the room; otherwise the browser's Back button did. */
  leave(back = true): void {
    const key = this.current;
    if (!key) return;
    this.pause();
    const sheet = this.sheets[this.index];
    if (sheet) sheet.inert = true;
    sheet?.classList.remove('is-current');
    this.index = this.goal = -1;
    this.dialog.classList.add('is-leaving');
    this.reveal(key);
    const done = () => root.classList.remove('is-inside');
    if (this.live?.has(key)) this.live.leave(done);
    else {
      this.live?.approach(null, 0);
      done();
    }
    setTimeout(
      () => {
        if (this.current) return;
        this.dialog.close();
        this.link(key)?.focus({ preventScroll: true });
      },
      reducedMotion() ? 0 : LEAVE_MS,
    );
    // only rooms opened from the building have a state; it outlives a reload and a visit to another page
    if (back && history.state) history.back();
    else if (back) history.replaceState(null, '', location.pathname + location.search);
    this.events.leave?.(key);
  }

  /** The next room (1) or the one before (−1). */
  step(by: 1 | -1): void {
    this.go(clamp((this.goal < 0 ? this.index : this.goal) + by, 0, this.order.length - 1));
  }
  private go(i: number): void {
    if (i === this.index && this.goal < 0) return;
    const near = Math.abs(i - this.index) <= 2 && !reducedMotion();
    this.goal = near ? i : -1;
    this.dialog.classList.toggle('is-jump', !near);
    this.scrollTo(i, near ? 'smooth' : 'instant');
  }
  private scrollTo(i: number, behavior: ScrollBehavior): void {
    this.track.scrollTo({ left: i * this.track.clientWidth, behavior });
  }

  /** Follows the track: which sheet is in the middle, and how far it has moved. */
  private readonly follow = (): void => {
    // not clientWidth: that is a whole number, and the error would add up from sheet to sheet
    const { width } = this.track.getBoundingClientRect();
    if (this.index < 0 || !width) return;
    let at = this.track.scrollLeft / width;
    if (Math.abs(at - Math.round(at)) < 0.004) at = Math.round(at);
    const i = clamp(Math.round(at), 0, this.order.length - 1);
    if (i !== this.index) {
      const side = i > this.index ? 1 : -1;
      this.arrive(i);
      this.events.walk?.(this.order[i] ?? '', side);
    }
    this.walls.forEach((wall, n) => wall?.style.setProperty('--off', String(clamp(n - at, -1, 1))));

    const side = Math.sign(at - i);
    const beside = this.order[i + side] !== undefined && !this.walls[i + side];
    const shown = !this.walls[i] ? i : side && beside ? i + side : this.shown;
    if (shown !== this.shown) {
      this.shown = shown;
      this.dress();
    }
    const key = this.order[shown] ?? '';
    const stage = this.stage();
    if (!this.live?.has(key)) {
      // the room that is being left goes on moving out, past the picture of this one
      const from = at < shown ? shown - 1 : shown + 1;
      const last = this.order[from] ?? '';
      if (at !== shown && this.live?.has(last)) this.live.track(last, null, (from - at) * (stage.w + WALL));
      return;
    }
    const right = !!this.walls[shown + 1] && at > shown;
    const left = !!this.walls[shown - 1] && at < shown;
    if (right || left) {
      // the wall pushes the room out of the stage as soon as it gets there
      const wall = this.walls[right ? shown + 1 : shown - 1]?.offsetWidth ?? 0;
      const gone = (wall + WALL) * Math.min(Math.abs(at - shown), 1);
      const push = right ? Math.min(0, wall - gone - stage.x - stage.w) : Math.max(0, gone - stage.x);
      this.live.track(key, null, push);
    } else {
      this.live.track(key, side ? (this.order[i + side] ?? null) : null, (i - at) * (stage.w + WALL));
    }
  };
  /** The track has come to rest. */
  private readonly settle = (): void => {
    if (this.index < 0) return;
    this.goal = -1;
    const key = this.current;
    if (key && location.hash !== `#${key}`)
      history.replaceState(history.state ? { room: key } : null, '', `#${key}`);
  };

  /** Makes a sheet the current one. */
  private arrive(i: number): void {
    const from = this.sheets[this.index];
    const to = this.sheets[i];
    if (!to) return;
    this.pause();
    const moveFocus = !!from?.contains(document.activeElement);
    this.index = i;
    if (!this.walls[i]) this.shown = i;
    if (from) from.inert = true;
    from?.classList.remove('is-current');
    to.inert = false;
    to.classList.add('is-current');
    if (from) this.toTop(i);
    if (moveFocus) this.focus();
    this.dress();
    const clip = to.querySelector<HTMLVideoElement>('video[data-play]');
    if (!clip) return;
    if (reducedMotion()) {
      hydrate(clip);
      // the still picture under the clip, or the controls would lie on black
      clip.poster = clip.parentElement?.querySelector('img')?.src ?? '';
      clip.controls = true;
    } else playClip(clip);
  }
  private toTop(i: number): void {
    (this.walls[i] ?? this.sheets[i])?.scrollTo({ top: 0, behavior: 'instant' });
  }
  /** Everything around the sheets that depends on the room: dock, house icon, hint, stand-in. */
  private dress(): void {
    const { dialog, order, index, wide } = this;
    const sheet = this.sheets[index];
    if (!sheet) return;
    const action = dialog.querySelector<HTMLAnchorElement>('[data-room-action]');
    if (action) {
      action.href = sheet.dataset['href'] ?? '#';
      action.textContent = sheet.dataset['action'] ?? '';
    }
    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-step]')) {
      const next = index + Number(button.dataset['step']);
      button.disabled = next < 0 || next >= order.length;
    }
    for (const cell of dialog.querySelectorAll<HTMLElement>('[data-cell]')) {
      if (cell.dataset['cell'] === order[index]) cell.setAttribute('aria-current', 'true');
      else cell.removeAttribute('aria-current');
    }
    const hint = wide?.querySelector<HTMLElement>('[data-hint]');
    const live = sheet.classList.contains('is-live');
    const own = sheet.querySelector('.hint');
    if (hint) {
      hint.innerHTML = own?.innerHTML ?? '';
      hint.hidden = !own || !live; // nothing happens when somebody touches a picture
    }
    const tag = wide?.querySelector<HTMLElement>('[data-scene-tag]');
    if (tag) tag.hidden = !sheet.querySelector('.scene-tag');
    const still = wide?.querySelector<HTMLImageElement>('[data-still-wide]');
    const room = this.sheets[this.walls[index] ? this.shown : index];
    if (still && room) {
      still.hidden = room.classList.contains('is-live');
      if (!still.hidden) still.src = room.querySelector<HTMLImageElement>('[data-still]')?.src ?? '';
      this.events.still?.(still.hidden ? null : (room.dataset['sheet'] ?? null));
    }
  }
  private pause(): void {
    this.sheets[this.index]?.querySelectorAll('video').forEach((video) => video.pause());
  }
  private readonly refocus = (): void => {
    if (this.current && document.activeElement === document.body) this.focus();
  };
  private focus(): void {
    this.sheets[this.index]?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }

  /** What stands for this room on the page: the link of its window, or the title of the hall. */
  private link(key: string): HTMLElement | null {
    return document.querySelector(`[data-room="${key}"] [data-enter], [data-hall="${key}"] h2`);
  }
  /** Scrolls the page, unseen, to the window of this room, or to the hall. */
  private reveal(key: string): void {
    // the 3D view zooms the facade during a visit: the way there is measured without it
    const facade = document.querySelector<HTMLElement>('[data-facade]');
    const zoom = facade?.style.transform ?? '';
    if (facade) facade.style.transform = 'none';
    document.querySelector(`[data-hall="${key}"]`)?.scrollIntoView({ behavior: 'instant' });
    const view = document.querySelector(`[data-room="${key}"] [data-window]`);
    const { top, bottom } = view?.getBoundingClientRect() ?? { top: 0, bottom: 0 };
    if (top < 0 || bottom > window.innerHeight)
      view?.scrollIntoView({ block: 'center', behavior: 'instant' });
    if (facade) facade.style.transform = zoom;
  }

  /** The 3D view ends with the building: on a full-height stage the page below it would show. */
  private hideFooter(): void {
    const end = document.querySelector('[data-building]')?.getBoundingClientRect().bottom ?? Infinity;
    if (end < window.innerHeight) window.scrollBy({ top: end - window.innerHeight, behavior: 'instant' });
  }

  /** The free part of the viewport where the room is drawn. */
  stage(): Stage {
    const { wide, track } = this;
    const sheet = this.sheets[this.shown];
    const own = sheet?.querySelector('[data-stage]');
    const isWide = !!wide?.offsetWidth;
    const box =
      (isWide ? wide : own)?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight / 2);
    // on phones the box moves with the track: take it where it rests
    const x =
      isWide || !sheet ? box.x : box.x - sheet.getBoundingClientRect().x + track.getBoundingClientRect().x;
    return { x, y: box.y, w: box.width, h: box.height, at: x + box.width / 2 };
  }

  // ---------------------------------------------------------------- input

  private listen(): void {
    const { dialog, track } = this;
    track.addEventListener('scroll', this.follow, { passive: true });
    if ('onscrollend' in window) track.addEventListener('scrollend', this.settle);
    else {
      let timer = 0;
      track.addEventListener('scroll', () => {
        clearTimeout(timer);
        timer = window.setTimeout(this.settle, 150);
      });
    }
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      this.leave();
    });
    dialog.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.target instanceof HTMLVideoElement) return;
      if (event.key === 'ArrowRight') this.step(1);
      else if (event.key === 'ArrowLeft') this.step(-1);
      else return;
      event.preventDefault();
    });
    dialog.addEventListener('click', (event) => {
      const target = event.target as Element;
      if (target.closest('[data-leave]')) this.leave();
      const by = target.closest<HTMLElement>('[data-step]')?.dataset['step'];
      if (by) this.step(by === '1' ? 1 : -1);
      if (this.onStage(target) && this.current) {
        this.live?.poke(this.current);
        this.events.poke?.(this.current);
      }
    });
    const point = (event: PointerEvent) => {
      if (this.index < 0) return;
      clearTimeout(this.touchTimer);
      const on = this.onStage(event.target);
      this.live?.point(on ? { x: event.clientX, y: event.clientY } : null);
    };
    dialog.addEventListener('pointermove', point, { passive: true });
    dialog.addEventListener('pointerdown', point, { passive: true });
    // a tap leaves the "finger" in the room for a moment, so that the arms can react to it
    for (const type of ['pointerup', 'pointercancel'] as const)
      dialog.addEventListener(type, (event) => {
        if (event.pointerType !== 'mouse')
          this.touchTimer = window.setTimeout(() => this.live?.point(null), 1600);
      });
    // beside the panel there is nothing to scroll: up and down moves the text, sideways the rooms
    let rest = 0;
    const wheel = (event: WheelEvent) => {
      if (!this.wide?.offsetWidth) return;
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) {
        if (event.currentTarget === this.wide)
          this.sheets[this.index]?.scrollBy({ top: event.deltaY, behavior: 'instant' });
      } else if (Math.abs(event.deltaX) > 8 && event.timeStamp > rest) {
        rest = event.timeStamp + 500;
        this.step(event.deltaX > 0 ? 1 : -1);
      }
    };
    this.wide?.addEventListener('wheel', wheel, { passive: true });
    // on wide screens the walls lie above the track, which then gets no swipe
    for (const wall of this.walls) {
      wall?.addEventListener('wheel', wheel, { passive: true });
      if (wall) onSwipe(wall, (by) => this.wide?.offsetWidth && this.step(by));
    }
    window.addEventListener('resize', () => {
      if (this.index < 0) return;
      this.scrollTo(this.index, 'instant');
      this.live?.setStage(this.stage());
      // a turned phone: the picture, and its clip, move to the other stage
      const beside = !!this.wide?.offsetWidth;
      if (beside === this.beside) return;
      this.beside = beside;
      this.dress();
    });
    window.addEventListener('popstate', () => {
      const key = location.hash.slice(1);
      if (this.has(key)) this.open(key, { push: false });
      else this.leave(false);
      history.scrollRestoration = 'auto';
    });
  }
  private onStage(target: EventTarget | null): boolean {
    return (
      target instanceof Element &&
      !!target.closest('[data-stage], [data-stage-wide]') &&
      !target.closest('a, button, [data-handle]')
    );
  }
}
