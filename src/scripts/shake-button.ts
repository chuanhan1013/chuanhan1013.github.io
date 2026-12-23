/**
 * The button over the figure's hand in the "Get in touch" room. It is a real button, so it can be
 * reached with the keyboard, and inside the room it alone blocks scrolling.
 */
import type { Building } from '../building/building';
import type { Handshake, ShakeEvent } from '../building/handshake';

export const DOOR = 'open';
const SIZE = 120;
/** Metres of the figure that must fit into the picture; the camera comes a little closer in a shake. */
const FIT = { width: 1.52, height: 1.18, close: 0.8 };
/** A finger hides what it touches: hold the hand a little above it. */
const ABOVE_FINGER = 28;

export class ShakeButton {
  readonly element = document.createElement('button');
  private readonly hand: Handshake | undefined;
  /** What the room is seen through: the stage, or the door's window. */
  private picture: HTMLElement | undefined;
  private frame = 0;
  private close = 0;
  private held = false;

  constructor(
    private readonly building: Building,
    onEvent: (event: ShakeEvent) => void,
    /** Called in every frame while hands are joined, with the speed of the arm from 0 to 1. */
    private readonly onEffort: (effort: number) => void,
  ) {
    this.hand = building.act(DOOR)?.handshake;
    const { element, hand } = this;
    element.type = 'button';
    element.className = 'shake';
    element.setAttribute('aria-label', 'Shake hands');
    element.style.cssText = `position:absolute;left:0;top:0;width:${SIZE}px;height:${SIZE}px;padding:0;border:0;border-radius:50%;background:none;cursor:grab;-webkit-touch-callout:none;user-select:none;-webkit-user-select:none`;
    if (!hand) return;
    hand.onEvent = onEvent;

    const hold = (on: boolean) => {
      this.held = on;
      element.style.cursor = on ? 'grabbing' : 'grab';
      hand.press(on);
    };
    element.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      element.setPointerCapture(event.pointerId);
      this.lead(event);
      hold(true);
      navigator.vibrate?.(12);
    });
    element.addEventListener('pointermove', (event) => {
      if (this.held || event.pointerType === 'mouse') this.lead(event);
    });
    for (const type of ['pointerup', 'pointercancel'] as const)
      element.addEventListener(type, () => hold(false));
    element.addEventListener('contextmenu', (event) => event.preventDefault());
    // Enter and Space: the figure does the shaking
    element.addEventListener('click', (event) => {
      event.preventDefault();
      if (event.detail === 0) hand.greet();
    });
  }

  /** Where the visitor's finger is, for the engine. */
  private lead(event: PointerEvent): void {
    event.stopPropagation();
    const up = event.pointerType === 'mouse' ? 0 : ABOVE_FINGER;
    this.building.point({ x: event.clientX, y: event.clientY - up });
  }

  /** Puts the button into `parent` and keeps it on the hand, seen in `picture`, until `unmount`. */
  mount(parent: HTMLElement, picture: HTMLElement, scrolls: boolean): void {
    if (!this.hand || this.element.parentElement === parent) return;
    this.picture = picture;
    // on the page a swipe that starts on the hand must still scroll; holding still shakes it
    this.element.style.touchAction = scrolls ? 'pan-y' : 'none';
    parent.append(this.element);
    if (!this.frame) this.follow();
  }
  unmount(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.element.remove();
  }

  private readonly follow = (): void => {
    this.frame = requestAnimationFrame(this.follow);
    const { building, element, hand } = this;
    const parent = element.offsetParent?.getBoundingClientRect();
    const picture = this.picture?.getBoundingClientRect();
    if (!hand || !parent || !picture?.height) return;
    if (picture.bottom < 0 || picture.top > window.innerHeight) return;
    this.close += ((this.held ? 1 : 0) - this.close) * 0.12;
    const shape = picture.width / picture.height;
    const width = Math.max(FIT.width, FIT.height * shape) * (1 + (FIT.close - 1) * this.close);
    building.setView(DOOR, hand.view(width, shape));
    const { x, y, z } = hand.palm;
    const at = building.project(DOOR, x, y, z);
    if (this.held) this.onEffort(hand.effort);
    if (!at || this.held) return;
    element.style.translate = `${at.x - parent.x - SIZE / 2}px ${at.y - parent.y - SIZE / 2}px`;
  };
}
