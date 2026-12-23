/**
 * A launcher shoots a ball at the arm, which gets out of its way. The ball can be taken and thrown, and
 * a tap on the launcher shoots at once.
 */
import { Quaternion, Vector3 } from 'three';
import { Arm } from './arm';
import { Ball } from './ball';
import { clamp, Hold, need, smoothstep, Spring, Spring3, type MakeAct } from './shared';

/** A little slower than on Earth, so that the eye can follow the arm. */
const GRAVITY = 4.6;
const FLIGHT = 0.62;
/** Seconds between two shots when nobody touches anything. */
const PAUSE = 6.5;
const FASTEST = 4;
/** From the launcher's joint to its mouth, in the set's metres. */
const BARREL = new Vector3(0.36, 0.23, 0.11);

export const avoid: MakeAct = ({ nodes, robots, spec, sound, still }, at) => {
  const k = spec.scale;
  const arm = new Arm(need(robots[0], 'arm'), need(spec.robots[0], 'arm').s);
  const home = at(-0.15, 0.95, 1.5);
  const plane = at(0, 1.15, 0).z;
  /** The visitor's own ball is loud, the others are hardly heard. */
  let mine = false;
  const ball = new Ball(need(nodes.get('ball'), 'ball'), {
    r: 0.17 * k,
    gravity: still ? 0 : GRAVITY,
    bounce: 0.5,
    drag: 0.05,
    room: spec,
    onHit: (speed) => sound('thump', mine ? speed / 4 : 0.15),
  });
  const hold = new Hold(ball.p);

  const gun = need(nodes.get('gun'), 'gun');
  const joint = gun.position.clone();
  const straight = BARREL.clone().normalize();
  const length = BARREL.length() * 1.06 * k;
  const recoil = new Spring(0, 21, 0.3);
  const aim = new Spring3(straight.clone(), 14, 0.55);
  const turn = new Quaternion();
  const way = new Vector3();
  const mouth = () => joint.clone().addScaledVector(way, length);

  /** In the still picture the ball is on its way. */
  const speedTo = (from: Vector3, to: Vector3, time: number) =>
    to
      .clone()
      .sub(from)
      .divideScalar(time)
      .add(new Vector3(0, (GRAVITY * time) / 2, 0));
  if (!still) ball.v.copy(speedTo(ball.p, at(0.2, 1.05, 1.32), 0.42));
  let wait = PAUSE;
  let shots = 0;
  let grown = 1;
  const heading = straight.clone();

  const shoot = () => {
    shots++;
    // once at the hand, once at the elbow
    const goal = arm.tool.clone().lerp(at(0.25, 1.35, 1.25), shots % 2 ? 0.25 : 0.7);
    goal.z = Math.max(goal.z, at(0, 1.3, 0).z);
    const from = joint.clone().addScaledVector(straight, length);
    ball.v.copy(speedTo(from, goal, FLIGHT));
    heading.copy(ball.v).normalize();
    aim.x.copy(heading);
    way.copy(heading);
    ball.p.copy(mouth());
    ball.gravity = GRAVITY;
    ball.press(0.3, heading);
    ball.spin.set(0, 0, -6);
    grown = 0.45;
    recoil.v += 3.4;
    wait = PAUSE;
    sound('launch', mine ? 0.8 : 0.25);
  };

  return {
    handles: [
      {
        name: 'Throw the ball at the arm',
        at: ball.p,
        r: ball.r,
        start: (touch) => {
          hold.start(touch);
          mine = true;
          grown = Math.max(grown, 0.8);
          ball.gravity = 0;
        },
        move: hold.move,
        end: (touch) => {
          hold.end(touch);
          ball.gravity = GRAVITY;
          ball.v.copy(touch.v).clampLength(0, FASTEST);
          wait = PAUSE;
        },
        tap: () => {
          // up, and over to the arm
          ball.gravity = GRAVITY;
          ball.v.copy(speedTo(ball.p, arm.tool, 0.8));
          ball.press(0.15, ball.v);
          mine = true;
          sound('whoosh', 0.5);
          wait = PAUSE;
        },
      },
      {
        name: 'Shoot a ball at the arm',
        at: joint.clone().add(new Vector3(0.12, 0.12, 0)),
        r: 0.24,
        tap: () => {
          mine = true;
          shoot();
        },
      },
    ],
    update({ dt, hover, inside, pointer }) {
      hold.tick(dt);
      const near = hover && !inside ? pointer(-plane) : null;
      const goal = hold.on ? hold.to.clone() : near;
      if (goal) {
        goal.z = plane;
        ball.gravity = 0;
        const rate = hold.on ? 420 : 60;
        ball.v
          .addScaledVector(goal.sub(ball.p), rate * dt)
          .multiplyScalar(Math.exp(-(hold.on ? 36 : 13) * dt));
        wait = Math.max(wait, 2.5);
      } else {
        if (!still) ball.gravity = GRAVITY;
        if (!still && (wait -= dt) < 0) {
          mine = false;
          shoot();
        }
      }
      ball.step(dt);

      const v = ball.v.clone().clampLength(0, 2.2);
      const seen = [0, 0.12, 0.26].map((s) => ({
        p: ball.p
          .clone()
          .addScaledVector(ball.v, s)
          .add(new Vector3(0, (-ball.gravity * s * s) / 2, 0)),
        v,
        r: ball.r,
      }));
      arm.step(dt, home, ball.v.length() > 0.8 ? seen : seen.slice(0, 1));
      const { distance, away } = arm.gap(ball);
      if (distance < 0.015) ball.hit(away, 0.015 - distance, 0.4);

      // it grows out of the launcher, and is gone before the next one comes
      grown = clamp(grown + dt * 7, 0, 1);
      ball.size = grown * (still ? 1 : smoothstep(wait, 0.05, 0.35));
      ball.show(dt);

      aim.step(dt, heading);
      way.copy(aim.x).normalize();
      gun.quaternion.copy(turn.setFromUnitVectors(straight, way));
      gun.position.copy(joint).addScaledVector(way, -Math.max(-0.02, recoil.step(dt, 0)));
    },
    enter() {
      wait = Math.min(wait, 0.9);
    },
  };
};
