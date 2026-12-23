/**
 * What the rooms' acts have in common: the types, and small tools for motion with weight.
 *
 * Coordinates: `at(x, y, z)` takes the set's own metres (x right, y into the room, z up) and gives a
 * point of the room as the engine sees it (y up, z towards the visitor).
 */
import {
  DynamicDrawUsage,
  MathUtils,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferAttribute,
  type Mesh,
  type Object3D,
} from 'three';
import type { Motion, RoomSpec } from '../assets';
import type { Handshake } from '../handshake';
import type { Robot } from '../robot';

export const { clamp, damp, lerp, smoothstep } = MathUtils;
/** Depth of every room, from the window to the back wall. */
export const DEPTH = 2.6;

export interface RoomState {
  /** Seconds since the start, and since the last frame. */
  t: number;
  dt: number;
  /** The visitor is pointing at this room, or stands in it. */
  hover: boolean;
  /** The visitor stands in this room. */
  inside?: boolean;
  /** The visitor sees this room from within the building: stands in it, or walks past it. */
  indoors?: boolean;
  /** The pointer in the room, on a plane `depth` metres in; null when it is elsewhere. */
  pointer: (depth: number) => Vector3 | null;
  /** The pointer on the floor, or on a level `height` metres above it; null when it is elsewhere. */
  floor: (height?: number) => Vector3 | null;
}
export interface RoomParts {
  spec: RoomSpec;
  nodes: Map<string, Object3D>;
  robots: Robot[];
  motions: Record<string, Motion>;
}

/** Sounds that a contact can make. */
export type Contact =
  /** A finger takes hold of something, and lets go. */
  | 'grab'
  | 'release'
  /** Something soft or round lands: strength is how hard. */
  | 'bounce'
  | 'thump'
  /** Something small and exact: a frame locks on, a line appears, a camera takes its picture. */
  | 'click'
  | 'tick'
  | 'shutter'
  /** A wish is fulfilled: the arm reaches its ring, a task is done. */
  | 'done'
  /** A command is given. */
  | 'press'
  /** Something flies off. */
  | 'whoosh'
  | 'launch'
  /** Room by room. */
  | 'net'
  | 'rim'
  | 'belt'
  | 'reject'
  | 'splash'
  | 'steps'
  | 'door'
  /** The cleaning robot takes in a piece. */
  | 'suck'
  /** The screwdriver takes out one screw, and the screw falls into the tray. */
  | 'drill'
  | 'clink';

/** A finger, the mouse or a key on a thing. */
export interface Touch {
  /** Where it is: on the plane through the middle of the thing, parallel to the window. */
  p: Vector3;
  /** Its speed in metres a second, also when it lets go. */
  v: Vector3;
}
/** A thing that can be taken. src/scripts/handles.ts keeps a button on each of them. */
export interface Handle {
  /** What it does, for people who cannot see it. */
  name: string;
  /** Its middle (the act keeps this up to date) and how large it is, in metres of the room. */
  at: Vector3;
  r: number;
  /** Half its width, when it is wider than high. */
  w?: number;
  /** Where its light goes when there is something to read in the middle: right and down, −1 to 1. */
  dot?: [right: number, down: number];
  /** One of several things that do the same: no mark, and no stop for the keyboard. */
  extra?: boolean;
  /** It cannot be touched right now. */
  off?: () => boolean;
  start?: (touch: Touch) => void;
  /** Called in every frame while it is held. */
  move?: (touch: Touch) => void;
  end?: (touch: Touch) => void;
  /** A short touch; also Enter and Space. Without start and move, it is only a button. */
  tap?: () => void;
}

export interface Act {
  update: (state: RoomState) => void;
  /** The visitor clicked or tapped inside the room, but on none of its handles. */
  poke?: (at: Pick<RoomState, 'pointer' | 'floor'>) => void;
  /** The visitor comes in: start something worth seeing about a second later. */
  enter?: () => void;
  /** What can be taken. */
  handles?: Handle[];
  /** Called at every contact; set by whoever plays the sounds. */
  onContact?: ((name: Contact, strength: number) => void) | undefined;
  /** The hand that can be shaken. */
  handshake?: Handshake;
}
export interface ActParts extends RoomParts {
  /** Something touches something; strength 0–1. */
  sound: (name: Contact, strength?: number) => void;
  /** The visitor asked for less motion: nothing moves by itself. */
  still: boolean;
}
export type At = (x: number, y: number, z: number) => Vector3;
export type MakeAct = (parts: ActParts, at: At) => Act;

export const need = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error(`Missing ${what}`);
  return value;
};

/** Samples a recorded joint path at `frame` (fractional). */
export function sample(motion: Motion, frame: number, loop = false): number[] {
  const n = motion.frames.length;
  const f = loop ? ((frame % n) + n) % n : clamp(frame, 0, n - 1);
  const i = Math.floor(f);
  const a = motion.frames[i] ?? [];
  const b = motion.frames[loop ? (i + 1) % n : Math.min(i + 1, n - 1)] ?? a;
  const q = [...motion.rest];
  motion.cols.forEach((col, k) => (q[col] = lerp(a[k] ?? 0, b[k] ?? 0, f - i)));
  return q;
}
/** Between two poses. */
export const mixPose = (a: number[], b: number[], f: number) => a.map((x, i) => lerp(x, b[i] ?? x, f));

/** Calls `step` in pieces short enough for stiff springs, also when frames are missing. */
export function inSteps(dt: number, step: (h: number) => void, longest = 1 / 120): void {
  const n = Math.max(1, Math.ceil(dt / longest));
  for (let i = 0; i < n; i++) step(dt / n);
}

