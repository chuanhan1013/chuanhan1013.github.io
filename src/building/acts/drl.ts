/**
 * An arm reaches for a ring while balls drift through its space. Throw a ball or move the ring: the
 * arm finds its way and always keeps clear.
 */
import { Vector3 } from 'three';
import { Arm } from './arm';
import { Ball } from './ball';
import { clamp, Hold, need, smoothstep, Spring, Spring3, type Handle, type MakeAct } from './shared';

/** Seconds the ring stays where the visitor or the plan has put it. */
const STAY = 5.5;
const FASTEST = 3.4;

export const drl: MakeAct = ({ nodes, robots, spec, sound, still }, at) => {
  const k = spec.scale;
  const arm = new Arm(need(robots[0], 'arm'), need(spec.robots[0], 'arm').s);
  /** Where a held ball goes, so that it meets the arm. */
  const plane = at(0, 1.42, 0).z;
  const pedestal = { at: at(0, 1.5, 0), r: 0.64 * k, top: 0.57 * k };

  /** Balls that drift by themselves are hardly heard. */
  const loud = (strength: number) =>
    balls.some(({ hold }) => hold.free < 6) ? strength : Math.min(strength, 0.2);
  const balls = ['b0', 'b1', 'b2', 'b3'].map((name, i) => {
    const node = need(nodes.get(name), name);
    const ball = new Ball(node, {
      r: need(spec.nodes[name]?.r, `${name}.r`) * k,
      bounce: 0.8,
      drag: 0.16,
      room: spec,
      onHit: (speed) => sound('bounce', loud(speed / 3)),
    });
    return { ball, home: node.position.clone(), goal: new Vector3(), hold: new Hold(ball.p), phase: i * 1.7 };
  });

  const ring = new Spring3(need(nodes.get('goal'), 'goal').position, 11, 0.5);
  const ringNode = need(nodes.get('goal'), 'goal');
  const ringSize = ringNode.scale.x;
  const pulse = new Spring(0, 17, 0.28);
  const grab = new Hold(ring.x);
  const spots = [at(-0.62, 1.05, 1.18), at(0.62, 1.0, 1.42), at(0.12, 0.92, 1.72), at(0.66, 1.15, 0.98)];
  const wish = ring.x.clone();
  let spot = 0;
  let wait = 0;
  const drift = new Vector3();
  let reached = true;
  let clock = 0;

  const blocks = (ball: Ball) => {
    const { p, r } = ball;
    const [dx, dz] = [p.x - pedestal.at.x, p.z - pedestal.at.z];
    const far = Math.hypot(dx, dz);
    const [over, beside] = [pedestal.top + r - p.y, pedestal.r + r - far];
    if (over > 0 && beside > 0) {
      if (over < beside) ball.hit(new Vector3(0, 1, 0), over);
      else ball.hit(new Vector3(dx / far, 0, dz / far), beside);
    }
    for (const { ball: other } of balls) {
      if (other === ball) continue;
      const between = p.clone().sub(other.p);
      const deep = r + other.r - between.length();
      if (deep <= 0) continue;
      const n = between.normalize();
      // the two swap their speed along the line between them
      const closing = other.v.dot(n) - ball.v.dot(n);
      p.addScaledVector(n, deep / 2);
      other.p.addScaledVector(n, -deep / 2);
      if (closing <= 0) continue;
      ball.v.addScaledVector(n, closing * 0.9);
      other.v.addScaledVector(n, -closing * 0.9);
      ball.press(clamp(closing * 0.05, 0, 0.2), n);
      other.press(clamp(closing * 0.05, 0, 0.2), n);
      sound('bounce', loud(closing / 3));
    }
  };

  const handles: Handle[] = balls.map(({ ball, hold }, i) => ({
    name: 'Throw the ball at the arm',
    at: ball.p,
    r: ball.r,
    extra: i > 0,
    start: hold.start,
    move: hold.move,
    end: (touch) => {
      hold.end(touch);
      ball.v.copy(touch.v).clampLength(0, FASTEST);
    },
    tap: () => {
      // a push towards the tool
      hold.free = 0;
      ball.v.copy(arm.tool).sub(ball.p).setLength(1.7);
      ball.press(0.12, ball.v);
      sound('whoosh', 0.5);
    },
  }));
  handles.push({
    name: 'Move the ring: the arm follows',
    at: ring.x,
    r: 0.2 * k,
    start: grab.start,
    move: grab.move,
    end: (touch) => {
      grab.end(touch);
      wait = STAY;
    },
    tap: () => (wait = 0),
  });

  return {
    handles,
    update({ dt, hover, inside, pointer }) {
      clock += still ? 0 : dt;
      const near = hover && !inside ? pointer(-plane) : null;
      balls.forEach(({ ball, home, goal, hold, phase }, i) => {
        hold.tick(dt);
        if (hold.on) {
          goal.copy(hold.to);
          goal.z = plane;
          ball.v.addScaledVector(goal.sub(ball.p), 420 * dt).multiplyScalar(Math.exp(-36 * dt));
        } else {
          // quiet drifting; a ball that was thrown is free for a while before it goes home
          const s = clock * 0.3 + phase;
          const own = Number.isFinite(hold.free) ? smoothstep(hold.free, 2.5, 7) : 1;
          goal.copy(home);
          if (!still)
            goal.add(drift.set(Math.sin(s) * 0.4, Math.sin(s * 1.3 + 1) * 0.16, Math.cos(s * 0.9) * 0.22));
          if (i === 0 && near) goal.copy(near);
          const pull = own * (i === 0 && near ? 9 : 1.6);
          ball.v.addScaledVector(goal.sub(ball.p), pull * dt).multiplyScalar(Math.exp(-own * 1.7 * dt));
        }
        ball.step(dt, blocks);
      });

      grab.tick(dt);
      if (grab.on) {
        wish.copy(grab.to);
        wish.x = clamp(wish.x, -1.35, 1.35);
        wish.y = clamp(wish.y, 0.8, 2.25);
        wait = STAY;
      } else if (!still && (wait -= dt) < 0) {
        spot = (spot + 1) % spots.length;
        wish.copy(need(spots[spot], 'spot'));
        wait = STAY;
      }
      if (ring.x.distanceTo(wish) > 0.12) reached = false;
      ring.rate = grab.on ? 26 : 7;
      ring.ratio = grab.on ? 0.8 : 0.5;
      ring.step(dt, wish);

      const moving = balls.map(({ ball }) => ({
        p: ball.p,
        v: ball.v.clone().clampLength(0, 1.8),
        r: ball.r,
      }));
      // the arm sees a fast ball coming
      const fast = moving.filter(({ v }) => v.length() > 0.9);
      const ahead = fast.map(({ p, v, r }) => ({ p: p.clone().addScaledVector(v, 0.16), v, r }));
      arm.step(dt, ring.x, [...moving, ...ahead]);
      for (const { ball } of balls) {
        // too fast to get out of its way: the ball turns round before it touches
        const { distance, away } = arm.gap(ball);
        if (distance < 0.02) ball.hit(away, 0.02 - distance, 0.5);
        ball.show(dt);
      }

      if (!reached && ring.x.distanceTo(wish) < 0.08 && arm.tool.distanceTo(ring.x) < 0.09) {
        reached = true;
        pulse.v += 5.5;
        if (grab.free < 6 || grab.on) sound('done', 0.6);
      }
      ringNode.scale.setScalar(ringSize * (1 + pulse.step(dt, grab.on ? 0.12 : 0)));
    },
    enter() {
      wait = Math.min(wait, 0.8);
    },
  };
};
