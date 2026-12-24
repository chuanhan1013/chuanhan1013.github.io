/**
 * Knows whether the visitor is moving the page. Preparing the 3D view can hold up a frame, most of all in
 * the web views inside apps, which draw the page and compile its programs in one process. Nobody notices
 * that while the page stands still.
 */
const QUIET = 300;
const EVENTS = [
  'touchstart',
  'touchmove',
  'touchend',
  'touchcancel',
  'pointerdown',
  'wheel',
  'keydown',
  'scroll',
];

export class Calm {
  private touched = -Infinity;
  private held = false;
  private readonly note = (event: Event) => {
    this.touched = performance.now();
    if (event.type.startsWith('touch')) this.held = (event as TouchEvent).touches.length > 0;
  };

  constructor() {
    for (const name of EVENTS) document.addEventListener(name, this.note, { passive: true, capture: true });
  }
  /** Settles at once, or else when the page has been left alone for a moment. */
  async wait(): Promise<void> {
    while (this.held || performance.now() - this.touched < QUIET)
      await new Promise((done) => setTimeout(done, 60));
  }
  end(): void {
    for (const name of EVENTS) document.removeEventListener(name, this.note, { capture: true });
  }
}
