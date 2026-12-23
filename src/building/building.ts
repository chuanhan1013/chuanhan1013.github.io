/**
 * Draws the building behind the page. The HTML lays the building out; this module puts a 3D room
 * behind every window, so text, focus and links stay ordinary HTML and nothing depends on WebGL.
 *
 * One world unit is one CSS pixel. The plane z = 0 is the facade and always lines up with the page:
 * the projection is sheared around it (like looking through a window), so only what lies behind the
 * facade shifts with the viewer.
 */
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
  type IUniform,
  type Material,
  type MeshLambertMaterial,
  type Object3D,
} from 'three';
import { makeAct, type Act } from './acts';
import { loadAssets, meshOf, type Assets, type RoomSpec } from './assets';
import { fixedMaterial, frameMaterial, movingMaterial, roomLight, toneMapping, type RoomLight } from './materials';
import { Robot } from './robot';

const DEPTH = 2.6;
/** Height of the roof edge in pixels: hides the part of the top rooms above their windows. */
const ROOF = 24;
const SUN = new Vector3(-Math.sin(0.698) * Math.cos(0.471), Math.sin(0.471), Math.cos(0.698) * Math.cos(0.471));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

interface Room {
  key: string;
  element: HTMLElement;
  view: HTMLElement;
  spec: RoomSpec;
  group: Group;
  light: RoomLight;
  act: Act;
  /** Window in section pixels, y down. */
  rect: Rect;
  /** When this room's lamp follows a change of light (seconds). */
  delay: number;
}
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** What the viewer sees: `s` screen pixels per facade pixel around the facade point (cx, cy). */
interface View {
  cx: number;
  cy: number;
  s: number;
  ez: number;
}

export interface BuildingOptions {
  section: HTMLElement;
  /** Everything that zooms with the facade. */
  facade: HTMLElement;
  sign: HTMLElement;
  reducedMotion: boolean;
}

export class Building {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera();
  private readonly sun = new DirectionalLight(new Color(1, 0.93, 0.84), 7);
  private readonly sky: IUniform<Color> = { value: new Color(0.62, 0.68, 0.7) };
  private readonly frame = new Group();
  private readonly signGroup = new Group();
  private readonly concrete: MeshLambertMaterial;
  private readonly metal: MeshLambertMaterial;
  private readonly wall = new ShadowMaterial({ color: 0x10181c, opacity: 0.3 });
  private readonly rooms: Room[] = [];
  private readonly box = new BoxGeometry(1, 1, 1);

  private size = { w: 0, h: 0, section: 0 };
  private top = 0;
  private facadeRect: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private pixelRatio = Math.min(window.devicePixelRatio, 2);
  private started = performance.now();
  private last = 0;
  private slow = 0;
  private night = 0;
  private nightGoal = 0;
  private lightClock = 9;
  private look = { x: 0, y: 0, tx: 0, ty: 0 };
  private pointer: { x: number; y: number } | null = null;
  private hovered: Room | undefined;
  private inside: Room | undefined;
  private flight: { from: View; to: View; p: number; time: number; done?: () => void } | null = null;
  private view: View | null = null;
  private stage: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private running = false;

  static async create(options: BuildingOptions): Promise<Building> {
    const assets = await loadAssets();
    return new Building(options, assets);
  }

  private constructor(
    private readonly options: BuildingOptions,
    private readonly assets: Assets,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'building__canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = toneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.setClearColor(0, 0);
    this.camera.matrixAutoUpdate = true;

    this.sun.castShadow = true;
    const small = matchMedia('(max-width: 839px)').matches;
    this.sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.sun, this.sun.target);

