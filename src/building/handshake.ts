/**
 * The handshake: the G1 at the red door offers its right hand; the visitor presses it and shakes.
 *
 * No inverse kinematics here. handshake.json holds waist and arm angles, solved beforehand with
 * MuJoCo, for a small grid of palm positions; in between they are interpolated (3 mm error on
 * average, 19 mm in the farthest corner). Positions are metres in the robot's own frame: x forward, y to its
 * left, z up.
 */
import { MathUtils, Matrix4, Vector3 } from 'three';
import table from './handshake.json';
import type { View } from './building';
import type { Robot } from './robot';

const { clamp, damp, lerp, smoothstep } = MathUtils;

export type ShakeEvent = 'grip' | 'stroke' | 'release';
type Point = [number, number, number];
const AXES = [table.box.x, table.box.y, table.box.z] as [Point, Point, Point];
const OFFER: Point = [0.39, -0.16, 0.96];
/** Where the open hand points after a shake: down to the visitor's right, where the links are. */
const SHOW: Point = [0.36, -0.1, 0.89];

/** Finger angles, open and closed. Order: thumb 0–2, middle 0–1, index 0–1. */
const OPEN = [0, 0.25, -0.1, 0.12, 0.15, 0.12, 0.15];
const CLOSED = [0, -0.55, -0.7, 0.95, 0.9, 0.95, 0.9];
/** Addresses in the joint vector of the G1. */
const FIRST_FINGER = 43;
const WAIST_YAW = 19;
const WAIST_PITCH = 21;
const WRIST_ROLL = 40;
/** The robot shakes by itself when the visitor holds still. */
const STROKES = { size: 0.035, rate: 1.9, count: 3, after: 0.25 };

/** Joint angles that bring the palm to `p`: trilinear interpolation in the table. */
function arm(p: Point): number[] {
  const cell = AXES.map(([from, to, n], i) => {
    const f = clamp(((p[i] ?? 0) - from) / (to - from), 0, 1) * (n - 1);
    const low = Math.min(Math.floor(f), n - 2);
    return { low, part: f - low, n };
  });
  const out = table.joints.map(() => 0);
  for (let corner = 0; corner < 8; corner++) {
    let weight = 1;
    let index = 0;
    cell.forEach(({ low, part, n }, i) => {
      const high = (corner >> i) & 1;
      weight *= high ? part : 1 - part;
      index = index * n + low + high;
    });
    table.poses[index]?.forEach((angle, j) => (out[j] = (out[j] ?? 0) + angle * weight));
  }
  return out;
}

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Moves `a` towards `b` in place. */
const mix = (a: Point, b: Point, f: number) => a.forEach((v, i) => (a[i] = lerp(v, b[i] ?? v, f)));
const inBox = (p: Point): Point => p.map((v, i) => clamp(v, AXES[i]?.[0] ?? v, AXES[i]?.[1] ?? v)) as Point;

export class Handshake {
  /** Middle of the palm in the room, for placing the button. */
  readonly palm = new Vector3();
  /** How fast the hand moves, 0 to 1, for the sound of the motors. */
  effort = 0;
  onEvent: ((event: ShakeEvent) => void) | undefined;

  private readonly rest: number[];
  private readonly toRobot = new Matrix4();
  private readonly at: Point = [...OFFER];
  private readonly speed: Point = [0, 0, 0];
  private held = false;
  private grip = 0;
  private yaw = 0;
  private bow = 0;
  private last: Point = [...OFFER];
  /** How long the visitor has held still, and the time into the robot's own strokes (−1: none). */
  private still = 0;
  private stroke = -1;
  /** Started from the keyboard: wherever the pointer lies, it takes no part. */
  private alone = false;
  /** Seconds since the hand was let go. */
  private since = 99;
  private idle = 0;
  /** For counting strokes: is the hand on its way down, and from where. */
  private sinking = false;
  private high = 0;

  constructor(
    private readonly robot: Robot,
    private readonly ceiling: number,
  ) {
    this.rest = [...robot.q];
    robot.updateMatrix();
    this.toRobot.copy(robot.matrix).invert();
    this.palm.copy(this.inRoom(OFFER));
  }

  private inRoom([x, y, z]: Point): Vector3 {
    return new Vector3(x, z, -y).applyMatrix4(this.robot.matrix);
  }
  private inRobot(p: Vector3): Point {
    const v = p.clone().applyMatrix4(this.toRobot);
    return [v.x, -v.z, v.y];
  }

  /**
   * A picture of the robot from the hips up with its hand, `width` robot metres wide, for a window
   * of the given shape (width / height). Follows the robot if its place in the room changes.
   */
  view(width: number, shape: number): View {
    const { scale, position } = this.robot;
    const k = scale.x;
    const distance = 2.3 * k;
    // the picture is planned where the robot stands; the engine wants it at the front of the room
    const shrink = distance / (distance - position.z);
    const [eye, low] = [0.95 * k, 0.5 * k];
    const lift = Math.max(0, eye + (low - eye) * shrink);
    // not higher than the room; when that makes the picture narrow, the hand matters more than the
    // robot's other shoulder
    const across = Math.min(width * k * shrink, (this.ceiling - lift) * shape);
    const missing = Math.max(0, 1.2 - across / (k * shrink));
    return {
      width: across,
      x: position.x + (0.03 - 0.4 * missing) * k,
      lift,
      eye: [eye, distance],
    };
  }

