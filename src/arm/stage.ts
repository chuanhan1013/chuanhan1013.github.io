/**
 * The 3D stage behind the home page: one Franka FR3 on a dark studio floor. It knows three acts:
 *   avoid   the ball is an obstacle and the whole arm keeps clear of it
 *   show    the arm holds a two-sided display and turns it over to show the next project
 *   follow  the tool follows the ball
 * Page logic (scrolling, pointer, copy) lives in src/scripts/stage.ts.
 */
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Fog,
  Group,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Quaternion,
  Scene,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ArmController, HOME, type Ball } from './controller';
import { CAPSULES, FLANGE, type Vec3 } from './model';
import { Screen, type ScreenMedia } from './screen';

export type Act = 'avoid' | 'show' | 'follow';

/** Where the camera looks and where that point lands on the page. */
export interface Shot {
  target: Vec3;
  /** Degrees around the arm (0 looks along −x, 90 looks along −y) and above the floor. */
  azimuth: number;
  elevation: number;
  /** Pixels per metre at the target. */
  scale: number;
  /** Position of the target on the canvas, in pixels. */
  x: number;
  y: number;
}

const PAPER = 0x0a0a0b;
const SIGNAL = 0x2a4bff;
const FOV = 24;
export const BALL_RADIUS = 0.055;
/** Joint pose that holds the display: flange pointing down at x = 0.5 m, z = 0.72 m. */
const HOLD = [0, -0.073, 0, -1.4, 0, 1.327, 0];
/** Joint 7 for the two sides of the display (half a turn apart). */
const SIDE = [-1.5, -1.5 + Math.PI] as const;
const PANEL = { w: 0.7, h: 0.4375, d: 0.014, r: 0.018 };
const STEP = 1 / 120;

const deg = Math.PI / 180;
const viewDirection = (azimuth: number, elevation: number) =>
  new Vector3(
    Math.cos(azimuth * deg) * Math.cos(elevation * deg),
    Math.sin(azimuth * deg) * Math.cos(elevation * deg),
    Math.sin(elevation * deg),
  );

