/**
 * Every kind of surface once, on a single triangle. Compiling the programs for them takes the graphics card
 * longer than anything else, but needs neither shapes nor pictures: it can be done while those are on
 * their way.
 */
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  Skeleton,
  SkinnedMesh,
  Sphere,
  type ShaderMaterial,
  type WebGLRenderer,
} from 'three';
import type { Assets } from './assets';
import { leafShadow, surface, type SurfaceKind } from './materials';
import { roomUniforms } from './room';

/** One program, or two with that of its shadow. */
export interface Part {
  name: string;
  make: () => Mesh;
}

/** One triangle with everything that a shape can have (assets.ts). */
function triangle(): BufferGeometry {
  const geometry = new BufferGeometry();
  const add = (name: string, size: number, array: Uint8Array | Float32Array, normalized = false) =>
    geometry.setAttribute(name, new BufferAttribute(array, size, normalized));
  add('position', 3, new Float32Array([-1, -1, 0, 1, -1, 0, 0, 1, 0]));
  add('normal', 3, new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]));
  add('uv', 2, new Float32Array(6));
  add('light', 2, new Uint8Array(6), true);
  add('paint', 4, new Uint8Array(12), true);
  add('surface', 4, new Uint8Array(12));
  add('skinIndex', 4, new Uint8Array(12));
  add('skinWeight', 4, new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]), true);
  geometry.setIndex([0, 1, 2]);
  geometry.boundingSphere = new Sphere();
  return geometry;
}

export class Rehearsal {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(50, 1, 0.1, 20);
  private readonly sun = new DirectionalLight(0xffffff, 1);
  private readonly shape = triangle();
  private readonly known = new Set<string>();

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly assets: Assets,
    private readonly facade: ShaderMaterial,
  ) {
    this.camera.position.z = 4;
    this.sun.position.set(1, 1, 4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(16);
    this.scene.add(this.sun, this.sun.target);
  }

  /** What takes part in a room; `null` stands for the facade. */
  cast(key: string | null): Part[] {
    if (key === null) return [this.part('facade', () => new Mesh(this.shape, this.facade))];
    const spec = this.assets.meta.rooms[key];
    if (!spec) return [];
    const outside = key === 'guide';
    const kinds = new Set<SurfaceKind>(['fixed']);
    for (const [name, { glass }] of Object.entries(spec.nodes))
      kinds.add(glass ? 'glass' : name === 'ground' ? 'ground' : 'moving');
    for (const { model, ghost } of spec.robots)
      kinds.add(ghost ? 'ghost' : this.assets.meta.robots[model]?.whole ? 'figure' : 'robot');
    const look = { ...spec, outside, balls: outside ? 0 : this.assets.balls };
    return [...kinds].map((kind) =>
      this.part(kind + (outside ? ' outside' : ''), () => {
        const material = surface(kind, this.assets.maps, look, roomUniforms(look.balls));
        const worn = kind === 'robot' || kind === 'figure' || kind === 'ghost';
        const mesh = worn ? new SkinnedMesh(this.shape, material) : new Mesh(this.shape, material);
        if (mesh instanceof SkinnedMesh) {
          mesh.boundingSphere = new Sphere();
          mesh.bind(new Skeleton([new Bone()]));
        }
        mesh.castShadow = !material.transparent;
        return mesh;
      }),
    );
  }
  /** Everything there is. */
  all(): Part[] {
    const leaves = this.part('leaves', () => {
      const [fixed] = this.cast(Object.keys(this.assets.meta.rooms)[0] ?? null);
      const mesh = fixed?.make() ?? new Mesh(this.shape, this.facade);
      mesh.customDepthMaterial = leafShadow(this.assets.maps);
      return mesh;
    });
    return [null, ...Object.keys(this.assets.meta.rooms)].flatMap((key) => this.cast(key)).concat(leaves);
  }
  private part(name: string, make: () => Mesh): Part {
    return {
      name,
      make: () => {
        const mesh = make();
        if (name === 'facade') mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        return mesh;
      },
    };
  }

  /** True once per part. */
  isNew({ name }: Part): boolean {
    if (this.known.has(name)) return false;
    this.known.add(name);
    return true;
  }
  async compile({ make }: Part): Promise<Mesh> {
    const mesh = make();
    await this.renderer.compileAsync(mesh, this.camera, this.scene);
    return mesh;
  }
  /** Some drivers finish a program only when it is used: a few pixels in the corner of the canvas. */
  draw(mesh: Mesh): void {
    const { renderer, scene } = this;
    scene.add(mesh);
    renderer.setViewport(0, 0, 4, 4);
    renderer.setScissor(0, 0, 4, 4);
    renderer.render(scene, this.camera);
    scene.remove(mesh);
  }
  end(): void {
    this.sun.shadow.map?.dispose();
    this.shape.dispose();
  }
}