  /** The visitor takes the hand, or lets go. */
  press(on: boolean): void {
    if (on === this.held) return;
    this.held = on;
    this.alone = false;
    this.idle = 0;
    this.still = 0;
    this.stroke = -1;
    if (!on) this.since = 0;
    this.onEvent?.(on ? 'grip' : 'release');
  }
  /** Three strokes without a pointer, for the keyboard. */
  greet(): void {
    this.press(true);
    this.alone = true;
    this.stroke = 0;
  }

  /** `pointer` is the visitor's finger in the room, on the palm's plane. */
  update(t: number, dt: number, pointer: Vector3 | null): void {
    const finger = pointer && !this.alone ? this.inRobot(pointer) : null;
    const goal: Point = [...OFFER];
    goal[2] += Math.sin(t * 1.6) * 0.006;
    this.since += dt;
    let near = 0;
    if (this.held) this.shake(goal, finger, dt);
    else {
      // meet a finger that comes close, but stay where the button is
      if (finger) {
        near = 1 - smoothstep(distance(finger, OFFER), 0.12, 0.4);
        mix(goal, finger, near * 0.5);
      }
      this.idle = near > 0.2 ? 0 : this.idle + dt;
      // lift the hand a little after a while, twice at most
      const lift = this.idle % 6;
      if (this.idle > 6 && this.idle < 18 && lift < 0.7) goal[2] += 0.03 * Math.sin((lift / 0.7) * Math.PI);
    }
    const show = this.held ? 0 : smoothstep(this.since, 0.25, 0.8) * (1 - smoothstep(this.since, 2.3, 3.1));
    mix(goal, SHOW, show);
    this.move(inBox(goal), this.held ? 22 : 9, dt);

    // the robot stands at an angle, so that its palm can be seen; its chest turns to the visitor,
    // because it has no neck
    const aside = clamp(((finger?.[1] ?? OFFER[1]) - OFFER[1]) * 0.5, -0.1, 0.1);
    const look = 0.16 + show * 0.12 + near * aside;
    this.yaw = damp(this.yaw, look, 5, dt);
    this.bow = damp(
      this.bow,
      this.held ? 0.02 + clamp(-this.speed[2] * 0.12, -0.03, 0.05) : show * 0.05,
      10,
      dt,
    );
    this.grip = damp(this.grip, this.held ? 1 : 0, this.held ? 16 : 11, dt);
    this.effort = Math.min(1, Math.hypot(...this.speed) / 0.6);
    this.pose(show);
    this.count();
  }

  /** The visitor leads; when they hold still, the robot does three strokes, once per grip. */
  private shake(goal: Point, finger: Point | null, dt: number): void {
    if (finger) {
      if (distance(finger, this.last) > dt * 0.12 && this.stroke < 0) this.still = Math.min(this.still, 0);
      this.last = finger;
      mix(goal, finger, 1);
    }
    this.still += dt;
    if (this.still > STROKES.after && this.stroke < 0) {
      this.still = -Infinity;
      this.stroke = 0;
    }
    if (this.stroke < 0) return;
    this.stroke += dt;
    goal[2] = clamp(goal[2], AXES[2][0] + STROKES.size, AXES[2][1] - STROKES.size);
    goal[2] -= STROKES.size * Math.sin(this.stroke * STROKES.rate * 2 * Math.PI);
    if (this.stroke < STROKES.count / STROKES.rate) return;
    this.stroke = -1;
    this.still = -Infinity;
    if (this.alone) this.press(false);
  }

  /** A critically damped spring; small steps keep it stable on slow machines. */
  private move(goal: Point, pull: number, dt: number): void {
    const steps = Math.max(1, Math.ceil(dt * 120));
    const h = dt / steps;
    for (let n = 0; n < steps; n++)
      for (const i of [0, 1, 2] as const) {
        this.speed[i] += (pull * pull * (goal[i] - this.at[i]) - 2 * pull * this.speed[i]) * h;
        this.at[i] += this.speed[i] * h;
      }
  }

  private pose(show: number): void {
    const q = [...this.rest];
    // the table knows a straight waist, so look the palm up as seen from the turned one
    const [c, s] = [Math.cos(this.yaw), Math.sin(this.yaw)];
    const [x, y, z] = this.at;
    const angles = arm([c * x + s * y, c * y - s * x, z]);
    table.joints.forEach((address, j) => (q[address] = angles[j] ?? 0));
    q[WAIST_YAW] = (q[WAIST_YAW] ?? 0) + this.yaw;
    q[WAIST_PITCH] = (q[WAIST_PITCH] ?? 0) + this.bow;
    // palm up when it shows the way
    q[WRIST_ROLL] = clamp((q[WRIST_ROLL] ?? 0) + show * 1.25, -1.9, 1.9);
    OPEN.forEach((open, i) => (q[FIRST_FINGER + i] = lerp(open, CLOSED[i] ?? open, this.grip)));
    this.robot.pose(q);
    this.palm.copy(this.inRoom(this.at));
  }

  /** One event per downstroke, at its lowest point. */
  private count(): void {
    const down = this.speed[2] < 0;
    if (down && !this.sinking) this.high = this.at[2];
    if (!down && this.sinking && this.held && this.high - this.at[2] > 0.015) this.onEvent?.('stroke');
    this.sinking = down;
  }
}
