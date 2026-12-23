/**
 * A push from the side: the body topples until the belt is tight, and the belt brings it back. Push it
 * with a finger, or tap the arrow. The feet stay where they are.
 */
import { clamp, Hold, inSteps, need, Spring, type MakeAct } from './shared';

/** Metres (of the robot) the hips can move before the belt is tight. */
const SLACK = 0.055;
const LEG = 0.66;
/** Seconds between two pushes when nobody pushes. */
const PAUSE = 7;

export const catching: MakeAct = ({ nodes, robots, spec, sound, still }, at) => {
  const robot = need(robots[0], 'G1');
  const { pose: rest, s: scale } = need(spec.robots[0], 'G1');
  const [sling, arrow] = [need(nodes.get('sling'), 'sling'), need(nodes.get('arrow'), 'arrow')];
  const adr = (joint: string) => robot.adr(joint);
  const waist = adr('waist_roll');
  const hips = [adr('left_hip_roll'), adr('right_hip_roll')];
  const ankles = [adr('left_ankle_roll'), adr('right_ankle_roll')];
  const shoulders = [adr('left_shoulder_roll'), adr('right_shoulder_roll')];
  const elbows = [adr('left_elbow'), adr('right_elbow')];

  const arrowAt = arrow.position.clone();
  const chest = at(0, 1.2, 1.28);
  const middle = chest.clone();
  const hold = new Hold(chest);

  /** How far the hips are to the side, in metres of the robot; positive = to the right. */
  let x = 0;
  let v = 0;
  let tight = false;
  let mine = false;
  /** The chest is lighter: it goes first and comes back last. */
  const chestLean = new Spring(0, 9, 0.4);
  const arms = new Spring(0, 8, 0.45);
  const stretch = new Spring(0, 24, 0.3);
  const shaft = new Spring(0, 15, 0.42);
  let wait = 1.5;
  let coming = 0;
  let sway = 0;

  const shove = () => {
    coming = 0.16;
    shaft.v -= 2;
    wait = PAUSE;
  };

  return {
    handles: [
      {
        name: 'Push the walker',
        at: chest,
        r: 0.3 * spec.scale,
        dot: [0, 0.4],
        start: hold.start,
        move: hold.move,
        end: (touch) => {
          hold.end(touch);
          v = clamp(v + (touch.v.x / scale) * 0.5, -1.5, 1.5);
          wait = PAUSE;
          mine = true;
        },
        tap: () => {
          mine = true;
          v += 0.9;
          wait = PAUSE;
          sound('thump', 0.4);
        },
      },
      {
        name: 'Push with 180 newtons',
        at: arrowAt,
        r: 0.17 * spec.scale,
        w: 0.3 * spec.scale,
        // on its head, clear of the number
        dot: [0.62, 0],
        tap: () => {
          mine = true;
          sound('press', 0.6);
          shove();
        },
      },
    ],
    update({ dt }) {
      if (!still && !hold.on && (wait -= dt) < 0) {
        mine = false;
        shove();
      }
      if (coming > 0 && (coming -= dt) <= 0) {
        // the arrow draws back, then it hits
        shaft.v += 9;
        v += 1.25;
        if (mine) sound('thump', 0.7);
      }

      inSteps(dt, (h) => {
        let force: number;
        const over = Math.abs(x) - SLACK;
        if (hold.on) {
          // the body gives way, the belt does not
          const to = (hold.to.x - middle.x) / scale / 1.5;
          force = 260 * (to - x) - 24 * v;
        } else {
          const out = x * v > 0;
          // out: hardly any hold in the feet. Back: the feet help
          force = -(out ? 7 : 26) * x - (out ? 0.8 : 5.4) * v;
        }
        if (over > 0) force += -Math.sign(x) * over * 420 - v * 9;
        v += force * h;
        x = clamp(x + v * h, -0.2, 0.2);
        const now = over > 0;
        if (now && !tight) {
          stretch.v += Math.abs(v) * 1.1;
          if (mine) sound('belt', Math.abs(v) / 1.4);
        }
        tight = now;
      });
      if (!still) sway += dt;
      const d = x + Math.sin(sway * 1.1) * 0.006;

      const q = [...rest];
      const add = (joint: number, angle: number) => (q[joint] = (q[joint] ?? 0) + angle);
      // legs like a parallelogram: the feet stay flat, the hips move
      const leg = Math.asin(clamp(d / LEG, -0.4, 0.4));
      add(1, d);
      add(2, -LEG * (1 - Math.cos(leg)));
      for (const hip of hips) add(hip, -leg);
      for (const ankle of ankles) add(ankle, leg);
      const lean = chestLean.step(dt, d * 1.9 + v * 0.12);
      add(waist, -clamp(lean, -0.4, 0.4));
      // arms out for balance
      const out = arms.step(dt, clamp(Math.abs(v) * 0.45 + Math.abs(d) * 1.6, 0, 0.9));
      add(shoulders[0] as number, out);
      add(shoulders[1] as number, -out);
      for (const elbow of elbows) add(elbow, -out * 0.5);
      robot.pose(q);

      // the belt hangs from the frame and holds the hips
      const side = d * scale;
      sling.rotation.z = Math.atan2(side, 0.96 * spec.scale);
      const long = 1 + clamp(stretch.step(dt, Math.max(0, Math.abs(x) - SLACK) * 1.6), -0.03, 0.14);
      sling.scale.set(spec.scale, spec.scale * long, spec.scale);
      chest.set(middle.x + side + lean * 0.35 * scale, middle.y, middle.z);

      arrow.position.x = arrowAt.x + clamp(shaft.step(dt, 0), -0.16, 0.42);
      arrow.scale.setScalar(spec.scale * (1 + clamp(shaft.x, -0.2, 0.3) * 0.35));
    },
    enter() {
      wait = Math.min(wait, 1.1);
    },
  };
};
