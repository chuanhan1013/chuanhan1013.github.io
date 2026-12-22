/**
 * The letters of the name are windows onto the projects: footage is painted inside the glyphs, in one
 * blue, so the name always reads as dark type on a light page. Scrolling moves through the stem of
 * the H until the blue fills the screen and becomes the ground of the work list.
 */
interface Pane {
  el: HTMLElement;
  ch: string;
  /** Glyph origin and cell, in CSS pixels from the top left of the pinned area. */
  x: number;
  y: number;
  w: number;
  top: number;
  h: number;
  image?: HTMLImageElement;
  video?: HTMLVideoElement;
  /** 0 → 1 while the letter rises into place. */
  rise: number;
  /** How much of the footage's own colour shows. */
  glow: number;
  fx: number;
  fy: number;
}

const BLUE = '#1b2cf0';
/** Multiplied with the footage: the blue, or for a lit letter a paler one that lets its colours through. */
const tint = (glow: number) =>
  `rgb(${[
    [27, 118],
    [44, 124],
    [240, 236],
  ]
    .map(([a = 0, b = 0]) => Math.round(a + (b - a) * glow))
    .join(' ')})`;
/** Seconds each letter stays lit when nobody points at one. */
const TURN = 2.4;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (t: number) => 1 - (1 - t) ** 4;

