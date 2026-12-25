/**
 * One room: its own small scene in metres, its own sun with shadows and its own camera. It can be
 * drawn into any rectangle of the canvas; the camera is sheared so that the window always fits the
 * rectangle exactly and only what lies behind it shifts with the viewer.
 */
import {
  Color,
  DirectionalLight,
  Group,
  Mesh,
  Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  Vector4,
  type WebGLRenderer,
} from 'three';
import { makeAct, type Act } from './acts';
import type { Assets, RoomSpec } from './assets';
import { leafShadow, surface, type RoomUniforms } from './materials';
import { Robot } from './robot';

/** Pixels on the canvas, y down. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Where the viewer's eye is: canvas pixels, z towards the viewer. */
export interface Eye {
  x: number;
  y: number;
  z: number;
}
export interface Canvas {
  w: number;
  h: number;
  /** Device pixels per page pixel. */
  ratio: number;
}
export interface Sun {
  direction: Vector3;
  color: Color;
  strength: number;
}
/** What a window should show of its room. */
export interface Framing {
  /** Keep this range in sight; -1 = left wall, 1 = right wall. */
  keep: [number, number];
  /** Show this wider range too when the window is wide enough. */
  wide?: [number, number] | undefined;
  /** How much of the height may be cut off at the top, 0..1. */
  cut: number;
}
export interface Frame {
  /** The rectangle to fill. */
  rect: Rect;
  eye: Eye;
  framing: Framing;
  /** Where the middle of the kept range goes (canvas pixels). */
  at: number;
  /** Extra enlargement, and metres of floor cut off at the bottom. */
  zoom?: number;
  lift?: number;
}

const LEAF = 2;
const DEPTH = 2.6;

/**
 * Which way is up in a shadow picture. Its pixels lie at an angle to walls and sills: along a sill, the whole
 * edge of its shadow would jump by one pixel at once when the sun moves.
 */
export const ACROSS = new Vector3(0.45, 1, 0).normalize();

export const roomUniforms = (balls: number): RoomUniforms => ({
  uDay: { value: new Color(1, 1, 1) },
  uLamp: { value: 0.3 },
  uGlow: { value: 0.7 },
  uWindow: { value: new Vector4(-9, -9, 9, 9) },
  uBalls: { value: Array.from({ length: balls }, () => new Vector4(0, 0, 0, 0)) },
});

export class Room {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera();
  readonly act: Act;
  readonly uniforms: RoomUniforms;
  /** The same balls as they sit on the things that move. */
  private readonly balls: { on: Object3D; at: Vector3; r: number }[] = [];
  private readonly sun = new DirectionalLight(0xffffff, 7);
  private shadowSize = 0;
  /** Pixels per metre and the middle of the window in metres, from the last frame. */
  private scale = 1;
  private middle = 0;
  /** The window as the room sees it, and the part of the canvas it is drawn in. */
  private rect: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private clip: Rect = this.rect;
  private readonly eye = new Vector3();
  private readonly ball = new Vector3();

