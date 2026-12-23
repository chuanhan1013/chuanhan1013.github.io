/** A ball with weight: it flies, bounces, gives a little and rolls. */
import { Quaternion, Vector3, type Object3D } from 'three';
import { clamp, DEPTH, inSteps, Spring } from './shared';

export interface BallOptions {
  r: number;
  /** Metres a second squared; 0 floats. */
  gravity?: number;
  /** Speed that is left after a bounce, 0–1. */
  bounce?: number;
  /** How quickly the air slows it down (1/s). */
  drag?: number;
  /** Inside of the room. */
  room: { w: number; h: number };
  /** It hit something; `speed` in metres a second. */
  onHit?: (speed: number, normal: Vector3) => void;
}

const turn = new Quaternion();
const axis = new Vector3();

export class Ball {
  readonly p: Vector3;
  readonly v = new Vector3();
  /** Radians a second around the room's axes. */
  readonly spin = new Vector3();
  readonly r: number;
  gravity: number;
  bounce: number;
  drag: number;
  /** 1 = as built, smaller while it fades in or out. */
  size = 1;
  /** Lies on the floor or on something else. */
  rests = false;
  private readonly full: number;
  private readonly skin: Object3D;
  /** How much it is pressed flat, and along which direction. */
  private readonly squash = new Spring(0, 34, 0.32);
  private readonly along = new Vector3(0, 1, 0);

  constructor(
    readonly node: Object3D,
    private readonly o: BallOptions,
  ) {
    this.p = node.position;
    this.r = o.r;
    this.gravity = o.gravity ?? 0;
    this.bounce = o.bounce ?? 0.6;
    this.drag = o.drag ?? 0;
    this.full = node.scale.x;
    // the ball turns inside its squeezed frame, so that it is always flat towards the wall
    this.skin = node.children[0] as Object3D;
  }

  /** Pushes it out of a surface that has `normal`, `depth` metres deep, and turns it round. */
  hit(normal: Vector3, depth: number, bounce = this.bounce): void {
    this.p.addScaledVector(normal, depth);
    const speed = -this.v.dot(normal);
    if (speed <= 0) return;
    // a slow ball stays down
    const back = speed < 0.35 && this.gravity ? 0 : bounce;
    this.v.addScaledVector(normal, speed * (1 + back));
    if (normal.y > 0.7 && back === 0) this.rests = true;
    if (speed < 0.25) return;
    // grip on the surface: the way it travels becomes a roll
    axis.crossVectors(normal, this.v).divideScalar(this.r);
    this.spin.lerp(axis, 0.6);
    this.press(clamp(speed * 0.055, 0, 0.3), normal);
    this.o.onHit?.(speed, normal);
  }
  /** Flattens it for a moment. */
  press(amount: number, along: Vector3): void {
    this.along.set(Math.abs(along.x), Math.abs(along.y), Math.abs(along.z)).normalize();
    this.squash.v += amount * 34;
  }

  /** `solid` can push the ball out of further things after every small step. */
  step(dt: number, solid?: (ball: Ball) => void): void {
    const { p, v, r, o } = this;
    inSteps(dt, (h) => {
      this.rests = false;
      v.y -= this.gravity * h;
      v.multiplyScalar(Math.exp(-this.drag * h));
      p.addScaledVector(v, h);
      const { w, h: high } = o.room;
      if (p.y < r) this.hit(UP, r - p.y);
      if (p.y > high - r) this.hit(DOWN, p.y - high + r);
      if (p.x < -w / 2 + r) this.hit(RIGHT, -w / 2 + r - p.x);
      if (p.x > w / 2 - r) this.hit(LEFT, p.x - w / 2 + r);
      if (p.z < -DEPTH + r) this.hit(FRONT, -DEPTH + r - p.z);
      // no glass in the window, but nothing leaves the building
      if (p.z > -r - 0.06) this.hit(BACK, p.z + r + 0.06);
      solid?.(this);
      if (this.rests) {
        v.x *= Math.exp(-1.1 * h);
        v.z *= Math.exp(-1.1 * h);
        this.spin.set(v.z / r, 0, -v.x / r);
      }
    });
  }
  /** Puts what was calculated on the screen. */
  show(dt: number): void {
    const s = clamp(this.squash.step(dt, 0), -0.22, 0.34);
    const { x, y, z } = this.along;
    const wide = 1 + s * 0.5;
    const k = this.full * Math.max(this.size, 0.001);
    this.node.scale.set(
      k * (wide - (s + s * 0.5) * x),
      k * (wide - (s + s * 0.5) * y),
      k * (wide - (s + s * 0.5) * z),
    );
    const speed = this.spin.length();
    if (speed > 1e-3)
      this.skin.quaternion.premultiply(
        turn.setFromAxisAngle(axis.copy(this.spin).divideScalar(speed), speed * dt),
      );
  }
}
const UP = new Vector3(0, 1, 0);
const DOWN = new Vector3(0, -1, 0);
const LEFT = new Vector3(-1, 0, 0);
const RIGHT = new Vector3(1, 0, 0);
const FRONT = new Vector3(0, 0, 1);
const BACK = new Vector3(0, 0, -1);
