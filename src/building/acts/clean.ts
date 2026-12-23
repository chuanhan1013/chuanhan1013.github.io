/**
 * The cleaning robot. It drives as the real one did: two wheels close behind the funnel, a caster at
 * the tail. It steers the funnel onto the next piece on the floor and takes it in when it gets there.
 * A tap on the floor drops pieces at that spot. Who takes the robot leads it: the funnel follows the
 * finger; a tap makes it look round.
 */
import { Quaternion, Vector3, type Object3D } from 'three';
import type { MakeAct } from './shared';

/** Metres in the room: x to the right, y away from the visitor. */
interface Spot {
  x: number;
  y: number;
}
interface Piece extends Spot {
  node: Object3D;
  size: number;
  /** Height above the floor, and speed. */
  z: number;
  vx: number;
  vy: number;
  vz: number;
  turn: number;
  /** Seconds until it falls into the room. */
  wait: number;
  state: 'waiting' | 'loose' | 'taken' | 'gone';
}

/** From the robot's own origin: axle, middle of the funnel; half the track, wheel radius. */
const AXLE = 0.118;
const FUNNEL = 0.43;
const TRACK = 0.3225;
const WHEEL = 0.189;
const REACH = FUNNEL - AXLE;
/** Where the axle may go, so that the tail clears the walls when it turns on the spot. */
const AREA = { x0: -0.6, x1: 0.62, y0: 0.66, y1: 1.56 };
const SPEED = 0.34;
/** When somebody leads it. */
const LED = 0.62;
const TURNING = 2.1;

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
const damp = (v: number, to: number, rate: number, dt: number) => to + (v - to) * Math.exp(-rate * dt);
/** The nearest place the funnel can get to. */
function reachable({ x, y }: Spot): Spot {
  const near = { x: clamp(x, AREA.x0, AREA.x1), y: clamp(y, AREA.y0, AREA.y1) };
  const far = Math.hypot(x - near.x, y - near.y);
  const k = far > REACH ? REACH / far : 1;
  return { x: near.x + (x - near.x) * k, y: near.y + (y - near.y) * k };
}
/** Evenly spread, always the same: the still picture shows the same floor. The other pieces are for taps. */
const START: Spot[] = Array.from({ length: 14 }, (_, i) => {
  const a = i * 2.4;
  const r = 0.09 + 0.36 * Math.sqrt(i / 14);
  return reachable({ x: 0.46 + Math.cos(a) * r * 1.15, y: 1.0 + Math.sin(a) * r });
});