  constructor(
    readonly key: string,
    readonly spec: RoomSpec,
    assets: Assets,
    private readonly outside = false,
  ) {
    const { maps } = assets;
    const balls = outside ? 0 : assets.balls;
    this.uniforms = roomUniforms(balls);
    const look = { ...spec, outside, balls };
    const fixed = surface('fixed', maps, look, this.uniforms);
    const moving = surface('moving', maps, look, this.uniforms);
    const add = (geometry: Mesh['geometry'], material: typeof fixed, parent: Object3D): Mesh => {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = !material.transparent;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      parent.add(mesh);
      return mesh;
    };
    for (const index of spec.parts) {
      const geometry = assets.mesh(index);
      const mesh = add(geometry, fixed, this.scene);
      const surfaces = geometry.getAttribute('surface').array;
      for (let i = 3; i < surfaces.length; i += 4)
        if (((surfaces[i] ?? 0) & LEAF) !== 0) {
          mesh.customDepthMaterial = leafShadow(maps);
          break;
        }
    }
    const nodes = new Map<string, Object3D>();
    for (const [name, node] of Object.entries(spec.nodes)) {
      const pivot = new Group();
      pivot.position.fromArray(node.t);
      pivot.quaternion.fromArray(node.q);
      pivot.scale.setScalar(node.s);
      pivot.userData['size'] = node.s;
      const own = node.glass ? 'glass' : name === 'ground' ? 'ground' : null;
      add(assets.mesh(node.mesh), own ? surface(own, maps, look, this.uniforms) : moving, pivot);
      this.scene.add(pivot);
      nodes.set(name, pivot);
      for (const [x, y, z, r] of node.shade ?? [])
        this.balls.push({ on: pivot, at: new Vector3(x, y, z), r: r * node.s });
    }
    const robots = spec.robots.map((r) => {
      const model = assets.robots.get(r.model);
      if (!model) throw new Error(`No robot ${r.model}`);
      const kind = r.ghost ? 'ghost' : model.whole ? 'figure' : 'robot';
      const paint = surface(kind, maps, look, this.uniforms);
      if (r.ghost) (paint.uniforms['uTint']?.value as Color).set('#ff2a1a');
      const robot = new Robot(model, paint, r.outfit);
      robot.position.fromArray(r.t);
      robot.quaternion.fromArray(r.q);
      robot.scale.setScalar(r.s);
      robot.skin.castShadow = !r.ghost;
      robot.pose(r.pose);
      this.scene.add(robot);
      return robot;
    });
    this.sun.castShadow = true;
    this.sun.shadow.autoUpdate = false;
    this.sun.shadow.normalBias = 0.012;
    this.sun.shadow.bias = -0.0014;
    this.sun.shadow.camera.up.copy(ACROSS);
    this.scene.add(this.sun, this.sun.target);
    try {
      this.act = makeAct(key, { spec, nodes, robots, motions: assets.meta.motions });
    } catch (error) {
      // a mistake in one room's movement leaves that room still, not the whole page flat
      console.error(`The room "${key}" does not move`, error);
      this.act = { update: () => undefined };
    }
  }

  /** Size of the shadow picture; changing it is not free. */
  setShadow(size: number): void {
    if (size === this.shadowSize) return;
    this.shadowSize = size;
    this.sun.castShadow = size > 0;
    const { shadow } = this.sun;
    shadow.mapSize.setScalar(Math.max(size, 16));
    shadow.map?.dispose();
    shadow.map = null;
    shadow.needsUpdate = true;
  }

  private place({ rect, eye, framing, at, zoom = 1, lift = 0 }: Frame): void {
    const { w, h } = this.spec;
    const cover = Math.max(rect.w / w, rect.h / h);
    // as large as the framing allows, but never so large that the kept range does not fit
    const fits = ([a, b]: [number, number]) => rect.w / (((b - a) * w) / 2);
    const closest = Math.max(cover, rect.h / (h * (1 - framing.cut)));
    let range = framing.wide ?? framing.keep;
    if (fits(range) < cover) range = framing.keep;
    const scale = Math.max(cover, Math.min(closest, fits(range))) * zoom;
    const focus = ((range[0] + range[1]) * w) / 4;
    const half = rect.w / scale / 2;
    const reach = Math.max(0, w / 2 - half);
    this.middle = Math.min(Math.max(focus - (at - (rect.x + rect.w / 2)) / scale, -reach), reach);
    this.scale = scale;
    this.rect = lift ? { ...rect, h: rect.h + lift * scale } : rect;
    this.clip = rect;
    this.eye.set(
      (eye.x - rect.x - rect.w / 2) / scale + this.middle,
      (this.rect.y + this.rect.h - eye.y) / scale,
      eye.z / scale,
    );
    this.uniforms.uWindow.value.set(this.middle - half, 0, this.middle + half, this.rect.h / scale);
  }

