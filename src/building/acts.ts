/**
 * What happens in each room. The scenes illustrate the projects; they are not recordings of
 * results. Joint paths come from MuJoCo kinematics (tools/building/motion.py); the two Franka rooms
 * run the small controller in src/arm.
 *
 * Coordinates: `at(x, y, z)` takes the set's own metres (x right, y into the room, z up).
 */
import { MathUtils, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { ArmController, type Ball } from '../arm/controller';
import type { Vec3 } from '../arm/model';
import type { Motion, RoomSpec } from './assets';
import type { Robot } from './robot';

const { clamp, damp, lerp, smoothstep } = MathUtils;
const DEPTH = 2.6;

export interface RoomState {
  /** Seconds since the start, and since the last frame. */
  t: number;
  dt: number;
  /** The visitor is pointing at this room, or stands in it. */
  hover: boolean;
  /** The pointer in the room, on a plane `depth` metres in; null when it is elsewhere. */
  pointer: (depth: number) => Vector3 | null;
}
export interface RoomParts {
  spec: RoomSpec;
  nodes: Map<string, Object3D>;
  robots: Robot[];
  motions: Record<string, Motion>;
}
export interface Act {
  update: (state: RoomState) => void;
  /** The visitor clicked inside the room. */
  poke?: () => void;
}
type MakeAct = (parts: RoomParts, at: (x: number, y: number, z: number) => Vector3) => Act;

/** Samples a recorded joint path at `frame` (fractional). */
function sample(motion: Motion, frame: number, loop: boolean): number[] {
  const n = motion.frames.length;
  const f = loop ? ((frame % n) + n) % n : clamp(frame, 0, n - 1);
  const i = Math.floor(f);
  const a = motion.frames[i] ?? [];
  const b = motion.frames[loop ? (i + 1) % n : Math.min(i + 1, n - 1)] ?? a;
  const q = [...motion.rest];
  motion.cols.forEach((col, k) => (q[col] = lerp(a[k] ?? 0, b[k] ?? 0, f - i)));
  return q;
}

const need = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error(`Missing ${what}`);
  return value;
};