export const clean: MakeAct = ({ nodes, spec, sound, still }, at) => {
  const part = (name: string): Object3D => {
    const node = nodes.get(name);
    if (!node) throw new Error(`Missing ${name}`);
    return node;
  };
  const robot = part('bot');
  // the left wheel is the one further from the visitor when it drives to the right
  const wheels = [
    { node: part('wl'), side: 1, angle: 0 },
    { node: part('wr'), side: -1, angle: 0 },
  ];
  const pieces: Piece[] = Array.from({ length: 20 }, (_, i) => {
    const node = part(`d${i}`);
    return {
      ...(START[i] ?? { x: 0, y: 1 }),
      node,
      size: node.scale.x,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      turn: i * 1.3,
      wait: 0,
      state: START[i] ? 'loose' : 'gone',
    };
  });

  /** Axle, heading (0 = to the right, positive = away from the visitor), speed and rate of turn. */
  const car = { x: -0.5, y: 1.12, heading: -0.3, v: 0, w: 0 };
  let nod = 0;
  let nodding = 0;
  let gulp = 0;
  let look = 0;
  let empty = 0;
  let next = 0;
  let wish: Spot | null = null;
  let led = false;
  /** Pieces that the visitor has dropped sound louder than those of the loop. */
  let asked = 0;
  const middle = new Vector3();
  /** From the engine's metres to the room's. */
  const spotOf = ({ x, z }: Vector3): Spot => ({
    x: x / spec.scale,
    y: (-z - 2.6 * (1 - spec.scale)) / spec.scale,
  });

  const funnel = (): Spot => ({
    x: car.x + Math.cos(car.heading) * REACH,
    y: car.y + Math.sin(car.heading) * REACH,
  });
  const drop = (piece: Piece, x: number, y: number, wait: number) => {
    const spot = reachable({ x, y });
    Object.assign(piece, spot, { wait, z: 0.9, vx: 0, vy: 0, vz: 0, state: 'waiting' });
  };
  /** What to fetch next: near, and not behind. */
  const choose = (): Spot | null => {
    if (wish) return wish;
    // the visitor asked for less motion: it only drives when it has something to do for them
    if (still && asked === 0) return null;
    let best: Piece | null = null;
    let least = Infinity;
    for (const piece of pieces) {
      if (piece.state !== 'loose') continue;
      const [dx, dy] = [piece.x - car.x, piece.y - car.y];
      const far = Math.hypot(dx, dy);
      const off = Math.abs(wrap(Math.atan2(dy, dx) - car.heading));
      const cost = far + off * 0.32 + (far < REACH * 0.8 ? 0.8 : 0);
      if (cost < least) [least, best] = [cost, piece];
    }
    return best;
  };
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

  const drive = (dt: number) => {
    const target = choose();
    let v = 0;
    let w = 0;
    if (target) {
      const [dx, dy] = [target.x - car.x, target.y - car.y];
      const far = Math.hypot(dx, dy);
      const off = wrap(Math.atan2(dy, dx) - car.heading);
      w = clamp(off * 4.2, -TURNING, TURNING);
      // fast when it points at the target, slower at the end; back a little when it is too close
      const ahead = Math.max(0, Math.cos(off)) ** 3;
      v = far < REACH * 0.8 ? -0.16 : (led ? LED : SPEED) * ahead * clamp((far - REACH) * 6 + 0.35, 0.35, 1);
      if (wish && !led && Math.abs(far - REACH) < 0.06 && Math.abs(off) < 0.12) wish = null;
    }
    w += look;
    look = damp(look, 0, 3.2, dt);
    const before = car.v;
    // the motors need a moment
    car.v = damp(car.v, v, 6, dt);
    car.w = damp(car.w, w, 9, dt);
    car.heading = wrap(car.heading + car.w * dt);
    car.x = clamp(car.x + Math.cos(car.heading) * car.v * dt, AREA.x0, AREA.x1);
    car.y = clamp(car.y + Math.sin(car.heading) * car.v * dt, AREA.y0, AREA.y1);
    for (const wheel of wheels) wheel.angle += ((car.v - wheel.side * car.w * TRACK) / WHEEL) * dt;
    // the plates tip a little when it speeds up or brakes
    if (dt > 0) nodding += (-(car.v - before) / dt) * 0.35 * dt - (nod * 190 + nodding * 11) * dt;
    nod = clamp(nod + nodding * dt, -0.04, 0.04);
  };

  const fall = (piece: Piece, dt: number) => {
    piece.vz -= 9 * dt;
    piece.z += piece.vz * dt;
    piece.x += piece.vx * dt;
    piece.y += piece.vy * dt;
    if (piece.z > 0) piece.turn += dt * 7;
    else {
      piece.z = 0;
      if (piece.vz < -1.5) sound('tick', asked > 0 ? 0.7 : 0.25);
      piece.vz = piece.vz < -0.6 ? piece.vz * -0.38 : 0;
      piece.vx = damp(piece.vx, 0, 7, dt);
      piece.vy = damp(piece.vy, 0, 7, dt);
    }
  };
  const suck = (piece: Piece, mouth: Spot, dt: number) => {
    const [dx, dy] = [mouth.x - piece.x, mouth.y - piece.y];
    const far = Math.hypot(dx, dy);
    // the air at the rim pulls: nothing further away moves
    if (far < 0.27 && piece.z < 0.1) {
      const pull = 5.5 * (1 - far / 0.27) + 1.2;
      piece.vx += (dx / Math.max(far, 0.02)) * pull * dt;
      piece.vy += (dy / Math.max(far, 0.02)) * pull * dt;
      piece.turn += dt * 9 * (1 - far / 0.27);
      if (piece.z === 0 && far < 0.2) piece.vz = 0.32;
    }
    if (far < 0.12 && piece.z < 0.12) {
      piece.state = 'taken';
      piece.wait = 0.16;
      gulp = 1;
      sound('suck', asked > 0 || led ? 0.9 : 0.35);
    }
  };

  const [place, up, yaw, roll] = [new Vector3(), new Vector3(0, 1, 0), new Quaternion(), new Quaternion()];
  const axis = new Vector3(0, 0, -1);
  const side = new Vector3(0, 0, 1);
  const show = (t: number) => {
    const [c, s] = [Math.cos(car.heading), Math.sin(car.heading)];
    yaw.setFromAxisAngle(up, car.heading);
    const shake = gulp * Math.sin(t * 95) * 0.0035;
    robot.position.copy(at(car.x - c * AXLE, car.y - s * AXLE, shake));
    middle.copy(at(car.x + c * 0.08, car.y + s * 0.08, 0.2));
    robot.quaternion.copy(yaw).multiply(roll.setFromAxisAngle(side, nod));
    for (const wheel of wheels) {
      const off = wheel.side * TRACK;
      wheel.node.position.copy(at(car.x - s * off, car.y + c * off, WHEEL));
      wheel.node.quaternion.copy(yaw).multiply(roll.setFromAxisAngle(axis, wheel.angle));
    }
    for (const piece of pieces) {
      const { node, state } = piece;
      node.visible = state === 'loose' || state === 'taken';
      if (!node.visible) continue;
      node.position.copy(place.copy(at(piece.x, piece.y, 0.022 + piece.z)));
      node.rotation.y = piece.turn;
      node.scale.setScalar(piece.size * (state === 'taken' ? Math.max(0.01, piece.wait / 0.16) : 1));
    }
  };

  return {
    handles: [
      {
        name: 'Lead the cleaning robot',
        at: middle,
        r: 0.3 * spec.scale,
        start: () => (led = true),
        move: () => undefined,
        end: () => {
          led = false;
          wish = null;
        },
        tap: () => {
          look = look > 0 ? -7 : 7;
          sound('press', 0.6);
        },
      },
    ],
    update({ t, dt, floor }) {
      asked = Math.max(0, asked - dt);
      const finger = led ? floor() : null;
      if (finger) wish = reachable(spotOf(finger));
      // short steps: the browser may miss some frames
      const steps = Math.max(1, Math.ceil(dt / 0.02));
      for (let i = 0; i < steps; i++) {
        const h = dt / steps;
        drive(h);
        const mouth = funnel();
        gulp = damp(gulp, 0, 7, h);
        for (const piece of pieces) {
          if (piece.state === 'waiting') {
            piece.wait -= h;
            if (piece.wait <= 0) piece.state = 'loose';
          } else if (piece.state === 'loose') {
            if (piece.z > 0 || piece.vx || piece.vy || piece.vz) fall(piece, h);
            suck(piece, mouth, h);
          } else if (piece.state === 'taken') {
            // up into the funnel
            piece.wait -= h;
            piece.x = damp(piece.x, mouth.x, 22, h);
            piece.y = damp(piece.y, mouth.y, 22, h);
            piece.z += 0.9 * h;
            if (piece.wait <= 0) piece.state = 'gone';
          }
        }
      }
      // a clean floor lasts for a moment; then somebody empties a bin again
      const clear = pieces.every(({ state }) => state === 'gone');
      if (clear && empty === 0 && !still) look = car.heading > 0 ? -3 : 3; // nothing left? it looks round once
      empty = clear && !still ? empty + dt : 0;
      if (empty > 1.6) {
        empty = 0;
        // on the side where the robot is not
        const x = car.x > 0 ? -0.42 : 0.46;
        START.forEach((spot, i) => {
          const piece = pieces[i];
          if (piece) drop(piece, x + spot.x - 0.46, spot.y, i * 0.045);
        });
      }
      show(t);
    },
    poke({ floor }) {
      const p = floor();
      if (!p) return;
      const spot = spotOf(p);
      asked = 6;
      // up to six pieces fall where the visitor points
      pieces
        .filter(({ state }) => state === 'gone')
        .slice(0, 6)
        .forEach((piece, i) => {
          const a = i * 2.4 + next;
          const r = 0.1 * Math.sqrt(i);
          drop(piece, spot.x + Math.cos(a) * r, spot.y + Math.sin(a) * r, i * 0.05);
        });
      next++;
      // and it goes there first
      wish = reachable(spot);
    },
  };
};
