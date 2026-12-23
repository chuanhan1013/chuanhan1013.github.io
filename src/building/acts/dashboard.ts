/**
 * The screen in the shot room, after the project's own dashboard: the turning rates of both sensors run
 * through from the right, every shot is marked in them and cut out, and a small drawing repeats the arm.
 * The rates are not drawn by hand: they come from how the upper arm and the forearm in the room turn.
 *
 * tools/building/sets.py lays the lines flat; here every point is found by its resting place: x = which
 * point of the line, y = 2 × which line, ±½ for its two edges.
 */
import { Quaternion, Vector2, Vector3, type Object3D } from 'three';
import { clamp, Clay, damp, lerp, need, smoothstep } from './shared';

/** Samples a second, points of a line, and so the seconds that can be seen. */
const RATE = 30;
const POINTS = 121;
const SPAN = (POINTS - 1) / RATE;
/** Chart: left and right end, the middle of each row, and how far a line goes up. Metres. */
const [LEFT, RIGHT] = [-0.495, 0.495];
const ROWS = [0.281, 0.077] as const;
const SWING = 0.074;
/** This many radians a second already fill much of a row. */
const FULL = 9;
const LINE = 0.0085;
/** A shot: seconds before and after the ball leaves the hand. */
const [BEFORE, AFTER] = [0.42, 0.34];
const CUT = 37;
const TILES = { x: -0.103, apart: 0.241, y: -0.205, w: 0.19, swing: 0.13 };
/** The drawing of the arm: its shoulder, metres of the screen for one of the figure. */
const STICK = { x: -0.405, y: -0.168, scale: 0.3, w: 0.017, sensor: 0.034 };

type Lines = Float32Array[];
const lines = (count: number, points: number): Lines =>
  Array.from({ length: count }, () => new Float32Array(points));
/** A shot as the sensors saw it, for the picture before the first one: three axes. */
const example = (axis: number, t: number, size: number) =>
  size *
  ([
    -5 * Math.exp(-(((t + 0.2) / 0.1) ** 2)) + 15 * Math.exp(-((t / 0.06) ** 2)) - 6 * bump(t, 0.17, 0.08),
    3 * Math.exp(-(((t + 0.12) / 0.09) ** 2)) - 7 * Math.exp(-(((t - 0.03) / 0.06) ** 2)),
    -4 * Math.exp(-(((t + 0.02) / 0.05) ** 2)) + 4 * bump(t, 0.13, 0.07),
  ][axis] ?? 0);
const bump = (t: number, at: number, wide: number) => Math.exp(-(((t - at) / wide) ** 2));

export class Dashboard {
  private readonly traces: Clay;
  private readonly cuts: Clay;
  private readonly marks: Clay;
  private readonly stick: Clay;
  /** Rates of the upper arm (x, y, z) and of the forearm, the oldest first. */
  private readonly rates = lines(6, POINTS);
  private readonly now = new Float32Array(6);
  /** The three shots that are shown, three lines each: what they are, and what they become. */
  private readonly shown = lines(9, CUT);
  private readonly shots = lines(9, CUT);
  /** Seconds since each of the last shots was over; negative: still to come. */
  private readonly ends = [Infinity, Infinity, Infinity];
  private phase = 0;
  private readonly last = [new Quaternion(), new Quaternion()] as const;
  private fresh = true;
  private readonly at = [new Vector2(), new Vector2(), new Vector2(), new Vector2()] as const;

