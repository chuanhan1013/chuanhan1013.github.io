/**
 * An arm on a cart takes the screws out of a wall panel, one after the other, and drops them in its
 * tray. Tap a screw and it is the next one; hold it and the screwdriver runs as long as the finger is
 * down. What happens to the panel after the last screw is in astar-panel.ts.
 */
import { Quaternion, Vector3 } from 'three';
import { TakeOff } from './astar-panel';
import { Reach } from './reach';
import { clamp, damp, need, smoothstep, Spring, Spring3, type Handle, type MakeAct } from './shared';

// The set in its own metres (tools/building/sets.py, `astar`): the wall stands across the corner.
const WALL = { x: -0.74, y: 1.87, z: 1.1, turn: (50 * Math.PI) / 180 };
/** How far the heads of the screws stand out. */
const HEAD = 0.0188;
/** From the flange to the tip of the bit. */
const TOOL = 0.419;
/** A screw is out after this way and this many radians. */
const LENGTH = 0.06;
const TURNS = 30;
/** Radians a second of the bit. */
const FAST = 42;
/** The tray, from the middle of the cart: away from the wall, along the wall, height. */
const CART = 1.18;
const TRAY = { x: -0.57, y: -0.16, z: 0.545 };
const GRAVITY = 9.8;
const FLIGHT = 0.46;
/** The next panel comes down from above, this high. */
const ABOVE = 1.35;

type Step = 'go' | 'press' | 'spin' | 'pull' | 'panel' | 'new';