    this.concrete = frameMaterial('#e4e7e8', this.sky);
    this.metal = frameMaterial('#17181a', this.sky);
    this.scene.add(this.frame, this.signGroup);
    for (const element of options.section.querySelectorAll<HTMLElement>('[data-room]')) this.addRoom(element);
    options.section.prepend(this.canvas);
    this.layout();
  }

  // ---------------------------------------------------------------- set-up

  private addRoom(element: HTMLElement): void {
    const key = element.dataset['room'] ?? '';
    const view = element.querySelector<HTMLElement>('.room__view');
    const spec = this.assets.meta.rooms[key];
    const source = this.assets.rooms.get(key);
    if (!view || !spec || !source) return;
    const light = roomLight();
    const group = new Group();
    const fixed = fixedMaterial(this.assets.maps, light);
    const moving = movingMaterial(spec.probe, light);
    const nodes = new Map<string, Object3D>();
    for (const child of source.children) {
      const name = child.name.slice(key.length);
      const found = meshOf(child);
      if (!found) continue;
      const still = name === 'static';
      let material: Material = still ? fixed : moving;
      if (spec.nodes[name]?.glass) {
        material = movingMaterial(spec.probe, light, 0.05);
        material.transparent = true;
        material.opacity = 0.35;
      }
      const mesh = new Mesh(found.geometry, material);
      mesh.applyMatrix4(found.matrix);
      mesh.castShadow = !material.transparent;
      mesh.receiveShadow = true;
      // the exporter may add a frame of its own around the geometry: keep it inside a clean pivot
      const pivot = new Group();
      child.updateMatrix();
      pivot.applyMatrix4(child.matrix);
      pivot.userData['size'] = pivot.scale.x;
      pivot.add(mesh);
      group.add(pivot);
      if (!still) nodes.set(name, pivot);
    }
    const robots = spec.robots.flatMap((r) => {
      const template = this.assets.robots.get(r.model);
      if (!template) return [];
      let material = moving;
      if (r.ghost) {
        material = movingMaterial(spec.probe, light, 0.3);
        material.color.set('#ff3b2a');
        material.emissive.set('#ff1c0c');
        material.emissiveIntensity = 0.9;
        material.transparent = true;
      }
      const robot = new Robot(template, material);
      robot.position.fromArray(r.t);
      robot.quaternion.fromArray(r.r);
      robot.scale.setScalar(r.s);
      robot.skin.castShadow = !r.ghost;
      robot.pose(r.q);
      group.add(robot);
      return [robot];
    });
    this.scene.add(group);
    const act = makeAct(key, { spec, nodes, robots, motions: this.assets.meta.motions });
    this.rooms.push({ key, element, view, spec, group, light, act, rect: { x: 0, y: 0, w: 1, h: 1 }, delay: 0 });
  }

  private slab(x: number, y: number, w: number, h: number, z0: number, z1: number, material: Material): Mesh {
    const mesh = new Mesh(this.box, material);
    mesh.scale.set(w, h, z1 - z0);
    mesh.position.set(x + w / 2, -(y + h / 2), (z0 + z1) / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.frame.add(mesh);
    return mesh;
  }

  /** Reads the HTML layout and moves the 3D parts to it. */
  layout(): void {
    const { section, facade, sign } = this.options;
    const keep = facade.style.transform;
    facade.style.transform = 'none';
    const origin = section.getBoundingClientRect();
    const read = (e: Element): Rect => {
      const r = e.getBoundingClientRect();
      return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
    };
    const w = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const h = Math.ceil(Math.min(Math.max(vh, origin.height), vh * 1.5));
    this.size = { w, h, section: origin.height };
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h);

    // the building: all floors, with the floor names only where they sit between the floors
    const floors = [...facade.querySelectorAll<HTMLElement>('.floor__rooms')].map(read);
    const [first, final] = [floors[0], floors[floors.length - 1]];
    if (!first || !final) return;
    const name = facade.querySelector('.floor__name');
    const over = name ? read(name) : first;
    const y0 = over.y + over.h <= first.y + 1 ? over.y : first.y;
    const body = { x: first.x, y: y0, w: first.w, h: final.y + final.h - y0 };
    this.facadeRect = body;
    this.frame.clear();
    let depth = 0;
    this.rooms.forEach((room, i) => {
      room.rect = read(room.view);
      const s = room.rect.w / room.spec.w;
      depth = Math.max(depth, s * DEPTH);
      room.group.scale.setScalar(s);
      room.group.position.set(room.rect.x + room.rect.w / 2, -(room.rect.y + room.rect.h), 0);
      room.delay = ((this.rooms.length - i) % 7) * 0.09 + (room.rect.y / Math.max(1, origin.height)) * 0.25;
    });
    // the frame: a plate over everything that is not a window
    const right = body.x + body.w;
    const bottom = body.y + body.h;
    const lip = 10;
    this.slab(body.x - 6, body.y - ROOF, body.w + 12, ROOF, -8, lip + 4, this.concrete);
    this.slab(body.x - 6, body.y - ROOF - 1, body.w + 12, 2, -depth - 8, 0, this.concrete);
    const windows = this.rooms.map((r) => r.rect);
    for (const floor of floors) {
      const row = windows.filter((r) => r.y >= floor.y - 1 && r.y < floor.y + floor.h);
      const levels = [...new Set(row.map((r) => Math.round(r.y)))].sort((a, b) => a - b);
      levels.forEach((y, i) => {
        const cells = row.filter((r) => Math.round(r.y) === y).sort((a, b) => a.x - b.x);
        const end = y + (cells[0]?.h ?? 0);
        const next = levels[i + 1] ?? floor.y + floor.h;
        this.slab(body.x, end, body.w, next - end, -8, lip, this.concrete);
        let x = body.x;
        for (const cell of [...cells, { x: right, y, w: 0, h: 0 }]) {
          if (cell.x - x > 0.5) this.slab(x, y, cell.x - x, end - y, -8, lip - 2, this.concrete);
          x = cell.x + cell.w;
        }
      });
      // floor names between the floors on narrow screens
      const above = floors.filter((f) => f.y < floor.y).pop();
      const from = above ? above.y + above.h : body.y;
      if (floor.y - from > 0.5) this.slab(body.x, from, body.w, floor.y - from, -8, lip, this.concrete);
    }
    // the body of the building, seen only by the shadow on the wall behind it
    const hull = this.slab(body.x, body.y, body.w, body.h, -depth - 8, -depth - 4, this.concrete);
    hull.receiveShadow = false;
    const behind = new Mesh(new PlaneGeometry(w * 3, origin.height * 3), this.wall);
    behind.position.set(w / 2, -origin.height / 2, -depth - 150);
    behind.receiveShadow = true;
    this.frame.add(behind);
    this.layoutSign(read(sign), body);
    this.wall.opacity = 0.3 * (1 - this.night);
    this.sun.shadow.normalBias = 0.9;
    facade.style.transform = keep;
    this.view = null;
    if (this.inside) this.view = this.viewOf(this.inside);
    this.scroll();
    this.fitShadow();
    if (bottom > 0 && !this.running) this.draw(0);
  }

  /** The name stands on the roof: real letters on a steel scaffold. */
  private layoutSign(rect: Rect, body: Rect): void {
    this.signGroup.clear();
    const { sign, meta } = this.assets;
    const letters = new Mesh(sign.geometry, this.metal);
    letters.applyMatrix4(sign.matrix);
    letters.castShadow = true;
    letters.receiveShadow = true;
    const holder = new Group();
    holder.add(letters);
    holder.scale.setScalar(rect.w);
    const cap = meta.sign.cap * rect.w;
    const roof = body.y - ROOF;
    const base = roof - Math.max(8, cap * 0.16);
    holder.position.set(rect.x, -base, -34);
    this.signGroup.add(holder);
    const rod = (x: number, y: number, w: number, h: number, z = -46) => {
      const mesh = new Mesh(this.box, this.metal);
      const t = Math.max(1.6, cap * 0.022);
      mesh.scale.set(Math.max(w, t), Math.max(h, t), t);
      mesh.position.set(x + w / 2, -(y + h / 2), z);
      mesh.castShadow = true;
      this.signGroup.add(mesh);
      return mesh;
    };
    const n = 12;
    const over = cap * 0.1;
    for (let i = 0; i <= n; i++) rod(rect.x + (rect.w * i) / n, base - cap - over, 0, roof - base + cap + over);
    for (const y of [base - cap - over, base - cap * 0.48, base + 3]) rod(rect.x - 4, y, rect.w + 8, 0);
  }

  // ---------------------------------------------------------------- views

  private viewport(): Rect {
    const r = this.options.section.getBoundingClientRect();
    return { x: -r.left, y: -r.top, w: this.size.w, h: window.innerHeight };
  }
  private overview(): View {
    const v = this.viewport();
    const wide = this.size.w >= 840;
    return { cx: v.x + v.w / 2, cy: v.y + v.h / 2, s: 1, ez: this.facadeRect.w * (wide ? 2.4 : 2.2) };
  }
  private viewOf(room: Room): View {
    const v = this.viewport();
    const { stage } = this;
    const { rect } = room;
    // fill the stage; the outer edges of a room may be cut a little
    const [across, down] = [stage.w / rect.w, stage.h / rect.h];
    const s = Math.min(Math.max(across, down), Math.min(across, down) * 1.22);
    // the point of the facade that ends up in the middle of the viewport
    return {
      cx: rect.x + rect.w / 2 + (v.w / 2 - (stage.x + stage.w / 2)) / s,
      cy: rect.y + rect.h / 2 + (v.h / 2 - (stage.y + stage.h / 2)) / s,
      s,
      ez: rect.w * 2.1,
    };
  }

  /** Flies into a room, or from room to room. `stage` is the free part of the viewport. */
  enter(key: string, stage: Rect, done?: () => void): boolean {
    const room = this.rooms.find((r) => r.key === key);
    if (!room) return false;
    const from = this.view ?? this.overview();
    this.stage = stage;
    this.inside = room;
    this.fly(from, this.viewOf(room), this.options.reducedMotion ? 0 : 1.15, done);
    return true;
  }
  leave(done?: () => void): void {
    if (!this.inside) return;
    const from = this.view ?? this.viewOf(this.inside);
    this.inside = undefined;
    this.fly(from, this.overview(), this.options.reducedMotion ? 0 : 0.9, () => {
      this.view = null;
      this.applyFacade();
      done?.();
    });
  }
  private fly(from: View, to: View, time: number, done?: () => void): void {
    this.flight = { from: { ...from }, to, p: 0, time, ...(done ? { done } : {}) };
    this.start();
  }
  private advance(dt: number): void {
    const { flight } = this;
    if (!flight) return;
    flight.p = flight.time > 0 ? Math.min(1, flight.p + dt / flight.time) : 1;
    const { from, to } = flight;
    const e = ease(flight.p);
    const hop = Math.abs(Math.log(to.s / from.s)) < 0.4 ? 1 - 0.3 * Math.sin(Math.PI * e) : 1;
    const s = Math.exp(mix(Math.log(from.s), Math.log(to.s), e)) * hop;
    // while zooming, move so that the target travels in a straight line on the screen
    const w = hop === 1 && from.s !== to.s ? (1 / s - 1 / from.s) / (1 / to.s - 1 / from.s) : e;
    this.view = { cx: mix(from.cx, to.cx, w), cy: mix(from.cy, to.cy, w), s, ez: mix(from.ez, to.ez, e) };
    this.applyFacade();
    if (flight.p >= 1) {
      this.flight = null;
      flight.done?.();
    }
  }
  /** The HTML labels move with the facade. */
  private applyFacade(): void {
    const { facade } = this.options;
    if (!this.view) {
      facade.style.transform = '';
      return;
    }
    const v = this.viewport();
    const { cx, cy, s } = this.view;
    const [x, y] = [facade.offsetLeft, facade.offsetTop];
    const tx = v.x + v.w / 2 - cx * s + x * (s - 1);
    const ty = v.y + v.h / 2 - cy * s + y * (s - 1);
    facade.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
  }

  /** Keeps the canvas over the visible part of the section. */
  scroll(): void {
    const v = this.viewport();
    const { h, section } = this.size;
    const spare = h - v.h;
    const zoomed = this.view !== null;
    let top = v.y - spare / 2;
    if (!zoomed) top = Math.min(Math.max(top, 0), Math.max(0, section - h));
    // redrawing is cheap, moving the canvas is not needed for every pixel
    if (zoomed || Math.abs(top - this.top) > spare / 4 || top === 0 || top === section - h) this.top = top;
    this.canvas.style.transform = `translate(${v.x}px, ${this.top}px)`;
  }

  private place(): void {
    const v = this.viewport();
    const view = this.view ?? this.overview();
    const { w, h } = this.size;
    // facade points at the canvas edges
    const x0 = view.cx + (v.x - (v.x + v.w / 2)) / view.s;
    const y0 = view.cy + (this.top - (v.y + v.h / 2)) / view.s;
    const x1 = x0 + w / view.s;
    const y1 = y0 + h / view.s;
    const { look, facadeRect } = this;
    const room = this.inside?.rect;
    const flight = this.flight ? ease(this.flight.p) : 1;
    const near = room ? flight : this.flight ? 1 - flight : 0;
    const wide = this.size.w >= 840;
    const home = {
      x: facadeRect.x + facadeRect.w / 2 + look.x * facadeRect.w * 0.16,
      y: (wide ? facadeRect.y + facadeRect.h * 0.5 : v.y + v.h / 2) + look.y * facadeRect.w * 0.06,
    };
    const eye = {
      x: mix(home.x, view.cx, near) + look.x * near * view.ez * 0.12,
      y: mix(home.y, view.cy, near) + look.y * near * view.ez * 0.06,
    };
    if (room && near > 0) {
      eye.x = mix(home.x, room.x + room.w / 2, near) + look.x * near * room.w * 0.34;
      eye.y = mix(home.y, room.y + room.h * 0.42, near) + look.y * near * room.h * 0.16;
    }
    const near0 = view.ez * 0.2;
    const k = near0 / view.ez;
    this.camera.position.set(eye.x, -eye.y, view.ez);
    this.camera.projectionMatrix.makePerspective(
      (x0 - eye.x) * k,
      (x1 - eye.x) * k,
      (eye.y - y0) * k,
      (eye.y - y1) * k,
      near0,
      view.ez + 2400,
      this.camera.coordinateSystem,
    );
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.eye.set(eye.x, -eye.y, view.ez);
  }
  private readonly eye = new Vector3();

  /** Sun shadows cover what is on screen, so they stay sharp up close. */
  private fitShadow(): void {
    const target = this.inside && !this.flight ? this.inside.rect : null;
    const v = this.viewport();
    const body = this.facadeRect;
    const y0 = Math.max(body.y - 140, v.y - 200);
    const y1 = Math.min(body.y + body.h, v.y + v.h + 200);
    const area = target ?? { x: body.x, y: y0, w: body.w, h: Math.max(200, y1 - y0) };
    const reach = Math.hypot(area.w, area.h) / 2 + (target ? target.w * 0.5 : body.w * 0.09);
    this.sun.target.position.set(area.x + area.w / 2, -(area.y + area.h / 2), target ? -target.w * 0.3 : -80);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN, 2000);
    const c = this.sun.shadow.camera;
    c.left = -reach;
    c.right = reach;
    c.top = reach;
    c.bottom = -reach;
    c.near = 2000 - reach - 700;
    c.far = 2000 + reach + 700;
    c.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- light

  setNight(on: boolean, instant = false): void {
    this.nightGoal = on ? 1 : 0;
    this.lightClock = instant ? 9 : 0;
    if (instant) this.night = this.nightGoal;
    this.start();
  }
  private updateLight(dt: number): void {
    this.lightClock += dt;
    this.night += (this.nightGoal - this.night) * (1 - Math.exp(-3.2 * dt));
    if (this.lightClock > 6) this.night = this.nightGoal;
    const n = this.night;
    this.sun.intensity = 7 * (1 - n) ** 1.5;
    this.sky.value.setRGB(mix(0.62, 0.035, n), mix(0.68, 0.04, n), mix(0.7, 0.05, n));
    this.wall.opacity = 0.3 * (1 - n);
    this.metal.emissive.setRGB(1, 0.94, 0.84).multiplyScalar(n * 0.95);
    for (const room of this.rooms) {
      const on = this.lightClock > room.delay ? this.nightGoal : 1 - this.nightGoal;
      const lamp = on ? 1.5 : 0.35;
      const lit = room === this.hovered || room === this.inside ? 1.25 : 1;
      const k = 1 - Math.exp(-9 * dt);
      room.light.lamp.value += (lamp * lit - room.light.lamp.value) * k;
      room.light.glow.value += ((on ? 1.1 : 0.6) - room.light.glow.value) * k;
      room.light.day.value = mix(1, 0.05, n) * (room === this.hovered ? 1.08 : 1);
    }
  }

  // ---------------------------------------------------------------- pointer

  /** Pointer in viewport pixels, or null when it leaves. Returns the room under it. */
  point(p: { x: number; y: number } | null): string | undefined {
    this.pointer = p;
    this.hovered = undefined;
    if (!p) {
      this.look.tx = this.look.ty = 0;
      return undefined;
    }
    this.look.tx = (p.x / this.size.w) * 2 - 1;
    this.look.ty = (p.y / window.innerHeight) * 2 - 1;
    const f = this.facadePoint(p);
    const inRoom = (r: Room) => f.x >= r.rect.x && f.x <= r.rect.x + r.rect.w && f.y >= r.rect.y && f.y <= r.rect.y + r.rect.h;
    this.hovered = this.inside ? (inRoom(this.inside) ? this.inside : undefined) : this.rooms.find(inRoom);
    return this.hovered?.key;
  }
  private facadePoint(p: { x: number; y: number }): Vector2 {
    const v = this.viewport();
    const view = this.view ?? this.overview();
    return new Vector2(view.cx + (p.x - v.w / 2) / view.s, view.cy + (p.y - v.h / 2) / view.s);
  }
  poke(key: string): void {
    this.rooms.find((r) => r.key === key)?.act.poke?.();
  }
  /** The pointer's line of sight, `depth` metres into the room. */
  private pointerIn(room: Room, depth: number): Vector3 | null {
    if (!this.pointer || this.hovered !== room) return null;
    const f = this.facadePoint(this.pointer);
    const s = room.group.scale.x;
    const k = (this.eye.z + depth * s) / this.eye.z;
    const { spec } = room;
    const x = (this.eye.x + (f.x - this.eye.x) * k - room.group.position.x) / s;
    const y = (this.eye.y + (-f.y - this.eye.y) * k - room.group.position.y) / s;
    const m = 0.22;
    return new Vector3(
      Math.min(Math.max(x, -spec.w / 2 + m), spec.w / 2 - m),
      Math.min(Math.max(y, m), spec.h - m),
      -depth,
    );
  }

  // ---------------------------------------------------------------- loop

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = 0;
    this.renderer.setAnimationLoop((now) => this.tick(now));
  }
  stop(): void {
    this.running = false;
    this.renderer.setAnimationLoop(null);
  }
  private tick(now: number): void {
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    // step down the resolution on slow machines, once it is clear that they are slow
    this.slow = raw > 1 / 34 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 45 && this.pixelRatio > 1) {
      this.pixelRatio = Math.max(1, this.pixelRatio - 0.5);
      this.renderer.setPixelRatio(this.pixelRatio);
      this.slow = 0;
    }
    this.draw(Math.min(raw, 0.05));
  }
  /** Renders one frame `dt` seconds after the last one. */
  draw(dt: number): void {
    const t = (performance.now() - this.started) / 1000;
    this.advance(dt);
    const k = 1 - Math.exp(-5 * dt);
    this.look.x += (this.look.tx - this.look.x) * k;
    this.look.y += (this.look.ty - this.look.y) * k;
    this.scroll();
    this.updateLight(dt);
    this.place();
    this.fitShadow();
    const v = this.viewport();
    for (const room of this.rooms) {
      const { rect } = room;
      const near = this.view !== null || (rect.y < v.y + v.h + 120 && rect.y + rect.h > v.y - 120);
      room.group.visible = near && (!this.inside || !!this.flight || Math.abs(rect.x - this.inside.rect.x) < rect.w * 2.2);
      if (!room.group.visible || (this.options.reducedMotion && dt > 0 && room !== this.inside)) continue;
      room.act.update({
        t,
        dt,
        hover: room === this.hovered || room === this.inside,
        pointer: (depth) => this.pointerIn(room, depth),
      });
    }
    this.renderer.render(this.scene, this.camera);
  }
}
