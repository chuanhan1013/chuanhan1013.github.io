/**
 * A basketball that keeps bouncing. Hit it down at the right moment and it comes back higher; or take it
 * and throw it at the rack. Inside the room it is the owner's figure who dribbles; he watches a ball that
 * is taken from him, and goes on when it is back.
 */
import { Vector3 } from 'three';
import { between, blend, DRIBBLE, Player, SHOOT, type Pose } from '../player';
import { Ball } from './ball';
import { clamp, damp, Hold, need, smoothstep, Spring, type MakeAct } from './shared';

const GRAVITY = 7;
/** How high it bounces by itself: the top of the ball's way above the floor. */
const QUIET = 0.62;
const FASTEST = 5.2;
/** Half the thickness of the figure's hand. */
const PALM = 0.012;
/** The arm that dribbles, when there is no ball for it: to the side, out of the ball's way. */
const HAND = DRIBBLE.hand(0.76);
const OPEN: Pose = { ...HAND, right_shoulder_roll: (HAND['right_shoulder_roll'] ?? 0) - 0.32 };
/** The other one, for balance. */
const FREE: Pose = {
  left_shoulder_pitch: -0.25,
  left_shoulder_roll: 0.02,
  left_elbow: 0.95,
  left_forearm: 0.3,
  left_fingers: 0.45,
  left_tips: 0.5,
  left_thumb: 0.15,
};

