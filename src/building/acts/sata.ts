/**
 * A quadruped walks on blocks of different height, which pass under it at the speed of its feet. Every
 * leg finds its own block. Push the dog and it catches itself: the feet step to where it is falling.
 */
import { Vector3 } from 'three';
import { clamp, Clay, damp, Hold, inSteps, lerp, need, smoothstep, Spring, type MakeAct } from './shared';

/** The ground in the set's metres (tools/building/sets.py): 11 × 5 blocks. */
const PITCH = 0.38;
const COLUMNS = 11;
const ROWS = 5;
const FIRST = { x: -1.9, y: 0.28 };
const HEIGHTS = [0.15, 0.2, 0.25, 0.18, 0.23, 0.14, 0.21];
const heightOf = (i: number, j: number) => HEIGHTS[(i * 3 + j * 5) % HEIGHTS.length] ?? 0.2;
const LONG = { x: COLUMNS * PITCH, y: ROWS * PITCH };
const EDGE = { x: FIRST.x - PITCH / 2, y: FIRST.y - PITCH / 2 };
const wrap = (v: number, from: number, size: number) => ((((v - from) % size) + size) % size) + from;

/** The Go2 in its own metres: where the hips are, sideways offset of the leg, upper and lower leg, foot. */
const HIP = { x: 0.1934, y: 0.0465 };
const SIDE = 0.0955;
const LEG = 0.213;
const FOOT = 0.022;
/** Front left, front right, rear left, rear right: the order of its joints. Diagonal pairs step together. */
const LEGS = [
  { front: 1, side: 1, phase: 0 },
  { front: 1, side: -1, phase: 0.5 },
  { front: -1, side: 1, phase: 0.5 },
  { front: -1, side: -1, phase: 0 },
];
/** One stride: seconds, share on the ground; speed over the ground in robot metres a second. */
const STRIDE = 0.74;
const STANCE = 0.56;
const SPEED = 0.3;
const HEIGHT = 0.285;

/** Hip, thigh and calf angle that put the foot at (x, y, z) from the hip joint. */
function reach(x: number, y: number, z: number, side: number): [number, number, number] {
  const offset = side * SIDE;
  const down = Math.sqrt(Math.max(0.01, y * y + z * z - offset * offset));
  const hip = Math.atan2(z, y) - Math.atan2(-down, offset);
  const far = clamp((x * x + down * down - 2 * LEG * LEG) / (2 * LEG * LEG), -0.92, 0.985);
  const calf = -Math.acos(far);
  const thigh = Math.atan2(-x, down) - Math.atan2(LEG * Math.sin(calf), LEG + LEG * Math.cos(calf));
  return [Math.atan2(Math.sin(hip), Math.cos(hip)), thigh, calf];
}