/** A dark room with softboxes, turned into an environment map for the reflections. */
function studio(renderer: WebGLRenderer) {
  const room = new Scene();
  room.add(new Mesh(new BoxGeometry(12, 12, 12), new MeshBasicMaterial({ color: 0x08080a, side: BackSide })));
  const box = (w: number, h: number, x: number, y: number, z: number, power: number, tint = 0xffffff) => {
    const m = new Mesh(
      new PlaneGeometry(w, h),
      new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(power) }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  box(5, 2.4, 0.5, 0.5, 5.4, 9);
  box(1.1, 6, 3.6, 4.2, 1.5, 7);
  box(0.8, 6, -5, 2, 1, 5, 0xcfd8ff);
  box(0.7, 5, 2, -5, 1.5, 6, 0xdfe6ff);
  const pmrem = new PMREMGenerator(renderer);
  const map = pmrem.fromScene(room, 0.02).texture;
  pmrem.dispose();
  return map;
}

function roundedShape(w: number, h: number, r: number): Shape {
  const s = new Shape();
  const x = w / 2;
  const y = h / 2;
  s.moveTo(-x + r, -y).lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.absarc(-x + r, -y + r, r, Math.PI, 1.5 * Math.PI, false);
  return s;
}

/** A rounded rectangle whose texture coordinates span its full width and height. */
function roundedRect(w: number, h: number, r: number): ShapeGeometry {
  const g = new ShapeGeometry(roundedShape(w, h, r), 8);
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}

/** Glass-like shell: bright at the silhouette, clear in the middle. */
const shellMaterial = () =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { color: { value: new Color(SIGNAL) }, power: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV;
      void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 color; uniform float power; varying vec3 vN; varying vec3 vV;
      void main() { float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(color * (0.10 + 1.5 * f * f * f) * power, 1.0); }`,
  });

export class Stage {
  readonly arm = new ArmController();
  readonly ball: Ball = { p: [0.5, 0.9, 0.7], v: [0, 0, 0], r: BALL_RADIUS };
  act: Act = 'avoid';
  /** 0…1: how visible the collision model is. */
  xray = 0;
  /** Where the ball wants to go. */
  ballGoal: Vec3 = [0.5, 0.9, 0.7];
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.1, 40);
  private readonly links: Object3D[] = [];
  private readonly mirror = new Group();
  private readonly mirrorLinks: Object3D[] = [];
  private readonly shells: Mesh<CapsuleGeometry, ShaderMaterial>[] = [];
  private readonly body: MeshPhysicalMaterial[] = [];
  private readonly ballMesh: Mesh;
  private readonly ballMirror: Mesh;
  private readonly ballLight = new PointLight(0x4a66ff, 0, 1.6, 1.6);
  private readonly panel = new Group();
  private readonly panelMirror = new Group();
  private readonly screens: [Screen, Screen];
  private side: 0 | 1 = 0;
  private queued: ScreenMedia | null = null;
  private shown: ScreenMedia | null = null;
  private loading = false;
  private panelSize = 0;
  private ballSize = 0;
  private time = 0;
  private debt = 0;
  private width = 1;
  private height = 1;
  private shot: Shot | null = null;

  private constructor(canvas: HTMLCanvasElement, renderer: WebGLRenderer) {
    this.renderer = renderer;
    void canvas;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.setClearColor(PAPER, 1);
    this.scene.fog = new Fog(PAPER, 5.2, 9.5);
    this.scene.environment = studio(renderer);
    this.scene.environmentIntensity = 0.5;
    this.camera.up.set(0, 0, 1);

    const key = new DirectionalLight(0xffffff, 1.0);
    key.position.set(0.4, 2.2, 3.6);
    const rim = new DirectionalLight(0xb9c6ff, 0.9);
    rim.position.set(-2.4, -1.6, 2.2);
    this.scene.add(key, rim, this.ballLight);

    // Polished floor: a mirrored copy of the arm under a nearly opaque disc.
    this.mirror.scale.z = -1;
    this.scene.add(this.mirror);
    const floor = new Mesh(
      new CircleGeometry(9, 64),
      new MeshStandardMaterial({
        color: 0x040405,
        roughness: 0.7,
        metalness: 0,
        transparent: true,
        opacity: 0.9,
        envMapIntensity: 0.05,
        dithering: true,
      }),
    );
    floor.renderOrder = 1;
    this.scene.add(floor);

    const ballMaterial = new MeshPhysicalMaterial({
      color: 0x1c37d8,
      emissive: SIGNAL,
      emissiveIntensity: 0.55,
      roughness: 0.22,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
    });
    this.ballMesh = new Mesh(new SphereGeometry(BALL_RADIUS, 48, 32), ballMaterial);
    this.ballMirror = new Mesh(this.ballMesh.geometry, ballMaterial);
    this.scene.add(this.ballMesh);
    this.mirror.add(this.ballMirror);

    for (const c of CAPSULES) {
      const a = new Vector3(...c.a);
      const b = new Vector3(...c.b);
      const axis = b.clone().sub(a);
      const mesh = new Mesh(new CapsuleGeometry(c.r, axis.length(), 14, 36), shellMaterial());
      mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize());
      mesh.position.copy(a.add(b).multiplyScalar(0.5));
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.shells.push(mesh);
    }

    this.screens = [new Screen(PANEL.w / PANEL.h), new Screen(PANEL.w / PANEL.h)];
  }

  static async create(canvas: HTMLCanvasElement, model: string, force = false): Promise<Stage> {
    // Without a GPU the page keeps its still picture: a slow robot is worse than none.
    const context = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: !force,
    });
    if (!context) throw new Error('WebGL 2 is not available');
    const info = context.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER));
    if (!force && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu))
      throw new Error(`no GPU (${gpu})`);
    const stage = new Stage(canvas, new WebGLRenderer({ canvas, context, antialias: true }));
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const { scene } = await loader.loadAsync(model);
    stage.build(scene);
    // Compile the shaders off the main thread where the browser can.
    await stage.renderer.compileAsync(stage.scene, stage.camera);
    return stage;
  }

  private build(model: Object3D): void {
    const make = (color: number, roughness: number, clearcoat: number) => {
      const m = new MeshPhysicalMaterial({ color, roughness, clearcoat, clearcoatRoughness: 0.25 });
      this.body.push(m);
      return m;
    };
    const white = make(0xcfd0d2, 0.34, 0.6);
    const black = make(0x17171a, 0.42, 0.2);
    const looks: Record<string, Material> = {
      white,
      black,
      gray: make(0xb9bbc0, 0.4, 0.2),
      red: make(0x2b2b30, 0.45, 0.2),
      button_red: black,
      button_green: black,
      button_blue: black,
    };
    for (let i = 0; i < 8; i++) {
      const link = new Group();
      const node = model.getObjectByName(`link${i}`);
      if (node) {
        node.traverse((child) => {
          if (child instanceof Mesh) child.material = looks[(child.material as Material).name] ?? white;
        });
        link.add(node);
      }
      link.matrixAutoUpdate = false;
      this.links.push(link);
      this.scene.add(link);
      const twin = link.clone(true);
      twin.matrixAutoUpdate = false;
      this.mirrorLinks.push(twin);
      this.mirror.add(twin);
    }
    this.shells.forEach((mesh, i) => this.links[CAPSULES[i]?.link ?? 0]?.add(mesh));
    this.buildPanel();
  }

  /** The display hangs from the flange; joint 7 turns it about its vertical axis. */
  private buildPanel(): void {
    const frame = new MeshPhysicalMaterial({
      color: 0x0d0d0f,
      roughness: 0.35,
      metalness: 0.6,
      clearcoat: 0.6,
    });
    const metal = new MeshStandardMaterial({ color: 0x8d9098, roughness: 0.3, metalness: 1 });
    const { w, h, d } = PANEL;
    const edge = new ExtrudeGeometry(roundedShape(w + 0.014, h + 0.014, PANEL.r + 0.007), {
      depth: d - 0.004,
      bevelSize: 0.002,
      bevelThickness: 0.002,
      bevelSegments: 2,
      curveSegments: 8,
    });
    edge.translate(0, 0, -(d - 0.004) / 2);
    const slab = new Mesh(edge, frame);
    const mount = new Mesh(new CylinderGeometry(0.024, 0.03, 0.05, 32), metal);
    mount.position.y = h / 2 + 0.03;
    const bar = new Mesh(new BoxGeometry(0.2, 0.014, 0.026), metal);
    bar.position.y = h / 2 + 0.01;
    this.panel.add(slab, mount, bar);
    const glass = roundedRect(w, h, PANEL.r);
    this.screens.forEach((screen, i) => {
      const face = new Mesh(glass, screen.material);
      face.position.z = (i ? -1 : 1) * (d / 2 + 0.0012);
      face.rotation.y = i ? Math.PI : 0;
      this.panel.add(face);
    });
    this.panelMirror.add(...this.panel.children.map((c) => c.clone()));
    this.links[7]?.add(this.panel);
    this.mirrorLinks[7]?.add(this.panelMirror);
    this.aimPanel(60);
  }

  /** Mounts the display so that side 0 faces a camera at `azimuth` when joint 7 is at SIDE[0]. */
  aimPanel(azimuth: number): void {
    const probe = new ArmController();
    probe.q.set(HOLD);
    probe.q[6] = SIDE[0];
    probe.settle(0, probe.q);
    const t = probe.frames[7] as Float64Array;
    const rotation = new Matrix4().set(
      t[0] as number, t[1] as number, t[2] as number, 0,
      t[4] as number, t[5] as number, t[6] as number, 0,
      t[8] as number, t[9] as number, t[10] as number, 0,
      0, 0, 0, 1,
    ); // prettier-ignore
    const normal = new Vector3(Math.cos(azimuth * deg), Math.sin(azimuth * deg), 0);
    const up = new Vector3(0, 0, 1);
    const basis = new Matrix4().makeBasis(new Vector3().crossVectors(up, normal), up, normal);
    const local = rotation.invert().multiply(basis);
    const q = new Quaternion().setFromRotationMatrix(local);
    for (const group of [this.panel, this.panelMirror]) {
      group.quaternion.copy(q);
      group.position.set(0, 0, FLANGE[2]);
    }
  }

  resize(width: number, height: number, ratio: number): void {
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
  }

  /** Points the camera. The target lands at (x, y) on the canvas at the given scale. */
  frame(shot: Shot): void {
    this.shot = shot;
    const { width: w, height: h, camera } = this;
    const distance = h / (2 * Math.tan((FOV * deg) / 2) * shot.scale);
    const target = new Vector3(...shot.target);
    camera.position.copy(target).addScaledVector(viewDirection(shot.azimuth, shot.elevation), distance);
    camera.lookAt(target);
    camera.aspect = w / h;
    camera.near = Math.max(0.05, distance - 3);
    camera.far = distance + 14;
    const fog = this.scene.fog as Fog;
    fog.near = distance + 0.4;
    fog.far = distance + 2.6;
    camera.setViewOffset(w, h, w / 2 - shot.x, h / 2 - shot.y, w, h);
    camera.updateMatrixWorld();
  }

  /** Canvas pixels and radius in pixels of a point in the scene. */
  project(p: Vec3, radius = 0): { x: number; y: number; r: number } {
    const v = new Vector3(...p);
    const depth = v.distanceTo(this.camera.position);
    v.project(this.camera);
    return {
      x: ((v.x + 1) / 2) * this.width,
      y: ((1 - v.y) / 2) * this.height,
      r: (radius * this.height) / (2 * Math.tan((FOV * deg) / 2) * depth),
    };
  }

  /** The point under a canvas pixel, on the upright plane through `through` that faces the camera. */
  unproject(x: number, y: number, through: Vec3): Vec3 {
    const p = new Vector3((x / this.width) * 2 - 1, 1 - (y / this.height) * 2, 0.5).unproject(this.camera);
    const ray = p.sub(this.camera.position).normalize();
    const n = viewDirection(this.shot?.azimuth ?? 60, 0);
    const origin = new Vector3(...through);
    const t = origin.sub(this.camera.position).dot(n) / ray.dot(n);
    const hit = this.camera.position.clone().addScaledVector(ray, t);
    return [hit.x, hit.y, Math.max(hit.z, BALL_RADIUS + 0.01)];
  }

  /** Unit vector pointing right on the page, in the scene. */
  right(): Vec3 {
    const a = (this.shot?.azimuth ?? 60) * deg;
    return [-Math.sin(a), Math.cos(a), 0];
  }

  /** Puts a project on the display. The arm turns the display over to reveal it. */
  present(media: ScreenMedia): void {
    if ((this.queued ?? this.shown)?.src === media.src) return;
    this.queued = media;
  }

  private turn(): void {
    if (this.loading || !this.queued) return;
    if (this.shown && Math.abs((this.arm.q[6] as number) - SIDE[this.side]) > 0.5) return;
    const media = this.queued;
    this.queued = null;
    this.loading = true;
    const next = (this.shown ? 1 - this.side : this.side) as 0 | 1;
    void this.screens[next]
      .load(media)
      .catch(() => undefined)
      .then(() => {
        this.loading = false;
        this.shown = media;
        this.screens[this.side].idle();
        this.side = next;
        this.screens[next].play();
      });
  }

  /** Advances the scene by `dt` seconds. */
  update(dt: number): void {
    this.time += dt;
    this.debt = Math.min(this.debt + dt, 0.1);
    const { arm, ball } = this;
    while (this.debt >= STEP) {
      this.debt -= STEP;
      if (this.act === 'show') {
        this.turn();
        const t = this.time;
        const goal = [...HOLD];
        const swing = SIDE[this.side] - (arm.q[6] as number);
        goal[0] = 0.02 * Math.sin(t * 0.6) + 0.035 * swing;
        goal[1] = (HOLD[1] as number) + 0.012 * Math.sin(t * 0.8) + 0.03 * Math.abs(swing);
        goal[5] = (HOLD[5] as number) + 0.02 * Math.sin(t * 0.7 + 1);
        goal[6] = SIDE[this.side];
        arm.settle(STEP, goal, 38);
      } else {
        const follow = this.act === 'follow';
        arm.chase(ball, this.ballGoal, STEP, follow ? 1.8 : 1.35);
        const t = this.time;
        let target: Vec3 = [
          0.5 + 0.04 * Math.sin(t * 0.5),
          0.17 * Math.sin(t * 0.62),
          0.46 + 0.07 * Math.sin(t * 0.9),
        ];
        if (follow) {
          // Reach for the ball, but stop a hand's width short of it.
          const from: Vec3 = [0, 0, 0.42];
          const d = ball.p.map((x, i) => x - (from[i] as number)) as Vec3;
          const l = Math.hypot(...d) || 1;
          const reach = Math.min(l - BALL_RADIUS - 0.12, 0.72);
          target = d.map((x, i) => (from[i] as number) + (x / l) * reach) as Vec3;
          target[2] = Math.max(target[2], 0.14);
        }
        arm.step(STEP, target, ball, HOME);
        arm.measure(ball);
      }
    }
    const ease = 1 - Math.exp(-7 * dt);
    this.panelSize += ((this.act === 'show' && this.shown ? 1 : 0) - this.panelSize) * ease;
    this.ballSize += ((this.act === 'show' ? 0 : 1) - this.ballSize) * ease;
    this.screens.forEach((screen) => screen.update(dt));
    this.pose();
  }

  private pose(): void {
    this.links.forEach((link, i) => {
      const t = this.arm.frames[i] as Float64Array;
      const n = (k: number) => t[k] as number;
      link.matrix.set(n(0), n(1), n(2), n(3), n(4), n(5), n(6), n(7), n(8), n(9), n(10), n(11), 0, 0, 0, 1);
      link.matrixWorldNeedsUpdate = true;
      const twin = this.mirrorLinks[i];
      if (twin) {
        twin.matrix.copy(link.matrix);
        twin.matrixWorldNeedsUpdate = true;
      }
    });
    // The display unrolls downwards from its mount.
    const s = Math.max(this.panelSize, 0.0001);
    for (const group of [this.panel, this.panelMirror]) {
      group.visible = this.panelSize > 0.01;
      group.scale.set(0.35 + 0.65 * s, s, 1);
      group.position.z = FLANGE[2] + (PANEL.h / 2 + 0.05) * s;
    }
    for (const mesh of [this.ballMesh, this.ballMirror]) {
      mesh.visible = this.ballSize > 0.01;
      mesh.position.set(...this.ball.p);
      mesh.scale.setScalar(Math.max(this.ballSize, 0.001));
    }
    this.ballLight.position.set(...this.ball.p);
    this.ballLight.intensity = 1.5 * this.ballSize;

    // Collision model: glowing capsules, brightest where the ball is closest.
    const near = this.act === 'show' ? -1 : this.arm.clearance.capsule;
    this.shells.forEach((mesh, i) => {
      mesh.visible = this.xray > 0.01;
      const power = mesh.material.uniforms['power'];
      if (power) power.value += ((i === near ? 2.6 : 0.8) * this.xray - power.value) * 0.25;
    });
    for (const m of this.body) {
      m.transparent = this.xray > 0.01;
      m.opacity = 1 - 0.72 * this.xray;
    }
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  /** The reflection costs a second pass over the arm, and sits behind the text on phones. */
  set reflection(on: boolean) {
    this.mirror.visible = on;
  }

  /** Is this canvas pixel on the display? */
  hitsPanel(x: number, y: number): boolean {
    if (this.panelSize < 0.9) return false;
    const corners = [-1, 1].flatMap((i) =>
      [-1, 1].map((j) => {
        const v = this.panel.localToWorld(new Vector3((i * PANEL.w) / 2, (j * PANEL.h) / 2, 0));
        return this.project([v.x, v.y, v.z]);
      }),
    );
    const xs = corners.map((c) => c.x);
    const ys = corners.map((c) => c.y);
    return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys);
  }

  dispose(): void {
    this.screens.forEach((s) => s.dispose());
    this.renderer.dispose();
  }
}
