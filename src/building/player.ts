/**
 * The owner's figure where he plays himself: he is there only while a visitor stands in the room, so
 * that the building never shows him twice. Poses come from tools/building/playtable.py; here they are
 * only blended.
 */
import { Euler, Quaternion, Vector3, type Object3D } from 'three';
import { clamp, damp, lerp, Spring } from './acts/shared';
import type { Ball } from './acts/ball';
import table from './play.json';
import type { Robot } from './robot';

/** Joint angles by name. */
export type Pose = Record<string, number>;
interface Stance {
  /** Height of the hips above the floor, metres. */
  hips: number;
  body: Pose;
}
const named = (joints: readonly string[], angles: readonly number[]): Pose =>
  Object.fromEntries(joints.map((joint, i) => [joint, angles[i] ?? 0]));
/** `f` of the way from one pose to another; a joint that only one of them moves rests in the other. */
export function blend(a: Pose, b: Pose, f: number): Pose {
  const out: Pose = {};
  for (const joint of new Set([...Object.keys(a), ...Object.keys(b)]))
    out[joint] = lerp(a[joint] ?? 0, b[joint] ?? 0, f);
  return out;
}

const { dribble, shoot } = table;
export const DRIBBLE = {
  stance: { hips: dribble.hips, body: dribble.body as Pose } satisfies Stance,
  /** Deeper in the knees. */
  deep: { hips: dribble.deep.hips, body: dribble.deep.body as Pose } satisfies Stance,
  low: dribble.low,
  high: dribble.high,
  /** The right hand flat on a ball: the palm is `height` metres above the floor. */
  hand(height: number): Pose {
    const last = dribble.poses.length - 1;
    const at = clamp((height - dribble.low) / (dribble.high - dribble.low), 0, 1) * last;
    const i = Math.min(Math.floor(at), last - 1);
    return blend(
      named(dribble.joints, dribble.poses[i] ?? []),
      named(dribble.joints, dribble.poses[i + 1] ?? []),
      at - i,
    );
  },
};
export const SHOOT = {
  stance: { hips: shoot.hips, body: shoot.body as Pose } satisfies Stance,
  /** The ball's middle: how far to the figure's left, and the range that both hands can reach. */
  side: shoot.side,
  forward: shoot.forward as [number, number, number],
  up: shoot.up as [number, number, number],
  /** Both hands at a ball. */
  hands(forward: number, up: number): Pose {
    const place = (v: number, [from, to, n]: [number, number, number]) => {
      const at = clamp((v - from) / (to - from), 0, 1) * (n - 1);
      const i = Math.min(Math.floor(at), n - 2);
      return [i, at - i] as const;
    };
    const [i, f] = place(forward, SHOOT.forward);
    const [j, u] = place(up, SHOOT.up);
    const at = (a: number, b: number) => named(shoot.joints, shoot.poses[a * SHOOT.up[2] + b] ?? []);
    return blend(blend(at(i, j), at(i, j + 1), u), blend(at(i + 1, j), at(i + 1, j + 1), u), f);
  },
  /** Without a ball: the arms hang. */
  rest: named(shoot.joints, shoot.rest),
  /** The arms after the ball has left. */
  end: named(shoot.joints, shoot.end.pose),
  endStance: { hips: shoot.end.hips, body: shoot.end.body as Pose } satisfies Stance,
};
/** Both at once. */
export const between = (a: Stance, b: Stance, f: number): Stance => ({
  hips: lerp(a.hips, b.hips, f),
  body: blend(a.body, b.body, f),
});

const HEAD = 1.2;
const BODY = 0.17;

export class Player {
  /** He stands in the room. */
  there = false;
  private readonly full: number;
  private readonly size = new Spring(0, 15, 0.62);
  private readonly gaze = { yaw: 0, pitch: 0 };
  private readonly nudge = new Spring(0, 9, 0.35);
  private readonly turned = new Quaternion();
  private readonly spot = new Vector3();

