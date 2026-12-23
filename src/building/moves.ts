/**
 * Whole movements of the owner's figure, solved beforehand (tools/building/figure/dribbletable.py and
 * shottable.py): joint angles thirty times a second, and the way of the ball. In the figure's own frame:
 * x to its left, y up, z forward, metres.
 */
import { Vector3 } from 'three';
import { clamp, lerp } from './acts/shared';
import table from './moves.json';

/** Every number is the difference to the one before. */
const unpack = (rows: number[][], size: (row: number) => number): Float32Array[] =>
  rows.map((row, i) => {
    let sum = 0;
    return Float32Array.from(row, (step) => (sum += step) / size(i));
  });
/** Three places and the turn of the hips; then the joints. */
const PLACE = 4;

export interface Frame {
  /** Hips: to the left, up, forward, and turned to the left. */
  base: [number, number, number, number];
  joints: Float32Array;
}
export const JOINTS: readonly string[] = table.joints;

export class Clip {
  readonly seconds: number;
  private readonly rows: Float32Array[];
  constructor(raw: { seconds: number; pose: number[][] }) {
    this.seconds = raw.seconds;
    this.rows = unpack(raw.pose, (row) => (row < 3 ? 1e4 : 1e3));
  }
  /** The pose at `t` seconds, on a smooth curve through the stored ones. */
  at(t: number, out: Frame): Frame {
    const last = (this.rows[0]?.length ?? 1) - 1;
    const f = clamp(t / this.seconds, 0, 1) * last;
    const i = Math.min(Math.floor(f), last - 1);
    const u = f - i;
    this.rows.forEach((row, k) => {
      const [b, c] = [row[i] ?? 0, row[i + 1] ?? 0];
      const [a, d] = [row[i - 1] ?? 2 * b - c, row[i + 2] ?? 2 * c - b];
      const x = b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
      if (k < PLACE) out.base[k] = x;
      else out.joints[k - PLACE] = x;
    });
    return out;
  }
}
export const frame = (): Frame => ({ base: [0, 0, 0, 0], joints: new Float32Array(JOINTS.length) });

/** A row of bounces from hand to hand. It begins and ends when the ball is on the floor. */
export class Trick extends Clip {
  /** When the ball touches the floor, seconds; the last one is the end. */
  readonly hits: readonly number[];
  private readonly way: number[][];
  constructor(raw: { seconds: number; pose: number[][]; ball: number[][]; hits: number[] }) {
    super(raw);
    this.hits = raw.hits;
    this.way = raw.ball;
  }
  /** Middle of the ball: pieces of cubic curves. */
  ball(t: number, out: Vector3): Vector3 {
    let piece = this.way[0] ?? [];
    for (const next of this.way) if ((next[0] ?? 0) <= t) piece = next;
    const s = t - (piece[0] ?? 0);
    const c = (i: number) => piece[i] ?? 0;
    const axis = (k: number) => c(1 + k) + s * (c(4 + k) + s * (c(7 + k) + s * c(10 + k)));
    return out.set(axis(0), axis(1), axis(2));
  }
}
const { pound, cross, legs, low, back, shot } = table.clips;
/** The plain dribble, and what he can do besides. */
export const POUND = new Trick(pound);
export const TRICKS: readonly Trick[] = [cross, legs, low, back].map((raw) => new Trick(raw));

/** One jump shot, from the ball at the chest until the hands are open for the next one. */
class Shot extends Clip {
  /** When the ball leaves the hands. */
  readonly leave: number;
  private readonly path: Float32Array[];
  constructor(raw: { seconds: number; pose: number[][]; leave: number; path: number[][] }) {
    super(raw);
    this.leave = raw.leave;
    this.path = unpack(raw.path, () => 1e4);
  }
  /** Middle of the ball while he holds it. */
  ball(t: number, out: Vector3): Vector3 {
    const last = (this.path[0]?.length ?? 1) - 1;
    const f = clamp(t / this.leave, 0, 1) * last;
    const i = Math.min(Math.floor(f), last - 1);
    const axis = (k: number) => lerp(this.path[k]?.[i] ?? 0, this.path[k]?.[i + 1] ?? 0, f - i);
    return out.set(axis(0), axis(1), axis(2));
  }
}
export const SHOT = new Shot(shot);
