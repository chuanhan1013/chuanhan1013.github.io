/**
 * Keeps the preparation of the 3D view out of the visitor's way. A portion of that work can hold up a
 * frame, most of all in the web views inside apps, which draw the page and compile its programs in one
 * process. Nobody notices while the page stands still; while it moves, there is a rest after every
 * portion. It never stops altogether: whoever scrolls on and on should meet living rooms, too.
 */
const QUIET = 300;
/** A portion as short as this passes unnoticed; a longer one is followed by a rest of the same length. */
const SHORT = 40;
const REST = 300;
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
  /** When the next portion may start in a moving page. */
  private next = 0;
  private readonly note = (event: Event) => {
    this.touched = performance.now();
    if (event.type.startsWith('touch')) this.held = (event as TouchEvent).touches.length > 0;
  };

  constructor() {
    for (const name of EVENTS) document.addEventListener(name, this.note, { passive: true, capture: true });
  }
  private get moving(): boolean {
    return this.held || performance.now() - this.touched < QUIET;
  }
  /** Does one portion of work, after the rest that the last one calls for. Returns how long it took. */
  async portion(work: () => unknown): Promise<number> {
    while (this.moving && performance.now() < this.next) await new Promise((done) => setTimeout(done, 20));
    const start = performance.now();
    await work();
    const took = performance.now() - start;
    this.next = start + took + (took > SHORT ? Math.min(REST, took) : 0);
    return took;
  }
  end(): void {
    for (const name of EVENTS) document.removeEventListener(name, this.note, { capture: true });
  }
}
