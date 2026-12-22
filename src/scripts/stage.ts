/**
 * Runs the live robot arm behind the home page: decides which act is on, where the arm stands on
 * the page, and passes on the pointer. The 3D code is loaded only when the page is idle and the
 * device can run it; otherwise the page keeps its pictures (html.is-live is never set).
 */
import type { Act, Shot, Stage } from '@/arm/stage';
import type { ScreenMedia } from '@/arm/screen';
import type { Vec3 } from '@/arm/model';
import { splitName } from './letters';

declare global {
  interface Window {
    /** Set by tests and by the poster script to run without a GPU. */
    __liveArm?: 'force';
    __stage?: Stage;
  }
}

const WIDE = matchMedia('(min-width: 840px)');
/** Camera direction per act. */
const VIEW = {
  avoid: { azimuth: 58, elevation: 9 },
  show: { azimuth: 62, elevation: 6 },
  follow: { azimuth: 52, elevation: 10 },
} as const;

/** Where the arm stands for each act; w × h is the stage: the window, or its upper half on phones. */
function shotFor(act: Act, w: number, h: number): Shot {
  const wide = WIDE.matches;
  if (act === 'show') {
    // The display is 0.7 m wide, centred at x = 0.5 m, z = 0.45 m; the arm stands behind its right edge.
    if (!wide) {
      const scale = Math.min((w * 0.84) / 0.7, (h * 0.5) / 0.44);
      return { ...VIEW.show, target: [0.5, 0, 0.45], scale, x: w * 0.5 - 0.035 * scale, y: h * 0.63 };
    }
    const scale = Math.min((w * 0.555) / 0.92, (h * 0.86) / 1);
    return { ...VIEW.show, target: [0.33, 0, 0.5], scale, x: w * 0.985 - 0.46 * scale, y: h * 0.53 };
  }
  const follow = act === 'follow';
  return {
    ...VIEW[act],
    target: [0.24, 0, 0.5],
    scale: wide ? Math.min(h * 0.82, w * 0.5) : Math.min(h * 0.9, w * 1.12),
    x: wide ? w * (follow ? 0.78 : 0.75) : w * 0.5,
    y: wide ? h * (follow ? 0.52 : 0.46) : h * 0.57,
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function blend(a: Shot, b: Shot, t: number): Shot {
  return {
    target: a.target.map((v, i) => lerp(v, b.target[i] as number, t)) as Vec3,
    azimuth: lerp(a.azimuth, b.azimuth, t),
    elevation: lerp(a.elevation, b.elevation, t),
    scale: lerp(a.scale, b.scale, t),
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
  };
}

function mediaOf(row: HTMLElement): ScreenMedia {
  const d = row.dataset;
  const [x = 50, y = 50] = (d['position'] ?? '50% 50%').split(' ').map((v) => parseFloat(v));
  return {
    src: d['still'] ?? '',
    video: d['video'],
    fit: d['fit'] === 'contain' ? 'contain' : 'cover',
    position: [x, y],
    background: d['background'] ?? '#0f0f11',
  };
}

export function initStage(): void {
  const root = document.querySelector<HTMLElement>('[data-stage]');
  if (!root) return;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || connection?.saveData) return;
  const start = () =>
    void run(root).catch((error: unknown) => {
      document.documentElement.classList.remove('is-live');
      console.info('Live arm not started:', error instanceof Error ? error.message : error);
    });
  // Text and pictures first; the arm joins when the browser has nothing better to do.
  const idle = () =>
    'requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 1500 }) : setTimeout(start, 300);
  if (document.readyState === 'complete') idle();
  else addEventListener('load', idle, { once: true });
}

async function run(root: HTMLElement): Promise<void> {
  const canvas = root.querySelector('canvas');
  const line = root.querySelector('line');
  const label = root.querySelector<HTMLElement>('.stage__distance');
  const name = document.querySelector<HTMLElement>('.hero__name');
  if (!canvas || !line || !label || !name) return;

  const force = window.__liveArm === 'force';
  const { Stage, BALL_RADIUS } = await import('@/arm/stage');
  const stage = await Stage.create(canvas, root.dataset['model'] ?? '', force);
  if (force) window.__stage = stage;

  const acts = [...document.querySelectorAll<HTMLElement>('[data-act]')];
  const rows = [...document.querySelectorAll<HTMLElement>('[data-work]')];
  const media = new Map(rows.map((row) => [row, mediaOf(row)]));
  const sheet = document.querySelector<HTMLElement>('.sheet');
  const lean = splitName(name);

  let w = 0;
  let h = 0;
  let ratio = 1;
  const resize = () => {
    w = root.clientWidth;
    h = root.clientHeight;
    stage.resize(w, h, ratio);
  };
  const setRatio = (value: number) => {
    ratio = value;
    resize();
  };
  setRatio(Math.min(devicePixelRatio || 1, 2));
  new ResizeObserver(resize).observe(root);

  // ---- Pointer: the visitor holds the ball.
  let pointer: { x: number; y: number } | null = null;
  let lastMove = -1e9;
  const onPointer = (event: PointerEvent) => {
    pointer = { x: event.clientX, y: event.clientY };
    lastMove = performance.now();
  };
  addEventListener('pointermove', onPointer, { passive: true });
  addEventListener('pointerdown', onPointer, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => (lastMove = -1e9));

  // ---- Controls
  const controls = document.querySelector<HTMLElement>('[data-live-controls]');
  let xray = false;
  let paused = false;
  controls?.addEventListener('click', (event) => {
    const button = (event.target as Element).closest('button');
    if (!button) return;
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(on));
    if ('xray' in button.dataset) xray = on;
    if ('pause' in button.dataset) paused = on;
  });
  if (controls) controls.hidden = false;

  // ---- The display is a big target: clicking it opens the project.
  let active: HTMLElement | null = null;
  let running = true;
  const onPanel = (event: MouseEvent) =>
    stage.act === 'show' &&
    running &&
    !(event.target as Element).closest('a, button') &&
    !!active &&
    stage.hitsPanel(event.clientX, event.clientY);
  addEventListener('click', (event) => {
    if (onPanel(event) && active?.dataset['work']) location.href = active.dataset['work'];
  });
  addEventListener('mousemove', (event) => {
    document.documentElement.classList.toggle('is-on-display', onPanel(event));
  });

  const activate = (row: HTMLElement | null) => {
    if (row === active) return;
    active?.classList.remove('is-active');
    row?.classList.add('is-active');
    active = row;
    const next = row && media.get(row);
    if (next) stage.present(next);
  };

  /** Which act is on, and which entry is closest to the reading line. */
  const direct = (): Act => {
    const wide = WIDE.matches;
    const view = innerHeight;
    // The display comes out once the facts row of the opening has scrolled past it.
    const middle = view * (wide ? 0.32 : 0.8);
    let act: Act = 'avoid';
    for (const section of acts) {
      if (section.getBoundingClientRect().top < middle) act = section.dataset['act'] as Act;
    }
    if (act === 'show') {
      const reading = view * (wide ? 0.5 : 0.74);
      let best: HTMLElement | null = null;
      let gap = Infinity;
      for (const row of rows) {
        const box = row.getBoundingClientRect();
        const d =
          Math.max(box.top - reading, reading - box.bottom, 0) +
          Math.abs((box.top + box.bottom) / 2 - reading) * 0.001;
        if (d < gap) {
          gap = d;
          best = row;
        }
      }
      activate(best);
    }
    return act;
  };

  stage.act = direct();
  let shot = shotFor(stage.act, w, h);
  let before: number | undefined;
  /** How far the arm has scrolled up with the opening; eases out when the act changes. */
  let home = 0;
  let drift = 0;
  let actBefore = stage.act;
  let slow = 0;
  let frames = 0;
  let level = 0;
  let reflect = true;

  /** Too slow even at the lowest quality: hand the page back to its pictures, without a jump. */
  const stop = () => {
    running = false;
    const top = active?.getBoundingClientRect().top;
    document.documentElement.classList.remove('is-live', 'is-on-display');
    if (controls) controls.hidden = true;
    name.querySelectorAll<HTMLElement>('.hero__ch').forEach((ch) => (ch.style.transform = ''));
    if (top !== undefined && active)
      scrollBy({ top: active.getBoundingClientRect().top - top, behavior: 'instant' });
    stage.dispose();
  };

  const tick = (now: number) => {
    if (!running) return;
    requestAnimationFrame(tick);
    // The first frame can carry a timestamp from before the shaders were compiled.
    const elapsed = Math.max(0, now - (before ?? now)) / 1000;
    before = now;
    if (document.hidden) return;
    // Nothing to draw while the light sheet covers the stage.
    const cover = sheet?.getBoundingClientRect();
    const covered = !!cover && cover.top <= 0 && cover.bottom >= h;
    root.classList.toggle('is-covered', covered);
    const dt = Math.min(elapsed, 0.05);

    const act = direct();
    if (act !== stage.act) {
      stage.act = act;
      if (act !== 'show') {
        // The ball comes in from the side.
        const r = stage.right();
        stage.ball.p = [0.4 + r[0] * 0.9, r[1] * 0.9, 0.8];
        stage.ball.v = [0, 0, 0];
      }
    }
    const goal = shotFor(act, w, h);
    shot = covered ? goal : blend(shot, goal, 1 - Math.exp(-4.2 * dt));
    if (covered) return;

    // On wide screens the arm belongs to the opening and leaves with it.
    const lift = act === 'avoid' && WIDE.matches ? scrollY : 0;
    if (act !== actBefore) drift += home - lift;
    actBefore = act;
    home = lift;
    drift *= Math.exp(-5 * dt);

    stage.reflection = reflect && WIDE.matches;
    stage.frame({ ...shot, y: shot.y - home - drift });
    if (now - lastMove < 6000 && pointer) {
      stage.ballGoal = stage.unproject(pointer.x, pointer.y, [0.4, 0, 0.5]);
    } else {
      // Left alone, the ball keeps circling so there is always something to dodge.
      const t = now / 1000;
      const r = stage.right();
      const side = Math.min(0.5, (w * 0.5 - 36) / shot.scale) * Math.cos(t * 0.75);
      stage.ballGoal = [0.36 + r[0] * side, r[1] * side, 0.6 + 0.2 * Math.sin(t * 1.5)];
    }
    stage.xray += ((xray && act !== 'show' ? 1 : 0) - stage.xray) * (1 - Math.exp(-8 * dt));
    if (!paused) stage.update(dt);
    stage.render();

    // Overlay: how much room is left between the ball and the arm.
    const c = stage.arm.clearance;
    const near = act === 'avoid' && c.distance < 0.3;
    root.classList.toggle('is-near', near);
    if (near) {
      const a = stage.project(c.onArm);
      const b = stage.project(c.onBall);
      line.setAttribute('x1', a.x.toFixed(1));
      line.setAttribute('y1', a.y.toFixed(1));
      line.setAttribute('x2', b.x.toFixed(1));
      line.setAttribute('y2', b.y.toFixed(1));
      label.textContent = `${Math.max(0, Math.round(c.distance * 1000))} mm`;
      const ball = stage.project(stage.ball.p, BALL_RADIUS);
      label.style.transform = `translate(${ball.x.toFixed(1)}px, ${(ball.y + ball.r + 8).toFixed(1)}px) translateX(-50%)`;
    }
    if (act === 'avoid') lean([stage.project(stage.ball.p, BALL_RADIUS)]);

    // Keep it smooth: lower the resolution first, then drop the reflection, then give up.
    if (force || now < 4000) return;
    frames++;
    if (elapsed > 0.024) slow++;
    if (frames >= 90) {
      if (slow > 45) {
        level++;
        if (level === 1) setRatio(Math.min(ratio, 1.25));
        else if (level === 2) {
          reflect = false;
          setRatio(1);
        } else stop();
      }
      frames = 0;
      slow = 0;
    }
  };
  stage.frame(shot);
  stage.update(0);
  stage.render();
  document.documentElement.classList.add('is-live');
  requestAnimationFrame(tick);
}
