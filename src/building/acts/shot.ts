/**
 * A shot at the hoop. Pull the ball back and flick it, or tap it. Two motion sensors sit on the arm:
 * what they feel runs over the screen, and every shot is cut out of it.
 *
 * From outside, a wooden arm on a stand throws. Inside the room the owner's figure takes its place and
 * wears the two sensors: his hands follow a ball that the visitor pulls. A tap is a jump shot, and left
 * alone he keeps shooting; the ball bounces back to him from the floor under the hoop.
 */
import { Matrix4, Quaternion, Vector2, Vector3 } from 'three';
import { SHOT } from '../moves';
import { Player, SHOOT, wear } from '../player';
import { Ball } from './ball';
import { Dashboard, fromSide } from './dashboard';
import { clamp, Clay, damp, Hold, lerp, need, smoothstep, Spring, type MakeAct } from './shared';

/** Slower than on Earth, and the ceiling is low: it must not be touched. */
const GRAVITY = 6.2;
const HOOP = { x: 0.8, y: 2.17, z: 1.4, r: 0.23 };
const BALL = 0.13;
const NET = 0.35;
const FLIGHT = 0.76;
const FASTEST = 4.4;
/** Rest between two shots when nobody plays: the wooden arm, the figure, and after the visitor's own shot. */
const PAUSE = { arm: 4, figure: 0.3, visitor: 2.4 };
/** The figure's ball before his chest, in metres of his own. */
const CHEST = { forward: 0.3, up: 0.86 };
/** So long he keeps his hands open for a ball that does not come. */
const PATIENCE = 2.6;
/** The wooden arm is longer than his. */
const WOODEN = 0.47;
/** Ends of the cable between his sensors, in the frames of the upper arm and the forearm. */
const CABLE = [new Vector3(-0.1317, -0.1426, 0.005), new Vector3(-0.059, -0.0114, 0.006)] as const;
const CABLE_LENGTH = 0.2;

