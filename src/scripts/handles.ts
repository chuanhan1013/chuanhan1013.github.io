/**
 * Things in an open room that can be taken: an invisible button lies over each of them and follows it.
 * A drag that starts on a thing moves the thing; a swipe anywhere else still goes to the next room.
 * What the thing then does is up to the room (`handles` in src/building/acts).
 */
import { Vector3 } from 'three';
import type { Contact, Handle } from '../building/acts';
import type { Building } from '../building/building';

/** Smallest button, for a thumb. */
const SMALLEST = 44;
/** A press that is shorter and moves less than this is a tap. */
const TAP = { ms: 320, px: 9 };
/** Pixels around a thing in which the mouse makes its mark appear. */
const NEAR = 70;
/** The speed of a throw is that of the last moments before the finger leaves. */
const THROW_MS = 90;

const SPRING = 'cubic-bezier(.3, 1.5, .5, 1)';
const DOT = 10;
const styles = {
  button:
    'position:absolute;left:0;top:0;margin:0;padding:0;border:0;border-radius:50%;background:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none',
  // a small light on the thing; when the pointer comes near, it opens into a ring around it
  dot: `position:absolute;left:50%;top:50%;width:${DOT}px;height:${DOT}px;margin:${-DOT / 2}px;border-radius:50%;background:#fff;box-shadow:0 0 0 5px rgb(255 255 255/.32),0 1px 8px 3px rgb(0 0 0/.28);pointer-events:none;opacity:0;scale:.3;transition:opacity .3s,scale .45s ${SPRING}`,
  ring: `position:absolute;inset:0;border-radius:inherit;border:2px solid rgb(255 255 255/.92);box-shadow:0 0 0 1px rgb(0 0 0/.16),inset 0 0 0 1px rgb(0 0 0/.12),0 2px 16px rgb(0 0 0/.18);pointer-events:none;opacity:0;scale:.7;transition:opacity .22s,scale .4s ${SPRING}`,
};

interface Sample {
  x: number;
  y: number;
  t: number;
}

class Knob {
  readonly element: HTMLElement;
  private readonly dot = document.createElement('span');
  private readonly ring = document.createElement('span');
  private readonly samples: Sample[] = [];
  private pressed = { x: 0, y: 0, t: 0 };
  /** The finger in viewport pixels while it holds the thing. */
  private finger: Sample | null = null;
  private moved = false;
  private readonly p = new Vector3();
  private readonly v = new Vector3();
  /** Where the thing is on the screen now. */
  seen: { x: number; y: number; scale: number } | null = null;
  private w = SMALLEST;
  private h = SMALLEST;

