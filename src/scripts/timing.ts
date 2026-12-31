/**
 * Shows on the page how long this device takes for the 3D view: open `/?timing`. For browsers that nobody
 * can look into from outside, like the web views inside apps: a screenshot tells what is slow there.
 */
export class Timing {
  private readonly rows: string[] = [];
  private readonly board = document.createElement('pre');
  private stuck = 0;
  private drawing = false;

  constructor() {
    this.board.style.cssText =
      'position:fixed;z-index:99;inset:auto 0 0;max-height:60vh;margin:0;padding:8px;overflow:auto;background:#000d;color:#fff;font:11px/14px monospace;white-space:pre-wrap;user-select:text';
    document.body.append(this.board);
    this.add(navigator.userAgent);
    const { connection } = navigator as { connection?: { effectiveType?: string; rtt?: number } };
    const network = connection ? `, network guess ${connection.effectiveType} ${connection.rtt} ms` : '';
    this.add(`${innerWidth} x ${innerHeight} at ${devicePixelRatio}${network}`);
    let last = performance.now();
    const watch = () => {
      const now = performance.now();
      if (now - last > this.stuck) {
        this.stuck = now - last;
        this.drawing = true;
      }
      last = now;
      if (this.drawing) this.draw();
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  }
  /** The graphics card. */
  about(context: WebGL2RenderingContext): void {
    const names = context.getExtension('WEBGL_debug_renderer_info');
    if (names) this.add(String(context.getParameter(names.UNMASKED_RENDERER_WEBGL)));
  }
  private seconds(ms: number): string {
    return `${(ms / 1000).toFixed(2)} s`;
  }
  add(text: string, took?: number): void {
    const length = took === undefined ? '' : ` (${Math.round(took)} ms)`;
    this.rows.push(`${this.seconds(performance.now())} ${text}${length}`);
    this.drawing = true;
  }
  private draw(): void {
    this.drawing = false;
    this.board.textContent = [`longest stuck frame: ${Math.round(this.stuck)} ms`, ...this.rows].join('\n');
  }
}