/** His fingers with and without a ball. */
const FIRM = { right_fingers: 0.12, left_fingers: 0.1 };
const LOOSE = { right_fingers: 0.37, left_fingers: 0.37 };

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
    onHit: (speed, normal) => {
      landed ||= normal.y > 0.7 && ball.p.y < ball.r * 1.2;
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
  /** Seconds since he began to shoot; null: he does not. */
  let shoots: number | null = null;
  /** The visitor wants a shot as soon as he has the ball. */
  let asked = false;
  /** What his arms do: at the ball, in a shot, open for the ball, or hanging. */
  let arms: 'ball' | 'shot' | 'open' | 'rest' = 'ball';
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

  // ---------------------------------------------------------------- the screen
  const screen = new Dashboard(nodes);
  const turns = [new Quaternion(), new Quaternion()] as const;
  const joints = [new Vector2(), new Vector2(), new Vector2(), new Vector2()] as const;
  const palms = player.figure.body('right_fingers');
  const wristBone = player.figure.body('right_wrist');
  const look = (dt: number) => {
    if (player.figure.visible) {
      bones[0].getWorldQuaternion(turns[0]);
      bones[1].getWorldQuaternion(turns[1]);
      [bones[0], bones[1], wristBone, palms].forEach((bone, i) => {
        const p = joints[i];
        if (p) fromSide(player.toOwn(bone.getWorldPosition(own), own), p);
      });
    } else {
      turns[0].identity();
      turns[1].setFromAxisAngle(Z, fore.rotation.z);
      joints[1].set(0.38 * WOODEN, 0.14 * WOODEN);
      joints[2]
        .set(hand.position.x - elbow.x, hand.position.y - elbow.y)
        .multiplyScalar(WOODEN / k)
        .add(joints[1]);
      const tip = hand.rotation.z + 1.1;
      joints[3].set(Math.cos(tip), Math.sin(tip)).multiplyScalar(0.07).add(joints[2]);
    }
    const [shoulder] = joints;
    if (player.figure.visible) for (const p of [joints[1], joints[2], joints[3]]) p.sub(shoulder);
    shoulder.set(0, 0);
    screen.step(dt, turns, joints);
  };

  // ---------------------------------------------------------------- the ball
  /**
   * 'hand': waits on the hand; 'air': flies, bounces, lies about; 'away': between floor and hand;
   * 'back': on its way from the floor to the figure.
   */
  let state: 'hand' | 'air' | 'away' | 'back' = 'air';
  /** Seconds that the way back takes. */
  let trip = 1;
  /** His own shots go in without touching the ring. */
  let sure = false;
  /** It has just touched the floor. */
  let landed = false;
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
  /** From a bounce on the floor into his hands. */
  const back = () => {
    state = 'back';
    time = 0;
    ball.gravity = g;
    const hands = player.toRoom(SHOOT.side, CHEST.up, CHEST.forward, own);
    trip = clamp(0.48 + 0.17 * hands.distanceTo(ball.p), 0.5, 0.85);
    ball.v.copy(speedTo(ball.p, hands, trip));
    ball.spin.set(0, 0, 8);
    if (shoots !== null) return;
    player.ease(0.3);
    arms = 'open';
  };
  const shoot = () => {
    shoots = 0;
    asked = false;
    arms = 'shot';
    player.ease(0.16);
  };
  const leave = (v: Vector3, clean = false) => {
    sure = clean;
    state = 'air';
    time = 0;
    wasAbove = ball.p.y > hoop.y;
    ball.gravity = g;
    ball.size = 1;
    ball.v.copy(v);
    // backspin
    ball.spin.set(0, 0, 9);
    ball.press(0.1, v);
    // the visitor has thrown a ball that was in his hands: his arms finish the movement
    if (shoots === null && player.there && reaches()) {
      shoot();
      shoots = SHOT.leave;
    }
    ready = 0;
    cock.rate = 15;
    cock.ratio = 0.3;
    cock.v = Math.min(cock.v, -4);
    screen.shot();
    if (mine) sound('whoosh', v.length() / 4);
  };
  /** The still picture: a shot is at its highest point. */
  if (!still) {
    ball.v.copy(speedTo(ball.p, hoop, 0.41));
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
    if (far > 1e-4 && !sure) {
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
    if (shoots !== null) {
      shoots += dt;
      if (shoots >= SHOT.seconds) {
        shoots = null;
        if (arms === 'shot') arms = 'open';
      }
    }
    // the visitor pulls the ball out of his hands, or brings it back
    const has = hold.on ? reaches() : state === 'hand';
    const to = shoots !== null ? 'shot' : has ? 'ball' : arms === 'ball' || time > PATIENCE ? 'rest' : arms;
    if (to !== arms) {
      arms = to;
      player.ease(to === 'ball' ? 0.14 : 0.35);
    }
    let goal = CHEST;
    if (hold.on) {
      player.toOwn(ball.p, own);
      goal = { forward: clamp(own.z, 0.25, 0.4), up: clamp(own.y, 0.8, 1.33) };
    }
    const quick = still ? 99 : hold.on ? 22 : 8;
    grasp.up = damp(grasp.up, goal.up, quick, dt);
    grasp.forward = damp(grasp.forward, goal.forward, quick, dt);
    // his head stays a little towards the visitor, so that his face is seen
    if (shoots !== null) eyes.copy(hoop).setZ(hoop.z + 0.7);
    else if (state !== 'hand') eyes.copy(ball.p).setZ(ball.p.z + 0.8);
    else if (visitor) eyes.copy(visitor);
    else if (mine) eyes.set(0.4, 1.2, 2.5);
    else eyes.copy(hoop).setZ(hoop.z + 1.1);
    if (arms === 'shot') player.play(SHOT, shoots ?? SHOT.seconds, eyes, dt);
    else if (arms === 'open') player.play(SHOT, SHOT.seconds, eyes, dt);
    else if (arms === 'rest') player.pose(SHOOT.stance, { ...SHOOT.rest, ...LOOSE }, eyes, dt);
    else player.pose(SHOOT.stance, { ...SHOOT.hands(grasp.forward, grasp.up), ...FIRM }, eyes, dt);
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
          shoots = null;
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
            asked = true;
            if (reaches()) state = 'hand';
            else if (state !== 'back') back();
            return;
          }
          leave(speedTo(ball.p, hoop, ball.p.y > 1.2 * k ? 0.7 : FLIGHT), true);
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
      hold.tick(dt);
      time += dt;
      const was = player.there;
      const comes = player.step(dt, !!indoors);
      for (const thing of wooden) thing.visible = !player.figure.visible;
      lead.visible = player.figure.visible;
      if (comes || was !== player.there) {
        // the ball changes hands
        state = 'hand';
        shoots = null;
        asked = false;
        arms = 'ball';
        Object.assign(grasp, CHEST);
        screen.swap();
        ball.size = still ? 1 : 0;
        ball.spin.set(0, 0, 0);
        ready = 1;
        wait = comes ? 0.9 : PAUSE.arm;
      }
      if (hold.on) {
        const goal = spot.copy(hold.to).sub(ball.p);
        // over the spot where his hands are; or straight on
        goal.z = player.there ? (player.toRoom(SHOOT.side, 1, CHEST.forward, own).z - ball.p.z) * 0.5 : 0;
        ball.v.addScaledVector(goal, 460 * dt).multiplyScalar(Math.exp(-38 * dt));
        time = 0;
      }

      cock.step(dt, ready);
      bend();
      if (state === 'hand') {
        ball.v.set(0, 0, 0);
        if (player.there) {
          if (shoots === null) {
            player.toRoom(SHOOT.side, grasp.up, grasp.forward, ball.p);
            wait -= dt;
            if (!still && wait < 0) mine = false;
            if (asked || (!still && wait < 0)) shoot();
          } else {
            // from where he held it into the movement
            const f = smoothstep(shoots, 0, 0.16);
            SHOT.ball(shoots, own);
            own.y = lerp(grasp.up, own.y, f);
            own.z = lerp(grasp.forward, own.z, f);
            player.toRoom(own.x, own.y, own.z, ball.p);
            if (shoots >= SHOT.leave) leave(speedTo(ball.p, hoop, FLIGHT), true);
          }
        } else ball.p.copy(onHand(spot));
        if (!player.there && !still && (wait -= dt) < 0 && ready === 1 && cock.x > 0.95) {
          mine = false;
          // it leaves the hand as the arm comes forward
          leave(speedTo(ball.p, hoop, FLIGHT), true);
        }
        ball.size = Math.min(1, ball.size + dt * 4);
      } else if (state === 'air') {
        // with less motion the ball hangs in the air until somebody takes it
        if (!still || mine || hold.free !== Infinity) ball.step(dt, solid);
        const plays = !hold.on && (!still || mine);
        if (plays && player.there) {
          // from the floor under the hoop, or wherever it lands, it comes back to him
          if (landed && time > 0.3) back();
        } else if (plays && time > 2.4 && ball.v.length() < 1.6) state = 'away'; // back to the hand
      } else if (state === 'back') {
        ball.step(dt);
        if (time >= trip) {
          state = 'hand';
          player.toOwn(ball.p, own);
          grasp.up = own.y;
          grasp.forward = own.z;
          shoots = null;
          ball.press(0.08, ball.v);
          ball.spin.set(0, 0, 0);
          if (mine) sound('grab', 0.6);
          wait = mine ? PAUSE.visitor : PAUSE.figure;
        }
      }
      landed = false;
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
          wait = mine ? PAUSE.arm : 1.2;
          mine = false;
        }
      }
      if (player.figure.visible) play(dt, pointer(-1.2));
      ball.show(dt);
      hang(dt);

      look(still ? 0 : dt);
    },
    enter() {
      if (state === 'hand') wait = Math.min(wait, 0.9);
    },
  };
};
