/**
 * Whole-arm obstacle avoidance that runs in the browser. This is a textbook controller written for
 * this page (velocity dampers, Faverjon & Tournassoud 1987, in a small quadratic program). It is
 * not the method of the research project, and it shows no research results.
 *
 * Each step finds the joint velocity that best moves the tool to its target, subject to limits on
 * how fast any part of the arm may approach the ball, the floor or the arm's own base:
 *
 *   minimise  w·|J dq − v|² + ε·|dq − k(home − q)|²
 *   subject to  n·(J_p dq − v_ball) ≥ −ξ (d − d_safe) / (d_influence − d_safe)   for every close pair
 *               joint speed and joint range limits
 *
 * It is solved with projected Gauss–Seidel on the dual; bounded multipliers keep it well behaved
 * when the ball leaves no feasible way out.
 */
import {
  CAPSULES,
  DQ_MAX,
  FLANGE,
  forward,
  makeFrames,
  Q_MAX,
  Q_MIN,
  toWorld,
  type Capsule,
  type Vec3,
} from './model.ts';

export interface Ball {
  p: Vec3;
  v: Vec3;
  r: number;
}
export interface Clearance {
  /** Distance between the ball and the nearest capsule surface (m). */
  distance: number;
  /** Index into CAPSULES. */
  capsule: number;
  /** Nearest points on the arm and on the ball. */
  onArm: Vec3;
  onBall: Vec3;
}

export const HOME = [0, -0.35, 0, -2.05, 0, 1.75, 0.785];
const SAFE = 0.055;
const INFLUENCE = 0.26;
const DAMPING = 0.9;
/** Pairs that could meet: forearm and hand against the base and upper arm. */
const SELF: [number, number][] = [];
CAPSULES.forEach((a, i) =>
  CAPSULES.forEach((b, j) => {
    if (a.link >= 5 && b.link <= 2) SELF.push([i, j]);
  }),
);

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a: Vec3, d: Vec3, t: number): Vec3 => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Nearest points of two segments (Ericson, Real-Time Collision Detection, 5.1.9). */
function segments(p1: Vec3, q1: Vec3, p2: Vec3, q2: Vec3): [Vec3, Vec3] {
  const d1 = sub(q1, p1);
  const d2 = sub(q2, p2);
  const r = sub(p1, p2);
  const a = dot(d1, d1) + 1e-12;
  const e = dot(d2, d2) + 1e-12;
  const b = dot(d1, d2);
  const c = dot(d1, r);
  const f = dot(d2, r);
  const den = a * e - b * b;
  let s = den > 1e-12 ? clamp((b * f - c * e) / den, 0, 1) : 0;
  const t = clamp((b * s + f) / e, 0, 1);
  s = clamp((b * t - c) / a, 0, 1);
  return [mix(p1, d1, s), mix(p2, d2, t)];
}

