import { clamp, damp, lerp, need, smoothstep, type MakeAct } from './shared';

/**
 * The figure beside the name: it sits and looks around; when a visitor comes it looks up and waves
 * once. It has no neck, so its whole chest looks. The angles are small on purpose: checked with
 * MuJoCo, they are what the hands can do without touching the thighs.
 */
export const guide: MakeAct = ({ robots }) => {
  const robot = need(robots[0], 'figure');
  const adr = (joint: string) => robot.adr(joint);
  const [yaw, sway, pitch] = [adr('waist_yaw'), adr('waist_roll'), adr('waist_pitch')];
  const shoulders = [adr('left_shoulder_pitch'), adr('right_shoulder_pitch')];
  const knee = adr('left_knee');
  const elbow = adr('right_elbow');
  const rest = [...robot.q];
  const set = (joint: number, angle: number) => (rest[joint] = angle);
  // hands a little apart and the thumb folded, clear of the thighs (the left hand is one rigid part)
  set(adr('left_shoulder_roll'), (rest[adr('left_shoulder_roll')] ?? 0) + 0.2);
  set(adr('right_shoulder_roll'), (rest[adr('right_shoulder_roll')] ?? 0) - 0.2);
  set(adr('right_hand_thumb_2'), -0.9);
  /** The raised arm: joint and angle. The fingers follow the wrist in the joint vector. */
  const fingers = adr('right_hand_thumb_0');
  const raised: [joint: number, angle: number][] = [
    [adr('right_shoulder_pitch'), -0.1],
    [adr('right_shoulder_roll'), -1.3],
    [adr('right_shoulder_yaw'), -1.4],
    [elbow, -0.2],
    ...[0, 0, 0, 0.1, 0.1, 0.1, 0.1].map((angle, i): [number, number] => [fingers + i, angle]),
  ];
  const WAVE = 1.6;
  // a clock of its own: with reduced motion dt is 0, and the figure just sits
  let clock = 0;
  let since = 99;
  let was = false;
  let turn = 0;
  let lean = 0;
  return {
    update({ dt, hover, pointer }) {
      clock += dt;
      since += dt;
      if (hover && !was && since > WAVE + 0.4) since = 0;
      was = hover;
      const at = pointer(-1);
      const idle = Math.sin(clock * 0.45) * 0.1;
      const seen = at && Math.abs(at.x) < 3 ? clamp(at.x * 0.12, -0.14, 0.14) : idle;
      turn = damp(turn, hover ? seen * 0.6 : seen, 2.5, dt);
      lean = damp(lean, hover ? -0.1 : 0.03, 5, dt);

      const q = [...rest];
      const add = (joint: number, angle: number) => (q[joint] = (q[joint] ?? 0) + angle);
      add(yaw, turn);
      add(sway, Math.sin(clock * 0.7) * 0.02);
      add(pitch, lean);
      // the arms stay on the lap while the chest leans
      for (const shoulder of shoulders) add(shoulder, -lean);
      // now and then a leg swings twice
      const beat = clock % 9;
      if (beat > 5.5) add(knee, -0.3 * Math.sin(((beat - 5.5) / 3.5) * 2 * Math.PI) ** 2);

      const up = smoothstep(since, 0, 0.4) * (1 - smoothstep(since, WAVE - 0.3, WAVE + 0.15));
      for (const [joint, angle] of raised) q[joint] = lerp(q[joint] ?? 0, angle, up);
      add(elbow, up * 0.35 * Math.sin((since - 0.3) * 2 * Math.PI * 1.9));
      robot.pose(q);
    },
  };
};
