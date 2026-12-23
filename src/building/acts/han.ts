/**
 * Three screens, three roles: one writes, one checks, one remembers. A task goes through them in turn,
 * starting at the screen that is touched. The chair turns and swings on.
 */
import { Vector3 } from 'three';
import { clamp, Clay, damp, Hold, lerp, need, smoothstep, Spring, type MakeAct } from './shared';

/** The screens as they stand: middle, turn (tools/building/sets.py). */
const SCREENS = [
  { x: -0.53, turn: 0.32 },
  { x: 0.1, turn: 0 },
  { x: 0.73, turn: -0.32 },
].map(({ x, turn }) => ({ x, turn, y: 1.78 - Math.abs(turn) * 0.25, z: 1.13 }));
/** What they show, in metres from the middle of a screen: left ends of the lines, ticks, nodes. */
const LINES = [-0.262, -0.232, -0.232, -0.202, -0.202, -0.262];
const lineOf = (y: number) => clamp(Math.round((0.075 - y) / 0.043), 0, 5);
const tickOf = (y: number) => clamp(Math.round((0.068 - y) / 0.062), 0, 3);
const DOTS: [number, number][] = [
  [-0.2, -0.1],
  [-0.13, 0.04],
  [-0.02, -0.04],
  [0.08, 0.06],
  [0.13, -0.09],
  [0.22, -0.01],
];
const dotOf = (x: number, y: number) => {
  const far = DOTS.map(([a, b]) => Math.hypot(x - a, y - b));
  return far.indexOf(Math.min(...far));
};
/** Seconds: a screen at work, and the way to the next one. */
const WORK = 1.25;
const WAY = 0.42;
/** Between two tasks when nobody asks. */
const PAUSE = 7;