export const sata: MakeAct = ({ nodes, robots, spec, sound, still }, at) => {
  const robot = need(robots[0], 'Go2');
  const { pose: rest, s: scale } = need(spec.robots[0], 'Go2');
  const k = spec.scale;
  /** Robot metres to the set's metres. */
  const size = scale / k;
  const ground = new Clay(need(nodes.get('ground'), 'ground'));
  const home = robot.position.clone();
  /** Keeps the light away from the ground below the dog. */
  const under = need(nodes.get('under'), 'under');
  need(under.children[0], 'under').visible = false;
  under.quaternion.copy(robot.quaternion);
  const middle = at(0, 1.04, 0);

  // where the dog looks, in the set's axes (x right, y into the room)
  const nose = new Vector3(1, 0, 0).applyQuaternion(robot.quaternion);
  const ahead = { x: nose.x, y: -nose.z };
  const left = { x: -ahead.y, y: ahead.x };

  // ---------------------------------------------------------------- the ground
  /** How far it has passed by, in the set's metres. */
  const passed = { x: 0, y: 0 };
  const block = new Uint8Array(ground.count);
  for (let n = 0; n < ground.count; n++) {
    const i = clamp(Math.round(((ground.rest[n * 3] ?? 0) - FIRST.x) / PITCH), 0, COLUMNS - 1);
    const j = clamp(Math.round((-(ground.rest[n * 3 + 2] ?? 0) - FIRST.y) / PITCH), 0, ROWS - 1);
    block[n] = i * ROWS + j;
  }
  const offsets = new Float32Array(COLUMNS * ROWS * 3);
  const pass = () => {
    for (let i = 0; i < COLUMNS; i++)
      for (let j = 0; j < ROWS; j++) {
        const [x, y] = [FIRST.x + i * PITCH, FIRST.y + j * PITCH];
        const [toX, toY] = [wrap(x + passed.x, EDGE.x, LONG.x), wrap(y + passed.y, EDGE.y, LONG.y)];
        // blocks rise out of the floor at the front and go down at the back
        const up = smoothstep(toY, 0.12, 0.44) * (1 - smoothstep(toY, 1.66, 1.96));
        const n = (i * ROWS + j) * 3;
        offsets[n] = toX - x;
        offsets[n + 1] = (up - 1) * (heightOf(i, j) + 0.02);
        offsets[n + 2] = y - toY;
      }
    ground.form((x, y, z, n, out) => {
      const b = (block[n] ?? 0) * 3;
      out.set(x + (offsets[b] ?? 0), y + (offsets[b + 1] ?? 0), z + (offsets[b + 2] ?? 0));
    });
  };
  /** A place under the dog (robot metres: ahead, left) that is not on the edge of a block, and its height. */
  const step = (fx: number, fy: number): { x: number; y: number; z: number } => {
    const wx = (ahead.x * fx + left.x * fy) * size + middle.x / k - passed.x;
    const wy = (ahead.y * fx + left.y * fy) * size + 1.04 - passed.y;
    const [u, v] = [(wx - EDGE.x) / PITCH, (wy - EDGE.y) / PITCH];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const inside = (f: number) => clamp(f, 0.24, 0.76);
    const dx = (inside(u - i) - (u - i)) * PITCH;
    const dy = (inside(v - j) - (v - j)) * PITCH;
    const height = heightOf(((i % COLUMNS) + COLUMNS) % COLUMNS, ((j % ROWS) + ROWS) % ROWS);
    return {
      x: fx + (dx * ahead.x + dy * ahead.y) / size,
      y: fy + (dx * left.x + dy * left.y) / size,
      z: (height - home.y / k) / size,
    };
  };

  // ---------------------------------------------------------------- the dog
  /** Where it was pushed to (robot metres: ahead, left), and its speed there. */
  const body = { x: 0, y: 0, vx: 0, vy: 0 };
  const roll = new Spring(0, 15, 0.35);
  const pitch = new Spring(0, 15, 0.35);
  const high = new Spring(0, 11, 0.6);
  const chest = robot.position.clone().add(new Vector3(0, HEIGHT * scale, 0));
  const hold = new Hold(chest);
  let clock = 0.3;
  let pace = still ? 0 : 1;
  let mine = false;

  const feet = LEGS.map(({ front, side }) => {
    const x = front * HIP.x;
    const y = side * (HIP.y + SIDE);
    const spot = step(x, y);
    return { ...spot, from: { ...spot }, to: { ...spot }, hips: { x, y }, swinging: false };
  });

  const walk = (dt: number) => {
    // ---- the push
    if (hold.on) {
      const dx = (hold.to.x - middle.x) / scale;
      const dy = clamp((hold.to.y - chest.y) / scale, -0.05, 0.02);
      // it leans against the finger: near the end it gives way less and less
      const soft = 0.19 * Math.tanh(dx / 0.19);
      const goal = { x: soft * ahead.x, y: soft * left.x };
      body.vx += ((goal.x - body.x) * 240 - body.vx * 22) * dt;
      body.vy += ((goal.y - body.y) * 240 - body.vy * 22) * dt;
      high.v += dy * 30 * dt;
    } else {
      body.vx += (-body.x * 13 - body.vx * 4.2) * dt;
      body.vy += (-body.y * 13 - body.vy * 4.2) * dt;
    }
    body.x += body.vx * dt;
    body.y += body.vy * dt;
    const rush = Math.hypot(body.vx, body.vy);

    // ---- quicker steps while it has to catch itself
    const speed = SPEED * pace;
    const moving = pace > 0.01 || rush > 0.03 || Math.hypot(body.x, body.y) > 0.012;
    const before = clock;
    if (moving) clock += (dt / STRIDE) * (1 + clamp(rush * 1.6, 0, 1.1));
    if (mine && rush > 0.18 && Math.floor(before * 2) !== Math.floor(clock * 2)) sound('steps', rush);
    passed.x -= ahead.x * speed * dt * size;
    passed.y -= ahead.y * speed * dt * size;

    feet.forEach((foot, i) => {
      const { phase } = need(LEGS[i], 'leg');
      const u = (clock + phase) % 1;
      if (u < STANCE || !moving) {
        if (foot.swinging) {
          foot.swinging = false;
          Object.assign(foot, foot.to);
        }
        // it stands on the ground, and the ground passes by
        foot.x -= speed * dt;
        return;
      }
      if (!foot.swinging) {
        foot.swinging = true;
        foot.from = { x: foot.x, y: foot.y, z: foot.z };
      }
      const f = (u - STANCE) / (1 - STANCE);
      // to the middle of the next stance, and further the way the body falls
      const half = (STANCE * STRIDE) / 2;
      const left_ = (1 - f) * (1 - STANCE) * STRIDE;
      const to = step(
        foot.hips.x + body.x + speed * (half + left_) + body.vx * 0.2,
        foot.hips.y + body.y + body.vy * 0.2,
      );
      foot.to = { x: to.x - speed * left_, y: to.y, z: to.z };
      const s = f * f * (3 - 2 * f);
      const clear = 0.055 + Math.max(0, foot.to.z - foot.from.z) * 0.8 + clamp(rush * 0.05, 0, 0.03);
      foot.x = lerp(foot.from.x - speed * f * (1 - STANCE) * STRIDE, foot.to.x, s);
      foot.y = lerp(foot.from.y, foot.to.y, s);
      foot.z = lerp(foot.from.z, foot.to.z, s) + clear * Math.sin(Math.PI * Math.min(1, f * 1.04));
    });
  };

  return {
    handles: [
      {
        name: 'Push the dog',
        at: chest,
        r: 0.24 * k,
        w: 0.42 * k,
        start: (touch) => {
          hold.start(touch);
          mine = true;
        },
        move: hold.move,
        end: (touch) => {
          hold.end(touch);
          const push = clamp(touch.v.x / scale, -1.1, 1.1) * 0.7;
          body.vx += push * ahead.x;
          body.vy += push * left.x;
        },
        tap: () => {
          mine = true;
          body.vx += 0.75 * ahead.x;
          body.vy += 0.75 * left.x;
          sound('thump', 0.4);
        },
      },
    ],
    update({ dt, hover }) {
      hold.tick(dt);
      pace = still ? 0 : damp(pace, hover ? 1.15 : 1, 2, dt);
      const vx = body.vx;
      const vy = body.vy;
      inSteps(dt, walk, 1 / 60);
      if (mine && !hold.on && Math.hypot(body.x, body.y, body.vx, body.vy) < 0.01) mine = false;
      if (dt > 0) {
        // the trunk is heavy: it stays behind when the legs pull, and swings back
        pitch.v += clamp((body.vx - vx) * 0.9, -0.5, 0.5);
        roll.v += clamp((body.vy - vy) * -1.1, -0.5, 0.5);
      }
      const heights = feet.map(({ to, z, swinging }) => (swinging ? to.z : z));
      const mean = heights.reduce((a, b) => a + b, 0) / 4;
      const slope = ((heights[0] ?? 0) + (heights[1] ?? 0) - (heights[2] ?? 0) - (heights[3] ?? 0)) / 2;
      const across = ((heights[0] ?? 0) + (heights[2] ?? 0) - (heights[1] ?? 0) - (heights[3] ?? 0)) / 2;
      high.step(dt, mean);
      pitch.step(dt, -slope * 0.8);
      roll.step(dt, across * 1.1);

      const [p, r] = [clamp(pitch.x, -0.3, 0.3), clamp(roll.x, -0.3, 0.3)];
      const bob = still && !mine ? 0 : 0.005 * Math.sin(clock * 4 * Math.PI);
      const z = HEIGHT + clamp(high.x, -0.05, 0.06) + bob - Math.hypot(body.x, body.y) * 0.12;
      const q = [...rest];
      q[0] = body.x;
      q[1] = body.y;
      q[2] = z;
      // small turns: roll around the nose, pitch around the side
      const [cp, sp, cr, sr] = [Math.cos(p / 2), Math.sin(p / 2), Math.cos(r / 2), Math.sin(r / 2)];
      q[3] = cr * cp;
      q[4] = sr * cp;
      q[5] = cr * sp;
      q[6] = -sr * sp;
      feet.forEach((foot, i) => {
        const { front, side } = need(LEGS[i], 'leg');
        // the foot as the trunk sees it
        const [dx, dy, dz] = [foot.x - body.x, foot.y - body.y, foot.z + FOOT - z];
        const [x1, z1] = [dx * Math.cos(p) - dz * Math.sin(p), dx * Math.sin(p) + dz * Math.cos(p)];
        const [y2, z2] = [dy * Math.cos(r) + z1 * Math.sin(r), -dy * Math.sin(r) + z1 * Math.cos(r)];
        const angles = reach(x1 - front * HIP.x, y2 - side * HIP.y, z2, side);
        angles.forEach((angle, n) => (q[7 + i * 3 + n] = angle));
      });
      robot.pose(q);
      chest.set(
        middle.x + (body.x * ahead.x + body.y * left.x) * scale,
        home.y + z * scale,
        home.z - (body.x * ahead.y + body.y * left.y) * scale,
      );
      under.position.copy(chest).setY(0.3 * k);
      pass();
    },
  };
};