  /** `fresh` = the shadows must be drawn anew; far rooms can keep theirs for a frame. */
  draw(renderer: WebGLRenderer, canvas: Canvas, frame: Frame, sun: Sun, fresh: boolean): void {
    this.place(frame);
    if (fresh) this.sun.shadow.needsUpdate = true;
    const { rect, clip, scale, middle, eye, camera } = this;
    const { ratio } = canvas;
    // whole device pixels, inside the canvas
    const x0 = Math.max(0, Math.floor(clip.x * ratio) / ratio);
    const y0 = Math.max(0, Math.floor(clip.y * ratio) / ratio);
    const x1 = Math.min(canvas.w, Math.ceil((clip.x + clip.w) * ratio) / ratio);
    const y1 = Math.min(canvas.h, Math.ceil((clip.y + clip.h) * ratio) / ratio);
    if (x1 - x0 < 1 || y1 - y0 < 1) return;
    const near = eye.z * 0.25;
    const k = near / eye.z / scale;
    const [cx, bottom] = [rect.x + rect.w / 2 + (eye.x - middle) * scale, rect.y + rect.h - eye.y * scale];
    camera.position.copy(eye);
    camera.projectionMatrix.makePerspective(
      (x0 - cx) * k,
      (x1 - cx) * k,
      (bottom - y0) * k,
      (bottom - y1) * k,
      near,
      eye.z + (this.outside ? 12 : DEPTH + 0.6),
      camera.coordinateSystem,
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    const win = this.uniforms.uWindow.value;
    const { shadow, target } = this.sun;
    const size = Math.hypot((win.z - win.x) / 2 + 0.3, win.w / 2, DEPTH / 2);
    target.position.set(middle, win.w / 2, -DEPTH / 2);
    this.sun.position.copy(target.position).addScaledVector(sun.direction, 12);
    this.sun.color.copy(sun.color);
    this.sun.intensity = sun.strength;
    const c = shadow.camera;
    c.left = c.bottom = -size;
    c.right = c.top = size;
    c.near = 12 - size - 1;
    c.far = 12 + size + 1;
    c.updateProjectionMatrix();

    this.balls.forEach(({ on, at, r }, i) => {
      on.updateMatrix(); // the things that move stand directly in the room
      const { x, y, z } = this.ball.copy(at).applyMatrix4(on.matrix);
      this.uniforms.uBalls.value[i]?.set(x, y, z, on.visible ? r : 0);
    });

    renderer.setViewport(x0, canvas.h - y1, x1 - x0, y1 - y0);
    renderer.setScissor(x0, canvas.h - y1, x1 - x0, y1 - y0);
    renderer.render(this.scene, camera);
  }

  /** A canvas point projected `depth` metres into the room, kept away from the walls. */
  into(p: { x: number; y: number }, depth: number): Vector3 {
    const { rect, scale, middle, eye, spec } = this;
    const x = (p.x - rect.x - rect.w / 2) / scale + middle;
    const y = (rect.y + rect.h - p.y) / scale;
    const k = (eye.z + depth) / eye.z;
    const m = 0.22;
    return new Vector3(
      Math.min(Math.max(eye.x + (x - eye.x) * k, -spec.w / 2 + m), spec.w / 2 - m),
      Math.min(Math.max(eye.y + (y - eye.y) * k, m), spec.h - m),
      -depth,
    );
  }
  /** A canvas point projected onto the level `height` metres above the floor, kept away from the walls. */
  onto(p: { x: number; y: number }, height: number): Vector3 | null {
    const { rect, scale, middle, eye, spec } = this;
    const x = (p.x - rect.x - rect.w / 2) / scale + middle;
    const y = (rect.y + rect.h - p.y) / scale;
    // the line of sight never comes down to a level that is as high as the eye
    if (eye.y - y < 1e-3) return null;
    const k = (eye.y - height) / (eye.y - y);
    if (k <= 0) return null;
    const m = 0.1;
    return new Vector3(
      Math.min(Math.max(eye.x + (x - eye.x) * k, -spec.w / 2 + m), spec.w / 2 - m),
      height,
      Math.min(Math.max(eye.z * (1 - k), -DEPTH + m), -m),
    );
  }
  /** Where a point of the room (metres) is on the canvas. */
  project(p: Vector3): { x: number; y: number; scale: number } {
    const { rect, scale, middle, eye } = this;
    const k = eye.z / (eye.z - p.z);
    const x = eye.x + (p.x - eye.x) * k;
    const y = eye.y + (p.y - eye.y) * k;
    return {
      x: rect.x + rect.w / 2 + (x - middle) * scale,
      y: rect.y + rect.h - y * scale,
      scale: scale * k,
    };
  }
  covers(p: { x: number; y: number }): boolean {
    const { x, y, w, h } = this.clip;
    return p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
  }
}
