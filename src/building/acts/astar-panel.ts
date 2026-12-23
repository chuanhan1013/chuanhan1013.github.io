/**
 * The last part of the A*STAR room: the arm takes the loose panel off the wall with a flat holder and
 * leans it in the rack. astar.ts lends it the arm.
 */
import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { Reach } from './reach';
import { clamp, smoothstep, type At, type Contact } from './shared';

/** The arm turns around its own foot (set metres). */
const FOOT = { x: 0.0873, y: 1.1758 };
/** The holder sits beside the screwdriver. */
const SIDE = 0.175;
/**
 * The way of the flange around the foot: seconds, distance, direction in degrees, height, how far the
 * holder is out, how much the tool looks down. `stop` = it comes to rest there.
 */
const WAY: { t: number; r: number; turn: number; z: number; holder: number; down?: number; stop?: true }[] = [
  { t: 0, r: 0.5, turn: 140, z: 1.18, holder: 0, stop: true },
  { t: 0.4, r: 0.56, turn: 140, z: 1.18, holder: 1 },
  { t: 0.62, r: 0.626, turn: 140, z: 1.18, holder: 1, stop: true },
  { t: 0.95, r: 0.46, turn: 138, z: 1.17, holder: 1 },
  { t: 1.4, r: 0.4, turn: 95, z: 1.0, holder: 1 },
  { t: 1.85, r: 0.45, turn: 52, z: 0.68, holder: 1, down: 0.04 },
  { t: 2.25, r: 0.535, turn: 45, z: 0.468, holder: 1, down: 0.09, stop: true },
  { t: 2.35, r: 0.535, turn: 45, z: 0.468, holder: 0.9, down: 0.09, stop: true },
  { t: 2.75, r: 0.42, turn: 70, z: 0.75, holder: 0 },
  { t: 3.15, r: 0.5, turn: 136, z: 1.25, holder: 0, stop: true },
];
const TAKE = 0.62;
const LEAVE = 2.3;
const END = 3.05;
/** Seconds in which the panel joins the others in the rack. */
const JOIN = 0.45;
/** Between two panels in the rack, and the direction in which they lean. */
const GAP = 0.055;
const BEHIND = new Vector3(Math.SQRT1_2, 0, -Math.SQRT1_2);

/** A smooth value on its way between the stops. */
function along(t: number, value: (key: (typeof WAY)[number]) => number): number {
  const last = WAY.length - 1;
  const i = clamp(WAY.findIndex((key) => key.t > t) - 1, 0, last - 1);
  const at = (n: number) => WAY[clamp(n, 0, last)] as (typeof WAY)[number];
  const [a, b] = [at(i), at(i + 1)];
  const slope = (n: number) => {
    const key = at(n);
    if (key.stop) return 0;
    return (value(at(n + 1)) - value(at(n - 1))) / (at(n + 1).t - at(n - 1).t);
  };
  const d = b.t - a.t;
  const s = clamp((t - a.t) / d, 0, 1);
  const [s2, s3] = [s * s, s * s * s];
  return (
    (2 * s3 - 3 * s2 + 1) * value(a) +
    (s3 - 2 * s2 + s) * d * slope(i) +
    (3 * s2 - 2 * s3) * value(b) +
    (s3 - s2) * d * slope(i + 1)
  );
}

export class TakeOff {
  readonly flange = new Vector3();
  /** Direction out of the flange. */
  readonly out = new Vector3();
  /** How far the holder is out, 0–1. */
  holder = 0;
  /** The panel hangs on the holder. */
  holds = false;
  /** It stands in the rack; then it has joined the others there and may be used again. */
  placed = false;
  joined = false;
  /** 0–1: the work on this panel is over. */
  over = 0;
  private time = 0;
  private readonly from = new Vector3();
  private readonly rack = new Vector3();
  private readonly grip = new Matrix4();
  private readonly hand = new Matrix4();
  private readonly one = new Vector3(1, 1, 1);
  private readonly size = new Vector3();

  constructor(
    private readonly panel: Object3D,
    private readonly reach: Reach,
    private readonly at: At,
    private readonly k: number,
  ) {}

  start(): void {
    this.time = 0;
    this.holds = this.placed = this.joined = false;
    this.over = 0;
    this.from.copy(this.reach.p);
  }

  /** True when the arm is free again. */
  step(
    dt: number,
    tell: { contact: (name: Contact, strength: number) => void; weight: (kick: number) => void },
  ): boolean {
    const { panel, reach } = this;
    const before = this.time;
    this.time += dt;
    const t = this.time;
    const passed = (moment: number) => before <= moment && t > moment;

    const turn = (along(t, (key) => key.turn) * Math.PI) / 180;
    const down = along(t, (key) => key.down ?? 0);
    const r = along(t, (key) => key.r);
    this.holder = along(t, (key) => key.holder);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    // the holder and not the flange goes straight out from the foot
    const way = this.at(
      FOOT.x + c * r - s * SIDE,
      FOOT.y + s * r + c * SIDE,
      along(t, (key) => key.z),
    );
    this.flange.lerpVectors(this.from, way, smoothstep(t, 0, 0.45));
    this.out.set(c * Math.cos(down), -Math.sin(down), -s * Math.cos(down));

    this.hand.compose(reach.p, reach.turn, this.one);
    if (passed(TAKE)) {
      tell.contact('grab', 0.6);
      tell.weight(0.25);
      panel.updateMatrix();
      this.grip.copy(this.hand).invert().multiply(panel.matrix);
      this.holds = true;
    }
    if (this.holds)
      this.hand.multiply(this.grip).decompose(panel.position, panel.quaternion as Quaternion, this.size);
    if (passed(LEAVE)) {
      tell.contact('click', 0.7);
      tell.weight(-0.25);
      this.holds = false;
      this.placed = true;
      this.rack.copy(panel.position);
    }
    if (this.placed) {
      // it slides back until it is one of the others
      const s = smoothstep(t, LEAVE + 0.15, LEAVE + JOIN);
      panel.position.copy(this.rack).addScaledVector(BEHIND, s * GAP * this.k);
      this.over = s;
      if (s === 1) this.joined = true;
    }
    return t >= END;
  }
}