/**
 * A mass on a spring. `rate`: how fast it answers (radians a second; 2π is one swing a second);
 * `ratio`: 1 arrives without overshoot, 0.2 swings for a while.
 */
export class Spring {
  v = 0;
  constructor(
    public x: number,
    public rate: number,
    public ratio = 0.5,
  ) {}
  step(dt: number, to: number): number {
    inSteps(dt, (h) => {
      this.v += ((to - this.x) * this.rate * this.rate - 2 * this.ratio * this.rate * this.v) * h;
      this.x += this.v * h;
    });
    return this.x;
  }
  jump(x: number): void {
    this.x = x;
    this.v = 0;
  }
}
/** The same for a point in the room. */
export class Spring3 {
  readonly v = new Vector3();
  private readonly pull = new Vector3();
  constructor(
    readonly x: Vector3,
    public rate: number,
    public ratio = 0.5,
  ) {}
  step(dt: number, to: Vector3): Vector3 {
    inSteps(dt, (h) => {
      this.pull.subVectors(to, this.x).multiplyScalar(this.rate * this.rate);
      this.v.addScaledVector(this.v, -2 * this.ratio * this.rate * h).addScaledVector(this.pull, h);
      this.x.addScaledVector(this.v, h);
    });
    return this.x;
  }
}

/** What a finger wants from a thing: the spot that was touched stays under the finger. */
export class Hold {
  on = false;
  /** Seconds since the thing was let go. */
  free = Infinity;
  readonly to = new Vector3();
  readonly v = new Vector3();
  private readonly offset = new Vector3();
  constructor(private readonly at: Vector3) {}
  readonly start = ({ p }: Touch): void => {
    this.on = true;
    this.offset.subVectors(this.at, p);
    this.to.copy(this.at);
    this.v.set(0, 0, 0);
  };
  readonly move = ({ p, v }: Touch): void => {
    this.to.addVectors(p, this.offset);
    this.v.copy(v);
  };
  readonly end = ({ v }: Touch): void => {
    this.on = false;
    this.free = 0;
    this.v.copy(v);
  };
  tick(dt: number): void {
    this.free += dt;
  }
}

/** Holds an object in a robot's hand while `held`, keeping the offset it had when it was taken. */
export class Grip {
  private readonly offset = new Matrix4();
  private held = false;
  private readonly m = new Matrix4();
  constructor(
    private readonly robot: Robot,
    private readonly tool: Object3D,
    private readonly object: Object3D,
  ) {}
  private toolInRoom(): Matrix4 {
    this.robot.updateMatrixWorld(true);
    const room = this.robot.parent;
    return this.m
      .copy(room?.matrixWorld ?? new Matrix4())
      .invert()
      .multiply(this.tool.matrixWorld);
  }
  update(hold: boolean): void {
    const tool = this.toolInRoom();
    if (hold && !this.held) {
      this.object.updateMatrix();
      this.offset.copy(tool).invert().multiply(this.object.matrix);
    }
    this.held = hold;
    if (hold)
      tool
        .clone()
        .multiply(this.offset)
        .decompose(this.object.position, this.object.quaternion, this.object.scale);
  }
}

/**
 * A part whose points move one by one, for things made of many small pieces: a track, a net, the
 * ground under the dog. It is done here and not in a shader, so that shadows need nothing extra.
 */
export class Clay {
  /** As it was built: x, y, z of every point in the part's own metres. */
  readonly rest: Float32Array;
  readonly count: number;
  private readonly place: BufferAttribute;
  private readonly normal: BufferAttribute;
  private readonly flat: Float32Array;
  constructor(node: Object3D) {
    const { geometry } = node.children[0] as Mesh;
    this.place = geometry.getAttribute('position') as BufferAttribute;
    this.normal = geometry.getAttribute('normal') as BufferAttribute;
    this.place.setUsage(DynamicDrawUsage);
    this.rest = Float32Array.from(this.place.array);
    this.count = this.place.count;
    this.flat = Float32Array.from({ length: this.count * 3 }, (_, i) =>
      this.normal.getComponent(Math.floor(i / 3), i % 3),
    );
  }
  /** `shape` gets the resting place of a point and returns the new one in `out`. */
  form(shape: (x: number, y: number, z: number, i: number, out: Vector3) => void): void {
    const { rest, place } = this;
    const to = place.array as Float32Array;
    for (let i = 0; i < this.count; i++) {
      const k = i * 3;
      const [x, y, z] = [rest[k] as number, rest[k + 1] as number, rest[k + 2] as number];
      shape(x, y, z, i, point.set(x, y, z));
      to[k] = point.x;
      to[k + 1] = point.y;
      to[k + 2] = point.z;
    }
    place.needsUpdate = true;
  }
  /** Turns the surface of every point; `turn` gets the resting direction in `out`. */
  face(turn: (i: number, out: Vector3) => void): void {
    this.normal.setUsage(DynamicDrawUsage);
    for (let i = 0; i < this.count; i++) {
      turn(i, point.fromArray(this.flat, i * 3));
      this.normal.setXYZ(i, point.x, point.y, point.z);
    }
    this.normal.needsUpdate = true;
  }
}
const point = new Vector3();

export const baseTurn = (r: [number, number, number, number]) => new Quaternion(...r);
/** Leaning to the left (positive) or right, seen by the visitor. */
export const tilt = (angle: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), angle);