/** Solves H x = b in place for a small symmetric positive definite H (Cholesky factor in `L`). */
function solve(L: Float64Array, b: Float64Array): Float64Array {
  const x = new Float64Array(b);
  const at = (r: number, c: number) => L[7 * r + c] as number;
  for (let i = 0; i < 7; i++) {
    let s = x[i] as number;
    for (let k = 0; k < i; k++) s -= at(i, k) * (x[k] as number);
    x[i] = s / at(i, i);
  }
  for (let i = 6; i >= 0; i--) {
    let s = x[i] as number;
    for (let k = i + 1; k < 7; k++) s -= at(k, i) * (x[k] as number);
    x[i] = s / at(i, i);
  }
  return x;
}
function cholesky(H: Float64Array): Float64Array {
  const L = new Float64Array(49);
  for (let i = 0; i < 7; i++) {
    for (let j = 0; j <= i; j++) {
      let s = H[7 * i + j] as number;
      for (let k = 0; k < j; k++) s -= (L[7 * i + k] as number) * (L[7 * j + k] as number);
      L[7 * i + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / (L[7 * j + j] as number);
    }
  }
  return L;
}

export class ArmController {
  readonly q = Float64Array.from(HOME);
  readonly dq = new Float64Array(7);
  readonly frames = forward(HOME, makeFrames());
  clearance: Clearance = { distance: Infinity, capsule: 0, onArm: [0, 0, 0], onBall: [0, 0, 0] };

  /** Row of the Jacobian for the speed of a point on `link` along `n`. */
  private along(
    n: Vec3,
    point: Vec3,
    link: number,
    row: Float64Array = new Float64Array(7),
    sign = 1,
  ): Float64Array {
    for (let i = 0; i < link; i++) {
      const t = this.frames[i + 1] as Float64Array;
      const z: Vec3 = [t[2] as number, t[6] as number, t[10] as number];
      const r = sub(point, [t[3] as number, t[7] as number, t[11] as number]);
      row[i] =
        (row[i] as number) +
        sign *
          (n[0] * (z[1] * r[2] - z[2] * r[1]) +
            n[1] * (z[2] * r[0] - z[0] * r[2]) +
            n[2] * (z[0] * r[1] - z[1] * r[0]));
    }
    return row;
  }

  tool(): Vec3 {
    return toWorld(this.frames, 7, FLANGE);
  }

  /** Clearance of the ball against one capsule. */
  private against(ball: Ball, index: number): Clearance {
    const c = CAPSULES[index] as Capsule;
    const a = toWorld(this.frames, c.link, c.a);
    const d = sub(toWorld(this.frames, c.link, c.b), a);
    const t = clamp(dot(sub(ball.p, a), d) / (dot(d, d) + 1e-12), 0, 1);
    const p = mix(a, d, t);
    const u = sub(p, ball.p);
    const l = Math.sqrt(dot(u, u)) || 1e-9;
    const n: Vec3 = [u[0] / l, u[1] / l, u[2] / l];
    return {
      distance: l - c.r - ball.r,
      capsule: index,
      onArm: mix(p, n, -c.r),
      onBall: mix(ball.p, n, ball.r),
    };
  }

  /** Smallest clearance between the ball and the arm at the current pose. */
  measure(ball: Ball): Clearance {
    let best = this.against(ball, 0);
    for (let i = 1; i < CAPSULES.length; i++) {
      const c = this.against(ball, i);
      if (c.distance < best.distance) best = c;
    }
    return (this.clearance = best);
  }

  /**
   * Moves the ball towards `goal` with a speed limit. The arm is solid: a ball driven into it is
   * stopped at the surface and slides around.
   */
  chase(ball: Ball, goal: Vec3, dt: number, speed: number): void {
    const d = sub(goal, ball.p);
    const l = Math.sqrt(dot(d, d)) + 1e-9;
    const s = Math.min(speed, 7 * l) / l;
    const k = 1 - Math.exp(-18 * dt);
    const from: Vec3 = [...ball.p];
    ball.p = mix(ball.p, mix(ball.v, sub(mix([0, 0, 0], d, s), ball.v), k), dt);
    ball.p[2] = Math.max(ball.p[2], ball.r);
    for (let i = 0; i < 4; i++) {
      const c = this.measure(ball);
      if (c.distance >= 0.004) break;
      const u = sub(ball.p, c.onArm);
      const out = sub(
        ball.p,
        toWorld(this.frames, (CAPSULES[c.capsule] as Capsule).link, this.axisPoint(ball, c.capsule)),
      );
      const m = Math.sqrt(dot(out, out)) || Math.sqrt(dot(u, u)) || 1e-9;
      ball.p = mix(ball.p, out, (0.005 - c.distance) / m);
    }
    ball.v = sub(ball.p, from).map((x) => clamp(x / dt, -speed, speed)) as Vec3;
  }

  /** Nearest point to the ball on a capsule's axis, in the link's frame. */
  private axisPoint(ball: Ball, index: number): Vec3 {
    const c = CAPSULES[index] as Capsule;
    const a = toWorld(this.frames, c.link, c.a);
    const d = sub(toWorld(this.frames, c.link, c.b), a);
    const t = clamp(dot(sub(ball.p, a), d) / (dot(d, d) + 1e-12), 0, 1);
    return mix(c.a, sub(c.b, c.a), t);
  }

  /** Critically damped motion in joint space towards a fixed pose (no obstacle). */
  settle(dt: number, goal: ArrayLike<number>, stiffness = 60): void {
    const damping = 2 * Math.sqrt(stiffness);
    for (let i = 0; i < 7; i++) {
      const v = this.dq[i] as number;
      const a = stiffness * ((goal[i] as number) - (this.q[i] as number)) - damping * v;
      this.dq[i] = v + a * dt;
      this.q[i] = (this.q[i] as number) + (this.dq[i] as number) * dt;
    }
    forward(this.q, this.frames);
  }

  /** One control step: move the tool towards `target` while the whole arm keeps clear. */
  step(dt: number, target: Vec3, ball: Ball | null, home: ArrayLike<number> = HOME): void {
    const rows: Float64Array[] = [];
    const rhs: number[] = [];
    const cap: number[] = [];
    const add = (row: Float64Array, c: number, limit: number) => {
      rows.push(row);
      rhs.push(c);
      cap.push(limit);
    };

    // The ball against every moving capsule.
    let nearest = Infinity;
    if (ball) {
      for (let i = 1; i < CAPSULES.length; i++) {
        const c = this.against(ball, i);
        nearest = Math.min(nearest, c.distance);
        if (c.distance > INFLUENCE) continue;
        const u = sub(c.onArm, ball.p);
        const l = Math.sqrt(dot(u, u)) || 1e-9;
        const n: Vec3 = [u[0] / l, u[1] / l, u[2] / l];
        const link = (CAPSULES[i] as Capsule).link;
        add(
          this.along(n, c.onArm, link),
          dot(n, ball.v) - (DAMPING * (c.distance - SAFE)) / (INFLUENCE - SAFE),
          400,
        );
      }
    }
    // Floor.
    CAPSULES.forEach((c) => {
      if (c.link < 4) return;
      for (const end of [c.a, c.b]) {
        const p = toWorld(this.frames, c.link, end);
        const d = p[2] - c.r;
        if (d < 0.12) add(this.along([0, 0, 1], p, c.link), (-0.6 * (d - 0.03)) / 0.09, 900);
      }
    });
    // The arm against itself.
    for (const [i, j] of SELF) {
      const a = CAPSULES[i] as Capsule;
      const b = CAPSULES[j] as Capsule;
      const [p, q] = segments(
        toWorld(this.frames, a.link, a.a),
        toWorld(this.frames, a.link, a.b),
        toWorld(this.frames, b.link, b.a),
        toWorld(this.frames, b.link, b.b),
      );
      const u = sub(p, q);
      const l = Math.sqrt(dot(u, u)) || 1e-9;
      const d = l - a.r - b.r;
      if (d > 0.1) continue;
      const n: Vec3 = [u[0] / l, u[1] / l, u[2] / l];
      const row = this.along(n, p, a.link);
      add(this.along(n, q, b.link, row, -1), (-0.6 * (d - 0.02)) / 0.08, 900);
    }
    // Joint range and speed.
    for (let i = 0; i < 7; i++) {
      const q = this.q[i] as number;
      const max = DQ_MAX[i] as number;
      const up = new Float64Array(7);
      up[i] = -1;
      add(up, -Math.min(max, 4 * Math.max(0, (Q_MAX[i] as number) - 0.05 - q)), 1e5);
      const down = new Float64Array(7);
      down[i] = 1;
      add(down, -Math.min(max, 4 * Math.max(0, q - (Q_MIN[i] as number) - 0.05)), 1e5);
    }

    // Tool velocity: straight to the target, giving way as the ball gets close.
    const tool = this.tool();
    const v = sub(target, tool).map((x) => 3 * x) as Vec3;
    const speed = Math.sqrt(dot(v, v));
    const risk = clamp(1 - (nearest - SAFE) / (INFLUENCE - SAFE), 0, 1);
    const scale = Math.min(1, 0.8 / (speed + 1e-9));
    const w = 1 - 0.95 * risk;
    const eps = 0.02;
    const H = new Float64Array(49);
    const g = new Float64Array(7);
    const axes: Vec3[] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    axes.forEach((axis, k) => {
      const row = this.along(axis, tool, 7);
      for (let i = 0; i < 7; i++) {
        g[i] = (g[i] as number) + w * (row[i] as number) * (v[k] as number) * scale;
        for (let j = 0; j < 7; j++)
          H[7 * i + j] = (H[7 * i + j] as number) + w * (row[i] as number) * (row[j] as number);
      }
    });
    for (let i = 0; i < 7; i++) {
      H[8 * i] = (H[8 * i] as number) + eps;
      g[i] = (g[i] as number) + eps * 0.9 * ((home[i] as number) - (this.q[i] as number));
    }

    const L = cholesky(H);
    const x = solve(L, g);
    const HiA = rows.map((row) => solve(L, row));
    const diag = rows.map((row, i) =>
      row.reduce((s, a, k) => s + a * ((HiA[i] as Float64Array)[k] as number), 1e-9),
    );
    const lambda = new Float64Array(rows.length);
    for (let sweep = 0; sweep < 40; sweep++) {
      rows.forEach((row, i) => {
        let ax = 0;
        for (let k = 0; k < 7; k++) ax += (row[k] as number) * (x[k] as number);
        const next = clamp(
          (lambda[i] as number) + ((rhs[i] as number) - ax) / (diag[i] as number),
          0,
          cap[i] as number,
        );
        const change = next - (lambda[i] as number);
        if (change === 0) return;
        lambda[i] = next;
        const h = HiA[i] as Float64Array;
        for (let k = 0; k < 7; k++) x[k] = (x[k] as number) + change * (h[k] as number);
      });
    }

    // Bounded joint acceleration keeps the motion smooth.
    for (let i = 0; i < 7; i++) {
      const max = DQ_MAX[i] as number;
      const from = this.dq[i] as number;
      const a = 40 * dt;
      this.dq[i] = clamp(clamp(x[i] as number, from - a, from + a), -max, max);
      this.q[i] = clamp(
        (this.q[i] as number) + (this.dq[i] as number) * dt,
        Q_MIN[i] as number,
        Q_MAX[i] as number,
      );
    }
    forward(this.q, this.frames);
  }

  /** Smallest gap between the arm and its own base, and between the arm and the floor. */
  selfCheck(): { self: number; floor: number } {
    let self = Infinity;
    for (const [i, j] of SELF) {
      const a = CAPSULES[i] as Capsule;
      const b = CAPSULES[j] as Capsule;
      const [p, q] = segments(
        toWorld(this.frames, a.link, a.a),
        toWorld(this.frames, a.link, a.b),
        toWorld(this.frames, b.link, b.a),
        toWorld(this.frames, b.link, b.b),
      );
      const u = sub(p, q);
      self = Math.min(self, Math.sqrt(dot(u, u)) - a.r - b.r);
    }
    let floor = Infinity;
    for (const c of CAPSULES) {
      if (c.link < 4) continue;
      for (const end of [c.a, c.b]) floor = Math.min(floor, toWorld(this.frames, c.link, end)[2] - c.r);
    }
    return { self, floor };
  }
}
