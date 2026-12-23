/**
 * A shot at the hoop. Pull the ball back and flick it, or tap it. Two motion sensors sit on the arm:
 * every throw goes through the arm and appears in both signals on the screen.
 *
 * From outside, a wooden arm on a stand throws. Inside the room the owner's figure takes its place and
 * wears the two sensors: his hands follow a ball that the visitor pulls, and it is thrown back to him.
 */
import { Matrix4, Vector3 } from 'three';
import { between, blend, Player, SHOOT, wear } from '../player';
import { Ball } from './ball';
import { clamp, Clay, damp, Hold, need, smoothstep, Spring, type MakeAct } from './shared';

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
/** The figure's ball, in metres of his own: before the chest, and above the forehead. */
const CHEST = { forward: 0.3, up: 0.86 };
const READY = { forward: 0.29, up: 1.3 };
/** Seconds of a pass back to him: to the floor, and from there into his hands. */
const PASS = [0.42, 0.5] as const;
/** Out of the picture on the right, where the visitor stands: a ball rolls there and is passed back. */
const VISITOR = { x: 1.42, y: 1.05, z: 0.3 };
/** Ends of the cable between his sensors, in the frames of the upper arm and the forearm. */
const CABLE = [new Vector3(-0.1317, -0.1426, 0.005), new Vector3(-0.059, -0.0114, 0.006)] as const;
const CABLE_LENGTH = 0.2;

