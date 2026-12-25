/**
 * Draws the building behind the page. The HTML lays the building out; this module puts a 3D room
 * behind every window, so text, focus and links stay ordinary HTML and nothing depends on WebGL.
 *
 * Everything on the canvas is measured in page pixels, y down, from the canvas's top left corner.
 * Rooms are drawn one after the other into their windows, then the concrete goes over them.
 */
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Mesh,
  PCFShadowMap,
  Path,
  PerspectiveCamera,
  Scene,
  Shape,
  Vector3,
  WebGLRenderer,
  type IUniform,
  type ShaderMaterial,
  type Texture,
} from 'three';
import type { Act, RoomState } from './acts';
import { loadAssets, type Assets } from './assets';
import type { Calm } from './calm';
import { facadeMaterial, toneMapping } from './materials';
import { Rehearsal, type Part } from './rehearsal';
import { ACROSS, Room, type Canvas, type Eye, type Frame, type Framing, type Rect, type Sun } from './room';

const { abs, exp, hypot, max, min, log, PI, sin, cos } = Math;
/** How fast lamps go on and off: most of the way in 1 / LIGHT seconds. */
const LIGHT = 4;
const nextFrame = () => new Promise<number>((done) => requestAnimationFrame(done));
/** How many rooms are fetched at a time while the visitor looks around already. */
const AHEAD = 3;
/** After this time, a file holds up nobody else, ms. */
const LATE = 4000;
const clamp = (x: number, a = 0, b = 1) => min(max(x, a), b);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Cubic Bézier easing, as in CSS. */
export function bezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const at = (a: number, b: number, t: number) =>
    ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  return (x) => {
    let [lo, hi] = [0, 1];
    for (let i = 0; i < 18; i++) {
      const t = (lo + hi) / 2;
      if (at(x1, x2, t) < x) lo = t;
      else hi = t;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}
const EASE_IN = bezier(0.32, 0.72, 0, 1);
const EASE_OUT = bezier(0.3, 0.7, 0.1, 1);
const EASE_STEP = bezier(0.45, 0, 0.15, 1);

const ALL: Framing = { keep: [-1, 1], cut: 0 };
/** "-0.4,0.4" from a data attribute. */
function range(text: string | undefined): [number, number] | undefined {
  const [a, b] = (text ?? '').split(',').map(Number);
  return a !== undefined && b !== undefined && b > a ? [a, b] : undefined;
}

/** The crop of a window's still picture (src/styles/still.css), so that picture and scene line up. */
function framingOf(view: HTMLElement): Framing | undefined {
  const css = getComputedStyle(view.querySelector('img') ?? view);
  const [at, need, cut] = ['--at', '--need', '--cut'].map((name) => parseFloat(css.getPropertyValue(name)));
  if (at === undefined || !need || cut === undefined || Number.isNaN(at + need + cut)) return undefined;
  return { keep: [at - need / 2, at + need / 2], cut };
}
const blend = (a: Framing, b: Framing, t: number): Framing => {
  const to = b.wide ?? b.keep;
  return t <= 0
    ? a
    : t >= 1
      ? b
      : { keep: [mix(a.keep[0], to[0], t), mix(a.keep[1], to[1], t)], cut: mix(a.cut, b.cut, t) };
};

/** Concrete between two rooms when the camera passes from one to the other. */
const WALL = 14;
const ROOF = 20;
/** Thickness of the board that it sits on above the name, pixels. */
const BOARD = 3;
/** Longest step of the movements, seconds. */
const STEP = 0.1;
/** Height of the figure's seat in its own small scene, metres (tools/building/sets.py, `guide`). */
const SEAT = 0.46;

interface Slot {
  room: Room;
  element: HTMLElement;
  view: HTMLElement;
  /** Window in section pixels. */
  rect: Rect;
  /** What the window shows (from the CSS of its picture, which changes with the screen) and what the stage shows. */
  framing: Framing;
  onStage: Framing;
  special?: View | undefined;
  lamp: { on: boolean; seen: boolean };
  /** It has taken over from the still picture. */
  live: boolean;
  /** Seconds of its life so far. */
  time: number;
}
/** A camera of its own for a room, in metres. */
export interface View {
  /** Width of the picture and where its middle is, from the middle of the room. */
  width: number;
  x: number;
  /** Floor that is cut off at the bottom. */
  lift: number;
  /** Height of the eye and its distance from the window. */
  eye: [number, number];
}
/** Where a room is shown while the visitor is inside: `at` is where its subject goes. */
export interface Stage extends Rect {
  at: number;
}

export interface BuildingOptions {
  /** Of a new canvas. */
  context: WebGL2RenderingContext;
  /** Reports mistakes in programs; that holds up the page. */
  checked: boolean;
  section: HTMLElement;
  /** Everything that zooms with the facade. */
  facade: HTMLElement;
  sign: HTMLElement | null;
  reducedMotion: boolean;
  /** Fewer pixels and smaller textures. */
  small: boolean;
  /** How far the clip of a room is, in seconds, if one can be seen: the room carries on from there. */
  clipTime?: (key: string) => number | null;
  /** A room is ahead of its clip and waits for it. The clip has to stop at its end, or slow frames miss it. */
  onWait?: (key: string) => void;
  /** The room that the visitor has opened. */
  wanted?: () => string | null;
  /** A room takes over from its picture. */
  onRoom?: (key: string) => void;
  /** Finds the moments for the preparation. */
  calm: Calm;
  /** A room's lamp has just gone on. */
  onLamp?: (key: string) => void;
  /** A portion of the preparation is done. */
  onWork?: ((name: string, ms: number) => void) | undefined;
  /** The 3D view is over: this machine is too slow for it, or the browser took its graphics memory away. */
  onEnd?: (reason: 'slow' | 'lost') => void;
}

export class Building {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly slots: Slot[] = [];
  /** The figure beside the name, and where it sits (section pixels). */
  private guide: { room: Room; slot: HTMLElement; rect: Rect } | undefined;
  private seat: Rect | undefined;
  /** What it sits on; that would puzzle everybody without the figure. */
  private bench: Mesh[] = [];

  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera();
  private readonly sunLight = new DirectionalLight(0xffffff, 7);
  private readonly concrete: ShaderMaterial;
  private readonly steel: ShaderMaterial;
  private readonly posts: ShaderMaterial;
  private readonly sky: IUniform<Color> = { value: new Color() };
  private readonly neon: IUniform<Color> = { value: new Color(0, 0, 0) };
  private readonly frame = new Group();
  private readonly box = new BoxGeometry(1, 1, 1);

  private size = { w: 1, h: 1, section: 1 };
  private body: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private top = 0;
  private ratio: number;
  private look = { x: 0, y: 0, tx: 0, ty: 0 };
  private pointer: { x: number; y: number } | null = null;
  private hovered: Slot | undefined;

  private day = { goal: 0, now: 0, line: Infinity, lineNow: Infinity };
  private night = { goal: 0, now: 0 };
  private readonly sun: Sun = { direction: new Vector3(), color: new Color(), strength: 7 };

  private inside: Slot | undefined;
  private stage: Stage = { x: 0, y: 0, w: 1, h: 1, at: 0 };
  private entry = {
    value: 0,
    from: 0,
    to: 0,
    p: 1,
    time: 0,
    ease: EASE_IN,
    done: undefined as (() => void) | undefined,
  };
  private pass: {
    other: Slot;
    from: number;
    to: number;
    p: number;
    time: number;
    done?: (() => void) | undefined;
  } | null = null;
  private shift = 0;

  private running = false;
  private last = 0;
  private slow = 0;
  private stuck = 0;
  /** The tests draw in software, and want the 3D view however slow it is. */
  private readonly keep = !!document.documentElement.dataset['force3d'];
  private clock = 0;
  private turn = 0;

  static async create(options: BuildingOptions): Promise<Building> {
    const start = performance.now();
    const assets = await loadAssets(options.small);
    options.onWork?.('list of shapes', performance.now() - start);
    const building = new Building(options, assets);
    try {
      await building.open();
    } catch (error) {
      building.end('lost');
      throw error;
    }
    return building;
  }

  private constructor(
    private readonly options: BuildingOptions,
    private readonly assets: Assets,
  ) {
    this.ratio = min(window.devicePixelRatio, 2);
    this.canvas = options.context.canvas as HTMLCanvasElement;
    this.canvas.className = 'building__canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.renderer = new WebGLRenderer({ canvas: this.canvas, context: options.context });
    // asking a program for its mistakes waits until it is compiled
    this.renderer.debug.checkShaderErrors = options.checked;
    this.renderer.toneMapping = toneMapping;
    this.renderer.toneMappingExposure = 1.46;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.setClearColor(0, 0);
    this.renderer.autoClear = false;
    const { maps, meta } = assets;
    const light = { uSky: this.sky };
    const layer = meta.names['concrete_floor_02'] ?? 0;
    this.concrete = facadeMaterial(
      maps,
      { color: '#d9dad8', layer, size: 520, strength: layer ? 0.13 : 0, rough: 0.9 },
      light,
    );
    this.posts = facadeMaterial(
      maps,
      { color: '#8f918e', layer: 0, size: 1, strength: 0, rough: 0.8 },
      light,
    );
    this.steel = facadeMaterial(
      maps,
      { color: '#0d0d0d', layer: 0, size: 1, strength: 0, rough: 0.62, glow: this.neon },
      light,
    );
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.setScalar(options.small ? 1024 : 2048);
    this.sunLight.shadow.normalBias = 0.6;
    this.sunLight.shadow.camera.up.copy(ACROSS);
    this.scene.add(this.sunLight, this.sunLight.target, this.frame);
    options.section.prepend(this.canvas);
    this.canvas.addEventListener('webglcontextlost', () => this.end('lost'));
    this.rehearsal = new Rehearsal(this.renderer, assets, this.concrete);
  }
  /** Gives the page back to the still pictures, for good. */
  private end(reason: 'slow' | 'lost'): void {
    if (this.ended) return;
    this.ended = true;
    this.stop();
    this.options.calm.end();
    const { done } = this.entry;
    this.approach(null, 0);
    this.show(false);
    this.canvas.remove();
    this.renderer.dispose();
    if (reason === 'slow') this.renderer.forceContextLoss();
    this.options.onEnd?.(reason);
    // somebody may be waiting for a flight to finish
    done?.();
  }
  private ended = false;
  /** Rooms that take over in this frame, and look exactly like their clips in it. */
  private readonly fresh = new Set<Slot>();
  /** Fades the still pictures out or in. */
  private show(live: boolean): void {
    for (const slot of this.slots) {
      if (slot.live === live) continue;
      if (live && slot !== this.inside && !this.catchUp(slot)) {
        this.options.onWait?.(slot.room.key);
        continue;
      }
      if (live) this.fresh.add(slot);
      slot.live = live;
      slot.element.classList.toggle('is-live', live);
      if (live) this.options.onRoom?.(slot.room.key);
    }
    this.guide?.slot.closest('[data-guide]')?.classList.toggle('is-live', live);
  }

  /** Lets a room live until it looks like its clip. False: the clip began again, and has to get there first. */
  private catchUp(life: Pick<Slot, 'room' | 'time'>): boolean {
    const { room, time } = life;
    const span = (this.options.clipTime?.(room.key) ?? time) - time;
    if (span < -0.05) return false;
    const steps = Math.ceil(span * 40);
    for (let i = 1; i <= steps; i++)
      room.act.update({
        t: time + (span * i) / steps,
        dt: span / steps,
        hover: false,
        inside: false,
        pointer: () => null,
        floor: () => null,
      });
    if (span > 0) life.time += span;
    return true;
  }

  // ---------------------------------------------------------------- opening

  /** Rooms that still show their picture, with their place on the page; `guide` is the figure on the roof. */
  private readonly waiting = new Map<string, HTMLElement>();
  /** So many rooms are loaded at the same time. */
  private reach = AHEAD;
  /** Rooms whose files are here. */
  private readonly arrived = new Set<string>();
  private readonly rehearsal: Rehearsal;
  /** Drawings for the next frame that nobody should see: the frame goes over them. */
  private readonly unseen: (() => void)[] = [];
  /** Frames that say nothing about the speed of this machine, because of work on a room. */
  private busy = 0;
  private prepared = false;
  private others: Promise<void> | undefined;

  /**
   * Opens the rooms in sight. The rest follows in openAll(), while the visitor looks around already. All
   * of it goes to the graphics card in small portions; at once it would hold up the page.
   */
  private async open(): Promise<void> {
    const { assets, options, rehearsal, renderer, waiting } = this;
    for (const element of options.section.querySelectorAll<HTMLElement>('[data-room]')) {
      const key = element.dataset['room'] ?? '';
      // a room without a 3D set simply keeps its picture
      if (assets.meta.rooms[key] && element.querySelector('[data-window]')) waiting.set(key, element);
    }
    const figure = options.facade.querySelector<HTMLElement>('[data-figure]');
    if (figure && assets.meta.rooms['guide']) waiting.set('guide', figure);
    void this.measurePace();

    const count = options.small ? 2 : 4;
    const likely = this.nearest().slice(0, count);
    let arrived = false;
    const files = Promise.all([...assets.pictures, assets.load('sign')]);
    void Promise.allSettled([files, ...likely.map(assets.load)]).then(() => (arrived = true));
    // the programs of these rooms, and as many others as there is time for until the files are here
    await this.learn([null, ...likely].flatMap((key) => rehearsal.cast(key)));
    for (const part of rehearsal.all()) {
      if (arrived) break;
      await this.learn([part]);
    }
    const waited = performance.now();
    await files;
    options.onWork?.('waited for files', performance.now() - waited);
    for (const picture of assets.pictures) await this.upload(await picture);
    this.layout();
    this.updateLight(0);
    // the visitor may have moved on in the meantime
    for (let i = 0; i < count; i++) {
      const key = await this.next();
      if (key) await this.tryRoom(key);
    }
    const canvas = { w: this.size.w, h: this.size.h, ratio: renderer.getPixelRatio() };
    await this.portion('facade', () => this.hide(() => this.drawFrame(canvas, this.eye(), 1, 0, -this.top)));
    for (const slot of this.slots) await this.portion(`${slot.room.key}: catch up`, () => this.catchUp(slot));
    // the graphics card went away meanwhile: the still pictures stay
    if (this.ended) throw new Error('The 3D view ended before it began');
    this.prepared = true;
  }
  /** Opens the other rooms one by one: the one nearest to what the visitor sees comes first. */
  openAll(): Promise<void> {
    return (this.others ??= this.openOthers());
  }
  private async openOthers(): Promise<void> {
    while (!this.ended) {
      const key = await this.next();
      if (!key) break;
      await this.tryRoom(key);
      // Ordinary frames, which also tell whether this machine is fast enough: one that has trouble gets no
      // more work until that is clear.
      for (let i = 0; i < 2 || (i < 30 && this.stuck > 0 && !this.keep); i++) await nextFrame();
    }
    this.options.calm.end();
    this.rehearsal.end();
  }
  /** The nearest waiting room whose files are here: a slow one does not hold up the others. */
  private async next(): Promise<string | undefined> {
    const near = this.nearest().slice(0, this.reach);
    if (near.length === 0) return undefined;
    const files = near.map((key) =>
      this.assets.load(key).then(
        () => this.arrived.add(key),
        (error: unknown) => {
          console.warn(`The room "${key}" keeps its picture`, error);
          this.waiting.delete(key);
        },
      ),
    );
    for (const key of near) if (this.arrived.has(key)) return key;
    // when all of them wait for the same slow file, others get their turn
    const late = new Promise((done) => setTimeout(done, LATE)).then(() => {
      if (near.every((key) => this.waiting.has(key) && !this.arrived.has(key))) this.reach += AHEAD;
    });
    await Promise.race([...files, late]);
    return this.next();
  }
  private async tryRoom(key: string): Promise<void> {
    try {
      await this.furnish(key);
    } catch (error) {
      if (!this.ended) console.warn(`The room "${key}" keeps its picture`, error);
    }
  }
  /** The waiting rooms; first those that are nearest to what the visitor sees. */
  private nearest(): string[] {
    const wanted = this.options.wanted?.();
    const away = (element: HTMLElement) => {
      const { top, bottom } = element.getBoundingClientRect();
      return max(0, -bottom, top - window.innerHeight);
    };
    return [...this.waiting]
      .map(([key, element]) => ({ key, d: key === wanted ? -1 : away(element) }))
      .sort((a, b) => a.d - b.d)
      .map(({ key }) => key);
  }

  /** Builds one room and brings its shapes, shadows and programs to the graphics card. */
  private async furnish(key: string): Promise<void> {
    const { assets, options, renderer } = this;
    const spec = assets.meta.rooms[key];
    const element = this.waiting.get(key);
    this.waiting.delete(key);
    if (!spec || !element) return;
    for (const picture of await assets.load(key)) await this.upload(picture);
    await this.learn(this.rehearsal.cast(key));
    const outside = key === 'guide';
    const made: Room[] = [];
    await this.portion(`${key}: build`, () => {
      const room = new Room(key, spec, assets, outside);
      room.setShadow(outside ? 512 : options.small ? 768 : 1024);
      made.push(room);
    });
    const [room] = made;
    if (!room) return;
    const view = element.querySelector<HTMLElement>('[data-window]') ?? element;
    const life = { room, time: 0 };
    await this.portion(`${key}: catch up`, () => this.catchUp(life));
    // a small picture of the room brings everything there
    await this.portion(`${key}: draw`, () =>
      this.hide(() => {
        const [w, h] = [view.offsetWidth / 4, view.offsetHeight / 4];
        const rect = { x: 0, y: 0, w, h };
        const eye = { x: w / 2, y: h / 2, z: this.eye().z / 4 };
        const canvas = { w: this.size.w, h: this.size.h, ratio: renderer.getPixelRatio() };
        // tells the shadows about the light in this room; they would get programs for a room without any first
        renderer.compile(room.scene, room.camera);
        room.draw(renderer, canvas, { rect, eye, framing: ALL, at: eye.x }, this.sun, true);
      }),
    );
    if (this.ended) return;
    if (outside) {
      this.guide = { room, slot: element, rect: this.body };
      for (const part of this.bench) part.visible = true;
    } else
      this.slots.push({
        room,
        element,
        view,
        rect: { x: 0, y: 0, w: 1, h: 1 },
        framing: ALL,
        onStage: {
          keep: range(element.dataset['keep']) ?? [-0.5, 0.5],
          wide: range(element.dataset['wide']),
          cut: Number(element.dataset['cut'] ?? 0),
        },
        lamp: { on: false, seen: false },
        live: false,
        time: life.time,
      });
    this.measured((read) => this.place(read));
    const slot = this.slot(key);
    if (slot) this.lightRoom(slot, 0);
  }
  /** Compiles the programs that are new. */
  private async learn(parts: Part[]): Promise<void> {
    const { rehearsal, renderer } = this;
    const fresh = parts.filter((part) => rehearsal.isNew(part));
    const use = (name: string, mesh: Mesh) =>
      this.portion(`${name}: first use`, () => this.hide(() => rehearsal.draw(mesh)));
    if (renderer.extensions.has('KHR_parallel_shader_compile')) {
      // side by side, and the page goes on meanwhile
      const start = performance.now();
      const meshes = await Promise.all(fresh.map((part) => rehearsal.compile(part)));
      const names = fresh.map(({ name }) => name);
      if (names.length) this.options.onWork?.(`${names.join(', ')}: programs`, performance.now() - start);
      for (const [i, mesh] of meshes.entries()) await use(names[i] ?? '', mesh);
      return;
    }
    // one at a time: many in a row would keep the graphics card from drawing the page
    for (const part of fresh) {
      const meshes: Mesh[] = [];
      await this.portion(`${part.name}: program`, async () => meshes.push(await rehearsal.compile(part)));
      for (const mesh of meshes) await use(part.name, mesh);
    }
  }
  private readonly uploaded = new Set<Texture>();
  private async upload(picture: Texture): Promise<void> {
    if (this.uploaded.has(picture)) return;
    this.uploaded.add(picture);
    await this.portion('picture', () => this.renderer.initTexture(picture));
  }

  /** One portion of work, until the graphics card has done its part of it. */
  private async portion(name: string, work: () => unknown): Promise<void> {
    if (this.ended) throw new Error('The 3D view has ended');
    const took = await this.options.calm.portion(async () => {
      this.busy = Infinity;
      try {
        await work();
        await this.finished();
      } finally {
        this.busy = 1;
      }
    });
    this.options.onWork?.(name, took);
  }
  /** Draws something in a place where the next frame covers it. */
  private hide(draw: () => void): Promise<void> {
    return new Promise((done, fail) => {
      const task = () => {
        try {
          this.renderer.setScissorTest(true);
          if (!this.ended) draw();
          this.renderer.setScissorTest(false);
          done();
        } catch (error) {
          fail(error as Error);
        }
      };
      this.unseen.push(task);
      if (this.running) return;
      // nobody sees the canvas yet; or it is out of sight, but may come back at any moment
      if (this.prepared && !this.ended) this.draw(0);
      else this.drawUnseen();
    });
  }
  /** Waits until the graphics card has done its work so far, and for the next frame of the page. */
  private async finished(): Promise<void> {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const start = performance.now();
    // not for ever: a driver that never answers would leave the visitor with the still pictures
    const waiting = () =>
      fence &&
      performance.now() - start < 2000 &&
      gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.UNSIGNALED;
    do await nextFrame();
    while (!this.ended && waiting());
    gl.deleteSync(fence);
  }

  /** Seconds between two frames as this browser allows them; phones that save power draw 30 a second. */
  private pace = 0;
  /** Measures that before the 3D view draws anything itself. */
  private async measurePace(): Promise<void> {
    const steps: number[] = [];
    let last = await nextFrame();
    while (!this.prepared && !this.ended) {
      const now = await nextFrame();
      steps.push((now - last) / 1000);
      last = now;
    }
    // one of the quicker ones: the page is busy with the preparation
    this.pace = steps.sort((a, b) => a - b)[Math.floor(steps.length / 5)] ?? 0;
  }

  // ---------------------------------------------------------------- layout

  private slab(
    x: number,
    y: number,
    w: number,
    h: number,
    z0: number,
    z1: number,
    material: ShaderMaterial,
  ): Mesh {
    const mesh = new Mesh(this.box, material);
    mesh.scale.set(w, h, z1 - z0);
    mesh.position.set(x + w / 2, -(y + h / 2), (z0 + z1) / 2);
    return this.solid(mesh);
  }
  private solid(mesh: Mesh): Mesh {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.frame.add(mesh);
    return mesh;
  }

  /** Reads places on the page, in section pixels, as if nothing was zoomed. */
  private measured(work: (read: (e: Element) => Rect, height: number) => void): void {
    const { section, facade } = this.options;
    const keep = facade.style.transform;
    facade.style.transform = 'none';
    const origin = section.getBoundingClientRect();
    work((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
    }, origin.height);
    facade.style.transform = keep;
  }
  /** Moves the rooms to their windows. */
  private place(read: (e: Element) => Rect): void {
    for (const slot of this.slots) {
      slot.rect = read(slot.view);
      slot.framing = framingOf(slot.view) ?? slot.onStage;
    }
    if (!this.guide) return;
    const { room, slot } = this.guide;
    const { w, h } = room.spec;
    const seat = read(slot);
    // the slot is as high as the figure above its seat; its legs hang down below
    const scale = seat.h / (h - SEAT);
    this.guide.rect = { x: seat.x + (seat.w - w * scale) / 2, y: seat.y, w: w * scale, h: h * scale };
  }
  /** Reads the HTML layout and moves the 3D parts to it. */
  layout(): void {
    const { section, facade, sign } = this.options;
    this.measured((read, height) => {
      const vh = window.innerHeight;
      const h = Math.ceil(clamp(height, vh, vh * 1.4));
      this.size = { w: section.clientWidth, h, section: height };
      this.renderer.setPixelRatio(this.ratio);
      this.renderer.setSize(this.size.w, h);
      this.place(read);
      const seat = this.assets.meta.rooms['guide'] && facade.querySelector('[data-figure]');
      this.seat = seat ? read(seat) : undefined;
      const wall = facade.querySelector('[data-wall]');
      this.body = wall ? read(wall) : { ...this.body };
      this.buildFrame(sign ? read(sign) : null, read);
    });
    this.scroll();
    if (this.prepared && !this.running) this.draw(0);
  }

  private buildFrame(sign: Rect | null, read: (e: Element) => Rect): void {
    const { body } = this;
    for (const child of this.frame.children)
      if (child instanceof Mesh && child.geometry !== this.box && !child.userData['keep'])
        (child.geometry as ExtrudeGeometry).dispose();
    this.frame.clear();
    // one plate of concrete with a hole for every window
    const plate = new Shape();
    // the top goes on behind the parapet, so that no window touches the edge
    const [l, r, t, b] = [body.x, body.x + body.w, -body.y + ROOF / 2, -(body.y + body.h)];
    plate.moveTo(l, b).lineTo(r, b).lineTo(r, t).lineTo(l, t).lineTo(l, b);
    const holes = [...this.options.facade.querySelectorAll('[data-window]')].map(read);
    for (const w of holes) {
      const hole = new Path();
      hole
        .moveTo(w.x, -w.y)
        .lineTo(w.x + w.w, -w.y)
        .lineTo(w.x + w.w, -(w.y + w.h))
        .lineTo(w.x, -(w.y + w.h))
        .lineTo(w.x, -w.y);
      plate.holes.push(hole);
    }
    const lip = 9;
    const face = new ExtrudeGeometry(plate, {
      depth: lip + 5,
      bevelThickness: 1,
      bevelSize: 1,
      bevelOffset: -1,
      bevelSegments: 1,
    });
    const mesh = this.solid(new Mesh(face, this.concrete));
    mesh.position.z = -6;
    // a sill under every row of windows, and the edge of the roof
    const rows = new Map<number, Rect>();
    for (const w of holes) {
      const y = Math.round(w.y + w.h);
      const row = rows.get(y);
      const x = min(row?.x ?? w.x, w.x);
      rows.set(y, { x, y, w: max((row ? row.x + row.w : 0) - x, w.x + w.w - x), h: 4 });
    }
    for (const row of rows.values()) this.slab(row.x - 3, row.y, row.w + 6, row.h, 0, lip + 9, this.concrete);
    this.slab(body.x - 5, body.y - ROOF, body.w + 10, ROOF, -30, lip + 12, this.concrete);
    if (sign) this.buildSign(sign);
  }

  /** The name stands on the roof: real letters on a steel scaffold. */
  private buildSign(rect: Rect): void {
    const { sign } = this.assets.meta;
    const letters = this.solid(new Mesh(this.assets.mesh(sign.mesh), this.steel));
    letters.userData['keep'] = true;
    const cap = sign.cap * rect.w;
    const roof = this.body.y - ROOF;
    // on short posts at the front edge of the roof, where the parapet cannot hide it from below
    const base = roof - 8;
    letters.scale.setScalar(rect.w);
    letters.position.set(rect.x, -base, 4);
    const t = max(1, cap * 0.012);
    const rod = (x: number, y: number, w: number, h: number) =>
      this.slab(x, y, max(w, t), max(h, t), -16 - t, -16, this.posts);
    const n = 9;
    for (let i = 0; i <= n; i++)
      rod(rect.x + (rect.w * (i + 0.18)) / (n + 0.36), base - cap * 0.8, 0, roof - base + cap * 0.8);
    for (const y of [base - cap * 0.8, base - cap * 0.2]) rod(rect.x + 2, y, rect.w - 4, 0);
    // where the figure sits on the name, it has a board under it, on two posts
    const { seat } = this;
    const level = seat ? seat.y + seat.h : 0;
    if (!seat || level > base - cap * 0.9 || seat.x < rect.x) return;
    const [x, w] = [seat.x - 4, min(seat.w + 8, rect.x + rect.w - seat.x + 4)];
    this.bench = [
      this.slab(x, level, w, BOARD, -18, 9, this.posts),
      ...[x + 5, x + w - 5 - t].map((post) => rod(post, level + BOARD, 0, roof - level - BOARD)),
    ];
    for (const part of this.bench) part.visible = !!this.guide;
  }

  private viewport(): Rect {
    const r = this.options.section.getBoundingClientRect();
    return { x: -r.left, y: -r.top, w: this.size.w, h: window.innerHeight };
  }

  /** Keeps the canvas over the visible part of the section. */
  scroll(): void {
    const v = this.viewport();
    const { h, section } = this.size;
    const spare = h - v.h;
    let top: number;
    if (this.entry.value > 0) top = v.y - spare / 2;
    else {
      top = clamp(v.y - spare / 2, 0, max(0, section - h));
      // moving the canvas is not needed for every pixel
      if (abs(top - this.top) < spare / 5 && top !== 0 && top !== section - h) top = this.top;
    }
    this.top = top;
    this.canvas.style.transform = `translate(${v.x}px, ${top}px)`;
  }

  // ---------------------------------------------------------------- light

  /** `value`: 0 = morning, 1 = evening. `line`: below this height (section pixels) it is evening already. */
  setDay(value: number, line = Infinity): void {
    this.day.goal = clamp(value);
    this.day.line = line;
  }
  setNight(on: boolean, instant = false): void {
    this.night.goal = on ? 1 : 0;
    if (instant) this.night.now = this.night.goal;
  }
  private updateLight(dt: number): void {
    const { day, night, sun } = this;
    const follow = dt > 0 ? 1 - exp(-10 * dt) : 1;
    day.now += (day.goal - day.now) * follow;
    const line = min(day.line, this.size.section + 400);
    if (!isFinite(day.lineNow)) day.lineNow = line;
    day.lineNow += (line - day.lineNow) * follow;
    const move = dt > 0 ? dt / 0.9 : 1;
    night.now += clamp(night.goal - night.now, -move, move);
    const t = day.now;
    const n = step(0, 1, night.now);
    const az = mix(-52, 46, t) * (PI / 180);
    const el = mix(mix(25, 36, step(0, 0.35, t)), 9, step(0.35, 1, t)) * (PI / 180);
    sun.direction.set(sin(az) * cos(el), sin(el), cos(az) * cos(el));
    const warm = step(0.45, 1, t);
    sun.color.setRGB(1, mix(0.93, 0.62, warm), mix(0.84, 0.32, warm));
    sun.strength = 7 * (1 - n) * mix(1, 0.75, warm);
    this.sky.value
      .setRGB(0.66, 0.67, 0.665)
      .lerp(new Color(0.6, 0.575, 0.545), warm)
      .lerp(new Color(0.036, 0.0325, 0.028), n);
    this.neon.value.setRGB(1, 0.86, 0.66).multiplyScalar(n * 1.15);
    for (const slot of this.slots) this.lightRoom(slot, dt);
    if (this.guide) {
      const { uDay, uLamp, uGlow } = this.guide.room.uniforms;
      uDay.value
        .setRGB(0.8, 0.8, 0.8)
        .lerp(new Color(0.74, 0.57, 0.45), warm)
        .multiplyScalar(mix(1, 0.05, n));
      uLamp.value = uGlow.value = max(n, warm * 0.8);
    }
  }
  private lightRoom(slot: Slot, dt: number): void {
    const { lamp, rect, room } = slot;
    const n = step(0, 1, this.night.now);
    const middle = rect.y + rect.h / 2;
    const dusk = 1 - step(-rect.h * 0.5, rect.h * 0.6, this.day.lineNow - middle);
    const dark = max(dusk, n);
    const on = dark > (lamp.on ? 0.42 : 0.55);
    if (on !== lamp.on) {
      lamp.on = on;
      if (on && dt > 0) this.options.onLamp?.(room.key);
    }
    const rest = lamp.seen ? 0.3 : 0.1;
    const chosen = slot === this.inside || (slot === this.hovered && !this.inside);
    const goal = (on ? 1.25 : rest) * (chosen ? 1.35 : this.inside ? 0.6 : 1);
    // slowly enough that a row of rooms does not flash while somebody scrolls past
    const k = dt > 0 ? 1 - exp(-LIGHT * dt) : 1;
    const { uLamp, uGlow, uDay } = room.uniforms;
    uLamp.value += (goal - uLamp.value) * k;
    uGlow.value += ((on ? 1.05 : 0.7) * (chosen ? 1.15 : 1) - uGlow.value) * k;
    uDay.value
      .setRGB(1, 1, 1)
      .lerp(new Color(0.62, 0.46, 0.38), dusk)
      .multiplyScalar(mix(1, 0.05, n));
  }
  /** Direct sun in one room: the evening shadow takes it away from below. */
  private sunFor(slot: Slot): Sun {
    const { sun, day } = this;
    const left = step(-0.45, 0.45, (day.lineNow - slot.rect.y - slot.rect.h / 2) / slot.rect.h);
    return { ...sun, strength: sun.strength * left };
  }

  // ---------------------------------------------------------------- views

  private slot(key: string): Slot | undefined {
    return this.slots.find((s) => s.room.key === key);
  }
  has(key: string): boolean {
    return !!this.slot(key);
  }

  /** Flies into a room. `stage` is where the room goes, in viewport pixels. */
  enter(key: string, stage: Stage, done?: () => void): boolean {
    const slot = this.slot(key);
    if (!slot) return false;
    this.stage = stage;
    this.focus(slot);
    this.pass = null;
    this.shift = 0;
    this.go(1, stage.w < 600 ? 0.62 : 0.76, EASE_IN, done);
    return true;
  }
  leave(done?: () => void): void {
    this.pass = null;
    this.go(0, this.stage.w < 600 ? 0.52 : 0.64, EASE_OUT, () => {
      this.focus(undefined);
      done?.();
    });
  }
  /** Walks through the wall into another room; `side` is 1 when it lies to the right. */
  walk(key: string, side: 1 | -1, done?: () => void): boolean {
    const next = this.slot(key);
    if (!next || !this.inside) return false;
    if (this.pass && this.pass.p < 1) this.arrive();
    const distance = this.stage.w + WALL;
    this.pass = {
      other: next,
      from: this.shift,
      to: -side * distance,
      p: 0,
      time: this.options.reducedMotion ? 0 : 0.52,
      done,
    };
    this.start();
    return true;
  }
  private arrive(): void {
    const { pass } = this;
    if (!pass) return;
    this.focus(pass.other);
    this.pass = null;
    this.shift = 0;
    pass.done?.();
  }
  /**
   * Follows a finger or a native swipe: the room `key` stands `dx` pixels beside the stage, and
   * `neighbour` can be seen behind the wall on the side that opens.
   */
  track(key: string, neighbour: string | null, dx: number): void {
    const slot = this.slot(key);
    if (!slot) return;
    if (slot !== this.inside) this.focus(slot);
    if (this.entry.p >= 1 && this.entry.value < 1) this.entry.value = 1;
    this.pass = null;
    this.shift = dx;
    this.beside = neighbour ? this.slot(neighbour) : undefined;
  }
  /** Makes a room the one the visitor is in. */
  private focus(slot: Slot | undefined): void {
    const { small } = this.options;
    if (!small) this.inside?.room.setShadow(1024);
    if (!small) slot?.room.setShadow(2048);
    if (slot) slot.lamp.seen = true;
    this.inside = slot;
  }
  private beside: Slot | undefined;
  /** Rooms that the visitor sees from within the building, where nothing of the facade is in sight. */
  private indoors = new Set<Slot | undefined>();

  /** Frames a room in its own way, both in its window and on the stage. */
  setView(key: string, view: View | null): void {
    const slot = this.slot(key);
    if (slot) slot.special = view ?? undefined;
  }
  /** Where a point of a room (metres) is in the viewport, and how many pixels a metre is there. */
  project(key: string, x: number, y: number, z: number): { x: number; y: number; scale: number } | null {
    const slot = this.slot(key);
    if (!slot) return null;
    const p = slot.room.project(new Vector3(x, y, z));
    const v = this.viewport();
    return { x: p.x - v.x, y: p.y + this.top - v.y, scale: p.scale };
  }
  private frameOf(slot: Slot, rect: Rect, from: Eye, at: number): Frame {
    const view = slot.special;
    // From far below, a floor would hide what stands on it. So on the facade every room is seen from
    // about the height of its own middle, and only leans a little towards the real eye.
    const middle = rect.y + rect.h / 2;
    const lean = clamp((from.y - middle) / this.size.h, -0.6, 0.6);
    const eye = {
      ...from,
      y: mix(rect.y + rect.h * (0.44 + lean * 0.4), from.y, slot === this.inside ? this.entry.value : 0),
    };
    if (!view) {
      const e = slot === this.inside || this.entry.value >= 1 ? this.entry.value : 0;
      return { rect, eye, framing: blend(slot.framing, slot.onStage, e), at };
    }
    const { w, h } = slot.room.spec;
    const zoom = rect.w / view.width / max(rect.w / w, rect.h / h);
    const scale = rect.w / view.width;
    const x = (view.x * 2) / w;
    return {
      rect,
      framing: { keep: [x - 0.001, x + 0.001], cut: 0 },
      at,
      zoom,
      lift: view.lift,
      eye: {
        x: rect.x + rect.w / 2 + (eye.x - this.size.w / 2) * 0.5,
        y: rect.y + rect.h + (view.lift - view.eye[0]) * scale,
        z: view.eye[1] * scale,
      },
    };
  }

  /** Sets how far the camera is inside a room by hand, for example from the scroll position. */
  approach(key: string | null, value: number, stage?: Stage): void {
    const slot = key ? this.slot(key) : undefined;
    if (stage) this.stage = stage;
    const next = value > 0 ? slot : undefined;
    if (next !== this.inside) this.focus(next);
    this.entry = { ...this.entry, value, from: value, to: value, p: 1, time: 0, done: undefined };
    this.applyFacade();
  }
  /** Moves the stage without a flight, for example after a resize. */
  setStage(stage: Stage): void {
    this.stage = stage;
  }

  private go(to: number, time: number, easing: (x: number) => number, done?: () => void): void {
    this.entry = {
      value: this.entry.value,
      from: this.entry.value,
      to,
      p: 0,
      time: this.options.reducedMotion ? 0 : time,
      ease: easing,
      done,
    };
    this.start();
  }
  private advance(dt: number): void {
    const { entry, pass } = this;
    if (entry.p < 1) {
      entry.p = entry.time > 0 ? min(1, entry.p + dt / entry.time) : 1;
      // exactly at the goal in the end, or the facade would go on being drawn
      entry.value = entry.p >= 1 ? entry.to : mix(entry.from, entry.to, entry.ease(entry.p));
      this.applyFacade();
      if (entry.p >= 1) {
        const { done } = entry;
        entry.done = undefined;
        done?.();
        this.applyFacade();
      }
    }
    if (pass) {
      pass.p = pass.time > 0 ? min(1, pass.p + dt / pass.time) : 1;
      this.shift = pass.p >= 1 ? pass.to : mix(pass.from, pass.to, EASE_STEP(pass.p));
      if (pass.p >= 1) this.arrive();
    }
  }

  /** Where the entered room is right now, and how the facade around it is zoomed. */
  private zoom(): { rect: Rect; s: number; x: number; y: number } | null {
    const { inside, stage, top } = this;
    const e = this.entry.value;
    if (!inside || e <= 0) return null;
    const v = this.viewport();
    const from = { ...inside.rect, y: inside.rect.y - top };
    const to = { x: stage.x, y: stage.y + v.y - top, w: stage.w, h: stage.h };
    const size = (a: number, b: number) => exp(mix(log(a), log(b), e));
    const [w, h] = [size(from.w, to.w), size(from.h, to.h)];
    // move so that the middle travels in a straight line while the size changes evenly
    const k = abs(to.h - from.h) > 1 ? (h - from.h) / (to.h - from.h) : e;
    const cx = mix(from.x + from.w / 2, to.x + to.w / 2, k);
    const cy = mix(from.y + from.h / 2, to.y + to.h / 2, k);
    const s = h / from.h;
    return {
      rect: { x: cx - w / 2, y: cy - h / 2, w, h },
      s,
      x: cx - (from.x + from.w / 2) * s,
      y: cy - (from.y + from.h / 2) * s,
    };
  }
  /** The HTML labels move with the facade. */
  private applyFacade(): void {
    const { facade } = this.options;
    const zoom = this.zoom();
    if (!zoom) {
      facade.style.transform = facade.style.opacity = '';
      return;
    }
    const [x, y] = [facade.offsetLeft, facade.offsetTop - this.top];
    facade.style.transform = `translate(${zoom.x + x * (zoom.s - 1)}px, ${zoom.y + y * (zoom.s - 1)}px) scale(${zoom.s})`;
    facade.style.opacity = String(clamp(1 - this.entry.value * 2.2));
  }

  private eye(): Eye {
    const { look, body, size, top, stage } = this;
    const v = this.viewport();
    const wide = size.w >= 840;
    const out: Eye = {
      x: body.x + body.w * (0.5 + look.x * 0.16),
      y: v.y + v.h / 2 - top + look.y * body.w * 0.06,
      z: body.w * (wide ? 2.3 : 2.1),
    };
    const e = this.entry.value;
    if (e <= 0) return out;
    const z = max(stage.w, stage.h * 1.5) * 1.3;
    const near: Eye = {
      x: stage.x + stage.w * (0.5 + look.x * 0.2),
      y: stage.y + v.y - top + stage.h * (0.46 + look.y * 0.08),
      z,
    };
    return { x: mix(out.x, near.x, e), y: mix(out.y, near.y, e), z: exp(mix(log(out.z), log(near.z), e)) };
  }

  // ---------------------------------------------------------------- pointer

  /** Pointer in viewport pixels, or null when it leaves. Returns the room under it. */
  point(p: { x: number; y: number } | null): string | undefined {
    if (!p) {
      this.pointer = null;
      this.hovered = undefined;
      this.look.tx = this.look.ty = 0;
      return undefined;
    }
    const v = this.viewport();
    this.look.tx = (p.x / this.size.w) * 2 - 1;
    this.look.ty = (p.y / window.innerHeight) * 2 - 1;
    this.pointer = { x: p.x + v.x, y: p.y + v.y - this.top };
    this.pick();
    return this.hovered?.room.key;
  }
  private pick(): void {
    const p = this.pointer;
    this.hovered = p
      ? this.inside
        ? this.inside.room.covers(p)
          ? this.inside
          : undefined
        : this.slots.find((slot) => slot.room.covers(p))
      : undefined;
  }
  private pointing(slot: Slot): Pick<RoomState, 'pointer' | 'floor'> {
    const p = slot === this.hovered ? this.pointer : null;
    return {
      pointer: (depth) => p && slot.room.into(p, depth),
      floor: (height = 0) => p && slot.room.onto(p, height),
    };
  }
  poke(key: string): void {
    const slot = this.slot(key);
    if (slot) slot.room.act.poke?.(this.pointing(slot));
  }
  act(key: string): Act | undefined {
    return this.slot(key)?.room.act;
  }

  // ---------------------------------------------------------------- loop

  start(): void {
    if (this.running || this.ended) return;
    this.running = true;
    this.last = 0;
    this.renderer.setAnimationLoop((now) => this.tick(now));
  }
  stop(): void {
    this.running = false;
    this.renderer.setAnimationLoop(null);
    // somebody waits for these; a whole frame goes over them
    if (!this.unseen.length) return;
    if (this.ended) this.drawUnseen();
    else this.draw(0);
  }
  private drawUnseen(): void {
    for (const task of this.unseen.splice(0)) task();
  }
  private tick(now: number): void {
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    // seconds of jerky motion and of a slide show so far; better ones make up for them, and one long
    // frame says little. A phone that saves power draws 30 frames a second, however few pixels it gets.
    const count = (sum: number, limit: number) => (raw > limit ? sum + min(raw, 0.4) : max(0, sum - raw * 2));
    if (this.busy > 0) this.busy--;
    else {
      this.slow = count(this.slow, max(1 / 34, this.pace * 1.2));
      this.stuck = count(this.stuck, 1 / 16);
    }
    if (this.slow > 1.5 && this.ratio > 1) {
      // first fewer pixels
      this.ratio = max(1, this.ratio - 0.5);
      this.renderer.setPixelRatio(this.ratio);
      this.slow = this.stuck = 0;
    } else if (this.stuck > 3 && !this.keep) {
      // still a slide show: the pictures are better
      this.end('slow');
      return;
    }
    this.draw(min(raw, 0.05), min(raw, 0.3));
  }

  /** Renders one frame `dt` seconds after the last one. Flights go by the `real` time, so a slow machine is not kept waiting. */
  draw(dt: number, real = dt): void {
    this.clock += dt;
    this.turn++;
    this.advance(real);
    const k = 1 - exp(-5 * dt);
    this.look.x += (this.look.tx - this.look.x) * k;
    this.look.y += (this.look.ty - this.look.y) * k;
    this.scroll();
    this.drawUnseen();
    this.show(true);
    this.updateLight(dt);

    const { renderer, size, inside } = this;
    const canvas = { w: size.w, h: size.h, ratio: renderer.getPixelRatio() };
    const eye = this.eye();
    const zoom = this.zoom();
    const e = this.entry.value;
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    // rooms nobody looks at closely move and get new shadows only every other frame
    const turnOf = (slot: Slot) =>
      dt === 0 ||
      slot === inside ||
      slot === this.hovered ||
      (this.slots.indexOf(slot) + this.turn) % 2 === 0;
    // the room beside the open one, while it slides into the picture
    const other = this.pass?.other ?? (this.shift === 0 ? undefined : this.beside);
    // from the first moment of the flight back, the visitor is outside again
    const indoors = new Set(e > 0.5 && this.entry.to > 0.5 ? [inside, other] : []);
    const update = (slot: Slot, seconds: number) => {
      const chosen = slot === this.hovered || slot === inside;
      const span = chosen ? seconds : seconds * 2;
      // however slowly frames come, the robots move at their own speed; the springs need short steps
      const steps = max(1, Math.ceil(span / STEP));
      for (let i = 0; i < steps; i++) {
        slot.time += span / steps;
        slot.room.act.update({
          t: slot.time,
          dt: span / steps,
          hover: chosen,
          inside: slot === inside,
          indoors: indoors.has(slot),
          ...this.pointing(slot),
        });
      }
    };
    const act = (slot: Slot) => {
      if (this.options.reducedMotion && !indoors.has(slot) && slot !== inside && dt > 0) return;
      if (turnOf(slot) || this.fresh.has(slot)) update(slot, this.fresh.has(slot) ? 0 : real);
    };
    // a room that has slid out of the picture hears that it was left
    for (const slot of this.indoors) if (slot && slot !== inside && !indoors.has(slot)) update(slot, 0.1);
    this.indoors = indoors;

    if (e < 1) {
      const s = zoom?.s ?? 1;
      const place = (r: Rect): Rect => ({
        x: (zoom?.x ?? 0) + r.x * s,
        y: (zoom?.y ?? 0) + (r.y - this.top) * s,
        w: r.w * s,
        h: r.h * s,
      });
      const seen = (r: Rect) => r.y < size.h && r.y + r.h > 0 && r.x < size.w && r.x + r.w > 0;
      for (const slot of this.slots) {
        if (slot === inside || !slot.live) continue;
        const rect = place(slot.rect);
        if (!seen(rect)) continue;
        act(slot);
        slot.room.draw(
          renderer,
          canvas,
          this.frameOf(slot, rect, eye, rect.x + rect.w / 2),
          this.sunFor(slot),
          turnOf(slot),
        );
      }
      this.drawFrame(canvas, eye, s, zoom?.x ?? 0, (zoom?.y ?? 0) - this.top * s);
      if (this.guide) {
        const { room, slot, rect: seat } = this.guide;
        const rect = place(seat);
        if (seen(rect)) {
          room.act.update({
            t: this.clock,
            dt: this.options.reducedMotion ? 0 : dt,
            hover:
              (slot.closest('button')?.matches(':hover, :focus-visible') ?? false) ||
              slot.closest('.is-greeting') !== null,
            inside: false,
            pointer: () => (this.pointer ? room.into(this.pointer, -1) : null),
            floor: () => null,
          });
          renderer.clearDepth();
          room.draw(renderer, canvas, { rect, eye, framing: ALL, at: rect.x + rect.w / 2 }, this.sun, true);
        }
      }
    }
    if (inside && zoom) {
      const { stage } = this;
      const at = mix(zoom.rect.x + zoom.rect.w / 2, stage.at, e);
      const show = (slot: Slot, dx: number) => {
        act(slot);
        const rect = { ...zoom.rect, x: zoom.rect.x + dx };
        slot.room.draw(renderer, canvas, this.frameOf(slot, rect, eye, at + dx), this.sunFor(slot), true);
      };
      if (other || this.shift !== 0) {
        // the cut wall between the rooms
        renderer.setScissor(0, 0, size.w, size.h);
        renderer.setClearColor(this.wallColor, 1);
        renderer.clear();
        renderer.setClearColor(0, 0);
      }
      show(inside, this.shift);
      const side = this.pass ? -Math.sign(this.pass.to) : -Math.sign(this.shift);
      if (other && side) show(other, this.shift + side * (stage.w + WALL));
    }
    renderer.setScissorTest(false);
    this.fresh.clear();
    this.pick();
  }
  private readonly wallColor = new Color('#cfd0ce');

  /** The concrete, the sign and the sills, over the rooms. */
  private drawFrame(canvas: Canvas, eye: Eye, s: number, tx: number, ty: number): void {
    const { camera, renderer, sunLight, sun, body } = this;
    const [x, y, z] = [(eye.x - tx) / s, (eye.y - ty) / s, eye.z / s];
    const near = z * 0.3;
    const k = near / eye.z;
    camera.position.set(x, -y, z);
    camera.projectionMatrix.makePerspective(
      -eye.x * k,
      (canvas.w - eye.x) * k,
      eye.y * k,
      (eye.y - canvas.h) * k,
      near,
      z + 400,
      camera.coordinateSystem,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const v = this.viewport();
    const y0 = max(0, v.y - 100);
    const y1 = min(body.y + body.h, v.y + v.h + 100);
    const reach = hypot(body.w, max(200, y1 - y0)) / 2 + 40;
    sunLight.target.position.set(body.x + body.w / 2, -(y0 + y1) / 2, 0);
    sunLight.position.copy(sunLight.target.position).addScaledVector(sun.direction, 1500);
    // the stone stays neutral, also in the evening
    sunLight.color.copy(sun.color).lerp(new Color(1, 0.94, 0.87), 0.75);
    sunLight.intensity = sun.strength * 0.62;
    const c = sunLight.shadow.camera;
    c.left = c.bottom = -reach;
    c.right = c.top = reach;
    c.near = 1500 - reach - 100;
    c.far = 1500 + reach + 100;
    c.updateProjectionMatrix();
    renderer.setViewport(0, 0, canvas.w, canvas.h);
    renderer.setScissor(0, 0, canvas.w, canvas.h);
    renderer.clearDepth();
    renderer.render(this.scene, camera);
  }
}
