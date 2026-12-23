/**
 * Franka FR3 model: joint frames and limits from MuJoCo Menagerie's fr3.xml, and capsules fitted
 * to the visual meshes (docs/illustrations/live-arm/fit_capsules.py; every vertex is inside).
 * Units are metres and radians; z is up; the base is at the origin and the arm faces +x.
 */
export type Vec3 = [number, number, number];

/** Joint i: a fixed offset in the previous link, then a fixed turn about x (in quarter turns). */
export const JOINTS: { pos: Vec3; turn: -1 | 0 | 1 }[] = [
  { pos: [0, 0, 0.333], turn: 0 },
  { pos: [0, 0, 0], turn: -1 },
  { pos: [0, -0.316, 0], turn: 1 },
  { pos: [0.0825, 0, 0], turn: 1 },
  { pos: [-0.0825, 0.384, 0], turn: -1 },
  { pos: [0, 0, 0], turn: 1 },
  { pos: [0.088, 0, 0], turn: 1 },
];
/** Flange, in the frame of link 7. */
export const FLANGE: Vec3 = [0, 0, 0.107];

export const Q_MIN = [-2.9007, -1.8361, -2.9007, -3.077, -2.8763, 0.4398, -3.0508];
export const Q_MAX = [2.9007, 1.8361, 2.9007, -0.1169, 2.8763, 4.6216, 3.0508];
/** Joint speed limits used by the controller (rad/s). */
export const DQ_MAX = [2.6, 2.6, 2.6, 2.6, 5, 5, 5];

export interface Capsule {
  link: number;
  a: Vec3;
  b: Vec3;
  r: number;
}
export const CAPSULES: Capsule[] = [
  { link: 0, a: [-0.001, -0.001, 0.05], b: [-0.06, -0.001, 0.04], r: 0.11 },
  { link: 1, a: [0.006, -0.001, -0.149], b: [0.009, -0.028, -0.112], r: 0.079 },
  { link: 1, a: [-0.004, -0.06, -0.004], b: [-0.002, -0.04, -0.007], r: 0.076 },
  { link: 2, a: [0, 0.001, 0.054], b: [0.003, -0.015, 0.047], r: 0.077 },
  { link: 2, a: [-0.003, -0.169, 0.001], b: [-0.003, -0.094, 0.014], r: 0.065 },
  { link: 3, a: [0.085, 0.04, 0.005], b: [0.085, 0.055, 0], r: 0.071 },
  { link: 3, a: [0.003, 0.001, -0.08], b: [0.018, 0.015, -0.056], r: 0.075 },
  { link: 4, a: [-0.069, 0.085, 0.01], b: [-0.006, 0.01, 0.038], r: 0.083 },
  { link: 5, a: [0, 0, -0.233], b: [0.009, 0.035, -0.205], r: 0.069 },
  { link: 5, a: [0, 0.064, 0.001], b: [-0.002, 0.065, -0.133], r: 0.07 },
  { link: 6, a: [0.023, 0.006, 0], b: [0.081, 0.006, 0], r: 0.079 },
  { link: 7, a: [0.007, 0, 0.083], b: [0.027, 0.023, 0.085], r: 0.061 },
];

/** Link frames as 3×4 row-major matrices (rotation | position); index 0 is the fixed base. */
export type Frames = Float64Array[];
export const makeFrames = (): Frames =>
  Array.from({ length: 8 }, () => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]));

/** Forward kinematics: writes the frame of every link for the joint angles `q`. */
export function forward(q: ArrayLike<number>, out: Frames): Frames {
  for (let i = 0; i < 7; i++) {
    const p = out[i] as Float64Array;
    const t = out[i + 1] as Float64Array;
    const { pos, turn } = JOINTS[i] as (typeof JOINTS)[number];
    const c = Math.cos(q[i] as number);
    const s = Math.sin(q[i] as number);
    for (let r = 0; r < 12; r += 4) {
      const px = p[r] as number;
      const py = p[r + 1] as number;
      const pz = p[r + 2] as number;
      // Rx(turn · 90°), then Rz(q)
      const y = turn === 0 ? py : turn * pz;
      const z = turn === 0 ? pz : -turn * py;
      t[r] = px * c + y * s;
      t[r + 1] = -px * s + y * c;
      t[r + 2] = z;
      t[r + 3] = px * pos[0] + py * pos[1] + pz * pos[2] + (p[r + 3] as number);
    }
  }
  return out;
}

/** A point given in a link's frame, in world coordinates. */
export function toWorld(frames: Frames, link: number, p: Vec3): Vec3 {
  const t = frames[link] as Float64Array;
  const row = (r: number) =>
    (t[r] as number) * p[0] +
    (t[r + 1] as number) * p[1] +
    (t[r + 2] as number) * p[2] +
    (t[r + 3] as number);
  return [row(0), row(4), row(8)];
}