export function initWindows(): void {
  const hero = document.querySelector<HTMLElement>('[data-windows]');
  const pin = hero?.querySelector<HTMLElement>('.hero__pin');
  const canvas = hero?.querySelector('canvas');
  const name = hero?.querySelector<HTMLElement>('.hero__name');
  const caption = hero?.querySelector<HTMLElement>('[data-caption]');
  const ctx = canvas?.getContext('2d');
  const mask = document.createElement('canvas');
  const mctx = mask.getContext('2d');
  if (!hero || !pin || !canvas || !name || !caption || !ctx || !mctx) return;

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const save = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const panes: Pane[] = [...name.querySelectorAll<HTMLElement>('.hero__ch')].map((el) => {
    const [fx = 50, fy = 50] = (el.dataset['position'] ?? '50% 50%').split(' ').map((v) => parseFloat(v));
    return {
      el,
      ch: el.textContent ?? '',
      x: 0,
      y: 0,
      w: 0,
      top: 0,
      h: 0,
      rise: still ? 1 : 0,
      glow: 0,
      fx,
      fy,
    };
  });
  const lights = panes.filter((p) => p.el.dataset['href']);

  // ---- Geometry
  let W = 0;
  let H = 0;
  let ratio = 1;
  let font = '';
  /** Middle of the stem the page moves through, and the zoom at which it fills the screen. */
  let focus = { x: 0, y: 0 };
  let most = 60;

  const measure = () => {
    const style = getComputedStyle(name);
    const size = parseFloat(style.fontSize);
    font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
    W = pin.clientWidth;
    H = pin.clientHeight;
    ratio = Math.min(devicePixelRatio || 1, 2);
    for (const c of [canvas, mask]) {
      c.width = Math.round(W * ratio);
      c.height = Math.round(H * ratio);
    }
    mctx.font = font;
    const m = mctx.measureText('H');
    const origin = pin.getBoundingClientRect();
    for (const p of panes) {
      const box = p.el.getBoundingClientRect();
      p.x = box.left - origin.left;
      p.w = box.width;
      p.top = box.top - origin.top;
      p.h = box.height;
      const ascent = m.fontBoundingBoxAscent;
      p.y = p.top + (p.h - (ascent + m.fontBoundingBoxDescent)) / 2 + ascent;
    }
    const target = panes.find((p) => p.ch === 'H');
    if (!target) return;
    // Find the left stem of the H by looking at the glyph itself.
    const probe = document.createElement('canvas');
    probe.width = Math.ceil(size);
    probe.height = Math.ceil(size);
    const pc = probe.getContext('2d', { willReadFrequently: true });
    if (!pc) return;
    pc.font = font;
    pc.fillText('H', 0, size * 0.9);
    const row = pc.getImageData(0, Math.round(size * 0.35), probe.width, 1).data;
    let from = 0;
    while (from < probe.width && (row[from * 4 + 3] ?? 0) < 128) from++;
    let to = from;
    while (to < probe.width && (row[to * 4 + 3] ?? 0) >= 128) to++;
    const cap = m.actualBoundingBoxAscent;
    focus = { x: target.x + (from + to) / 2, y: target.y - cap / 2 };
    most = 1.1 * Math.max(W / Math.max(1, to - from), H / cap);
  };

  // ---- Footage: posters first, clips once the page has loaded.
  for (const p of lights) {
    if (!p.el.dataset['still']) continue;
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => (dirty = true);
    image.src = p.el.dataset['still'];
    p.image = image;
  }
  const loadClips = () => {
    for (const p of lights) {
      const src = p.el.dataset['video'];
      if (!src) continue;
      const video = document.createElement('video');
      Object.assign(video, { muted: true, loop: true, playsInline: true, preload: 'auto', src });
      p.video = video;
      if (visible) void video.play().catch(() => undefined);
    }
  };
  if (!still && !save) {
    if (document.readyState === 'complete') loadClips();
    else addEventListener('load', loadClips, { once: true });
  }

  // ---- Drawing
  let dirty = true;
  let visible = true;
  let zoom = 0;

  const draw = () => {
    const scale = Math.exp(zoom * Math.log(most));
    const t = zoom * zoom * (3 - 2 * zoom);
    const tx = focus.x + (W / 2 - focus.x) * t - focus.x * scale;
    const ty = focus.y + (H / 2 - focus.y) * t - focus.y * scale;

    // The letters, as a stencil.
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.clearRect(0, 0, mask.width, mask.height);
    mctx.font = font;
    for (const p of panes) {
      mctx.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * tx, ratio * ty);
      if (p.rise < 1) {
        mctx.save();
        mctx.beginPath();
        mctx.rect(p.x - p.h, p.top - p.h * 0.1, p.w + 2 * p.h, p.h * 1.12);
        mctx.clip();
      }
      mctx.fillText(p.ch, p.x, p.y + (1 - easeOut(p.rise)) * p.h);
      if (p.rise < 1) mctx.restore();
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = BLUE;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const footage = 1 - clamp((zoom - 0.25) / 0.35);
    if (footage > 0) {
      ctx.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * tx, ratio * ty);
      for (const p of lights) {
        const v = p.video;
        const media = v && v.readyState >= 2 ? v : p.image;
        if (!media) continue;
        const mw = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth;
        const mh = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight;
        if (!mw || !mh) continue;
        // Slightly enlarged, which also crops captions burnt into the edges of some clips.
        const k = 1.3 * Math.max(p.w / mw, p.h / mh);
        const sw = p.w / k;
        const sh = p.h / k;
        ctx.globalAlpha = footage;
        ctx.drawImage(
          media,
          ((mw - sw) * p.fx) / 100,
          ((mh - sh) * p.fy) / 100,
          sw,
          sh,
          p.x,
          p.top,
          p.w + 0.5,
          p.h,
        );
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = 1;
        ctx.fillStyle = tint(p.glow);
        ctx.fillRect(p.x, p.top, p.w + 0.5, p.h);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0);
  };

  // ---- Pointer: the letter under the cursor lights up and opens its project.
  let hover: Pane | undefined;
  const at = (event: MouseEvent) => {
    const box = pin.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    return zoom < 0.03
      ? lights.find((p) => x >= p.x && x < p.x + p.w && y > p.top + p.h * 0.12 && y < p.top + p.h * 0.9)
      : undefined;
  };
  name.addEventListener('pointermove', (event) => {
    hover = at(event);
    name.style.cursor = hover ? 'pointer' : '';
  });
  name.addEventListener('pointerleave', () => (hover = undefined));
  name.addEventListener('click', (event) => {
    const href = at(event)?.el.dataset['href'];
    if (href) location.href = href;
  });

  let lit: Pane | undefined;
  const light = (p: Pane | undefined) => {
    if (p === lit) return;
    lit = p;
    const d = p?.el.dataset;
    const strong = document.createElement('strong');
    strong.textContent = d?.['label'] ?? '';
    const span = document.createElement('span');
    span.textContent = d?.['result'] ?? '';
    caption.replaceChildren(strong, span);
    caption.classList.remove('is-new');
    void caption.offsetWidth; // restart the entrance
    caption.classList.add('is-new');
  };

  // ---- Loop
  measure();
  new ResizeObserver(() => {
    measure();
    dirty = true;
  }).observe(pin);
  void document.fonts?.ready.then(() => {
    measure();
    dirty = true;
    document.documentElement.classList.add('has-windows');
    if (still) {
      draw();
      // Posters arrive one by one; nothing else moves.
      lights.forEach((p) => p.image?.addEventListener('load', draw));
    } else requestAnimationFrame(tick);
  });
  new IntersectionObserver(([entry]) => {
    visible = !!entry?.isIntersecting;
    for (const p of lights) {
      if (visible) void p.video?.play().catch(() => undefined);
      else p.video?.pause();
    }
  }).observe(hero);

  let before = 0;
  let start = 0;
  let last = 0;
  const tick = (now: number) => {
    requestAnimationFrame(tick);
    if (!visible || document.hidden) return;
    start ||= now;
    const dt = clamp((now - (before || now)) / 1000, 0, 0.05);
    before = now;

    const run = hero.offsetHeight - H;
    const next = run > 0 ? clamp(-hero.getBoundingClientRect().top / run) : 0;
    if (next !== zoom) dirty = true;
    zoom = next;
    hero.style.setProperty('--zoom', zoom.toFixed(4));

    panes.forEach((p, i) => {
      const rise = clamp((now - start) / 1000 / 0.9 - i * 0.055);
      if (rise !== p.rise) dirty = true;
      p.rise = rise;
      const glow = p === lit && zoom < 0.03 ? 1 : 0;
      if (Math.abs(glow - p.glow) > 0.002) {
        p.glow += (glow - p.glow) * (1 - Math.exp(-6 * dt));
        dirty = true;
      }
    });
    const age = (now - start) / 1000 - 1.4;
    if (age > 0) light(hover ?? lights[Math.floor(age / TURN) % lights.length]);

    // Clips run at 12–25 frames a second, so 30 is plenty while nothing else moves.
    if (dirty || now - last > 32) {
      draw();
      last = now;
      dirty = false;
    }
  };
}
