/**
 * An unsafe command only ever exists as a red preview. The button sends one: the preview comes up to the
 * gate, the gate turns red, the preview falls apart there. The robot goes on with what it was doing.
 */
import { ShaderMaterial, type IUniform } from 'three';
import { clamp, need, smoothstep, Spring, type MakeAct } from './shared';

/** Seconds: the preview flickers in, runs into the gate, is gone, and the gate is green again. */
const IN = 0.22;
const GATE = 0.95;
const GONE = 1.55;
const GREEN = 2.1;
/** Between two unsafe commands when nobody sends one. */
const PAUSE = 8;

/** Slices of the preview slide apart and vanish as `uBreak` goes from 0 to 1. */
function breakable(material: ShaderMaterial): IUniform<number> {
  const uBreak = { value: 0 };
  material.uniforms['uBreak'] = uBreak;
  const slice = (y: string, seed: string) => `fract( sin( floor( ${y} * 44.0 ) * ${seed} ) * 43758.5453 )`;
  material.vertexShader = material.vertexShader
    .replace('void main() {', 'uniform float uBreak;\nvoid main() {')
    .replace(
      'vPlace = worldPosition.xyz;',
      `vPlace = worldPosition.xyz;
       gl_Position.x += ( ${slice('vPlace.y', '78.233')} - 0.4 ) * uBreak * uBreak * 0.07 * gl_Position.w;`,
    );
  material.fragmentShader = material.fragmentShader
    .replace('void main() {', 'uniform float uBreak;\nvoid main() {')
    .replace(
      'float alpha = 1.0;',
      `if ( ${slice('vPlace.y', '12.9898')} < uBreak * 1.05 - 0.04 ) discard;\nfloat alpha = 1.0;`,
    );
  return uBreak;
}

export const safe: MakeAct = ({ nodes, robots, spec, sound, still }, at) => {
  const [robot, ghost] = [need(robots[0], 'G1'), need(robots[1], 'preview')];
  const rest = need(spec.robots[0], 'G1').pose;
  const wild = need(spec.robots[1], 'preview').pose;
  const [shoulder, elbow, turn] = [
    robot.adr('left_shoulder_roll'),
    robot.adr('left_elbow'),
    robot.adr('waist_yaw'),
  ];
  const limbs = (
    [
      ['left_shoulder_pitch', 1.1, 3.1],
      ['right_shoulder_pitch', 1.2, 3.7],
      ['waist_yaw', 0.8, 2.9],
      ['left_hip_pitch', 0.5, 3.3],
      ['waist_roll', 0.35, 4.1],
    ] as [string, number, number][]
  ).map(([name, size, rate]) => ({ joint: ghost.adr(name), size, rate }));

  const material = ghost.skin.material as ShaderMaterial;
  const [opacity, time] = [{ value: 0.95 }, { value: 0 }];
  material.uniforms['uOpacity'] = opacity;
  material.uniforms['uTime'] = time;
  const broken = breakable(material);

  const [ok, no, button] = [
    need(nodes.get('ok'), 'ok'),
    need(nodes.get('no'), 'no'),
    need(nodes.get('btn'), 'btn'),
  ];
  no.visible = false;
  const cap = button.position.clone();
  const press = new Spring(0, 26, 0.4);
  let down = false;

  // it comes from the right, out of the dark, and gets as far as the post
  const home = ghost.position.clone();
  const [begin, end] = [at(1.32, 1.95, 0), at(0.93, 1.42, 0)];
  const knock = new Spring(0, 14, 0.3);

  /** Seconds since the command; in the still picture the preview stands there. */
  let since = 0.35;
  let first = true;
  let hit = false;
  let mine = false;
  let wait = PAUSE;
  let clock = 0;

  const send = (visitor: boolean) => {
    since = 0;
    first = false;
    hit = false;
    mine = visitor;
    wait = PAUSE;
    broken.value = 0;
  };

  return {
    handles: [
      {
        name: 'Send an unsafe command',
        at: cap,
        r: 0.13,
        start: () => (down = true),
        end: () => (down = false),
        tap: () => {
          press.v += 1.1;
          sound('press', 1);
          send(true);
        },
      },
    ],
    update({ dt }) {
      clock += still ? 0 : dt;
      if (!still && (wait -= dt) < 0) send(false);
      // with less motion the preview just stands there until somebody sends a command
      if (!(still && first)) since += dt;

      // ---- the robot at work
      const q = [...rest];
      q[shoulder] = (q[shoulder] ?? 0) + Math.sin(clock * 2.6) * 0.16;
      q[elbow] = (q[elbow] ?? 0) + Math.sin(clock * 2.6 + 0.7) * 0.2;
      q[turn] = (q[turn] ?? 0) + Math.sin(clock * 0.8) * 0.04;
      robot.pose(q);

      // ---- the preview
      if (!hit && since >= GATE) {
        hit = true;
        knock.v = 1.6;
        if (mine) sound('reject', 1);
      }
      ghost.visible = since < GONE;
      if (ghost.visible) {
        const g = [...wild];
        const jolt = hit ? 1 - smoothstep(since, GATE, GATE + 0.12) : 1;
        for (const { joint, size, rate } of limbs)
          g[joint] = (g[joint] ?? 0) + Math.sin(since * rate * 1.6 + rate) * size * 0.55 * (0.3 + 0.7 * jolt);
        ghost.pose(g);
        const f = smoothstep(since, 0.1, GATE);
        if (first) ghost.position.lerpVectors(home, end, smoothstep(since, 0.35, GATE));
        else ghost.position.lerpVectors(begin, end, f * f);
        // thrown back a little by the gate
        ghost.position.x += clamp(knock.step(dt, 0), -0.05, 0.12);
        time.value = clock * 1.5 + since;
        // it flickers in
        const flicker = since < IN && !first ? (Math.floor(since * 40) % 2 ? 0.35 : 0.9) : 0.95;
        opacity.value = flicker * (hit ? 1.5 : 1);
        broken.value = hit ? smoothstep(since, GATE + 0.05, GONE) : 0;
      }

      // ---- the gate: red at once, green again when nothing is left
      const red = since >= GATE && since < GREEN;
      const blink = since > GREEN - 0.24 && Math.floor(since * 16) % 2 === 0;
      no.visible = red && !blink;
      ok.visible = !red;

      const depth = press.step(dt, down ? 0.03 : 0);
      button.position.y = cap.y - clamp(depth, -0.008, 0.036) * spec.scale;
    },
    enter() {
      wait = Math.min(wait, 1);
    },
  };
};