  constructor(nodes: Map<string, Object3D>) {
    const clay = (name: string) => new Clay(need(nodes.get(name), name));
    this.traces = clay('traces');
    this.cuts = clay('cuts');
    this.marks = clay('marks');
    this.stick = clay('stick');
    // as in the still picture: two shots have just been seen
    const seen = [2.75, 0.8];
    this.rates.forEach((row, k) => {
      for (let i = 0; i < POINTS; i++) {
        const ago = SPAN - i / RATE;
        row[i] = 0.25 * Math.sin(i * 0.9 + k * 2) * Math.sin(i * 0.23 + k);
        seen.forEach(
          (s, n) => (row[i] = (row[i] ?? 0) + example(k % 3, s - ago, (k < 3 ? 0.55 : 1) - 0.12 * n)),
        );
      }
    });
    seen.forEach((ago, i) => (this.ends[i] = ago - AFTER));
    this.shots.forEach((row, k) => {
      for (let i = 0; i < CUT; i++)
        row[i] = example(
          k % 3,
          (i / (CUT - 1)) * (BEFORE + AFTER) - BEFORE,
          [0.85, 1, 0.9][Math.floor(k / 3)] ?? 1,
        );
      this.shown[k]?.set(row);
    });
    this.draw();
  }

  /** The ball has left the hand. */
  shot(): void {
    this.ends.pop();
    this.ends.unshift(-AFTER);
  }
  /** The arm is somebody else's now: its first turn is not a movement. */
  swap(): void {
    this.fresh = true;
  }

  /**
   * `arm`: how the upper arm and the forearm are turned; `joints`: shoulder, elbow, wrist and palm from the
   * side, forward and up, in metres.
   */
  step(dt: number, arm: readonly [Quaternion, Quaternion], joints: readonly Vector2[]): void {
    joints.forEach((p, i) => this.at[i]?.copy(p));
    arm.forEach((turned, part) => {
      const last = this.last[part as 0 | 1];
      step.copy(last).invert().multiply(turned);
      last.copy(turned);
      if (dt <= 0 || this.fresh) return;
      if (step.w < 0) step.set(-step.x, -step.y, -step.z, -step.w);
      const sine = Math.hypot(step.x, step.y, step.z);
      const rate = sine > 1e-5 ? (2 * Math.atan2(sine, step.w)) / sine / dt : 0;
      [step.x, step.y, step.z].forEach((axis, k) => {
        const to = clamp(axis * rate, -40, 40);
        this.now[part * 3 + k] = damp(this.now[part * 3 + k] ?? 0, to, 38, dt);
      });
    });
    this.fresh = false;
    this.phase += Math.min(dt, 0.25) * RATE;
    while (this.phase >= 1) {
      this.phase--;
      this.rates.forEach((row, k) => {
        row.copyWithin(0, 1);
        row[POINTS - 1] = (this.now[k] ?? 0) + 0.12 * Math.sin(sample * (1.1 + 0.37 * k));
      });
      sample++;
    }
    this.ends.forEach((ago, i) => {
      this.ends[i] = ago + dt;
      if (ago < 0 && ago + dt >= 0) this.cut();
    });
    this.shown.forEach((row, k) => {
      const to = this.shots[k];
      for (let i = 0; i < CUT; i++) row[i] = damp(row[i] ?? 0, to?.[i] ?? 0, 9, dt);
    });
    this.draw();
  }
  /** Keeps the shot that is just over: the forearm's three lines go into the last tile. */
  private cut(): void {
    const long = (BEFORE + AFTER) * RATE;
    for (let k = 0; k < 9; k++) {
      const row = this.shots[k] as Float32Array;
      const from = this.rates[3 + (k % 3)] as Float32Array;
      if (k < 6) row.set(this.shots[k + 3] as Float32Array);
      else
        for (let i = 0; i < CUT; i++) {
          const f = POINTS - 1 - long + (i / (CUT - 1)) * long;
          const j = Math.min(Math.floor(f), POINTS - 2);
          row[i] = lerp(from[j] ?? 0, from[j + 1] ?? 0, f - j);
        }
    }
  }