export const court: MakeAct = ({ nodes, robots, spec, sound, still }, at) => {
  const k = spec.scale;
  const home = at(0.1, 1.0, 0.5);
  const ball = new Ball(need(nodes.get('ball'), 'ball'), {
    r: 0.15 * k,
    gravity: still ? 0 : GRAVITY,
    bounce: 0.78,
    drag: 0.03,
    room: spec,
    onHit: (speed, normal) => {
      if (normal.y > 0.7) floorHit(speed);
      // the quiet loop is hardly heard
      sound('bounce', hits > 0 || !dribble ? speed / 4.5 : 0.2);
    },
  });
  const hold = new Hold(ball.p);
  /** It dribbles on its own spot; false after a throw, until it has come back. */
  let dribble = true;
  let lost = 0;
  let hits = 0;
  /** Its speed when the finger met it. */
  let caught = 0;

  const banner = nodes.get('banner');
  const cloth = new Spring(0, 5.5, 0.1);
  /** The rack with the other balls: a box that a ball bounces off. */
  const rack = { from: at(0.98, 1.46, 0), to: at(1.84, 1.18, 0.9) };

  const player = new Player(need(robots[0], 'figure'), need(nodes.get('under'), 'under'), still);
  /** How much his hand is on the ball, and how much he is dribbling at all. */
  let touches = 1;
  let busy = 1;
  let palm = DRIBBLE.high;
  /** He gives a little in the knees when he pushes the ball down: 0 to 1. */
  let dip = 0;
  const eyes = new Vector3();
  const play = (dt: number, clock: number, visitor: Vector3 | null) => {
    const his = dribble && !hold.on;
    // the top of the ball's way: too high for him, he takes the hand away in time
    const top = ball.p.y + Math.max(0, ball.v.y) ** 2 / (2 * GRAVITY);
    const reach = DRIBBLE.high * player.scale - ball.r;
    const near = Math.hypot(ball.p.x - home.x, ball.p.z - home.z) < 0.09;
    touches = damp(touches, his && near && top < reach + 0.03 ? 1 : 0, still ? 99 : 13, dt);
    busy = damp(busy, his ? 1 : 0, 4, dt);
    const wish = clamp((ball.p.y + ball.r) / player.scale + PALM, DRIBBLE.low + 0.04, DRIBBLE.high);
    palm = damp(palm, wish, 45, dt);
    const curl = { right_fingers: 0.22, right_tips: 0.25, right_thumb: -0.1 };
    const low = 1 - (palm - DRIBBLE.low) / (DRIBBLE.high - DRIBBLE.low);
    dip = damp(dip, clamp(low * 1.3, 0, 1) * touches, 11, dt);
    // the hand's height is measured from the higher stance
    const sunk = dip * (DRIBBLE.stance.hips - DRIBBLE.deep.hips);
    const arm = blend(OPEN, DRIBBLE.hand(palm + sunk), touches);
    const free = { ...FREE, left_shoulder_pitch: -0.25 - 0.14 * dip, left_elbow: 0.95 + 0.2 * dip };
    // standing easy, while somebody else has the ball
    const stance = between(SHOOT.stance, between(DRIBBLE.stance, DRIBBLE.deep, dip), busy);
    // he looks at the visitor, and now and then down; a ball that flies he follows
    const down = !his || hits > 0 || clock % 5 > 3.9;
    if (down) eyes.copy(ball.p);
    else if (visitor) eyes.copy(visitor);
    else eyes.set(Math.sin(clock * 0.37) * 1.1, 1.25, 3);
    player.pose(stance, { ...free, ...curl, ...arm }, eyes, dt);
  };

  const up = (height: number) => Math.sqrt(2 * GRAVITY * height);
  // on its way up, like in the still picture
  if (!still) ball.v.y = up(Math.max(0, QUIET * k + ball.r - ball.p.y));

  /** An invisible hand keeps it going: every bounce brings it nearer to the quiet height. */
  function floorHit(speed: number) {
    if (!dribble) return;
    const now = (speed * speed) / (2 * GRAVITY) / k;
    const next = hits > 0 ? now * 0.86 : now + (QUIET - now) * 0.35;
    if (hits > 0 && next < QUIET * 1.05) hits = 0;
    ball.v.y = up(Math.max(next, 0.3) * k);
  }
  const solid = (b: Ball) => {
    if (!dribble) player.block(b);
    const { p, r } = b;
    const near = new Vector3(
      clamp(p.x, rack.from.x, rack.to.x),
      clamp(p.y, 0, rack.to.y),
      clamp(p.z, rack.from.z, rack.to.z),
    );
    const n = p.clone().sub(near);
    const far = n.length();
    if (far >= r || far === 0) return;
    n.divideScalar(far);
    const speed = -ball.v.dot(n);
    ball.hit(n, r - far, 0.55);
    if (speed > 0.4) sound('rim', speed / 4);
  };

  return {
    handles: [
      {
        name: 'Hit the ball down',
        at: ball.p,
        r: ball.r * 1.15,
        start: (touch) => {
          hold.start(touch);
          caught = ball.v.y;
        },
        move: hold.move,
        end: (touch) => {
          hold.end(touch);
          ball.gravity = GRAVITY;
          const thrown = touch.v.length() > 0.7;
          ball.v.copy(touch.v).clampLength(0, FASTEST);
          // a throw to the side goes back to the rack too, unless he stands in between
          if (thrown && !player.there) ball.v.z = -Math.abs(touch.v.x) * 0.16;
          dribble = !thrown;
          lost = 0;
        },
        tap: () => {
          // the best moment is at the top, when the ball does not move any more
          const moment = 1 - clamp(Math.abs(caught) / 3, 0, 0.75);
          caught = 0;
          ball.gravity = GRAVITY;
          ball.v.x = ball.v.z = 0;
          ball.v.y = -(1.4 + 3.6 * moment);
          ball.press(0.16, new Vector3(0, 1, 0));
          dribble = true;
          hits++;
          sound('press', 0.35 + 0.4 * moment);
        },
      },
    ],
    update({ dt, t, indoors, pointer }) {
      player.step(dt, !!indoors);
      hold.tick(dt);
      if (hold.on) {
        ball.gravity = 0;
        const to = hold.to.clone();
        to.z = home.z;
        ball.v.addScaledVector(to.sub(ball.p), 460 * dt).multiplyScalar(Math.exp(-38 * dt));
      } else if (dribble) {
        // over its spot
        ball.v.x = damp(ball.v.x, (home.x - ball.p.x) * 2.2, 5, dt);
        ball.v.z = damp(ball.v.z, (home.z - ball.p.z) * 2.2, 5, dt);
      } else {
        lost += dt;
        // when it has nearly come to rest it rolls back, and somebody picks it up
        if (lost > 2.2) {
          const pull = smoothstep(lost, 2.2, 3.4);
          ball.v.x = damp(ball.v.x, (home.x - ball.p.x) * 1.8, 4 * pull, dt);
          ball.v.z = damp(ball.v.z, (home.z - ball.p.z) * 1.8, 4 * pull, dt);
          if (Math.hypot(home.x - ball.p.x, home.z - ball.p.z) < 0.12 && ball.p.y < ball.r * 1.3) {
            dribble = true;
            ball.v.y = up(QUIET * 0.6 * k);
          }
        }
      }
      if (still && !hold.on && dribble && hits === 0) ball.gravity = 0;
      const before = ball.v.clone();
      ball.step(dt, solid);
      // the banner feels a ball that flies against the wall behind it
      if (ball.p.z < -2.35 && before.z < -0.3 && ball.v.z > 0) cloth.v += 0.9;
      if (banner) banner.rotation.x = clamp(cloth.step(dt, 0), -0.02, 0.3) + (still ? 0 : 0.004);
      if (!hold.on) ball.spin.y = damp(ball.spin.y, 1.2, 1, still ? 0 : dt);
      if (player.figure.visible) play(dt, t, pointer(-1.2));
      ball.show(still && dribble && !hold.on && hits === 0 ? 0 : dt);
    },
  };
};
