/**
 * Up the ramp, over the bridge, into the water and back. Pull the robot along its course: it is driven by
 * its tracks, drops into the water, floats, and the fan pushes it back.
 */
import { Vector3 } from 'three';
import { clamp, Clay, Hold, inSteps, lerp, need, smoothstep, Spring, type MakeAct } from './shared';

/** The robot is drawn this much larger than its plan; half the distance of its end wheels, their radius. */
const LARGE = 1.55;
const HALF = 0.2;
const RADIUS = 0.088;
const AXLE = 0.1;
const PADS = 24;
const LOOP = 4 * HALF + 2 * Math.PI * RADIUS;
/** The course in the set's metres. */
const START = -1.0;
const END = 0.94;
const EDGE = 0.3;
const BRIDGE = 0.497;
/** How deep it floats: the underside of the tracks. */
const AFLOAT = 0.3;
/** The basin: middle and half its length. */
const BASIN = { x: 0.82, half: 0.52 };
const WAVES = 27;

/** Height of the way under a wheel. */
function ground(x: number): number {
  if (x < -0.95) return Math.max(0, ((x + 1.6) / 0.65) * 0.5);
  return lerp(BRIDGE, AFLOAT, smoothstep(x, EDGE - 0.02, EDGE + 0.16));
}
/** Place and direction of the track at `u` (0–1); the same rule as in tools/building/sets.py. */
function beltAt(u: number): [x: number, y: number, angle: number] {
  let s = (((u % 1) + 1) % 1) * LOOP;
  if (s < 2 * HALF) return [-HALF + s, AXLE - RADIUS, -Math.PI / 2];
  s -= 2 * HALF;
  if (s < Math.PI * RADIUS) {
    const a = -Math.PI / 2 + s / RADIUS;
    return [HALF + RADIUS * Math.cos(a), AXLE + RADIUS * Math.sin(a), a];
  }
  s -= Math.PI * RADIUS;
  if (s < 2 * HALF) return [HALF - s, AXLE + RADIUS, Math.PI / 2];
  const a = Math.PI / 2 + (s - 2 * HALF) / RADIUS;
  return [-HALF + RADIUS * Math.cos(a), AXLE + RADIUS * Math.sin(a), a];
}