  constructor(
    readonly handle: Handle,
    private readonly building: Building,
    private readonly room: string,
    private readonly play: (name: Contact, strength: number) => void,
    private readonly used: () => void,
  ) {
    const { dot, ring } = this;
    // one button is enough for things that all do the same
    const element: HTMLElement = document.createElement(handle.extra ? 'span' : 'button');
    if (element instanceof HTMLButtonElement) element.type = 'button';
    if (!handle.extra) element.setAttribute('aria-label', handle.name);
    element.dataset['handle'] = '';
    this.element = element;
    // a finger on a thing that can only be tapped may still swipe to the next room
    const [cursor, action] = this.draggable ? ['grab', 'none'] : ['pointer', 'manipulation'];
    element.style.cssText = `${styles.button};cursor:${cursor};touch-action:${action}`;
    dot.style.cssText = styles.dot;
    ring.style.cssText = styles.ring;
    const [right, down] = handle.dot ?? [0, 0];
    dot.style.left = `${50 + right * 50}%`;
    dot.style.top = `${50 + down * 50}%`;
    element.append(dot, ring);

    // on tablets the stage itself listens for swipes
    if (this.draggable)
      element.addEventListener('touchstart', (event) => event.stopPropagation(), { passive: true });
    element.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.finger) return;
      element.setPointerCapture(event.pointerId);
      const at = { x: event.clientX, y: event.clientY, t: event.timeStamp };
      this.pressed = this.finger = at;
      this.samples.length = 0;
      this.samples.push(at);
      this.moved = false;
      this.follow(event);
      if (this.draggable) element.style.cursor = 'grabbing';
      this.used();
      if (handle.move) play('grab', 0.5);
      if (event.pointerType !== 'mouse') navigator.vibrate?.(8);
      handle.start?.(this.touch(false));
    });
    element.addEventListener('pointermove', (event) => {
      this.follow(event);
      if (!this.finger) return;
      const at = { x: event.clientX, y: event.clientY, t: event.timeStamp };
      this.finger = at;
      this.samples.push(at);
      while ((this.samples[0]?.t ?? at.t) < at.t - THROW_MS && this.samples.length > 2) this.samples.shift();
      if (Math.hypot(at.x - this.pressed.x, at.y - this.pressed.y) > TAP.px) this.moved = true;
    });
    element.addEventListener('pointerup', (event) => {
      if (!this.finger) return;
      const tap = !this.moved && event.timeStamp - this.pressed.t < TAP.ms;
      this.release(event.timeStamp, tap);
      if (tap) handle.tap?.();
    });
    element.addEventListener('pointercancel', (event) => {
      this.release(event.timeStamp, true);
    });
    element.addEventListener('contextmenu', (event) => {
      event.preventDefault();
    });
    // Enter and Space
    element.addEventListener('click', (event) => {
      event.preventDefault();
      if (event.detail !== 0) return;
      this.used();
      // a thing that is only pressed feels the whole press, as with a finger
      if (!this.draggable) {
        handle.start?.(this.touch(false));
        handle.end?.(this.touch(false));
      }
      handle.tap?.();
    });
  }
  private get draggable(): boolean {
    return !!this.handle.move;
  }
  get held(): boolean {
    return !!this.finger;
  }

  /** The room looks at the pointer also while it is over a button. */
  private follow(event: PointerEvent): void {
    event.stopPropagation();
    this.building.point({ x: event.clientX, y: event.clientY });
  }
  /** The finger in metres of the room, on the plane of the thing. */
  private touch(fast: boolean, now = 0): { p: Vector3; v: Vector3 } {
    const { handle, finger, p, v, samples } = this;
    const { x, y, z } = handle.at;
    const at = this.building.project(this.room, x, y, z);
    p.copy(handle.at);
    v.set(0, 0, 0);
    if (!at || !finger) return { p, v };
    p.x += (finger.x - at.x) / at.scale;
    p.y -= (finger.y - at.y) / at.scale;
    const [first, last] = [samples[0], samples[samples.length - 1]];
    // a finger that has stopped throws nothing
    if (fast && first && last && last.t > first.t && now - last.t < 70) {
      const seconds = Math.max(last.t - first.t, 12) / 1000;
      v.set((last.x - first.x) / at.scale / seconds, (first.y - last.y) / at.scale / seconds, 0);
    }
    return { p, v };
  }
  private release(now: number, still: boolean): void {
    if (!this.finger) return;
    const touch = this.touch(!still, now);
    this.finger = null;
    if (this.draggable) this.element.style.cursor = 'grab';
    if (this.handle.move && !still) this.play('release', Math.min(touch.v.length() / 4, 1));
    this.handle.end?.(touch);
  }
  /** Lets go when the room is left. */
  drop(): void {
    this.release(performance.now(), true);
  }

  /** Keeps the button on its thing and the thing with the finger. */
  frame(box: DOMRect, mouse: { x: number; y: number } | null, hint: boolean): void {
    const { handle, element, dot, ring } = this;
    if (this.finger) handle.move?.(this.touch(true, performance.now()));
    const { x, y, z } = handle.at;
    const at = this.building.project(this.room, x, y, z);
    const visible =
      !!at &&
      !handle.off?.() &&
      at.x > box.left + 4 &&
      at.x < box.right - 4 &&
      at.y > box.top + 4 &&
      at.y < box.bottom - 4;
    this.seen = visible ? at : null;
    // a button that vanished under the keyboard would take the focus with it
    const kept = !!this.finger || element.matches(':focus-visible');
    element.style.visibility = visible || kept ? 'visible' : 'hidden';
    if (!at) return;
    const h = Math.max(SMALLEST, handle.r * 2.1 * at.scale);
    const w = Math.max(SMALLEST, (handle.w ?? handle.r) * 2.1 * at.scale);
    if (Math.abs(h - this.h) > 0.5 || Math.abs(w - this.w) > 0.5 || !element.style.width) {
      this.h = h;
      this.w = w;
      element.style.width = `${w}px`;
      element.style.height = `${h}px`;
      element.style.borderRadius = handle.w ? '16px' : '50%';
    }
    // things in front are on top
    element.style.zIndex = String(Math.round(30 + z * 10));
    element.style.translate = `${at.x - box.left - this.w / 2}px ${at.y - box.top - this.h / 2}px`;

    const far = mouse
      ? Math.hypot(
          Math.max(0, Math.abs(mouse.x - at.x) - this.w / 2),
          Math.max(0, Math.abs(mouse.y - at.y) - this.h / 2),
        )
      : Infinity;
    const near = !this.finger && far < NEAR;
    ring.style.opacity = this.finger
      ? '0.4'
      : near
        ? String(far === 0 ? 0.95 : 0.6 * (1 - far / NEAR) + 0.12)
        : '0';
    ring.style.scale = this.finger ? '0.9' : near ? '1' : '0.7';
    const lit = hint && !near && !this.finger && !handle.extra;
    dot.style.opacity = lit ? '0.95' : '0';
    dot.style.scale = lit ? '1' : '0.3';
  }
}

