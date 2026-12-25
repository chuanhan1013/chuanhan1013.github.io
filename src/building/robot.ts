/** A robot, or a figure, as one skinned mesh: one bone per moving body, driven by joint angles. */
import {
  Bone,
  Group,
  Matrix4,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Sphere,
  Vector3,
  type Material,
} from 'three';
import type { RobotModel } from './assets';

export class Robot extends Group {
  readonly bones: Bone[];
  readonly skin: SkinnedMesh;
  private readonly joints: { bone: Bone; rest: Quaternion; axis: Vector3; adr: number; name: string }[] = [];
  private readonly turn = new Quaternion();
  /** Current pose: MuJoCo's joint vector (free joint first, if any). */
  q: number[] = [];

  constructor(model: RobotModel, material: Material, outfit?: 'sport') {
    super();
    this.bones = model.bodies.map(() => new Bone());
    this.skin = new SkinnedMesh((outfit && model[outfit]) ?? model.geometry, material);
    model.bodies.forEach((spec, i) => {
      const bone = this.bones[i] as Bone;
      bone.position.fromArray(spec.t);
      bone.quaternion.fromArray(spec.q);
      (this.bones[spec.p] ?? this.skin).add(bone);
      if (!spec.j) return;
      const [name, axis, adr] = spec.j;
      this.joints.push({ bone, rest: bone.quaternion.clone(), axis: new Vector3(...axis), adr, name });
    });
    // a robot's parts are stored in the frames of their own bodies: no bind pose has to be undone
    this.skin.updateMatrixWorld(true);
    const inverses = this.bones.map((bone) =>
      model.whole ? bone.matrixWorld.clone().invert() : new Matrix4(),
    );
    this.skin.bind(new Skeleton(this.bones, inverses), new Matrix4());
    this.skin.frustumCulled = false;
    // never used, but three.js would bend every point of the skin to find it
    this.skin.boundingSphere = new Sphere();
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
