/**
 * The room view: one <dialog> with all rooms side by side in a native scroll-snap track. Swiping,
 * momentum and direction lock are the browser's; the 3D camera only follows the track's position.
 *
 * It works the same without 3D (`building` is null): then the still pictures stay in the stage.
 */
import type { Building, Stage } from '../building/building';
import { hydrate, playClip } from './lazy-media';

const root = document.documentElement;
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Width of the cut wall that passes by between two rooms (the engine draws it). */
const WALL = 14;
/** The card and the dock leave first, then the camera. */
const LEAVE_MS = 180;

export interface RoomsEvents {
  enter?: (key: string) => void;
  /** The visitor passed into the next room; `side` is 1 to the right. */
  walk?: (key: string, side: 1 | -1) => void;
  leave?: (key: string) => void;
  poke?: (key: string) => void;
}

export class Rooms {
  readonly order: string[];
  private readonly sheets: HTMLElement[];
  private readonly wide: HTMLElement | null;
  private index = -1;
  /** Where a running step is heading, so quick key presses add up. */
  private goal = -1;
  private pushed = false;
  private live: Building | null = null;
  private touchTimer = 0;

  constructor(
    private readonly dialog: HTMLDialogElement,
    private readonly track: HTMLElement,
    private readonly events: RoomsEvents,
  ) {
    this.sheets = [...track.querySelectorAll<HTMLElement>('[data-sheet]')];
    this.order = this.sheets.map((sheet) => sheet.dataset['sheet'] ?? '');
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
    if (this.current && building?.has(this.current)) building.approach(this.current, 1, this.stage());
    if (this.current) this.dress();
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
    // the Directory's place in the history becomes one of the page, so Back leads to the building
    if ((history.state as { directory?: true } | null)?.directory) history.replaceState(null, '');
    this.reveal(key);
    this.dialog.classList.remove('is-leaving');
    this.dialog.classList.toggle('is-jump', jump || reducedMotion());
    root.classList.add('is-inside');
    this.dialog.showModal();
    if (this.wide?.offsetWidth) this.hideFooter();
    this.arrive(i);
    this.scrollTo(i, 'instant');
    this.sheets[i]?.scrollTo(0, 0);
    this.focus();
    if (jump) this.live?.approach(key, 1, this.stage());
    else if (this.live?.has(key)) this.live.enter(key, this.stage());
    this.live?.point(null);
    this.pushed = push;
    if (push) {
      // coming back must not undo `reveal` in leave()
      history.scrollRestoration = 'manual';
      history.pushState({ room: key }, '', `#${key}`);
    }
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
    if (back && this.pushed) history.back();
    else if (back) history.replaceState(null, '', location.pathname + location.search);
    this.events.leave?.(key);
  }

  /** The next room (1) or the one before (−1). */
  step(by: 1 | -1): void {
    this.go(Math.min(Math.max((this.goal < 0 ? this.index : this.goal) + by, 0), this.order.length - 1));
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

  /** Follows the track: which room is in the middle, and how far it has moved. */
  private readonly follow = (): void => {
    if (this.index < 0 || !this.track.clientWidth) return;
    const at = this.track.scrollLeft / this.track.clientWidth;
    const i = Math.min(Math.max(Math.round(at), 0), this.order.length - 1);
    if (i !== this.index) {
      const side = i > this.index ? 1 : -1;
      this.arrive(i);
      this.events.walk?.(this.order[i] ?? '', side);
    }
    const off = at - i;
    const key = this.order[i] ?? '';
    const beside = this.order[i + Math.sign(off)] ?? null;
    if (this.live?.has(key))
      this.live.track(key, Math.abs(off) > 0.001 ? beside : null, -off * (this.stage().w + WALL));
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
    if (from) from.inert = true;
    from?.classList.remove('is-current');
    to.inert = false;
    to.classList.add('is-current');
    if (from) to.scrollTo(0, 0);
    if (moveFocus) this.focus();
    this.dress();
    const clip = to.querySelector<HTMLVideoElement>('video[data-play]');
    if (!clip) return;
    if (reducedMotion()) {
      hydrate(clip);
      clip.controls = true;
    } else playClip(clip);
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
    const still = wide?.querySelector<HTMLImageElement>('[data-still-wide]');
    if (still) {
      still.hidden = live;
      if (!still.hidden) still.src = sheet.querySelector<HTMLImageElement>('[data-still]')?.src ?? '';
    }
  }
  private pause(): void {
    this.sheets[this.index]?.querySelectorAll('video').forEach((video) => video.pause());
  }
  private focus(): void {
    this.sheets[this.index]?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }

  private link(key: string): HTMLElement | null {
    return document.querySelector(`[data-room="${key}"] [data-enter]`);
  }
  /** Scrolls the page, unseen, to the window of this room. */
  private reveal(key: string): void {
    const view = document.querySelector(`[data-room="${key}"] [data-window]`);
    if (!view) return;
    const { top, bottom } = view.getBoundingClientRect();
    if (top < 0 || bottom > window.innerHeight) view.scrollIntoView({ block: 'center', behavior: 'instant' });
  }

  /** The 3D view ends with the building: on a full-height stage the page below it would show. */
  private hideFooter(): void {
    const end = document.querySelector('[data-building]')?.getBoundingClientRect().bottom ?? Infinity;
    if (end < window.innerHeight) window.scrollBy({ top: end - window.innerHeight, behavior: 'instant' });
  }

  /** The free part of the viewport where the room is drawn. */
  stage(): Stage {
    const { wide, track } = this;
    const sheet = this.sheets[Math.max(this.index, 0)];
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
    this.wide?.addEventListener(
      'wheel',
      (event) => {
        if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) {
          this.sheets[this.index]?.scrollBy({ top: event.deltaY, behavior: 'instant' });
        } else if (Math.abs(event.deltaX) > 8 && event.timeStamp > rest) {
          rest = event.timeStamp + 500;
          this.step(event.deltaX > 0 ? 1 : -1);
        }
      },
      { passive: true },
    );
    window.addEventListener('resize', () => {
      if (this.index < 0) return;
      this.scrollTo(this.index, 'instant');
      this.live?.setStage(this.stage());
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
      !target.closest('a, button')
    );
  }
}