/** Holds an object in a robot's hand while `held`, keeping the offset it had when it was taken. */
class Grip {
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

/** Runs the arm controller for a robot that stands in a room. */
class Arm {
  readonly controller = new ArmController();
  private readonly inverse = new Matrix4();
  private readonly v = new Vector3();
  private carry = 0;
  constructor(
    private readonly robot: Robot,
    readonly scale: number,
  ) {
    robot.updateMatrix();
    this.inverse.copy(robot.matrix).invert();
  }
  /** Room to robot, in the controller's axes (z up). */
  local(p: Vector3): Vec3 {
    this.v.copy(p).applyMatrix4(this.inverse);
    return [this.v.x, -this.v.z, this.v.y];
  }
  step(dt: number, target: Vector3, balls: { p: Vector3; v: Vector3; r: number }[]): void {
    const goal = this.local(target);
    const origin = this.local(new Vector3());
    const local: Ball[] = balls.map((b) => {
      const v = this.local(b.v);
      return {
        p: this.local(b.p),
        v: [v[0] - origin[0], v[1] - origin[1], v[2] - origin[2]],
        r: b.r / this.scale,
      };
    });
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
  }
}

const acts: Record<string, MakeAct> = {
  /** An arm keeps reaching for a ring while balls drift through its space. */
  drl({ nodes, robots, spec }, at) {
    const arm = new Arm(need(robots[0], 'arm'), need(spec.robots[0], 'arm').s);
    const balls = ['b0', 'b1', 'b2', 'b3'].map((name, i) => {
      const node = need(nodes.get(name), name);
      return {
        node,
        home: node.position.clone(),
        p: node.position.clone(),
        v: new Vector3(),
        r: (spec.nodes[name]?.r ?? 0.1) * spec.scale,
        phase: i * 1.7,
      };
    });
    const goal = need(nodes.get('goal'), 'goal');
    const spots = [at(-0.62, 1.05, 1.18), at(0.62, 1.0, 1.42), at(0.12, 0.92, 1.72), at(0.66, 1.15, 0.98)];
    let spot = 0;
    let next = 0;
    return {
      update({ t, dt, pointer }) {
        const hand = pointer(1.15);
        balls.forEach((ball, i) => {
          const before = ball.p.clone();
          const s = t * 0.42 + ball.phase;
          const goalPoint = new Vector3(
            ball.home.x + Math.sin(s) * 0.62,
            ball.home.y + Math.sin(s * 1.3 + 1) * 0.24,
            ball.home.z + Math.cos(s * 0.9) * 0.3,
          );
          if (i === 0 && hand) goalPoint.copy(hand);
          ball.p.lerp(goalPoint, 1 - Math.exp(-6 * dt));
          if (dt > 0)
            ball.v
              .subVectors(ball.p, before)
              .divideScalar(dt)
              .clampLength(0, 1.6);
          ball.node.position.copy(ball.p);
        });
        if (t > next) {
          spot = (spot + 1) % spots.length;
          next = t + 4.2;
        }
        const target = need(spots[spot], 'goal');
        goal.position.lerp(target, 1 - Math.exp(-7 * dt));
        arm.step(dt, goal.position, balls);
      },
    };
  },

  /** A ball flies at the arm again and again; the visitor can take it over. */
  avoid({ nodes, robots, spec }, at) {
    const arm = new Arm(need(robots[0], 'arm'), need(spec.robots[0], 'arm').s);
    const node = need(nodes.get('ball'), 'ball');
    const trail = nodes.get('trail');
    if (trail) trail.visible = false;
    const ball = { p: node.position.clone(), v: new Vector3(), r: 0.17 * spec.scale };
    const home = at(-0.15, 0.95, 1.5);
    return {
      update({ t, dt, pointer }) {
        const hand = pointer(1.2);
        const s = t * 0.75;
        const goal =
          hand ?? at(-0.2 + Math.sin(s) * 0.95, 1.1 + Math.sin(s * 0.7) * 0.25, 1.35 + Math.sin(s * 1.6) * 0.42);
        const before = ball.p.clone();
        ball.p.lerp(goal, 1 - Math.exp(-7 * dt));
        // the arm is solid: keep the ball from being pushed through it
        if (dt > 0) ball.v.subVectors(ball.p, before).divideScalar(dt).clampLength(0, 1.8);
        node.position.copy(ball.p);
        arm.step(dt, home, [ball]);
      },
    };
  },

  /** A mobile manipulator takes a panel off the wall and stacks it. */
  astar({ nodes, robots, motions }) {
    const robot = need(robots[0], 'arm');
    const panel = need(nodes.get('panel'), 'panel');
    const motion = need(motions['astar'], 'motion');
    const grip = new Grip(robot, robot.tool, panel);
    const start = panel.position.clone();
    const turn = panel.quaternion.clone();
    const size = panel.scale.x;
    let clock = 0;
    return {
      update({ dt, hover }) {
        const last = clock;
        clock = (clock + dt * (hover ? 1.2 : 0.8)) % 11.5;
        if (clock < last) {
          grip.update(false);
          panel.position.copy(start);
          panel.quaternion.copy(turn);
        }
        robot.pose(sample(motion, clock * 20, false));
        grip.update(clock > 1.9 && clock < 6.9);
        // a new panel grows on the wall while the arm comes back
        const grow = clock < 1 ? smoothstep(clock, 0, 0.6) : 1 - smoothstep(clock, 10.6, 11.4);
        panel.scale.setScalar(size * Math.max(0.001, grow));
      },
    };
  },

  /** Status lights blink; the chair turns when it is poked. */
  han({ nodes }) {
    const lights = ['led0', 'led1', 'led2'].map((name) => nodes.get(name));
    const chair = need(nodes.get('chair'), 'chair');
    let spin = 0.5;
    let angle = 0;
    return {
      update({ t, dt, hover }) {
        const rate = hover ? 9 : 3;
        lights.forEach((light, i) => {
          if (light) light.visible = Math.sin(t * rate * (0.6 + i * 0.37) + i * 2) > -0.35;
        });
        spin = damp(spin, 0, 0.9, dt);
        angle += spin * dt;
        const rest = Math.sin(t * 0.5) * 0.18;
        chair.rotation.y = angle + rest;
      },
      poke() {
        spin += 9;
      },
    };
  },

  /** The door opens for whoever comes near. */
  open({ nodes }) {
    const door = need(nodes.get('door'), 'door');
    let angle = 1.1;
    return {
      update({ t, dt, hover }) {
        angle = damp(angle, hover ? 1.95 : 1.05 + Math.sin(t * 0.6) * 0.06, 4, dt);
        door.rotation.y = angle;
      },
    };
  },

  /** The humanoid moves the cube to the green area. */
  vla({ nodes, robots, motions }) {
    const robot = need(robots[0], 'G1');
    const cube = need(nodes.get('cube'), 'cube');
    const motion = need(motions['vla'], 'motion');
    const grip = new Grip(robot, robot.body('right_wrist_yaw'), cube);
    const start = cube.position.clone();
    const turn = cube.quaternion.clone();
    const size = cube.scale.x;
    let clock = 0;
    return {
      update({ dt, hover }) {
        const last = clock;
        clock = (clock + dt * (hover ? 1.15 : 0.85)) % 11.6;
        if (clock < last) {
          cube.position.copy(start);
          cube.quaternion.copy(turn);
        }
        robot.pose(sample(motion, clock * 20, false));
        const held = clock > 2.5 && clock < 6.5;
        grip.update(held);
        if (!held && clock >= 6.5) cube.position.y = damp(cube.position.y, start.y, 16, dt);
        const grow = clock < 1 ? smoothstep(clock, 0, 0.5) : 1 - smoothstep(clock, 10.9, 11.5);
        cube.scale.setScalar(size * Math.max(0.001, grow));
      },
    };
  },

  /** A push from the side; the belt catches the person's stand-in. */
  catch({ nodes, robots, spec }) {
    const robot = need(robots[0], 'G1');
    const sling = need(nodes.get('sling'), 'sling');
    const arrow = need(nodes.get('arrow'), 'arrow');
    const rest = need(spec.robots[0], 'G1').q;
    const waist = robot.adr('waist_roll');
    const hips = [robot.adr('left_hip_roll'), robot.adr('right_hip_roll')];
    const arms = [robot.adr('left_shoulder_roll'), robot.adr('right_shoulder_roll')];
    const arrowX = arrow.position.x;
    let lean = 0;
    let speed = 0;
    let push = 0;
    let next = 1.5;
    const shove = () => {
      push = 1;
    };
    return {
      update({ t, dt }) {
        if (t > next) {
          shove();
          next = t + 5;
        }
        push = damp(push, 0, 5, dt);
        // a toppling body on a stiff, damped belt
        const force = 26 * push - 34 * lean - 5.5 * speed;
        speed += force * dt;
        lean = clamp(lean + speed * dt, -0.3, 0.42);
        const q = [...rest];
        const sway = Math.sin(t * 1.1) * 0.02;
        q[waist] = (q[waist] ?? 0) + (lean + sway) * 0.7;
        for (const hip of hips) q[hip] = (q[hip] ?? 0) - lean * 0.35;
        q[arms[0] as number] = (q[arms[0] as number] ?? 0) + Math.abs(lean) * 2.2 + 0.05;
        q[arms[1] as number] = (q[arms[1] as number] ?? 0) - Math.abs(lean) * 2.2 - 0.05;
        robot.pose(q);
        robot.rotation.z = 0;
        robot.rotateOnWorldAxis(new Vector3(0, 0, 1), 0);
        robot.quaternion.copy(baseTurn(need(spec.robots[0], 'G1').r)).premultiply(tilt(-lean * 0.8 - sway));
        sling.rotation.z = lean * 0.75 + sway;
        arrow.position.x = arrowX + push * 0.35;
        arrow.scale.setScalar(spec.scale * (0.75 + push * 0.45));
      },
      poke: shove,
    };
  },

  /** The robot greets; an unsafe command only ever exists as a red preview. */
  safe({ robots, spec }) {
    const [robot, ghost] = [need(robots[0], 'G1'), need(robots[1], 'preview')];
    const rest = need(spec.robots[0], 'G1').q;
    const wild = need(spec.robots[1], 'preview').q;
    const wave = [robot.adr('left_shoulder_roll'), robot.adr('left_elbow')] as const;
    const joints = [
      ['left_shoulder_pitch', 1.1, 3.1],
      ['right_shoulder_pitch', 1.2, 3.7],
      ['waist_yaw', 0.8, 2.9],
      ['left_hip_pitch', 0.5, 3.3],
      ['waist_roll', 0.35, 4.1],
    ] as const;
    let shown = 0;
    let until = 2.2;
    let next = 5.5;
    const ask = (t: number) => {
      until = t + 2.2;
      next = t + 6;
    };
    let now = 0;
    return {
      update({ t, dt }) {
        now = t;
        if (t > next) ask(t);
        const q = [...rest];
        q[wave[0]] = (q[wave[0]] ?? 0) + Math.sin(t * 3.2) * 0.22;
        q[wave[1]] = (q[wave[1]] ?? 0) + Math.sin(t * 3.2 + 0.7) * 0.25;
        robot.pose(q);
        shown = damp(shown, t < until ? 1 : 0, t < until ? 7 : 12, dt);
        ghost.visible = shown > 0.02;
        if (!ghost.visible) return;
        const g = [...wild];
        for (const [name, size, rate] of joints) {
          const a = ghost.adr(name);
          g[a] = (g[a] ?? 0) + Math.sin(t * rate) * size * 0.5;
        }
        ghost.pose(g);
        const material = ghost.skin.material;
        if (!Array.isArray(material)) material.opacity = 0.55 * shown;
      },
      poke: () => ask(now),
    };
  },

  /** An arm carries a full cup over a wall. */
  stomp({ nodes, robots, motions }) {
    const robot = need(robots[0], 'arm');
    const cup = need(nodes.get('cup'), 'cup');
    const motion = need(motions['stomp'], 'motion');
    const upright = cup.quaternion.clone();
    robot.pose(sample(motion, 0, false));
    const grip = new Grip(robot, robot.tool, cup);
    let clock = 0;
    return {
      update({ dt, hover }) {
        clock = (clock + dt * (hover ? 0.24 : 0.17)) % 2;
        const s = clamp((clock < 1 ? clock : 2 - clock) * 1.16 - 0.08, 0, 1);
        robot.pose(sample(motion, s * 89, false));
        grip.update(true);
        cup.quaternion.copy(upright);
      },
    };
  },

  sata({ robots, motions }) {
    const robot = need(robots[0], 'Go2');
    const motion = need(motions['sata'], 'motion');
    let frame = 0;
    return {
      update({ dt, hover }) {
        frame += dt * (hover ? 40 : 26);
        robot.pose(sample(motion, frame, true));
      },
    };
  },

  /** The camera passes over the tray. */
  egg({ nodes, spec }) {
    const camera = need(nodes.get('cam'), 'cam');
    const x = camera.position.x;
    let phase = 0;
    return {
      update({ dt, hover }) {
        phase += dt * (hover ? 1.6 : 0.7);
        camera.position.x = x + Math.sin(phase) * 0.72 * spec.scale;
      },
    };
  },

  shot({ nodes }, at) {
    const ball = need(nodes.get('ball'), 'ball');
    const trail = nodes.get('trail');
    if (trail) trail.visible = false;
    let clock = 1.1;
    return {
      update({ dt, hover }) {
        clock = (clock + dt * (hover ? 1.15 : 0.85)) % 3.6;
        if (clock < 1.15) {
          const s = clock / 1.15;
          ball.position.copy(at(lerp(-1.2, 1.05, s), lerp(1.3, 2.12, s), lerp(1.2, 1.38, s) + 2.3 * s * (1 - s)));
        } else {
          // through the net, then two bounces
          const s = clock - 1.15;
          const drop = 1.38 - 1.6 * s - 2.4 * s * s;
          const bounce = s < 0.42 ? drop : 0.13 + Math.abs(Math.sin((s - 0.42) * 5.2)) * 0.42 * Math.exp(-1.7 * (s - 0.42));
          ball.position.copy(at(1.05 - Math.max(0, s - 0.42) * 0.42, 2.12 - Math.max(0, s - 0.42) * 0.5, Math.max(0.13, bounce)));
        }
        ball.rotation.x -= dt * 5;
        ball.scale.setScalar(ball.userData['size'] * (1 - smoothstep(clock, 3.3, 3.58)));
      },
      poke() {
        clock = 0;
      },
    };
  },

  court({ nodes }, at) {
    const ball = need(nodes.get('ball'), 'ball');
    let height = 0.55;
    let phase = 0;
    return {
      update({ dt, hover }) {
        height = damp(height, hover ? 0.95 : 0.62, 0.8, dt);
        phase = (phase + (dt * 1.05) / Math.sqrt(height)) % 1;
        ball.position.copy(at(0.1, 1.0, 0.17 + height * 4 * phase * (1 - phase)));
        ball.rotation.y += dt * 1.4;
      },
      poke() {
        height = 1.7;
      },
    };
  },

  /** The cleaning robot drives a lap; crumbs disappear in front of it. */
  clean({ nodes }, at) {
    const robot = need(nodes.get('bot'), 'robot');
    const crumbs = Array.from({ length: 9 }, (_, i) => nodes.get(`d${i}`));
    let lap = 0;
    return {
      update({ dt, hover }) {
        lap = (lap + dt * (hover ? 0.11 : 0.075)) % 1;
        const a = -lap * Math.PI * 2 + Math.PI;
        const p = at(0.12 + Math.cos(a) * 0.72, 1.3 + Math.sin(a) * 0.4, 0);
        robot.position.copy(p);
        robot.rotation.y = Math.atan2(-Math.cos(a) * 0.4, -Math.sin(a) * -0.72) + Math.PI;
        crumbs.forEach((crumb, i) => {
          if (crumb) crumb.visible = lap < 0.3 + i * 0.05 || lap > 0.97;
        });
      },
    };
  },

  /** Up the ramp, over the bridge, into the water and back. */
  tri({ nodes }, at) {
    const robot = need(nodes.get('bot'), 'robot');
    const fan = nodes.get('fan');
    const path: [number, number, number][] = [
      // x, height, pitch
      [-1.45, 0.17, -0.58],
      [-1.05, 0.44, -0.58],
      [-0.8, 0.5, -0.1],
      [0.05, 0.5, 0],
      [0.42, 0.44, 0.42],
      [0.62, 0.34, 0.12],
      [0.98, 0.33, 0],
    ];
    let clock = 0;
    const tilted = new Quaternion();
    const axis = new Vector3(0, 0, 1);
    return {
      update({ t, dt, hover }) {
        clock = (clock + dt * (hover ? 0.16 : 0.1)) % 2;
        const s = smoothstep(clock < 1 ? clock : 2 - clock, 0.02, 0.98) * (path.length - 1);
        const i = Math.min(Math.floor(s), path.length - 2);
        const [a, b] = [path[i], path[i + 1]] as [[number, number, number], [number, number, number]];
        const f = s - i;
        const wet = smoothstep(lerp(a[0], b[0], f), 0.4, 0.7);
        robot.position.copy(at(lerp(a[0], b[0], f), 1.3, lerp(a[1], b[1], f) + Math.sin(t * 2.4) * 0.012 * wet));
        robot.quaternion.copy(tilted.setFromAxisAngle(axis, -lerp(a[2], b[2], f)));
        if (fan) fan.rotateZ(dt * 9);
      },
    };
  },
};

const baseTurn = (r: [number, number, number, number]) => new Quaternion(...r);
const tilt = (angle: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), angle);

export function makeAct(key: string, parts: RoomParts): Act {
  const k = parts.spec.scale;
  const at = (x: number, y: number, z: number) => new Vector3(x * k, z * k, -(y * k + DEPTH * (1 - k)));
  return acts[key]?.(parts, at) ?? { update: () => undefined };
}