export const astar: MakeAct = ({ nodes, robots, spec, sound, still }, at) => {
  const k = spec.scale;
  const part = (name: string) => need(nodes.get(name), name);
  const [panel, corners, aim, cart, driver, bit, holder] = [
    part('panel'),
    part('corners'),
    part('aim'),
    part('cart'),
    part('driver'),
    part('bit'),
    part('holder'),
  ];
  const robot = need(robots[0], 'arm');
  const reach = new Reach(robot);

  const up = new Vector3(0, 1, 0);
  const along = new Vector3(Math.cos(WALL.turn), 0, -Math.sin(WALL.turn));
  const out = new Vector3(Math.sin(WALL.turn), 0, Math.cos(WALL.turn));
  const into = out.clone().negate();
  const middle = at(WALL.x, WALL.y, WALL.z);
  const full = panel.scale.x;

  // ---------------------------------------------------------------- the screws
  const lie = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.14);
  const screws = [0, 1, 2, 3].map((i) => {
    const node = part(`s${i}`);
    const slot = middle
      .clone()
      .setY((TRAY.z + 0.022) * k)
      .addScaledVector(out, (CART + TRAY.x + (i % 2 ? 0.045 : -0.045)) * k)
      .addScaledVector(along, (TRAY.y + (i < 2 ? -0.065 : 0.065)) * k);
    return {
      node,
      rest: node.position.clone(),
      turn: node.quaternion.clone(),
      slot,
      lies: new Quaternion().setFromAxisAngle(up, i * 1.9 + 0.4).multiply(lie),
      /** 0 = in the wall, 1 = free. */
      free: 0,
      /** How far it has turned. */
      angle: 0,
      state: 'wall' as 'wall' | 'bit' | 'air' | 'tray',
      time: 0,
      v: new Vector3(),
      from: new Vector3(),
    };
  });
  type Screw = (typeof screws)[number];
  const first = need(screws[0], 's0');
  first.free = 0.45;

  let now: Screw = first;
  let step: Step = 'spin';
  let time = 0;
  /** What the visitor asked for, and whether the finger is still down. */
  let wish: Screw | null = null;
  let held: Screw | null = null;
  let asked = false;
  /** After the finger left a half open screw, the arm waits for a moment. */
  let pause = 0;
  let hurry = 1;

  // ---------------------------------------------------------------- the arm and its cart
  const headOf = (screw: Screw, target: Vector3) =>
    target.copy(screw.rest).addScaledVector(out, (HEAD + screw.free * LENGTH) * k);
  /** The tip of the bit. */
  const tip = new Spring3(headOf(first, new Vector3()), 15, 1);
  const goal = new Vector3();
  const flange = new Vector3();
  const facing = into.clone();
  const base = { cart: cart.position.clone(), robot: robot.position.clone() };
  /** The cart gives when the arm presses: away from the wall, and it nods. */
  const push = new Spring(0, 13, 0.3);
  const nod = new Spring(0, 12, 0.28);
  let speed = FAST;
  let angle = 0;
  let buzz = 0;
  let slide = 0;

  // ---------------------------------------------------------------- the panel
  const start = { p: panel.position.clone(), turn: panel.quaternion.clone() };
  /** Height above its place, and speed, while a new one comes down. */
  let above = 0;
  let falling = 0;
  /** It hangs by its screws: turned in its own plane, leaning out of the wall, dropped. */
  const hang = new Spring(0, 21, 0.16);
  const lean = new Spring(0, 17, 0.2);
  const drop = new Spring(0, 24, 0.3);
  const takeOff = new TakeOff(panel, reach, at, k);
  const q = new Quaternion();

  // ---------------------------------------------------------------- what the camera has found
  const lock = new Spring(0, 24, 0.35);
  const frame = new Spring3(aim.position, 22, 0.55);
  const pulse = new Spring(0, 26, 0.35);
  const target = aim.position.clone();
  let locked = true;

  const loud = (strength: number) => (asked ? strength : strength * 0.25);
  const next = (): Screw | undefined =>
    wish?.state === 'wall' ? wish : screws.find((screw) => screw.state === 'wall');
  const go = (screw: Screw) => {
    now = screw;
    step = 'go';
    time = 0;
    if (wish === screw) wish = null;
  };
  /** A screw came out: the panel hangs on fewer of them. */
  const loosen = () => {
    const left = screws.filter(({ state }) => state === 'wall').length;
    const side = now === screws[0] || now === screws[3] ? 1 : -1;
    hang.v += side * 0.22;
    lean.v += 0.25;
    if (left > 0) return;
    drop.v += 0.35;
    lean.v += 0.9;
    hang.v += side * 0.6;
    sound('thump', loud(0.7));
  };

  /** The wall gets the next panel, with all its screws. */
  const renew = () => {
    takeOff.joined = takeOff.placed = false;
    for (const s of [hang, lean, drop]) s.jump(0);
    for (const screw of screws) {
      screw.state = 'wall';
      screw.free = screw.angle = 0;
    }
    above = ABOVE * k;
    falling = -0.6;
  };

  // ---------------------------------------------------------------- one after the other
  const work = (dt: number) => {
    if (step !== 'new') time += dt;
    const over = headOf(now, goal);
    const near = (metres: number) => tip.x.distanceTo(goal) < metres * k;
    if (
      wish &&
      wish !== now &&
      wish.state === 'wall' &&
      (step === 'go' || step === 'press' || step === 'spin')
    )
      go(wish);
    let run = false;
    if (step === 'go') {
      over.addScaledVector(out, 0.05 * k);
      if (near(0.012)) {
        step = 'press';
        time = 0;
      }
    } else if (step === 'press') {
      over.addScaledVector(into, 0.004 * k);
      if (near(0.006)) {
        step = 'spin';
        time = 0;
        push.v += 0.2;
        nod.v += 0.16;
        sound('tick', loud(0.6));
      }
    } else if (step === 'spin') {
      if (!held) pause -= dt;
      run = held === now || (!held && pause <= 0);
      if (now.free >= 1) {
        now.state = 'bit';
        now.free = 1;
        step = 'pull';
        time = 0;
        loosen();
      }
    } else if (step === 'pull') {
      over.addScaledVector(out, 0.13 * k);
      if (near(0.05)) {
        now.state = 'air';
        now.time = 0;
        now.from.copy(now.node.position);
        now.v.copy(now.slot).sub(now.from).divideScalar(FLIGHT);
        now.v.y += (GRAVITY * k * FLIGHT) / 2;
        const following = next();
        if (following) go(following);
        else {
          step = 'panel';
          time = 0;
          takeOff.start();
        }
        if (still) asked = false;
      }
    } else over.addScaledVector(out, 0.12 * k);
    tip.step(dt, goal);

    speed = damp(speed, run ? FAST : 0, run ? 16 : 7, dt);
    const turned = speed * dt;
    angle += turned;
    if (step === 'spin' && now.state === 'wall') {
      now.angle += turned;
      now.free += turned / TURNS;
      if (run && (buzz -= dt) <= 0) {
        buzz = 0.8;
        sound('drill', loud(0.8));
      }
    } else buzz = 0;
    push.step(dt, step === 'spin' ? 0.012 : 0);
    nod.step(dt, step === 'spin' ? 0.006 : 0);
  };

  const handles: Handle[] = screws.map((screw, i) => ({
    name: ['Upper left screw', 'Upper right screw', 'Lower right screw', 'Lower left screw'][i] ?? '',
    at: screw.node.position,
    r: 0.05 * k,
    dot: [0.7, 0.7],
    off: () => screw.state !== 'wall',
    start: () => {
      wish = held = screw;
      asked = true;
      locked = false;
      pulse.v += 6;
      sound('press', 0.5);
    },
    end: () => {
      held = null;
      pause = 2.2;
    },
    tap: () => {
      wish = screw.state === 'wall' && now !== screw ? screw : wish;
      asked = true;
      pause = 0;
    },
  }));

  return {
    handles,
    update({ dt, hover, pointer }) {
      const h = dt * hurry;
      if (step === 'panel') {
        // the arm is lent to the other file
        speed = damp(speed, 0, 7, h);
        const done = takeOff.step(h, {
          contact: (name, strength) => sound(name, loud(strength)),
          weight: (kick) => {
            nod.v += kick;
          },
        });
        slide = takeOff.holder;
        push.step(h, 0);
        nod.step(h, 0);
        flange.copy(takeOff.flange);
        facing.copy(takeOff.out);
        tip.x.copy(flange).addScaledVector(facing, TOOL * k);
        tip.v.set(0, 0, 0);
        if (takeOff.joined) renew();
        if (done) {
          step = 'new';
          time = 0;
        }
      } else {
        if (!still || asked) work(h);
        else speed = 0;
        slide = damp(slide, 0, 9, h);
        facing.lerp(into, 1 - Math.exp(-7 * h)).normalize();
        flange.copy(tip.x).addScaledVector(facing, -TOOL * k);
      }
      if (step === 'new') {
        time += h;
        if (above === 0 && time > 0) {
          hurry = 1;
          asked = false;
          go(next() ?? first);
        }
      }
      if (above > 0 || falling !== 0) {
        falling -= GRAVITY * k * h;
        above += falling * h;
        if (above <= 0) {
          const hard = -falling;
          above = 0;
          falling = hard > 1.2 ? hard * 0.16 : 0;
          if (hard > 1.2) {
            sound('thump', 0.15);
            locked = false;
            lock.x = 0.16;
          }
        }
      }

      // ---- the cart gives, and the arm stands on it
      cart.position.copy(base.cart).addScaledVector(out, clamp(push.x, -0.02, 0.05) * k);
      const bow = clamp(nod.x, -0.03, 0.04);
      cart.quaternion.setFromAxisAngle(along, -bow).multiply(q.setFromAxisAngle(up, WALL.turn - Math.PI / 2));
      robot.position.copy(base.robot).sub(base.cart).applyAxisAngle(along, -bow).add(cart.position);
      const shake = step === 'spin' ? speed / FAST : 0;
      flange.addScaledVector(along, Math.sin(angle * 5) * 0.0012 * k * shake);
      reach.step(dt, flange, facing, up);
      for (const [node, forward, side, twist] of [
        [driver, 0, 0, 0],
        [bit, 0.2625, 0, angle],
        [holder, 0.2 + slide * 0.2, 0.175, 0],
      ] as const) {
        node.quaternion.copy(reach.turn);
        node.position
          .set(side * k, 0, -forward * k)
          .applyQuaternion(reach.turn)
          .add(reach.p);
        if (twist) node.quaternion.multiply(q.setFromAxisAngle(FORWARD, twist));
      }

      // ---- the panel on the wall
      if (step !== 'panel' || !takeOff.holds) {
        const [a, b] = [
          clamp(hang.step(h, 0), -0.05, 0.05),
          clamp(lean.step(h, screws.every(gone) ? 0.045 : 0), -0.01, 0.1),
        ];
        const low = clamp(drop.step(h, screws.every(gone) ? 0.014 : 0), 0, 0.03);
        if (!takeOff.placed) {
          // it leans on its lower edge
          panel.quaternion
            .setFromAxisAngle(out, a)
            .multiply(q.setFromAxisAngle(along, b))
            .multiply(start.turn);
          panel.position
            .copy(start.p)
            .addScaledVector(out, Math.sin(b) * 0.31 * k)
            .addScaledVector(up, above - low * k);
        }
      }
      // ---- the screws
      const tipNow = goal
        .set(0, 0, -TOOL * k)
        .applyQuaternion(reach.turn)
        .add(reach.p);
      for (const screw of screws) {
        const { node, rest, turn } = screw;
        if (screw.state === 'wall') {
          node.position.copy(rest).addScaledVector(out, screw.free * LENGTH * k);
          node.position.y += above;
          node.quaternion.copy(turn).multiply(q.setFromAxisAngle(FORWARD, screw.angle));
        } else if (screw.state === 'bit') {
          node.position.copy(tipNow).addScaledVector(into, HEAD * k);
          node.quaternion.copy(turn).multiply(q.setFromAxisAngle(FORWARD, (screw.angle += speed * h)));
        } else if (screw.state === 'air') {
          screw.time += h;
          const t = Math.min(screw.time, FLIGHT);
          node.position.copy(screw.from).addScaledVector(screw.v, t);
          node.position.y -= (GRAVITY * k * t * t) / 2;
          node.quaternion
            .copy(turn)
            .slerp(screw.lies, smoothstep(t, 0, FLIGHT))
            .multiply(q.setFromAxisAngle(RIGHT, (1 - t / FLIGHT) * -7));
          if (screw.time >= FLIGHT) {
            screw.state = 'tray';
            screw.time = 0;
            sound('clink', loud(0.8));
          }
        } else {
          // one small hop, then it lies still on the moving cart
          screw.time += h;
          const t = Math.min(screw.time, 0.2);
          node.position.copy(screw.slot).add(cart.position).sub(base.cart);
          node.position.y += Math.max(0, (0.9 * t - 4.5 * t * t) * k);
          node.quaternion.copy(screw.lies);
        }
        // the tray is empty when the next panel comes
        node.scale.setScalar(full * (screw.state === 'tray' ? 1 - 0.999 * takeOff.over : 1));
      }

      // ---- the frames of light: one around the panel, one around the next screw
      const p = hover ? pointer(-middle.z) : null;
      const pointed = p
        ? screws.find(
            ({ state, rest }) => state === 'wall' && Math.hypot(rest.x - p.x, rest.y - p.y) < 0.13 * k,
          )
        : undefined;
      const busy = step === 'panel' || step === 'new';
      const wanted = busy ? null : (pointed ?? wish ?? (now.state === 'wall' ? now : next()));
      if (wanted) {
        headOf(wanted, tipNow).addScaledVector(out, 0.006 * k);
        if (tipNow.distanceTo(target) > 0.1 * k) locked = false;
        target.copy(tipNow);
      }
      frame.step(dt, target);
      if (!locked && wanted && frame.x.distanceTo(target) < 0.02 * k) {
        locked = true;
        pulse.v -= 6;
        if (pointed || asked) sound('click', 0.5);
      }
      const shown = busy || (still && !asked && !hover) ? 0 : 1;
      aim.visible = wanted !== null && (shown === 1 || step === 'spin');
      aim.scale.setScalar(full * (1 + clamp(pulse.step(dt, locked ? 0 : 0.45), -0.3, 0.6)));
      corners.scale.setScalar(full * (1 + clamp(lock.step(dt, 0), -0.1, 0.25)));
      corners.visible = !(step === 'panel' && takeOff.holds) && !(step === 'new' && time < 0.3);
    },
    enter() {
      // the visitor should see a screw come out at once
      if (step === 'panel' || step === 'new') hurry = 2.2;
    },
  };
};
const FORWARD = new Vector3(0, 0, 1);
const RIGHT = new Vector3(1, 0, 0);
const gone = ({ state }: { state: string }) => state !== 'wall';