export class Handles {
  private knobs: Knob[] = [];
  private room = '';
  private box: HTMLElement | null = null;
  private frame = 0;
  private mouse: { x: number; y: number } | null = null;
  private since = 0;
  /** Rooms in which the visitor has found out what to do. */
  private readonly known = new Set<string>();

  constructor(
    private readonly building: Building,
    private readonly play: (name: Contact, strength: number) => void,
  ) {}

  /** Puts the buttons of `room` into its stage. */
  mount(room: string, stage: HTMLElement): void {
    if (this.room === room && this.box === stage) return;
    this.unmount();
    const act = this.building.act(room);
    if (!act) return;
    this.room = room;
    this.box = stage;
    act.onContact = this.play;
    this.knobs = (act.handles ?? []).map(
      (handle) => new Knob(handle, this.building, room, this.play, () => this.known.add(room)),
    );
    if (this.knobs.length === 0) return;
    stage.append(...this.knobs.map((knob) => knob.element));
    stage.addEventListener('pointermove', this.look, { capture: true, passive: true });
    stage.addEventListener('pointerleave', this.away);
    this.since = performance.now();
    this.follow();
  }
  unmount(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    for (const knob of this.knobs) {
      knob.drop();
      knob.element.remove();
    }
    this.knobs = [];
    this.box?.removeEventListener('pointermove', this.look, { capture: true });
    this.box?.removeEventListener('pointerleave', this.away);
    const act = this.building.act(this.room);
    if (act) act.onContact = undefined;
    this.room = '';
    this.box = null;
    this.mouse = null;
  }

  private readonly look = (event: PointerEvent): void => {
    this.mouse = event.pointerType === 'mouse' ? { x: event.clientX, y: event.clientY } : null;
  };
  private readonly away = (): void => {
    this.mouse = null;
  };
  private readonly follow = (): void => {
    this.frame = requestAnimationFrame(this.follow);
    const box = this.box?.getBoundingClientRect();
    if (!box) return;
    // the lights come on one after the other, when the camera has arrived
    const time = performance.now() - this.since - 900;
    const fresh = !this.known.has(this.room);
    this.knobs.forEach((knob, i) => {
      knob.frame(box, this.mouse, fresh && time > i * 140);
    });
  };
}
