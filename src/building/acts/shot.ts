/**
 * A shot at the hoop. Pull the ball back and flick it, or tap it. Two motion sensors sit on the sleeve of
 * the arm: every throw goes through the arm and appears in both signals on the screen.
 */
import { Vector3 } from 'three';
import { Ball } from './ball';
import { clamp, Clay, Hold, need, smoothstep, Spring, type MakeAct } from './shared';

/** Slower than on Earth: the eye has time for the arm, the ball and the screen. */
const GRAVITY = 4.4;
const HOOP = { x: 0.8, y: 2.17, z: 1.4, r: 0.23 };
const BALL = 0.13;
const NET = 0.35;
const FLIGHT = 1;
const FASTEST = 4.4;
/** Where a shot is drawn on the screen, as a share of its width, and how far they lie apart. */
const LAST = 0.84;
const APART = 0.29;
/** Rest between two shots when nobody plays. */
const PAUSE = 6;

export const shot: MakeAct = ({ nodes, spec, sound, still }, at) => {
  const k = spec.scale;
  const part = (name: string) => need(nodes.get(name), name);
  const g = GRAVITY * k;
  const hoop = at(HOOP.x, HOOP.y, HOOP.z);
  const [radius, tube] = [HOOP.r * k, 0.018 * k];
  let mine = false;

  const ball = new Ball(part('ball'), {
    r: BALL * k,
    gravity: g,
    bounce: 0.62,
    drag: 0.04,
    room: spec,
    onHit: (speed) => {
      sound('bounce', mine ? speed / 4 : 0.15);
    },
  });
  const hold = new Hold(ball.p);

  // ---------------------------------------------------------------- the arm with the sensors
  const [fore, hand] = [part('fore'), part('hand')];
  const elbow = fore.position.clone();
  const wrist = hand.position.clone().sub(elbow);
  /** 1 = bent back, ready to throw; 0 = the follow-through of the still picture. */
  const cock = new Spring(0, 9, 0.8);
  let ready = 0;
  const cable = new Clay(part('cable'));
  // from the sensor on the upper arm to the one on the forearm: only its far end moves along
  const [from, to] = [new Vector3(-0.144, -0.043, 0.071), new Vector3(0.04, 0.184, 0.102)];
  const along = to.clone().sub(from).divideScalar(to.distanceToSquared(from));
  const Z = new Vector3(0, 0, 1);
  const onHand = (out: Vector3) =>
    out
      .set(0.11 * k, 0.185 * k, 0)
      .applyAxisAngle(Z, hand.rotation.z)
      .add(hand.position);
  let bent = 9;
  const bend = () => {
    const angle = clamp(cock.x, -0.35, 1.2) * 0.62;
    fore.rotation.z = angle;
    hand.position.copy(wrist).applyAxisAngle(Z, angle).add(elbow);
    hand.rotation.z = angle + clamp(cock.x, -0.6, 1.2) * 0.75;
    if (Math.abs(angle - bent) < 1e-3) return;
    bent = angle;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    cable.form((x, y, z, _i, out) => {
      const w = smoothstep(
        (x - from.x) * along.x + (y - from.y) * along.y + (z - from.z) * along.z,
        0.1,
        0.9,
      );
      out.x = x + (x * c - y * s - x) * w;
      out.y = y + (x * s + y * c - y) * w;
    });
  };

  // ---------------------------------------------------------------- the net
  const net = new Clay(part('net'));
  const [swingX, swingZ] = [new Spring(0, 11, 0.13), new Spring(0, 12.5, 0.13)];
  const snap = new Spring(0, 17, 0.2);
  let bulge = 0;
  let depth = 0;
  let quiet = false;
  const hang = (dt: number) => {
    swingX.step(dt, 0);
    swingZ.step(dt, 0);
    snap.step(dt, 0);
    bulge *= Math.exp(-7 * dt);
    const moves = Math.abs(swingX.x) + Math.abs(swingZ.x) + Math.abs(snap.x) + bulge > 2e-3;
    if (!moves && quiet) return;
    quiet = !moves;
    net.form((x, y, z, _i, out) => {
      const t = clamp(-y / NET, 0, 1);
      const wide =
        1 + bulge * 0.34 * Math.exp(-(((y + depth) / 0.09) ** 2)) - clamp(snap.x, -0.2, 0.4) * t * 0.5;
      out.x = x * wide + clamp(swingX.x, -0.2, 0.2) * t * t;
      out.z = z * wide + clamp(swingZ.x, -0.2, 0.2) * t * t;
      out.y = y * (1 + clamp(snap.x, -0.25, 0.3) * 0.7 * t);
    });
  };

  // ---------------------------------------------------------------- the two signals
  const signal = new Clay(part('signal'));
  /** How hard the last shots were, the newest last. */
  let shots = [0.8, 1, 0.9];
  const move = new Spring(1, 7, 0.75);
  let coming = 1;
  let live = 0;
  let clock = 0;
  let drawn = false;
  const draw = () => {
    const pulses = [...shots.slice(0, 3), coming].map((size, i) => ({
      size,
      m: LAST - APART * (2 - i) - APART * move.x,
    }));
    signal.form((x, y, _z, _i, out) => {
      const t = (x + 0.44) / 0.88;
      const upper = y > 0;
      const [phase, gain] = upper ? [0, 0.13] : [1.3, 0.1];
      let sum = 0;
      for (const { size, m } of pulses) {
        const off = t - m;
        if (Math.abs(off) < 0.12) sum += size * Math.sin(60 * off + phase) * Math.exp(-((off / 0.035) ** 2));
      }
      // the arm is moving right now: seen at the right end
      sum += live * Math.sin(70 * t + clock * 34 + phase) * Math.exp(-(((1 - t) / 0.06) ** 2));
      out.y = y + gain * sum * Math.min(1, t * 12) + 0.006 * Math.sin(41 * t + phase + clock * 2);
    });
  };
  const record = (size: number) => {
    // the oldest leaves on the left
    shots = [...shots.slice(1), coming];
    coming = size;
    move.jump(0);
    live = 0.8 * size;
  };
  // drawn as in the still picture: three shots, one in each frame
  shots = [0, 0.8, 1];
  coming = 0.9;

  // ---------------------------------------------------------------- the ball
  /** 'hand': waits on the hand; 'air': flies, bounces, lies about; 'away': between floor and hand. */
  let state: 'hand' | 'air' | 'away' = 'air';
  let time = 0;
  let wait = 0;
  let wasAbove = true;
  const spot = new Vector3();

  const speedTo = (p: Vector3, goal: Vector3, seconds: number) =>
    goal
      .clone()
      .sub(p)
      .divideScalar(seconds)
      .add(new Vector3(0, (g * seconds) / 2, 0));
  const leave = (v: Vector3) => {
    state = 'air';
    time = 0;
    wasAbove = ball.p.y > hoop.y;
    ball.gravity = g;
    ball.size = 1;
    ball.v.copy(v);
    // backspin
    ball.spin.set(0, 0, 9);
    ball.press(0.1, v);
    ready = 0;
    cock.rate = 15;
    cock.ratio = 0.3;
    cock.v = Math.min(cock.v, -4);
    record(clamp(v.length() / 3.6, 0.45, 1.35));
    if (mine) sound('whoosh', v.length() / 4);
  };
  /** The still picture: a shot is at its highest point. */
  if (!still) {
    ball.v.copy(speedTo(ball.p, hoop, 0.56));
    ball.spin.set(0, 0, 9);
  }

  /** The visitor's own throw; one that is nearly right goes in. */
  const flick = (v: Vector3) => {
    mine = true;
    const { p } = ball;
    const seconds = (hoop.x - p.x) / Math.max(v.x, 0.01);
    if (v.x > 0.5 && seconds < 2.2) {
      v.z = (hoop.z - p.z) / seconds;
      const miss = p.y + v.y * seconds - (g * seconds * seconds) / 2 - hoop.y;
      const falling = v.y - g * seconds < -0.3;
      if (falling && Math.abs(miss) < 0.6 * k) v.y -= miss / seconds;
    }
    leave(v);
  };

  const n = new Vector3();
  const solid = (b: Ball) => {
    const { p, r } = b;
    // the board
    const front = hoop.z - (2.475 - HOOP.y) * k;
    const onBoard = Math.abs(p.x - hoop.x) < 0.49 * k && Math.abs(p.y - 1.62 * k) < 0.36 * k + r * 0.5;
    if (onBoard && p.z - r < front && p.z > front - r) {
      const speed = -b.v.z;
      b.hit(n.set(0, 0, 1), front - p.z + r, 0.55);
      if (mine) sound('thump', speed / 3);
    }
    const [dx, dz] = [p.x - hoop.x, p.z - hoop.z];
    const far = Math.hypot(dx, dz);
    const high = p.y - hoop.y;
    // the ring
    if (far > 1e-4) {
      n.set(p.x - hoop.x - (dx / far) * radius, high, p.z - hoop.z - (dz / far) * radius);
      const gap = n.length() - r - tube;
      if (gap < 0) {
        const speed = b.v.length();
        n.normalize();
        b.hit(n, -gap, 0.5);
        swingX.v += b.v.x * 0.12;
        if (mine) sound('rim', speed / 3);
      }
    }
    // through the net: it holds the ball back a little and is thrown about
    if (wasAbove && far < radius && high < 0 && high > -0.2 * k) {
      wasAbove = false;
      swingX.v += b.v.x * 0.55;
      swingZ.v += b.v.z * 0.55;
      bulge = 1;
      sound('net', mine ? clamp(-b.v.y / 3, 0.5, 1) : 0.2);
    }
    if (high > 0.05) wasAbove = true;
    if (!wasAbove && far < radius && high < 0 && high > -NET * k - r) {
      bulge = 1;
      depth = clamp(-high / k, 0, NET);
      const slow = Math.exp(-0.09);
      b.v.x *= slow;
      b.v.z *= slow;
      if (b.v.y < -1.7) b.v.y *= 0.985;
      if (high < -NET * k * 0.8) snap.v = -2.2;
    }
  };

  return {
    handles: [
      {
        name: 'Shoot at the hoop',
        at: ball.p,
        r: ball.r * 1.2,
        off: () => state === 'away',
        start: (touch) => {
          hold.start(touch);
          mine = true;
          state = 'air';
          ball.gravity = 0;
          ready = 1;
          cock.rate = 9;
          cock.ratio = 0.8;
        },
        move: hold.move,
        end: (touch) => {
          hold.end(touch);
          ball.gravity = g;
          const v = touch.v.clone().clampLength(0, FASTEST * k);
          if (v.length() > 0.8) flick(v);
          else {
            ready = 0;
            time = 0;
          }
        },
        tap: () => {
          mine = true;
          leave(speedTo(ball.p, hoop, ball.p.y > 1.2 * k ? 0.85 : FLIGHT));
        },
      },
      {
        name: 'Swing the net',
        at: hoop.clone().add(new Vector3(0, -0.2 * k, 0)),
        r: 0.17 * k,
        extra: true,
        tap: () => {
          swingX.v += 1.6;
          snap.v += 1;
          sound('net', 0.4);
        },
      },
    ],
    update({ dt }) {
      clock += still ? 0 : dt;
      hold.tick(dt);
      time += dt;
      if (hold.on) {
        const goal = spot.copy(hold.to).sub(ball.p);
        goal.z = 0;
        ball.v.addScaledVector(goal, 460 * dt).multiplyScalar(Math.exp(-38 * dt));
        // the sensors feel the hand that holds the ball
        live = Math.max(live, clamp(ball.v.length() / 4, 0, 1));
        time = 0;
      }
      live *= Math.exp(-3.2 * dt);

      cock.step(dt, ready);
      bend();
      if (state === 'hand') {
        ball.v.set(0, 0, 0);
        ball.p.copy(onHand(spot));
        if (!still && (wait -= dt) < 0 && ready === 1 && cock.x > 0.95) {
          mine = false;
          // it leaves the hand as the arm comes forward
          leave(speedTo(ball.p, hoop, FLIGHT));
        }
        ball.size = Math.min(1, ball.size + dt * 4);
      } else if (state === 'air') {
        // with less motion the ball hangs in the air until somebody takes it
        if (!still || mine || hold.free !== Infinity) ball.step(dt, solid);
        // back to the hand when the bouncing is over
        if (!hold.on && (!still || mine) && time > 3.4 && ball.v.length() < 1.1) state = 'away';
      }
      if (state === 'away') {
        ball.step(dt, solid);
        ball.size -= dt * 3.4;
        if (ball.size <= 0) {
          state = 'hand';
          ball.size = 0;
          ball.spin.set(0, 0, 0);
          ready = 1;
          cock.rate = 6;
          cock.ratio = 0.9;
          wait = mine ? PAUSE : 1.6;
          mine = false;
        }
      }
      ball.show(dt);
      hang(dt);

      move.step(dt, 1);
      const busy = Math.abs(move.x - 1) + Math.abs(move.v) + live > 0.004;
      if (busy || !drawn || !still) draw();
      drawn = true;
    },
    enter() {
      if (state === 'hand') wait = Math.min(wait, 0.9);
    },
  };
};