export const shot: MakeAct = ({ nodes, robots, spec, sound, still }, at) => {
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

  // ---------------------------------------------------------------- the figure with the same sensors
  const player = new Player(need(robots[0], 'figure'), part('under'), still);
  const bones = [player.figure.body('right_shoulder_yaw'), player.figure.body('right_forearm')] as const;
  wear(part('upper'), bones[0]);
  wear(part('lower'), bones[1]);
  const lead = part('lead');
  const wooden = [part('stand'), fore, hand, part('cable')];
  /** Where he holds the ball, or reaches for it. */
  const grasp = { ...CHEST };
  /** He raises the ball and throws. */
  let winds = false;
  /** 1 = his hands are at the ball; else they hang. */
  let grips = 1;
  /** 1 = the arms after a throw; and for how much longer. */
  const thrown = new Spring(0, 17, 0.8);
  let follows = 0;
  const [end, down, basis] = [new Vector3(), new Vector3(), new Matrix4()];
  const eyes = new Vector3();
  const stretch = () => {
    player.figure.updateMatrixWorld(true);
    const start = bones[0].localToWorld(lead.position.copy(CABLE[0]));
    const x = bones[1].localToWorld(end.copy(CABLE[1])).sub(start);
    const length = x.length();
    x.divideScalar(length);
    // it hangs outwards and down
    const y = down.set(0.1, 1, -0.7);
    y.addScaledVector(x, -y.dot(x)).normalize();
    basis.makeBasis(x, y, new Vector3().crossVectors(x, y));
    lead.quaternion.setFromRotationMatrix(basis);
    lead.scale.setScalar(length / CABLE_LENGTH);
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
  /**
   * 'hand': waits on the hand; 'air': flies, bounces, lies about; 'away': between floor and hand;
   * 'pass': on its way back to the figure, over the floor.
   */
  let state: 'hand' | 'air' | 'away' | 'pass' = 'air';
  /** The first or the second half of a pass. */
  let leg = 0;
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
  const own = new Vector3();
  /** The ball is where his hands can be. */
  const reaches = () => {
    const { x, y, z } = player.toOwn(ball.p, own);
    const inRange = (v: number, [from, to]: readonly number[]) =>
      v > (from ?? 0) - 0.08 && v < (to ?? 0) + 0.08;
    return Math.abs(x - SHOOT.side) < 0.16 && inRange(z, SHOOT.forward) && inRange(y, SHOOT.up);
  };
  const exit = at(VISITOR.x, VISITOR.y, VISITOR.z);
  /** A bounce pass to him. */
  const pass = (then: boolean) => {
    state = 'pass';
    time = leg = 0;
    winds = then;
    ball.gravity = g;
    const hands = player.toRoom(SHOOT.side, CHEST.up, CHEST.forward, own);
    const floor = spot.lerpVectors(ball.p, hands, 0.55).setY(ball.r);
    ball.v.copy(speedTo(ball.p, floor, PASS[0]));
    ball.spin.set(0, 0, 7);
    if (mine) sound('whoosh', 0.35);
  };
  const fly = (dt: number) => {
    ball.step(dt);
    if (leg === 0 && time >= PASS[0]) {
      leg = 1;
      time = 0;
      ball.p.y = ball.r;
      ball.v.copy(speedTo(ball.p, player.toRoom(SHOOT.side, CHEST.up, CHEST.forward, own), PASS[1]));
    }
  };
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
    winds = false;
    // his arms follow only a ball that was in his hands
    if (reaches()) follows = 1;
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
    if (time > 0.45 && !hold.on) player.block(b);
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

  const play = (dt: number, visitor: Vector3 | null) => {
    let goal = CHEST;
    if (state === 'hand' && winds) goal = READY;
    else if (hold.on) {
      player.toOwn(ball.p, own);
      goal = { forward: clamp(own.z, 0.25, 0.4), up: clamp(own.y, 0.8, 1.33) };
    }
    const quick = still ? 99 : hold.on ? 22 : winds ? 11 : 6;
    // his hands go up for a ball that comes, and hang when it is away
    const has = hold.on ? reaches() : state === 'hand' || (state === 'pass' && leg === 1);
    grips = damp(grips, has ? 1 : 0, still ? 99 : 10, dt);
    grasp.up = damp(grasp.up, goal.up, quick, dt);
    grasp.forward = damp(grasp.forward, goal.forward, quick, dt);
    follows -= dt;
    const e = still ? 0 : thrown.step(dt, follows > 0 ? 1 : 0);
    // his head stays a little towards the visitor, so that his face is seen
    if (state === 'hand' && winds) eyes.copy(hoop).setZ(hoop.z + 1.1);
    else if (state !== 'hand') eyes.copy(ball.p).setZ(ball.p.z + 0.9);
    else if (visitor) eyes.copy(visitor);
    else if (wait > 1.2 || clock % 6 < 3) eyes.set(0.4, 1.3, 2.5);
    else eyes.copy(hoop).setZ(hoop.z + 1.1);
    const loose = (1 - grips) * (1 - clamp(e, 0, 1));
    const fingers = {
      right_fingers: 0.12 + 0.4 * Math.max(0, e) + 0.25 * loose,
      right_tips: 0.15 + 0.2 * Math.max(0, e) + 0.25 * loose,
      left_fingers: 0.1 + 0.27 * loose,
      left_tips: 0.15 + 0.25 * loose,
      right_thumb: -0.1,
      left_thumb: -0.1,
    };
    player.pose(
      between(SHOOT.stance, SHOOT.endStance, e),
      { ...blend(blend(SHOOT.rest, SHOOT.hands(grasp.forward, grasp.up), grips), SHOOT.end, e), ...fingers },
      eyes,
      dt,
    );
    stretch();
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
          if (player.there) {
            // he throws it, once he has it
            if (state === 'hand') winds = true;
            else pass(true);
            return;
          }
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
    update({ dt, indoors, pointer }) {
      clock += still ? 0 : dt;
      hold.tick(dt);
      time += dt;
      const was = player.there;
      const comes = player.step(dt, !!indoors);
      for (const thing of wooden) thing.visible = !player.figure.visible;
      lead.visible = player.figure.visible;
      if (comes || was !== player.there) {
        // the ball changes hands
        state = 'hand';
        winds = false;
        follows = 0;
        thrown.jump(0);
        grips = 1;
        Object.assign(grasp, CHEST);
        ball.size = still ? 1 : 0;
        ball.spin.set(0, 0, 0);
        ready = 1;
        wait = comes ? 1.1 : PAUSE;
      }
      if (hold.on) {
        const goal = spot.copy(hold.to).sub(ball.p);
        // over the spot where his hands are; or straight on
        goal.z = player.there ? (player.toRoom(SHOOT.side, 1, CHEST.forward, own).z - ball.p.z) * 0.5 : 0;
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
        if (player.there) {
          player.toRoom(SHOOT.side, grasp.up, grasp.forward, ball.p);
          wait -= dt;
          if (!still && wait < 0 && !winds) {
            mine = false;
            winds = true;
          }
          if (winds && grasp.up > READY.up - 0.025) leave(speedTo(ball.p, hoop, FLIGHT));
        } else ball.p.copy(onHand(spot));
        if (!player.there && !still && (wait -= dt) < 0 && ready === 1 && cock.x > 0.95) {
          mine = false;
          // it leaves the hand as the arm comes forward
          leave(speedTo(ball.p, hoop, FLIGHT));
        }
        ball.size = Math.min(1, ball.size + dt * 4);
      } else if (state === 'air') {
        // with less motion the ball hangs in the air until somebody takes it
        if (!still || mine || hold.free !== Infinity) ball.step(dt, solid);
        const plays = !hold.on && (!still || mine);
        if (plays && player.there) {
          // it rolls to the visitor, who passes it back
          const pull = 2.4 * smoothstep(time, 1.7, 2.4);
          const way = spot.copy(exit).sub(ball.p).setY(0);
          const far = way.length();
          way.multiplyScalar(1.5 / Math.max(far, 1e-3));
          ball.v.x = damp(ball.v.x, way.x, pull, dt);
          ball.v.z = damp(ball.v.z, way.z, pull, dt);
          if (time > 1.7 && far < 0.16) {
            ball.p.copy(exit);
            pass(false);
          }
        } else if (plays && time > 3.4 && ball.v.length() < 1.1) state = 'away'; // back to the hand
      } else if (state === 'pass') {
        fly(dt);
        if (leg === 1 && time >= PASS[1]) {
          state = 'hand';
          player.toOwn(ball.p, own);
          grasp.up = own.y;
          grasp.forward = own.z;
          ball.press(0.08, ball.v);
          ball.spin.set(0, 0, 0);
          if (mine) sound('grab', 0.6);
          wait = mine ? PAUSE : 1.6;
        }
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
      if (player.figure.visible) play(dt, pointer(-1.2));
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
