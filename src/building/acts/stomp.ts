/**
 * An arm carries a full cup over a wall. The cup can be pulled along its path; it stays upright. On the
 * boards at both ends the gripper lets go of the cup, and takes it again before it leaves.
 */
import { clamp, Grip, Hold, need, sample, Spring, tilt, type MakeAct } from './shared';

/** The path in the set's metres: from the left board to the right one. */
const LEFT = -0.8;
const LONG = 1.6;
/** Share of the path a second, and the rest at both ends. */
const SPEED = 0.2;
/** So much faster when a visitor sends it over. */
const SENT = 3.4;
const REST = 1.6;
/** The fingers close this long before the cup leaves; how far each one opens. */
const CLOSE = 0.5;
const OPEN = 0.03;

/** The recorded motion starts and stops softly: how far along the cup is at this share of the time … */
const along = (t: number) => t * t * t * (10 - 15 * t + 6 * t * t);
/** … and the other way round, so that the cup stays under the finger. */
function shareOf(x: number): number {
  let [low, high] = [0, 1];
  for (let i = 0; i < 16; i++) {
    const middle = (low + high) / 2;
    if (along(middle) < x) low = middle;
    else high = middle;
  }
  return x <= 0 ? 0 : x >= 1 ? 1 : (low + high) / 2;
}

export const stomp: MakeAct = ({ nodes, robots, motions, spec, sound, still }) => {
  const k = spec.scale;
  const robot = need(robots[0], 'arm');
  const cup = need(nodes.get('cup'), 'cup');
  const motion = need(motions['stomp'], 'motion');
  const upright = cup.quaternion.clone();
  robot.pose(sample(motion, 0));
  const grip = new Grip(robot, robot.tool, cup);
  const palm = need(nodes.get('palm'), 'palm');
  const fingers = [-1, 1].map((side, i) => {
    const node = need(nodes.get(`f${i}`), 'finger');
    return { side, node, grip: new Grip(robot, robot.tool, node) };
  });
  const palmGrip = new Grip(robot, robot.tool, palm);
  const open = new Spring(0, 24, 0.75);
  const hold = new Hold(cup.position);

  /** Where on the path the cup is, and where it should be; 0 = left, 1 = right. */
  const s = new Spring(0, 9, 0.7);
  let goal = 0;
  let way = 1;
  let rest = CLOSE;
  let pace = 1;
  /** The coffee pulls the cup a little to one side when it speeds up. */
  const sway = new Spring(0, 15, 0.22);
  let mine = false;

  return {
    handles: [
      {
        name: 'Move the cup along its path',
        at: cup.position,
        r: 0.17 * k,
        start: hold.start,
        move: hold.move,
        end: (touch) => {
          hold.end(touch);
          // it goes on from here, the way it was pushed
          const push = touch.v.x / (LONG * k);
          if (Math.abs(push) > 0.1) way = Math.sign(push);
          s.v = clamp(push / 1.9, -0.9, 0.9);
          goal = clamp(s.x + s.v * 0.12, 0, 1);
          rest = 0.35;
          pace = 1;
          mine = true;
        },
        tap: () => {
          // over to the other side
          way = s.x < 0.5 ? 1 : -1;
          goal = clamp(s.x + way * 0.06, 0, 1);
          s.v += way * 0.35;
          sound('press', 0.4);
          pace = SENT;
          rest = 0;
          mine = true;
        },
      },
    ],
    update({ dt }) {
      hold.tick(dt);
      const before = s.v;
      if (hold.on) {
        goal = shareOf((hold.to.x / k - LEFT) / LONG);
        s.rate = 20;
      } else {
        s.rate = 9;
        if (!still || pace > 1) {
          if ((goal >= 1 && way > 0) || (goal <= 0 && way < 0)) {
            rest = REST;
            way = -way;
            pace = 1;
          } else if ((rest -= dt) < 0) goal = clamp(goal + way * SPEED * pace * dt, 0, 1);
        }
      }
      const landed = s.x === goal && (goal === 0 || goal === 1);
      const down = landed && !hold.on && !still && rest > CLOSE && rest < REST - 0.15;
      open.step(dt, down ? 1 : 0);
      // first the fingers close, then the cup goes
      if (down || open.x < 0.25) s.step(dt, down ? s.x : goal);
      for (const end of [0, 1])
        if (end ? s.x > 1 : s.x < 0) {
          // it is put down on its board
          if (mine) sound('thump', clamp(Math.abs(s.v) * 0.8, 0.15, 0.7));
          mine = hold.on;
          s.x = end;
          s.v = 0;
        }
      robot.pose(sample(motion, s.x * (motion.frames.length - 1)));
      grip.update(true);
      palmGrip.update(true);
      for (const finger of fingers) {
        finger.grip.update(true);
        finger.node.position.x += finger.side * clamp(open.x, 0, 1.2) * OPEN * k;
      }
      if (dt > 0) sway.v += clamp(-(s.v - before) * 0.28, -0.12, 0.12);
      cup.quaternion.copy(upright).premultiply(tilt(clamp(sway.step(dt, 0), -0.055, 0.055)));
    },
  };
};
