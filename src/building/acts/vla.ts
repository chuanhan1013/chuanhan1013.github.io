/**
 * A humanoid that follows a sentence, as in the project: it takes the thing from the table, walks with
 * it and puts it on an area on the floor. A tap on one of the two sentences gives that command, and so
 * does a tap on the cube or the stone. The motion is planned in tools/building/humanoid.py.
 */
import { Quaternion, Vector3 } from 'three';
import { clamp, damp, Grip, mixPose, need, sample, smoothstep, Spring, type MakeAct } from './shared';

/** Frames a second of the recorded motions. */
const FPS = 15;
/** When the hand has closed. */
const TAKE = 1.95;
/** Middle of the time in which it carries the thing: the still picture. */
const CARRY = 4.5;
/** The robot's scale, and the height of the areas, in metres of the set. */
const SCALE = 1.25;
const AREA = 0.075;
/** Rest between two commands when nobody gives one. */
const PAUSE = 3.5;
const UP = new Vector3(0, 1, 0);

export const vla: MakeAct = ({ nodes, robots, motions, spec, sound, still }, at) => {
  const robot = need(robots[0], 'G1');
  const under = need(nodes.get('under'), 'under');
  const [yaw, pitch] = [robot.adr('waist_yaw'), robot.adr('waist_pitch')];
  const hand = robot.body('right_wrist_yaw');

  const commands = [
    {
      key: 'say0',
      motion: 'vla',
      thing: 'cube',
      name: 'Say: move the blue cube into the green area',
      w: 0.55,
      sign: at(-0.6, 2.53, 1.93),
      // half its height; when the hand opens, when the robot is back
      half: 0.056,
      drop: 7.3,
      end: 12,
    },
    {
      key: 'say1',
      motion: 'stone',
      thing: 'stone',
      name: 'Say: 把石头送到红区域',
      w: 0.46,
      sign: at(0.52, 2.53, 1.985),
      half: 0.046,
      drop: 6.9,
      end: 11.2,
    },
  ].map(({ key, motion, thing, sign, half, ...rest }) => {
    const node = need(nodes.get(thing), thing);
    const bubble = need(nodes.get(key), key);
    const command = {
      ...rest,
      bubble,
      bubbleAt: bubble.position.clone(),
      sign,
      motion: need(motions[motion], motion),
      node,
      start: node.position.clone(),
      turn: node.quaternion.clone(),
      size: node.scale.x,
      floor: at(0, 0, AREA + half).y,
      grown: new Spring(1, 15, 0.5),
      press: new Spring(0, 22, 0.32),
      grip: new Grip(robot, hand, node),
      /** Lies where the robot has put it. */
      moved: false,
      fall: 0,
    };
    return command;
  });
  type Command = (typeof commands)[number];
  const first = need(commands[0], 'command');

  let job = first;
  let clock = CARRY;
  let working = !still;
  let asked = false;
  let queue: Command | null = null;
  let from = robot.q;
  let blend = 1;
  let turnTo = 0;
  let nod = 0;
  let breath = 0;

  // it begins with the cube in its hand
  robot.pose(sample(first.motion, TAKE * FPS));
  first.grip.update(true);
  first.moved = true;

  const begin = (command: Command) => {
    from = robot.q;
    blend = 0;
    job = command;
    clock = 0;
    working = true;
  };
  const say = (command: Command) => {
    command.press.v += 3.2;
    sound('press', 0.8);
    asked = true;
    if (!working) begin(command);
    else if (command === job) queue = null;
    // still at the table with an empty hand: change over at once
    else if (clock < TAKE - 0.6) begin(command);
    else queue = command;
  };

  return {
    handles: [
      ...commands.map((command) => ({
        name: command.name,
        at: command.sign,
        r: 0.17,
        w: command.w,
        dot: [0.94, 0.96] as [number, number],
        tap: () => {
          say(command);
        },
      })),
      ...commands.map((command) => ({
        name: command.name,
        at: command.node.position,
        r: 0.12,
        extra: true,
        tap: () => {
          say(command);
        },
      })),
    ],
    update({ dt, hover, pointer }) {
      const was = clock;
      // it hurries when the next command is already waiting
      clock += working ? dt * (queue ? 1.5 : asked ? 1.15 : 1) : still ? 0 : dt;
      if (working && clock > job.end) {
        working = false;
        asked = false;
      }
      if (!working) {
        if (queue) begin(queue);
        else if (!still && clock > job.end + PAUSE) begin(commands.find((c) => c !== job) ?? job);
        queue = null;
      }

      // ---- the robot: when it has nothing to do, it looks where the visitor points
      const seen = hover ? pointer(1) : null;
      const idle = working ? 1 - smoothstep(clock, 0.1, 0.9) + smoothstep(clock, job.end - 0.5, job.end) : 1;
      breath += still ? 0 : dt;
      const x = robot.position.x + (robot.q[0] ?? 0) * SCALE * spec.scale;
      turnTo = damp(turnTo, seen ? clamp((seen.x - x) * 0.4, -0.2, 0.8) : 0, 5, dt);
      nod = damp(nod, seen ? clamp((1.35 - seen.y) * 0.16, -0.08, 0.16) : 0, 5, dt);
      const pose = sample(job.motion, Math.min(clock, job.end) * FPS);
      pose[yaw] = (pose[yaw] ?? 0) + idle * (turnTo + Math.sin(breath * 0.6) * 0.03);
      pose[pitch] = (pose[pitch] ?? 0) + idle * (nod + Math.sin(breath * 1.5) * 0.008);
      if (blend < 1) {
        blend = Math.min(1, blend + dt / 0.5);
        robot.pose(mixPose(from, pose, smoothstep(blend, 0, 1)));
      } else robot.pose(pose);
      // its shadow goes with it
      const [px = 0, py = 0] = robot.q;
      under.position.copy(at(px * SCALE, py * SCALE, 0));
      // the steps, one foot after the other
      const step = (t: number) => Math.floor(t / 0.42);
      const walks =
        (clock > 3.1 && clock < job.drop - 1.6) || (clock > job.drop + 1.4 && clock < job.end - 0.5);
      if (working && walks && step(clock) !== step(was)) sound('steps', asked ? 0.45 : 0.2);

      // ---- the cube and the stone
      for (const command of commands) {
        const { node, start, turn, size, grown, press, grip } = command;
        const mine = command === job;
        const held = mine && clock > TAKE && clock < job.drop;
        if (held && !command.moved) sound('tick', asked ? 0.7 : 0.3);
        grip.update(held);
        if (held) {
          command.moved = true;
          command.fall = 0;
        } else if (command.moved) {
          // out of the open hand onto the area, flat again
          command.fall += 7 * dt;
          const above = node.position.y - command.floor;
          if (above > 0 && above <= command.fall * dt) sound('thump', asked ? 0.4 : 0.2);
          node.position.y = Math.max(command.floor, node.position.y - command.fall * dt);
          const flat = UP.clone().applyQuaternion(node.quaternion);
          const back = new Quaternion().setFromUnitVectors(flat, UP).multiply(node.quaternion);
          node.quaternion.slerp(back, 1 - Math.exp(-14 * dt));
          // for the next command it must lie on the table again
          if (mine && working && clock < 0.9) {
            grown.v = 0;
            grown.x = Math.max(0, grown.x - dt * 6);
            if (grown.x === 0) command.moved = false;
          }
        } else {
          node.position.copy(start);
          node.quaternion.copy(turn);
          grown.step(dt, 1);
        }
        node.scale.setScalar(size * Math.max(0.001, grown.x));

        // the sentence goes in and comes out again; a command that has to wait stays half pressed
        const p = press.step(dt, command === queue ? 0.06 : 0);
        command.bubble.position.copy(command.bubbleAt);
        command.bubble.scale.setScalar(size * (1 - clamp(p, -0.12, 0.2) * 0.8));
      }
    },
    enter() {
      if (!working && !still) clock = Math.max(clock, job.end + PAUSE - 0.6);
    },
  };
};
