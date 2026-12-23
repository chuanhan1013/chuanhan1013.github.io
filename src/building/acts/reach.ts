/**
 * Puts the flange of the UR5e where it is wanted: position, direction, and which side is up. Small steps
 * of damped least squares from the last pose, so the arm never jumps to another way of standing.
 */
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Robot } from '../robot';
import { clamp } from './shared';

const Y = new Vector3(0, 1, 0);
const BACK = new Vector3(0, 0, -1);
/** Its six joints from base to flange, each with its own axis; the last one points out of the flange. */
const JOINTS: [name: string, axis: Vector3][] = [
  ['shoulder_pan', Y],
  ['shoulder_lift', BACK],
  ['elbow', BACK],
  ['wrist_1', BACK],
  ['wrist_2', Y],
  ['wrist_3', BACK],
];
/** From the last joint to the face of the flange. */
const FLANGE = 0.1;
/** What a radian weighs against a metre. */
const TURN = 0.25;
/** Radians a second. */
const FASTEST = 5;

export class Reach {
  /** Where the flange is now, in the room: −z points out of it, y is up. */
  readonly p = new Vector3();
  readonly turn = new Quaternion();
  private readonly q: number[];
  private readonly origins = JOINTS.map(() => new Vector3());
  private readonly axes = JOINTS.map(() => new Vector3());
  private readonly m = new Matrix4();
  private readonly local = new Matrix4();
  private readonly inverse = new Matrix4();
  private readonly one = new Vector3(1, 1, 1);

  constructor(private readonly robot: Robot) {
    this.q = JOINTS.map(([name]) => robot.q[robot.adr(name)] ?? 0);
    this.forward();
    this.place();
  }

  /** Everything in the robot's own axes; leaves the flange's frame in `m`. */
  private forward(): void {
    const { m, local, robot, q } = this;
    robot.pose(q);
    m.identity();
    robot.bones.forEach((bone, i) => {
      m.multiply(local.compose(bone.position, bone.quaternion, this.one));
      // the first bone is the base, which does not move
      const joint = JOINTS[i - 1];
      if (!joint) return;
      this.origins[i - 1]?.setFromMatrixPosition(m);
      this.axes[i - 1]?.copy(joint[1]).transformDirection(m);
    });
  }
  private place(): void {
    const { m, robot } = this;
    robot.updateMatrix();
    this.p.set(0, 0, -FLANGE).applyMatrix4(m).applyMatrix4(robot.matrix);
    // the tool is built upright, the wrist hangs from above
    this.turn.setFromRotationMatrix(m).premultiply(robot.quaternion).multiply(UPSIDE);
  }

  /** `out`: direction out of the flange, `up`: the side that is up (room axes, unit length). */
  step(dt: number, to: Vector3, out: Vector3, up: Vector3): void {
    const { robot, m, q, inverse } = this;
    robot.updateMatrix();
    inverse.copy(robot.matrix).invert();
    const goal = to.clone().applyMatrix4(inverse);
    const [goalOut, goalUp] = [out, up].map((v) => v.clone().transformDirection(inverse)) as [
      Vector3,
      Vector3,
    ];
    const [now, side, error, spin] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    const before = [...q];
    for (let n = 0; n < 5; n++) {
      this.forward();
      now.set(0, 0, -FLANGE).applyMatrix4(m);
      error.subVectors(goal, now);
      spin.crossVectors(side.set(0, 0, -1).transformDirection(m), goalOut);
      spin.add(side.set(0, -1, 0).transformDirection(m).cross(goalUp)).multiplyScalar(TURN);
      if (error.length() + spin.length() < 2e-4) break;
      const e = [...error.toArray(), ...spin.toArray()];
      const columns = JOINTS.map((_, i) => {
        const axis = this.axes[i] as Vector3;
        const arm = side.subVectors(now, this.origins[i] as Vector3);
        const move = new Vector3().crossVectors(axis, arm);
        return [...move.toArray(), axis.x * TURN, axis.y * TURN, axis.z * TURN];
      });
      const pull = columns.map((c) => c.reduce((sum, x, i) => sum + x * (e[i] ?? 0), 0));
      const square = columns.map((a, i) =>
        columns.map((b, j) => a.reduce((sum, x, l) => sum + x * (b[l] ?? 0), 0) + (i === j ? 4e-4 : 0)),
      );
      solve(square, pull).forEach((d, i) => (q[i] = (q[i] ?? 0) + clamp(d, -0.25, 0.25)));
    }
    if (dt > 0)
      q.forEach(
        (x, i) => (q[i] = clamp(x, (before[i] ?? 0) - FASTEST * dt, (before[i] ?? 0) + FASTEST * dt)),
      );
    this.forward();
    this.place();
  }
}
const UPSIDE = new Quaternion(0, 0, 1, 0);

/** Solves a small symmetric system in place. */
function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  const at = (i: number, j: number) => a[i]?.[j] ?? 0;
  for (let i = 0; i < n; i++)
    for (let r = i + 1; r < n; r++) {
      const f = at(r, i) / at(i, i);
      const row = a[r];
      if (!row) continue;
      for (let c = i; c < n; c++) row[c] = at(r, c) - f * at(i, c);
      b[r] = (b[r] ?? 0) - f * (b[i] ?? 0);
    }
  for (let i = n - 1; i >= 0; i--) {
    let x = b[i] ?? 0;
    for (let c = i + 1; c < n; c++) x -= at(i, c) * (b[c] ?? 0);
    b[i] = x / at(i, i);
  }
  return b;
}
