/** A robot as one skinned mesh with rigid parts: one bone per moving body, driven by joint angles. */
import {
  Bone,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  Object3D,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Uint32BufferAttribute,
  Vector3,
  type Material,
} from 'three';

interface BodySpec {
  parent: number;
  position: Vector3;
  rest: Quaternion;
  joint?: { name: string; axis: Vector3; adr: number };
}
export interface RobotTemplate {
  geometry: BufferGeometry;
  bodies: BodySpec[];
}

/** Merges the node tree of one robot (see robots.glb) into a template that can be placed many times. */
export function makeTemplate(root: Object3D): RobotTemplate {
  const bodies: BodySpec[] = [];
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const skin: number[] = [];
  const weight: number[] = [];
  const index: number[] = [];
  const v = new Vector3();

  const visit = (node: Object3D, parent: number, toBody: Matrix4) => {
    let body = parent;
    let local = toBody.clone().multiply(node.matrix);
    if (typeof node.userData['body'] === 'string') {
      const { joint, axis, adr } = node.userData as { joint?: string; axis?: number[]; adr?: number };
      const spec: BodySpec = { parent, position: new Vector3(), rest: new Quaternion() };
      local.decompose(spec.position, spec.rest, v);
      if (joint && axis && adr !== undefined)
        spec.joint = { name: joint, axis: new Vector3().fromArray(axis), adr };
      body = bodies.push(spec) - 1;
      local = new Matrix4();
    }
    if (node instanceof Mesh) {
      const g = node.geometry as BufferGeometry;
      const [p, n, c] = ['position', 'normal', 'color'].map((name) => g.getAttribute(name));
      const start = position.length / 3;
      const turn = new Matrix3().getNormalMatrix(local);
      if (p && n && c) {
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(local);
          position.push(v.x, v.y, v.z);
          v.fromBufferAttribute(n, i).applyMatrix3(turn).normalize();
          normal.push(v.x, v.y, v.z);
          color.push(c.getX(i), c.getY(i), c.getZ(i), 0);
          skin.push(body, 0, 0, 0);
          weight.push(1, 0, 0, 0);
        }
        const order = g.getIndex();
        if (order) for (let i = 0; i < order.count; i++) index.push(start + order.getX(i));
      }
    }
    for (const child of node.children) visit(child, body, local);
  };
  root.traverse((node) => node.updateMatrix());
  for (const child of root.children) visit(child, -1, new Matrix4());

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(color, 4));
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skin, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(weight, 4));
  geometry.setIndex(new Uint32BufferAttribute(index, 1));
  return { geometry, bodies };
}

export class Robot extends Group {
  readonly bones: Bone[];
  readonly skin: SkinnedMesh;
  private readonly joints: { bone: Bone; rest: Quaternion; axis: Vector3; adr: number; name: string }[] = [];
  private readonly turn = new Quaternion();
  /** Current pose: MuJoCo's joint vector (free joint first, if any). */
  q: number[] = [];

  constructor(template: RobotTemplate, material: Material) {
    super();
    this.bones = template.bodies.map(() => new Bone());
    this.skin = new SkinnedMesh(template.geometry, material);
    template.bodies.forEach((spec, i) => {
      const bone = this.bones[i] as Bone;
      bone.position.copy(spec.position);
      bone.quaternion.copy(spec.rest);
      (this.bones[spec.parent] ?? this.skin).add(bone);
      if (spec.joint) this.joints.push({ bone, rest: spec.rest, ...spec.joint });
    });
    // every part is stored in the frame of its own body, so no bind pose has to be undone
    const inverses = this.bones.map(() => new Matrix4());
    this.skin.bind(new Skeleton(this.bones, inverses), new Matrix4());
    this.skin.frustumCulled = false;
    this.skin.castShadow = true;
    this.skin.receiveShadow = true;
    this.add(this.skin);
  }

  /** Address of the joint whose name contains `part`. */
  adr(part: string): number {
    const joint = this.joints.find((j) => j.name.includes(part));
    if (!joint) throw new Error(`No joint ${part}`);
    return joint.adr;
  }

  pose(q: ArrayLike<number>): void {
    this.q = Array.from(q);
    for (const { bone, rest, axis, adr } of this.joints)
      bone.quaternion.copy(rest).multiply(this.turn.setFromAxisAngle(axis, q[adr] ?? 0));
    const base = this.bones[0];
    // Robots with legs have a free base: position and quaternion in MuJoCo's axes (z up).
    if (base && q.length > 7) {
      const [x = 0, y = 0, z = 0, w = 1, i = 0, j = 0, k = 0] = this.q;
      base.position.set(x, z, -y);
      base.quaternion.set(i, k, -j, w).normalize();
    }
  }

  /** The last body in the chain: where an arm holds things. */
  get tool(): Bone {
    return this.bones[this.bones.length - 1] as Bone;
  }
  body(joint: string): Bone {
    const found = this.joints.find((j) => j.name.includes(joint));
    if (!found) throw new Error(`No joint ${joint}`);
    return found.bone;
  }
}
