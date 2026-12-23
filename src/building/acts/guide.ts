import { clamp, damp, lerp, need, smoothstep, type MakeAct } from './shared';

/**
 * The figure beside the name: it sits, breathes and looks around; when a visitor comes it looks at
 * them and waves once.
 */
export const guide: MakeAct = ({ robots }) => {
  const figure = need(robots[0], 'figure');
  const adr = (joint: string) => figure.adr(joint);
  const [yaw, pitch, roll] = [adr('neck_yaw'), adr('neck_pitch'), adr('neck_roll')];
  const [chest, lean] = [adr('waist_yaw'), adr('waist_pitch')];
  const shoulders = [adr('left_shoulder_pitch'), adr('right_shoulder_pitch')];
  const legs = [adr('left_knee'), adr('right_knee')] as const;
  const elbow = adr('right_elbow');
  const rest = [...figure.q];
  /** The raised arm: joint and angle. */
  const raised: [joint: number, angle: number][] = [
    [adr('right_shoulder_pitch'), -0.1],
    [adr('right_shoulder_roll'), -1.3],
    [adr('right_shoulder_yaw'), 1.4],
    [elbow, 0.95],
    [adr('right_forearm'), 0],
    [adr('right_wrist'), 0],
    [adr('right_fingers'), 0],
    [adr('right_tips'), 0.05],
    [adr('right_thumb'), -0.2],
  ];
  const WAVE = 1.9;
  // a clock of its own: with reduced motion dt is 0, and the figure just sits
  let clock = 0;
  let since = 99;
  let was = false;
  const look = { x: 0, y: 0 };
  let near = 0;
  return {
    update({ dt, hover, pointer }) {
      clock += dt;
      since += dt;
      if (hover && !was && since > WAVE + 0.4) since = 0;
      was = hover;
      const at = pointer(-1);
      const seen = at && Math.abs(at.x) < 4;
      // to the visitor, or slowly from one side to the other with a rest at each
      const idle = Math.tanh(2.2 * Math.sin(clock * 0.42)) * 0.3;
      look.x = damp(look.x, seen ? clamp(at.x * 0.3, -0.55, 0.55) : idle, 3, dt);
      look.y = damp(look.y, seen ? clamp((1.1 - at.y) * 0.25, -0.2, 0.3) : 0.06, 3, dt);
      near = damp(near, hover ? 1 : 0, 5, dt);

      const q = [...rest];
      const add = (joint: number, angle: number) => (q[joint] = (q[joint] ?? 0) + angle);
      const breath = Math.sin(clock * 1.7) * 0.012;
      const forward = breath - near * 0.03;
      add(yaw, look.x);
      add(pitch, lerp(look.y, 0, near * 0.7) - breath);
      add(roll, near * 0.07 + Math.sin(clock * 0.31) * 0.03);
      add(chest, look.x * 0.18);
      add(lean, forward);
      // the hands stay on the lap while the chest moves
      for (const shoulder of shoulders) add(shoulder, -forward);
      // now and then the legs swing, one after the other
      const beat = clock % 8;
      if (beat > 3.5) {
        const swing = smoothstep(beat, 3.5, 4.2) * (1 - smoothstep(beat, 7.2, 8));
        legs.forEach((leg, i) => add(leg, -0.24 * swing * (1 + Math.sin(beat * 4.6 + i * Math.PI))));
      }

      const up = smoothstep(since, 0, 0.45) * (1 - smoothstep(since, WAVE - 0.35, WAVE + 0.2));
      for (const [joint, angle] of raised) q[joint] = lerp(q[joint] ?? 0, angle, up);
      add(elbow, up * 0.34 * Math.sin((since - 0.3) * 2 * Math.PI * 1.7));
      figure.pose(q);
    },
  };
};
