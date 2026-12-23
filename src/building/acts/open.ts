/** The door opens when it comes into view, and can be pushed; the figure beside it shows the way in and offers its hand. */
import { Vector3 } from 'three';
import { Handshake } from '../handshake';
import { clamp, Hold, need, smoothstep, type MakeAct } from './shared';

const AJAR = 0.12;
const WIDE = 1.7;
/** Width of the door in the set's metres. */
const LEAF = 0.86;
/** Where a hand is put on it, from the hinge: in view also when the door is wide open. */
const GRIP = 0.6 * LEAF;

export const door: MakeAct = ({ nodes, robots, spec, sound, still }) => {
  const k = spec.scale;
  const leaf = need(nodes.get('door'), 'door');
  const hinge = leaf.position.clone();
  const handshake = robots[0] && new Handshake(robots[0], spec.h);

  let angle = AJAR;
  let speed = 0;
  let seen = 0;
  let last = 0;
  /** Where it goes by itself. */
  let goal = AJAR;
  /** Seconds since the door began to open. */
  let open = 0;
  const palm = new Vector3();
  const hold = new Hold(palm);
  const place = () => {
    // the door hangs on its right side and opens towards the visitor
    palm.set(hinge.x - Math.cos(angle) * GRIP * k, 1.1 * k, hinge.z + Math.sin(angle) * GRIP * k + 0.05);
  };
  place();

  return {
    handles: [
      {
        name: 'Push the door',
        at: palm,
        r: 0.2,
        start: hold.start,
        move: hold.move,
        end: (touch) => {
          hold.end(touch);
          speed = clamp(touch.v.x / (GRIP * k * Math.max(0.4, Math.sin(angle))), -6, 6);
          goal = angle + speed * 0.25 > 0.8 ? WIDE : AJAR;
        },
        tap: () => {
          goal = angle > 0.8 ? 0 : WIDE;
          speed += goal ? 2.5 : -2.5;
        },
      },
    ],
    update({ t, dt, hover, pointer }) {
      // out of sight for a moment: closed again for the next time
      if (t - last > 0.6) {
        seen = 0;
        goal = AJAR;
      } else seen += dt;
      last = t;
      if (hold.free === Infinity && !hold.on && (hover || seen > 0.7) && goal === AJAR) goal = WIDE;
      hold.tick(dt);
      const before = angle;
      if (hold.on) {
        const reach = clamp((hinge.x - hold.to.x) / (GRIP * k), -0.35, 1);
        speed += (Math.acos(reach) - angle) * 420 * dt;
        speed *= Math.exp(-30 * dt);
      } else {
        // a heavy leaf with a closer: slow to start, slow to stop
        speed += (goal - angle) * 7.5 * dt;
        speed *= Math.exp(-3.6 * dt);
      }
      angle += speed * dt;
      if (angle < 0) {
        // the latch
        if (hold.free < 5) sound('door', clamp(-speed / 2.5, 0.2, 1));
        angle = 0;
        speed *= -0.18;
      } else if (angle > 1.95) {
        if (hold.free < 5) sound('thump', clamp(speed / 5, 0, 0.6));
        angle = 1.95;
        speed *= -0.3;
      }
      if (still && hold.free === Infinity && goal !== 0) {
        angle = before;
        speed = 0;
      }
      leaf.rotation.y = angle;
      place();
      open = goal === WIDE ? open + dt : 0;
      // the hand comes up, goes outwards with the door, and down again when it stands open
      const welcome = smoothstep(open, 0, 0.35) * (1 - smoothstep(open, 1.7, 2.4));
      handshake?.update(t, dt, pointer(-handshake.palm.z), welcome, smoothstep(open, 0.3, 1.1));
    },
    ...(handshake && { handshake }),
  };
};