  constructor(
    readonly figure: Robot,
    /** The balls that darken the floor under him. */
    private readonly under: Object3D,
    private readonly still: boolean,
  ) {
    this.full = figure.scale.x;
    figure.visible = under.visible = false;
  }

  /** Metres of the room for one of his own. */
  get scale(): number {
    return this.full;
  }
  /** From his own frame (left, up, forward) to the room. */
  toRoom(x: number, y: number, z: number, out = new Vector3()): Vector3 {
    const { figure, full } = this;
    return out.set(x, y, z).multiplyScalar(full).applyQuaternion(figure.quaternion).add(figure.position);
  }
  toOwn(p: Vector3, out = new Vector3()): Vector3 {
    const { figure, full, turned } = this;
    return out
      .copy(p)
      .sub(figure.position)
      .applyQuaternion(turned.copy(figure.quaternion).invert())
      .divideScalar(full);
  }

  /** Lets him come and go; true in the frame in which he comes. */
  step(dt: number, inside: boolean): boolean {
    const comes = inside && !this.there;
    this.there = inside;
    const { figure, size, still } = this;
    if (still) size.jump(inside ? 1 : 0);
    else if (inside) size.step(dt, 1);
    // he is gone before the roof, where he sits too, comes back into the picture
    else size.jump(Math.max(0, size.x - dt / 0.12));
    figure.visible = this.under.visible = size.x > 0.01;
    figure.scale.setScalar(this.full * Math.max(size.x, 0.01));
    this.nudge.step(dt, 0);
    return comes;
  }

  /** Takes a pose and looks at a point of the room. */
  pose(stance: Stance, arms: Pose, at: Vector3, dt: number): void {
    const { figure, gaze, spot, nudge } = this;
    const q: number[] = [0, 0, stance.hips, 1, 0, 0];
    const set = (pose: Pose) => {
      for (const [joint, angle] of Object.entries(pose)) q[figure.adr(joint)] = angle;
    };
    set(stance.body);
    set(arms);
    const lean = (stance.body['waist_pitch'] ?? 0) + nudge.x;
    const twist = stance.body['waist_yaw'] ?? 0;
    q[figure.adr('waist_pitch')] = lean;
    this.toOwn(at, spot);
    spot.y -= HEAD;
    const flat = Math.hypot(spot.x, spot.z);
    const yaw = clamp(Math.atan2(spot.x, spot.z) - twist, -1.05, 1.05);
    const pitch = clamp(Math.atan2(-spot.y, flat) - lean, -0.45, 0.5);
    gaze.yaw = this.still ? yaw : damp(gaze.yaw, yaw, 7, dt);
    gaze.pitch = this.still ? pitch : damp(gaze.pitch, pitch, 7, dt);
    q[figure.adr('neck_yaw')] = gaze.yaw;
    q[figure.adr('neck_pitch')] = gaze.pitch;
    for (let i = 0; i < q.length; i++) q[i] ??= 0;
    figure.pose(q);
  }

  /** A ball bounces off him. */
  block(ball: Ball): void {
    if (!this.there) return;
    const { figure, full } = this;
    const n = new Vector3(ball.p.x - figure.position.x, 0, ball.p.z - figure.position.z);
    const top = 1.3 * full;
    n.y = Math.max(0, ball.p.y - top);
    const far = n.length();
    const gap = far - BODY * full - ball.r;
    if (gap >= 0 || far < 1e-4) return;
    n.divideScalar(far);
    const speed = -ball.v.dot(n);
    ball.hit(n, -gap, 0.4);
    if (speed > 0.5 && !this.still) this.nudge.v -= clamp(speed * 0.5, 0, 1.6);
  }
}

/** Hangs a part that was built in a bone's frame on that bone. */
export function wear(part: Object3D, bone: Object3D): void {
  part.position.set(0, 0, 0);
  part.setRotationFromEuler(new Euler());
  part.scale.setScalar(1);
  bone.add(part);
}
