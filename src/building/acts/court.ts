/**
 * A basketball that keeps bouncing. Hit it down at the right moment and it comes back higher; or take it
 * and throw it at the rack. Inside the room it is the owner's figure who handles it: a plain dribble, and
 * in between crossovers, between the legs, behind the back. A tap asks for the next trick. He watches a
 * ball that is taken from him, and goes on when it is back.
 */
import { Vector3 } from 'three';
import { POUND, TRICKS, type Trick } from '../moves';
import { Player, READY } from '../player';
import { Ball } from './ball';
import { clamp, damp, Hold, need, smoothstep, Spring, type Handle, type MakeAct, type Touch } from './shared';

const GRAVITY = 7;
/** How high it bounces by itself: the top of the ball's way above the floor. */
const QUIET = 0.62;
const FASTEST = 5.2;
/** Plain bounces between two tricks. */
const PLAIN = 2;
/** While he plays, he can be touched as a whole: the ball is too quick for a finger. In his own metres. */
const TOUCH = { up: 0.46, forward: 0.24, r: 0.36 };
/** The moment of the plain dribble that serves as a still picture, seconds. */
const RESTS = 0.14;
/** A finger that moves this far, in metres, takes the ball away. */
const TAKES = 0.07;

export const court: MakeAct = ({ nodes, robots, spec, sound, still }, at) => {
  const k = spec.scale;
  const home = at(0.106, 1.084, 0.5);
  const ball = new Ball(need(nodes.get('ball'), 'ball'), {
    r: 0.125 * k,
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

  // ---------------------------------------------------------------- the figure with the ball
  const player = new Player(need(robots[0], 'figure'), need(nodes.get('under'), 'under'), still);
  /** What he does now, and for how long he has been doing it. */
  let trick: Trick | null = null;
  let time = 0;
  let plain = 0;
  let turn = 0;
  /** The visitor wants to see something. */
  let asked = false;
  /** The ball has just touched the floor on its spot: he can take it up. */
  let begins = false;
  /** How far the ball was from where he expected it; he brings it there. */
  const off = new Vector3();
  let brings = 0;
  const was = new Vector3();
  const eyes = new Vector3();

  const follow = (): Trick => {
    if (asked || (trick === POUND && ++plain >= PLAIN)) {
      asked = false;
      plain = 0;
      return TRICKS[turn++ % TRICKS.length] ?? POUND;
    }
    if (trick !== POUND) plain = 0;
    return POUND;
  };
  const start = () => {
    trick = POUND;
    time = plain = hits = 0;
    brings = 1;
    off.copy(ball.p).sub(own(POUND, 0, was));
    player.ease(0.24);
  };
  const stop = () => {
    trick = null;
    player.ease(0.35);
  };
  const spot = new Vector3();
  /** Where the ball is in the room at one moment of a trick. */
  const own = (what: Trick, t: number, out: Vector3) => {
    what.ball(t, out);
    return player.toRoom(out.x, out.y, out.z, out);
  };
  const handle = (dt: number) => {
    if (!trick) return;
    let from = time;
    time += dt;
    for (;;) {
      for (const hit of trick.hits)
        if (hit > from && hit <= time) {
          ball.press(0.13, UP);
          sound('bounce', 0.24);
        }
      if (time < trick.seconds) break;
      time -= trick.seconds;
      from = 0;
      trick = follow();
    }
    was.copy(ball.p);
    own(trick, time, ball.p);
    brings = Math.max(0, brings - dt / 0.35);
    ball.p.addScaledVector(off, brings * brings);
    if (dt > 0) ball.v.subVectors(ball.p, was).divideScalar(dt).clampLength(0, FASTEST);
    // it rolls in the direction in which it travels
    ball.spin.x = damp(ball.spin.x, ball.v.z / ball.r + 5, 9, dt);
    ball.spin.z = damp(ball.spin.z, -ball.v.x / ball.r, 9, dt);
    ball.spin.y = damp(ball.spin.y, 0, 9, dt);
  };
  const play = (dt: number, clock: number, visitor: Vector3 | null) => {
    // he looks at the visitor, not at the ball; only now and then down, and after a ball that flies
    if ((!trick && !still) || hits > 0 || (trick === POUND && clock % 7 > 5.6)) eyes.copy(ball.p);
    else if (visitor) eyes.copy(visitor);
    else eyes.set(player.figure.position.x + Math.sin(clock * 0.5) * 0.7, 1.05, 3);
    if (trick) player.play(trick, time, eyes, dt);
    // with less motion he stands still, the hand on the ball
    else if (still && dribble && !hold.on && hits === 0) player.play(POUND, RESTS, eyes, dt);
    else player.pose(READY, {}, eyes, dt);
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
    begins = hits === 0 && Math.hypot(ball.p.x - home.x, ball.p.z - home.z) < 0.4;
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

  /** Where a finger went down while he was playing: not yet clear whether it takes the ball. */
  let pressed: Vector3 | null = null;
  const take = (touch: Touch) => {
    hold.start(touch);
    caught = ball.v.y;
  };
  const knob: Handle = {
    name: 'Next trick, or take the ball',
    at: ball.p.clone(),
    dot: [0, 0],
    r: ball.r * 1.15,
    start: (touch) => {
      if (trick) pressed = touch.p.clone();
      else take(touch);
    },
    move: (touch) => {
      if (pressed) {
        if (touch.p.distanceTo(pressed) < TAKES) return;
        pressed = null;
        stop();
        // the ball comes to the finger
        take({ p: ball.p.clone(), v: touch.v });
      }
      if (hold.on) hold.move(touch);
    },
    end: (touch) => {
      pressed = null;
      if (!hold.on) return;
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
      if (trick) {
        asked = true;
        sound('press', 0.4);
        return;
      }
      // the best moment is at the top, when the ball does not move any more
      const moment = 1 - clamp(Math.abs(caught) / 3, 0, 0.75);
      caught = 0;
      ball.gravity = GRAVITY;
      ball.v.x = ball.v.z = 0;
      ball.v.y = -(1.4 + 3.6 * moment);
      ball.press(0.16, UP);
      dribble = true;
      hits++;
      sound('press', 0.35 + 0.4 * moment);
    },
  };

  return {
    handles: [knob],
    poke: () => {
      if (trick) asked = true;
    },
    update({ dt, t, indoors, pointer }) {
      player.step(dt, !!indoors);
      if (trick && !player.there) stop();
      hold.tick(dt);
      if (hold.on) {
        ball.gravity = 0;
        const to = hold.to.clone();
        to.z = home.z;
        ball.v.addScaledVector(to.sub(ball.p), 460 * dt).multiplyScalar(Math.exp(-38 * dt));
      } else if (dribble && !trick) {
        // over its spot
        ball.v.x = damp(ball.v.x, (home.x - ball.p.x) * 2.2, 5, dt);
        ball.v.z = damp(ball.v.z, (home.z - ball.p.z) * 2.2, 5, dt);
      } else if (!trick) {
        lost += dt;
        // when it has nearly come to rest it rolls back, and he picks it up
        if (lost > 1.5) {
          const pull = smoothstep(lost, 1.5, 2.4);
          ball.v.x = damp(ball.v.x, (home.x - ball.p.x) * 2.2, 5 * pull, dt);
          ball.v.z = damp(ball.v.z, (home.z - ball.p.z) * 2.2, 5 * pull, dt);
          if (Math.hypot(home.x - ball.p.x, home.z - ball.p.z) < 0.14 && ball.p.y < ball.r * 1.3) {
            dribble = true;
            ball.v.y = up(QUIET * 0.6 * k);
          }
        }
      }
      if (still && !hold.on && dribble && hits === 0) {
        // less motion: it waits under his hand
        ball.gravity = 0;
        ball.v.set(0, 0, 0);
        const rest = player.there ? own(POUND, RESTS, spot) : home;
        ball.p.lerp(rest, 1 - Math.exp(-6 * dt));
      }
      const before = ball.v.clone();
      begins = false;
      if (trick) handle(dt);
      else ball.step(dt, solid);
      if (begins && !still && player.ready && !hold.on) start();
      // the banner feels a ball that flies against the wall behind it
      if (ball.p.z < -2.35 && before.z < -0.3 && ball.v.z > 0) cloth.v += 0.9;
      if (banner) banner.rotation.x = clamp(cloth.step(dt, 0), -0.02, 0.3) + (still ? 0 : 0.004);
      if (!hold.on && !trick) ball.spin.y = damp(ball.spin.y, 1.2, 1, still ? 0 : dt);
      if (player.figure.visible) play(dt, t, pointer(-1.2));
      ball.show(still && dribble && !hold.on && hits === 0 ? 0 : dt);

      if (trick) player.toRoom(0, TOUCH.up, TOUCH.forward, spot);
      knob.at.lerp(trick ? spot : ball.p, trick ? 1 - Math.exp(-9 * dt) : 1);
      // the hint is on his chest
      if (knob.dot) knob.dot[1] = trick ? -0.98 : 0;
      knob.r = trick ? TOUCH.r * player.scale : ball.r * 1.15;
    },
  };
};
const UP = new Vector3(0, 1, 0);