export const tri: MakeAct = ({ nodes, spec, sound, still }, at) => {
  const k = spec.scale;
  const part = (name: string) => need(nodes.get(name), name);
  const [robot, track, paddle, fan] = [part('bot'), part('track'), part('paddle'), part('fan')];
  const middle = robot.position.clone();
  const hold = new Hold(robot.position);

  // ---------------------------------------------------------------- the tracks
  const belt = new Clay(track);
  const places = Array.from({ length: PADS }, (_, i) => beltAt(i / PADS));
  /** Which pad every point belongs to. */
  const pad = new Uint8Array(belt.count);
  for (let n = 0; n < belt.count; n++) {
    const [x, y] = [(belt.rest[n * 3] ?? 0) / LARGE, (belt.rest[n * 3 + 1] ?? 0) / LARGE];
    const far = places.map(([a, b]) => Math.hypot(a - x, b - y));
    pad[n] = far.indexOf(Math.min(...far));
  }
  let run = 0;
  let drawn = NaN;
  const roll = () => {
    if (Math.abs(run - drawn) < 1e-4) return;
    drawn = run;
    const now = places.map(([x, y, a], i) => {
      const [toX, toY, b] = beltAt(i / PADS + run / LOOP);
      return {
        x: x * LARGE,
        y: y * LARGE,
        toX: toX * LARGE,
        toY: toY * LARGE,
        c: Math.cos(b - a),
        s: Math.sin(b - a),
      };
    });
    belt.form((x, y, _z, n, out) => {
      const p = now[pad[n] ?? 0];
      if (!p) return;
      const [dx, dy] = [x - p.x, y - p.y];
      out.x = p.toX + dx * p.c - dy * p.s;
      out.y = p.toY + dx * p.s + dy * p.c;
    });
    belt.face((n, out) => {
      const p = now[pad[n] ?? 0];
      if (p) out.set(out.x * p.c - out.y * p.s, out.x * p.s + out.y * p.c, out.z);
    });
  };

  // ---------------------------------------------------------------- the water: a row of columns
  const water = new Clay(part('water'));
  const height = new Float32Array(WAVES);
  const speed = new Float32Array(WAVES);
  let calm = false;
  const columnAt = (x: number) => ((x - BASIN.x) / BASIN.half / 2 + 0.5) * (WAVES - 1);
  const level = (x: number) => {
    const c = clamp(columnAt(x), 0, WAVES - 1.001);
    const i = Math.floor(c);
    return lerp(height[i] ?? 0, height[i + 1] ?? 0, c - i);
  };
  const splash = (x: number, amount: number, wide = 2.2) => {
    for (let i = 0; i < WAVES; i++)
      speed[i] = (speed[i] ?? 0) + amount * Math.exp(-(((i - columnAt(x)) / wide) ** 2));
  };
  const flow = (dt: number) => {
    let most = 0;
    let sum = 0;
    for (let i = 0; i < WAVES; i++) {
      const own = height[i] ?? 0;
      const [a, b] = [height[Math.max(0, i - 1)] ?? 0, height[Math.min(WAVES - 1, i + 1)] ?? 0];
      speed[i] = ((speed[i] ?? 0) + ((a + b) / 2 - own) * 620 * dt) * Math.exp(-1.5 * dt);
    }
    for (let i = 0; i < WAVES; i++) {
      height[i] = clamp((height[i] ?? 0) + (speed[i] ?? 0) * dt, -0.05, 0.075);
      sum += height[i] ?? 0;
    }
    for (let i = 0; i < WAVES; i++) {
      // no water is lost
      height[i] = (height[i] ?? 0) - sum / WAVES;
      most = Math.max(most, Math.abs(height[i] ?? 0));
    }
    return most;
  };
  const wave = (most: number) => {
    if (most < 4e-4 && calm) return;
    calm = most < 4e-4;
    const column = (x: number) => clamp(Math.round((x / BASIN.half / 2 + 0.5) * (WAVES - 1)), 0, WAVES - 1);
    water.form((x, y, _z, _n, out) => {
      if (y > -0.05) out.y = y + (height[column(x)] ?? 0);
    });
    water.face((n, out) => {
      if (out.y < 0.5) return;
      const i = column(water.rest[n * 3] ?? 0);
      const slope = ((height[Math.min(WAVES - 1, i + 1)] ?? 0) - (height[Math.max(0, i - 1)] ?? 0)) / 0.08;
      out.set(-slope, 1, 0).normalize();
    });
  };

  // ---------------------------------------------------------------- the robot
  const car = { x: -0.3, v: 0 };
  const lift = new Spring(ground(car.x), 34, 0.7);
  const nose = new Spring(0, 30, 0.6);
  let wet = false;
  let way = 1;
  let rest = 0.9;
  let mine = false;
  const blades = new Spring(still ? 0 : 9, 3, 1);
  let gust = 0;
  let turned = 0;

  const drive = (dt: number) => {
    const deep = smoothstep(car.x, 0.36, 0.62);
    let pull: number;
    if (hold.on) {
      const to = clamp(hold.to.x / k, START, END);
      pull = (to - car.x) * 95 - car.v * 17;
    } else {
      // it drives to one end of the course, waits, and comes back
      if ((way > 0 && car.x > END - 0.06) || (way < 0 && car.x < START + 0.06)) {
        way = -way;
        rest = way < 0 ? 2.4 : 1.2;
        mine = false;
      }
      const wish = still || (rest -= dt) > 0 ? 0 : way * (deep > 0.5 ? 0.2 : 0.27);
      pull = (wish - car.v) * (deep > 0.5 ? 2.6 : 4.5);
    }
    // the wind blows from the right, over the water only
    pull -= deep * (gust * 2.6 + (still ? 0 : 0.05));
    car.v = clamp(car.v + pull * dt, -2, 2);
    car.x += car.v * dt;
    if (car.x < START || car.x > END) {
      car.x = clamp(car.x, START, END);
      car.v *= -0.2;
    }
    gust *= Math.exp(-1.1 * dt);
    if (gust > 0.05) splash(1.25, gust * 0.9 * dt * Math.sin(turned * 2.3), 5);

    // both ends of the tracks stand on the way; the nose drops first
    const reach = HALF * LARGE;
    const [front, back] = [ground(car.x + reach), ground(car.x - reach)];
    const float = smoothstep(car.x, 0.34, 0.6);
    lift.rate = lerp(34, 10, float);
    lift.ratio = lerp(0.7, 0.24, float);
    nose.rate = lerp(30, 9, float);
    nose.ratio = lerp(0.6, 0.25, float);
    lift.step(dt, (front + back) / 2 + level(car.x) * float);
    const slope = (level(car.x + 0.2) - level(car.x - 0.2)) / 0.4;
    nose.step(dt, Math.atan2(front - back, 2 * reach) + slope * float * 0.8 + car.v * 0.05 * float);

    // it pushes the water away
    const now = car.x + reach > EDGE + 0.12;
    if (now && !wet) {
      splash(car.x + reach, -clamp(0.5 + Math.abs(car.v) * 1.2, 0.5, 1.7));
      lift.v -= 0.25;
      if (mine) sound('splash', clamp(0.35 + Math.abs(car.v), 0, 1));
    }
    wet = now;
    if (float > 0.1) splash(car.x + Math.sign(car.v) * 0.4, car.v * 1.6 * dt * Math.sign(car.v) * float, 1.6);

    run += (car.v * dt) / LARGE;
  };

  const joint = new Vector3(HALF * LARGE * k, AXLE * LARGE * k, 0);
  return {
    handles: [
      {
        name: 'Drive the robot along its course',
        at: middle,
        r: 0.3 * k,
        w: 0.42 * k,
        start: (touch) => {
          hold.start(touch);
          mine = true;
        },
        move: hold.move,
        end: (touch) => {
          hold.end(touch);
          if (Math.abs(touch.v.x) > 0.15) way = Math.sign(touch.v.x);
          rest = 0.6;
        },
        tap: () => {
          mine = true;
          rest = 0;
          car.v += way * 0.7;
          sound('press', 0.4);
        },
      },
      {
        name: 'Blow with the fan',
        at: fan.position.clone(),
        r: 0.36 * k,
        tap: () => {
          gust = 1;
          blades.v += 90;
          mine = true;
          sound('whoosh', 0.8);
        },
      },
    ],
    update({ dt }) {
      hold.tick(dt);
      inSteps(dt, drive, 1 / 90);
      robot.position.copy(at(car.x, 1.3, lift.x));
      robot.rotation.z = clamp(nose.x, -0.8, 0.8);
      middle.copy(robot.position);
      middle.y += 0.3 * k;
      track.position.copy(robot.position);
      track.rotation.z = robot.rotation.z;
      paddle.position.copy(joint).applyQuaternion(robot.quaternion).add(robot.position);
      paddle.rotation.z = robot.rotation.z - run / RADIUS;
      roll();
      wave(flow(Math.min(dt, 0.03)));

      blades.step(dt, still ? 0 : 5);
      turned += blades.x * dt;
      fan.rotateZ(blades.x * dt);
    },
    enter() {
      rest = Math.min(rest, 0.4);
    },
  };
};
