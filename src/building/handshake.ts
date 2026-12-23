/**
 * The handshake: the figure at the red door offers its right hand; the visitor presses it and shakes.
 *
 * No inverse kinematics here. handshake.json holds waist and arm angles, solved beforehand
 * (tools/building/shaketable.py), for a small grid of palm positions; in between they are
 * interpolated. Positions are metres in the figure's own frame: forward, to its left, up.
 */
import { MathUtils, Matrix4, Vector3 } from 'three';
import table from './handshake.json';
import type { View } from './building';
import type { Robot } from './robot';

const { clamp, damp, lerp, smoothstep } = MathUtils;

export type ShakeEvent = 'grip' | 'stroke' | 'release';
type Point = [number, number, number];
const AXES = [table.box.x, table.box.y, table.box.z] as [Point, Point, Point];
const OFFER: Point = [0.385, -0.1, 0.82];
/** Where the open hand points after a shake: down to the visitor's right, where the links are. */
const SHOW: Point = [0.34, -0.06, 0.75];
/** The left hand shows the way in, palm up: joint, its angle before the chest and with the hand held out. */
const WELCOME: [joint: string, from: number, to: number][] = [
  ['left_shoulder_pitch', -0.662, -0.673],
  ['left_shoulder_roll', -0.35, -0.304],
  ['left_shoulder_yaw', 0.698, -1.057],
  ['left_elbow', 1.29, 1.237],
  ['left_forearm', -0.684, -0.606],
  ['left_wrist', 0, 0],
  ['left_fingers', 0.1, 0.05],
  ['left_tips', 0.15, 0.08],
];
/** How far the right hand closes around another one. */
const GRIP: [joint: string, angle: number][] = [
  ['right_fingers', 0.5],
  ['right_tips', 0.55],
  ['right_thumb', 0.4],
];
/** The figure shakes by itself when the visitor holds still. */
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
  private readonly toFigure = new Matrix4();
  private readonly at: Point = [...OFFER];
  private readonly speed: Point = [0, 0, 0];
  private held = false;
  private yaw = 0;
  private readonly head = { yaw: 0, pitch: 0 };
  /** Addresses of the joints that move here, in the joint vector. */
  private readonly table: number[];
  private readonly welcome: [joint: number, from: number, to: number][];
  private readonly fingers: [joint: number, angle: number][];
  private grip = 0;
  private readonly joint: Record<'waist' | 'bow' | 'forearm' | 'yaw' | 'pitch', number>;
  private bow = 0;
  private last: Point = [...OFFER];
  /** How long the visitor has held still, and the time into the figure's own strokes (−1: none). */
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
    private readonly figure: Robot,
    private readonly ceiling: number,
  ) {
    this.rest = [...figure.q];
    const adr = (joint: string) => figure.adr(joint);
    this.table = table.joints.map(adr);
    this.welcome = WELCOME.map(([joint, from, to]) => [adr(joint), from, to]);
    this.fingers = GRIP.map(([joint, angle]) => [adr(joint), angle]);
    this.joint = {
      waist: adr('waist_yaw'),
      bow: adr('waist_pitch'),
      forearm: adr('right_forearm'),
      yaw: adr('neck_yaw'),
      pitch: adr('neck_pitch'),
    };
    figure.updateMatrix();
    this.toFigure.copy(figure.matrix).invert();
    this.palm.copy(this.inRoom(OFFER));
  }

  private inRoom([forward, left, up]: Point): Vector3 {
    return new Vector3(left, up, forward).applyMatrix4(this.figure.matrix);
  }
  private inFigure(p: Vector3): Point {
    const v = p.clone().applyMatrix4(this.toFigure);
    return [v.z, v.x, v.y];
  }

  /**
   * A picture of the figure from the hips up with its hand, `width` of its metres wide, for a window
   * of the given shape (width / height). Follows the figure if its place in the room changes.
   */
  view(width: number, shape: number): View {
    const { scale, position } = this.figure;
    const k = scale.x;
    const distance = 2.3 * k;
    // the picture is planned where the figure stands; the engine wants it at the front of the room
    const shrink = distance / (distance - position.z);
    const [eye, low] = [0.92 * k, 0.36 * k];
    const lift = Math.max(0, eye + (low - eye) * shrink);
    // not higher than the room; when that makes the picture narrow, the hand matters more than the
    // other shoulder
    const across = Math.min(width * k * shrink, (this.ceiling - lift) * shape);
    const missing = Math.max(0, 1.2 - across / (k * shrink));
    return {
      width: across,
      x: position.x + (0.11 - 0.3 * missing) * k,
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

  /**
   * `pointer` is the visitor's finger in the room, on the palm's plane; `welcome` is how far the
   * left arm is raised to show the way in, and `sweep` how far it has moved outwards, 0 to 1 each.
   */
  update(t: number, dt: number, pointer: Vector3 | null, welcome: number, sweep: number): void {
    const finger = pointer && !this.alone ? this.inFigure(pointer) : null;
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

    // the figure stands at an angle, so that its palm can be seen; its head turns to the visitor
    const aside = near * clamp(((finger?.[1] ?? OFFER[1]) - OFFER[1]) * 0.5, -0.1, 0.1);
    this.yaw = damp(this.yaw, show * 0.12 + aside + welcome * 0.1, 5, dt);
    // a glance at the door, or at the hand that it holds
    this.head.yaw = damp(this.head.yaw, lerp(0.8 + show * 0.05, 1.15, welcome) - this.yaw, 5, dt);
    this.head.pitch = damp(this.head.pitch, this.held ? 0.16 : show * 0.12, 5, dt);
    this.bow = damp(
      this.bow,
      this.held ? 0.02 + clamp(-this.speed[2] * 0.12, -0.03, 0.05) : show * 0.05,
      10,
      dt,
    );
    this.grip = damp(this.grip, this.held ? 1 : 0, this.held ? 16 : 11, dt);
    this.effort = Math.min(1, Math.hypot(...this.speed) / 0.6);
    this.pose(show, welcome, sweep);
    this.count();
  }

  /** The visitor leads; when they hold still, the figure does three strokes, once per grip. */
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

  private pose(show: number, welcome: number, sweep: number): void {
    const q = [...this.rest];
    const add = (joint: number, angle: number) => (q[joint] = (q[joint] ?? 0) + angle);
    const { waist, bow, forearm, yaw, pitch } = this.joint;
    // the table knows a straight waist, so look the palm up as seen from the turned one
    const [c, s] = [Math.cos(this.yaw), Math.sin(this.yaw)];
    const [x, y, z] = this.at;
    const angles = arm([c * x + s * y, c * y - s * x, z]);
    this.table.forEach((joint, j) => (q[joint] = angles[j] ?? 0));
    const turned = q[waist] ?? 0;
    add(waist, this.yaw);
    add(bow, this.bow);
    // palm up when it shows the way
    add(forearm, -show * 1.1);
    add(yaw, this.head.yaw - turned);
    add(pitch, this.head.pitch - this.bow);
    for (const [joint, from, to] of this.welcome)
      q[joint] = lerp(q[joint] ?? 0, lerp(from, to, sweep), welcome);
    for (const [joint, angle] of this.fingers) add(joint, angle * this.grip);
    this.figure.pose(q);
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
