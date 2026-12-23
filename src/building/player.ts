/**
 * The owner's figure where he plays himself: he is there only while a visitor stands in the room, so
 * that the building never shows him twice. Poses come from tools/building/figure/playtable.py and whole
 * movements from moves.ts; here they are only blended.
 */
import { Euler, Quaternion, Vector3, type Object3D } from 'three';
import { clamp, damp, lerp, Spring } from './acts/shared';
import type { Ball } from './acts/ball';
import { frame, JOINTS, type Clip } from './moves';
import moves from './moves.json';
import table from './play.json';
import type { Robot } from './robot';

/** Joint angles by name. */
export type Pose = Record<string, number>;
interface Stance {
  /** Height of the hips above the floor, metres; and how far they are to his left, and in front. */
  hips: number;
  x?: number;
  z?: number;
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

/** The visitor has the ball: he waits for it, both hands in front of him. */
export const READY: Stance = moves.ready;
export const SHOOT = {
  stance: { hips: table.hips, body: table.body as Pose } satisfies Stance,
  /** The ball's middle: how far to the figure's left, and the range that both hands can reach. */
  side: table.side,
  forward: table.forward as [number, number, number],
  up: table.up as [number, number, number],
  /** Both hands at a ball. */
  hands(forward: number, up: number): Pose {
    const place = (v: number, [from, to, n]: [number, number, number]) => {
      const at = clamp((v - from) / (to - from), 0, 1) * (n - 1);
      const i = Math.min(Math.floor(at), n - 2);
      return [i, at - i] as const;
    };
    const [i, f] = place(forward, SHOOT.forward);
    const [j, u] = place(up, SHOOT.up);
    const at = (a: number, b: number) => named(table.joints, table.poses[a * SHOOT.up[2] + b] ?? []);
    return blend(blend(at(i, j), at(i, j + 1), u), blend(at(i + 1, j), at(i + 1, j + 1), u), f);
  },
  /** Without a ball: the arms hang. */
  rest: named(table.joints, table.rest),
};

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
  private readonly shown = frame();
  /** What is left of the pose before, when he goes over to another movement. */
  private readonly rest = frame();
  private left = 0;
  private over = 0;
  private readonly next = frame();
  private readonly q: number[] = [];
  private readonly places: number[];

  constructor(
    readonly figure: Robot,
    /** The balls that darken the floor under him. */
    private readonly under: Object3D,
    private readonly still: boolean,
  ) {
    this.full = figure.scale.x;
    this.places = JOINTS.map((joint) => figure.adr(joint));
    figure.visible = under.visible = false;
  }

  /** He has arrived. */
  get ready(): boolean {
    return this.there && this.size.x > 0.9;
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

  /** From here on he goes over to whatever comes next, within so many seconds. */
  ease(seconds: number): void {
    this.over = this.still ? 0 : seconds;
    this.left = -1;
  }
  /** Takes a pose and looks at a point of the room. */
  pose(stance: Stance, arms: Pose, at: Vector3, dt: number): void {
    const { next } = this;
    next.base = [stance.x ?? 0, stance.hips, stance.z ?? 0, 0];
    JOINTS.forEach((joint, i) => (next.joints[i] = arms[joint] ?? stance.body[joint] ?? 0));
    this.show(at, dt);
  }
  /** A moment of a whole movement. */
  play(clip: Clip, t: number, at: Vector3, dt: number): void {
    clip.at(t, this.next);
    this.show(at, dt);
  }
  private show(at: Vector3, dt: number): void {
    const { figure, gaze, spot, nudge, next, shown, rest, places, q } = this;
    if (this.left < 0) {
      // the difference between the two movements fades away
      this.left = this.over;
      next.base.forEach((v, i) => (rest.base[i] = (shown.base[i] ?? v) - v));
      next.joints.forEach((v, i) => (rest.joints[i] = (shown.joints[i] ?? v) - v));
    }
    this.left = Math.max(0, this.left - dt);
    const f = this.over > 0 ? this.left / this.over : 0;
    const keep = f * f * (3 - 2 * f);
    next.base.forEach((v, i) => (shown.base[i] = v + (rest.base[i] ?? 0) * keep));
    next.joints.forEach((v, i) => (shown.joints[i] = v + (rest.joints[i] ?? 0) * keep));

    const [x, up, z, turn] = shown.base;
    q.length = 0;
    q.push(x, -z, up, Math.cos(turn / 2), 0, 0, Math.sin(turn / 2));
    shown.joints.forEach((angle, i) => (q[places[i] ?? 0] = angle));
    const joint = (name: string) => shown.joints[JOINTS.indexOf(name)] ?? 0;
    // the outer half of the fingers follows the inner one
    for (const side of ['left', 'right']) {
      q[figure.adr(`${side}_tips`)] = joint(`${side}_fingers`) * 1.05;
      q[figure.adr(`${side}_thumb`)] = -0.1 + 0.3 * joint(`${side}_fingers`);
    }
    const lean = joint('waist_pitch') + nudge.x;
    q[figure.adr('waist_pitch')] = lean;
    this.toOwn(at, spot);
    spot.x -= x;
    spot.y -= HEAD;
    spot.z -= z;
    const flat = Math.hypot(spot.x, spot.z);
    const yaw = clamp(Math.atan2(spot.x, spot.z) - joint('waist_yaw') - turn, -1.05, 1.05);
    const pitch = clamp(Math.atan2(-spot.y, flat) - lean, -0.5, 0.5);
    gaze.yaw = this.still ? yaw : damp(gaze.yaw, yaw, 7, dt);
    gaze.pitch = this.still ? pitch : damp(gaze.pitch, pitch, 7, dt);
    q[figure.adr('neck_yaw')] = gaze.yaw;
    q[figure.adr('neck_pitch')] = gaze.pitch;
    // the head stays upright while the shoulders tip
    q[figure.adr('neck_roll')] = -0.7 * joint('waist_roll');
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
