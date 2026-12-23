/** Runs the small controller of src/arm for a Franka arm that stands in a room. */
import { Matrix4, Vector3 } from 'three';
import { ArmController, type Ball } from '../../arm/controller';
import type { Vec3 } from '../../arm/model';
import type { Robot } from '../robot';

/** A ball in the room. */
export interface Obstacle {
  p: Vector3;
  v: Vector3;
  r: number;
}

export class Arm {
  readonly controller = new ArmController();
  /** The tool in the room. */
  readonly tool = new Vector3();
  private readonly inverse = new Matrix4();
  private readonly v = new Vector3();
  private carry = 0;
  constructor(
    private readonly robot: Robot,
    readonly scale: number,
  ) {
    robot.updateMatrix();
    this.inverse.copy(robot.matrix).invert();
    this.where();
  }
  /** Room to robot, in the controller's axes (z up). */
  private local(p: Vector3): Vec3 {
    this.v.copy(p).applyMatrix4(this.inverse);
    return [this.v.x, -this.v.z, this.v.y];
  }
  private room([x, y, z]: Vec3): Vector3 {
    return new Vector3(x, z, -y).applyMatrix4(this.robot.matrix);
  }
  private where(): void {
    this.tool.copy(this.room(this.controller.tool()));
  }
  private toLocal({ p, v, r }: Obstacle): Ball {
    const [a, b] = [this.local(p.clone().add(v)), this.local(p)];
    return { p: b, v: [a[0] - b[0], a[1] - b[1], a[2] - b[2]], r: r / this.scale };
  }
  /** Moves the tool towards `target`; the whole arm keeps clear of the balls. */
  step(dt: number, target: Vector3, balls: Obstacle[]): void {
    const goal = this.local(target);
    const local = balls.map((ball) => this.toLocal(ball));
    this.carry = Math.min(this.carry + dt, 0.05);
    while (this.carry >= 1 / 120) {
      this.carry -= 1 / 120;
      let near: Ball | null = null;
      let gap = Infinity;
      for (const ball of local) {
        const { distance } = this.controller.measure(ball);
        if (distance < gap) [gap, near] = [distance, ball];
      }
      this.controller.step(1 / 120, goal, near);
    }
    this.robot.pose(this.controller.q);
    this.where();
  }
  /** Room metres between a ball and the arm, and the direction from the arm to the ball. */
  gap(ball: Obstacle): { distance: number; away: Vector3 } {
    const { distance, onArm, onBall } = this.controller.measure(this.toLocal(ball));
    const [a, b] = [this.room(onArm), this.room(onBall)];
    const away = distance > 0 ? b.sub(a) : a.sub(b);
    return { distance: distance * this.scale, away: away.normalize() };
  }
}