  /** Gives a line its thickness, also where it is steep. */
  private ribbon(clay: Clay, last: number, place: (line: number, i: number, out: Vector2) => void): void {
    clay.form((x, y, _z, _i, out) => {
      const line = Math.round(y / 2);
      const i = Math.round(x);
      place(line, Math.max(0, i - 1), before);
      place(line, Math.min(last, i + 1), after);
      place(line, i, point);
      along.subVectors(after, before);
      const long = along.length() || 1;
      const side = (y > line * 2 ? LINE : -LINE) / 2;
      out.x = point.x - (along.y / long) * side;
      out.y = point.y + (along.x / long) * side;
    });
  }
  private draw(): void {
    const { rates, now, phase, shown, ends, at } = this;
    const wide = (RIGHT - LEFT) / (POINTS - 1);
    const high = (rate: number, swing: number) => Math.tanh(rate / FULL) * swing;
    this.ribbon(this.traces, POINTS - 1, (line, i, out) => {
      // the newest point is what the sensor feels right now
      const rate = i === POINTS - 1 ? now[line] : rates[line]?.[i + 1];
      out.x = i === POINTS - 1 ? RIGHT : Math.max(LEFT, RIGHT - (POINTS - 2 - i + phase) * wide);
      out.y = (ROWS[line < 3 ? 0 : 1] ?? 0) + high(rate ?? 0, SWING);
    });
    this.ribbon(this.cuts, CUT - 1, (line, i, out) => {
      const { x, apart, y, w, swing } = TILES;
      out.x = x + Math.floor(line / 3) * apart + (i / (CUT - 1) - 0.5) * w;
      out.y = y + high(shown[line]?.[i] ?? 0, swing);
    });
    // a frame around every shot in the signal: left, right, above, below
    this.marks.form((x, y, _z, _i, out) => {
      const which = Math.round(y / 2);
      const bar = Math.floor(x / 2 + 0.01);
      const [far, above] = [x - bar * 2 > 0.5, y > which * 2];
      const ago = ends[which] ?? Infinity;
      const scale = (RIGHT - LEFT) / SPAN;
      const pops = ago < 0 ? 0 : smoothstep(ago, 0, 0.16);
      const middle = RIGHT - (ago + (BEFORE + AFTER) / 2) * scale;
      const half = ((BEFORE + AFTER) / 2) * scale * lerp(0.6, 1, pops);
      const [l, r] = [Math.max(LEFT - 0.006, middle - half), Math.min(RIGHT + 0.006, middle + half)];
      if (pops === 0 || r - l < 0.02) {
        out.set(LEFT, 0.18, -0.01);
        return;
      }
      const [low, top] = [-0.004, 0.374];
      const t = 0.008;
      if (bar === 0) out.set(far ? l + t : l, above ? top : low, 0.0005);
      else if (bar === 1) out.set(far ? r : r - t, above ? top : low, 0.0005);
      else if (bar === 2) out.set(far ? r : l, above ? top : top - t, 0.0005);
      else out.set(far ? r : l, above ? low + t : low, 0.0005);
    });
    this.stick.form((x, y, _z, _i, out) => {
      const part = Math.round(y / 2);
      const side = y > part * 2 ? 0.5 : -0.5;
      // 0–2: upper arm, forearm, hand; 3 and 4: the sensors on the first two
      const bone = part < 3 ? part : part - 3;
      const [a, b] = [at[bone] ?? point, at[bone + 1] ?? point];
      along.subVectors(b, a);
      const long = along.length() || 1;
      along.divideScalar(long);
      const { scale, w, sensor } = STICK;
      const f = part < 3 ? x * long * scale : (long * scale) / 2 + (x - 0.5) * sensor;
      const s = side * (part < 3 ? w : sensor * 0.8);
      out.x = STICK.x + a.x * scale + along.x * f - along.y * s;
      out.y = STICK.y + a.y * scale + along.y * f + along.x * s;
      out.z = part < 3 ? 0 : 0.001;
    });
  }
}
let sample = 0;
const step = new Quaternion();
const [before, after, point, along] = [new Vector2(), new Vector2(), new Vector2(), new Vector2()];
/** From the side, seen by somebody who stands to his right. */
export const fromSide = (p: Vector3, out: Vector2) => out.set(p.z, p.y);