export const han: MakeAct = ({ nodes, sound, still }, at) => {
  const part = (name: string) => need(nodes.get(name), name);
  const lights = ['led0', 'led1', 'led2'].map(part);
  const [task, lamp, chair] = [part('task'), part('lamp'), part('chair')];
  task.visible = false;
  const taskSize = task.scale.x;
  const lampSize = lamp.scale.x;

  // every line, tick and node has its own size, 0 = not there yet
  const screens = [6, 4, 6].map((n, i) => ({
    clay: new Clay(part(`s${i}`)),
    bits: Array.from({ length: n }, () => new Spring(1, 19, 0.5)),
    shown: n,
    /** The whole picture jumps a little when somebody touches it. */
    push: new Spring(0, 20, 0.3),
    dirty: true,
  }));
  const draw = (i: number) => {
    const { clay, bits } = need(screens[i], 'screen');
    const size = (n: number) => Math.max(0, bits[n]?.x ?? 1);
    if (i === 0)
      // written from the left
      clay.form((x, y, _z, _i, out) => {
        const n = lineOf(y);
        const left = LINES[n] ?? 0;
        out.x = left + (x - left) * Math.min(size(n), 1.06);
      });
    else if (i === 1)
      clay.form((x, y, _z, _i, out) => {
        if (x > -0.212) return;
        const n = tickOf(y);
        const middle = 0.068 - n * 0.062;
        out.x = -0.234 + (x + 0.234) * size(n);
        out.y = middle + (y - middle) * size(n);
      });
    else
      // the net grows out of its first node
      clay.form((x, y, _z, _i, out) => {
        const n = dotOf(x, y);
        const [a, b] = DOTS[n] ?? [0, 0];
        const [a0, b0] = DOTS[0] ?? [0, 0];
        const s = size(n);
        out.x = lerp(a0, a, s) + (x - a) * Math.min(1, s);
        out.y = lerp(b0, b, s) + (y - b) * Math.min(1, s);
      });
  };

  const place = (i: number, forward: number, up: number) => {
    const { x, y, z, turn } = need(SCREENS[i], 'screen');
    // out of the screen, towards the person who sits there
    return at(x + Math.sin(turn) * forward, y - Math.cos(turn) * forward, z + up);
  };

  /** The run: the screens still to do, and seconds since the one at work began. */
  let queue: number[] = [];
  let busy = -1;
  let clock = 0;
  let wait = 3.5;
  let mine = false;
  const flight = { from: new Vector3(), to: new Vector3(), turnFrom: 0, turnTo: 0 };

  const begin = (i: number) => {
    busy = i;
    clock = 0;
    const screen = need(screens[i], 'screen');
    screen.shown = 0;
  };
  const run = (first: number, visitor: boolean) => {
    queue = [1, 2].map((n) => (first + n) % 3);
    mine = visitor;
    task.visible = false;
    begin(first);
    wait = PAUSE;
  };

  const light = new Spring(0, 13, 0.6);
  const bar = new Spring(1, 12, 0.7);

  const seat = at(0.12, 0.78, 0.55);
  const hold = new Hold(seat);
  let angle = 0;
  let spin = 0;
  /** The angle at which it was taken. */
  let taken = 0;
  let clicks = 0;

  return {
    handles: [
      ...SCREENS.map((_, i) => ({
        name: ['Give the Executor a task', 'Ask the Critic to check', 'Ask the Memory'][i] ?? '',
        at: place(i, 0.03, 0),
        r: 0.2,
        w: 0.32,
        dot: [0.94, 0.94] as [number, number],
        tap: () => {
          need(screens[i], 'screen').push.v += 2.2;
          sound('press', 0.7);
          run(i, true);
        },
      })),
      {
        name: 'Turn the chair',
        at: seat,
        r: 0.34,
        start: (touch) => {
          hold.start(touch);
          taken = angle;
        },
        move: hold.move,
        end: (touch) => {
          hold.end(touch);
          spin = clamp(touch.v.x / 0.3, -16, 16);
        },
        tap: () => (spin += 7),
      },
    ],
    update({ t, dt }) {
      // ---- a task on its way through the screens
      if (busy < 0 && !still && (wait -= dt) < 0) run(0, false);
      if (busy >= 0) {
        clock += dt;
        const screen = need(screens[busy], 'screen');
        // one bit after the other
        const due = Math.floor(clamp((clock - 0.14) / (WORK - 0.25), 0, 1) * screen.bits.length + 0.001);
        while (screen.shown < due) {
          screen.shown++;
          if (mine) sound('tick', 0.35 + 0.1 * screen.shown);
        }
        const next = queue[0];
        if (clock > WORK && next === undefined) {
          busy = -1;
          wait = PAUSE;
          if (mine) sound('done', 0.6);
        } else if (clock > WORK && next !== undefined && !task.visible) {
          task.visible = true;
          flight.from.copy(place(busy, 0.05, 0));
          flight.to.copy(place(next, 0.05, 0));
          flight.turnFrom = need(SCREENS[busy], 'screen').turn;
          flight.turnTo = need(SCREENS[next], 'screen').turn;
          if (mine) sound('whoosh', 0.4);
        }
        if (task.visible && next !== undefined) {
          const f = clamp((clock - WORK) / WAY, 0, 1);
          const s = smoothstep(f, 0, 1);
          const high = Math.sin(f * Math.PI);
          task.position.lerpVectors(flight.from, flight.to, s);
          task.position.y += high * 0.2;
          task.position.z += high * 0.3;
          task.rotation.set(-high * 0.5, lerp(flight.turnFrom, flight.turnTo, s) + high * 0.4, 0);
          task.scale.setScalar(taskSize * (0.35 + 1.15 * Math.sqrt(high)));
          if (f >= 1) {
            task.visible = false;
            queue.shift();
            need(screens[next], 'screen').push.v += 1.4;
            begin(next);
          }
        }
      }

      screens.forEach((screen, i) => {
        let moving = screen.dirty;
        screen.dirty = false;
        screen.bits.forEach((bit, n) => {
          const to = n < screen.shown ? 1 : 0;
          if (Math.abs(bit.x - to) + Math.abs(bit.v) < 1e-3) return;
          // away at once, back with a spring
          if (to === 0) bit.jump(damp(bit.x, 0, 22, dt) < 0.02 ? 0 : damp(bit.x, 0, 22, dt));
          else bit.step(dt, 1);
          moving = true;
        });
        if (moving) draw(i);
        const node = part(`s${i}`);
        const { turn } = need(SCREENS[i], 'screen');
        const push = clamp(screen.push.step(dt, 0), -0.2, 0.2);
        node.scale.setScalar(lampSize * (1 + push));
        node.rotation.y = turn;
      });

      // the light under the screen that works fills up like a bar
      const where = light.step(dt, busy < 0 ? 0 : busy);
      const [i, f] = [clamp(Math.floor(where), 0, 1), clamp(where, -0.1, 2.1)];
      lamp.position.copy(place(i, 0.024, -0.172)).lerp(place(i + 1, 0.024, -0.172), f - i);
      lamp.rotation.y = lerp(0.32, -0.32, f / 2);
      bar.step(dt, busy < 0 ? 1 : clamp(clock / WORK, 0.04, 1));
      lamp.scale.set(lampSize * Math.max(0.01, bar.x), lampSize, lampSize);

      const rate = busy < 0 ? 2.4 : 11;
      lights.forEach((led, n) => {
        led.visible = still || Math.sin(t * rate * (0.6 + n * 0.37) + n * 2) > -0.35;
      });

      // ---- the chair
      hold.tick(dt);
      if (hold.on) {
        const to = taken + (hold.to.x - seat.x) / 0.3;
        spin += (to - angle) * 300 * dt;
        spin *= Math.exp(-26 * dt);
      } else {
        // heavy: it swings on, and in the end it faces the desk again
        const back = Math.atan2(Math.sin(angle), Math.cos(angle));
        const home = smoothstep(hold.free, 1.2, 3.5);
        spin += -back * 3.2 * home * dt;
        spin *= Math.exp(-(0.75 + home * 1.4) * dt);
      }
      angle += spin * dt;
      // one can hear it turn
      const step = Math.round(angle / 0.7);
      if (step !== clicks && Math.abs(spin) > 1.5) sound('tick', Math.abs(spin) / 30);
      clicks = step;
      chair.rotation.y = angle + (still ? 0 : Math.sin(t * 0.5) * 0.06);
    },
    enter() {
      if (busy < 0) wait = 1;
    },
  };
};
