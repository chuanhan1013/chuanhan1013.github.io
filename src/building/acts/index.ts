/**
 * What happens in each room; one file a room. The scenes illustrate the projects; they are not
 * recordings of results. Joint paths come from MuJoCo kinematics (tools/building/motions.py); the two
 * Franka rooms run the small controller in src/arm.
 *
 * A room plays a quiet loop by itself. What a visitor can take is in `handles`: a thing answers where
 * it is touched, with weight, and comes back to the loop without a jump.
 */
import { Vector3 } from 'three';
import type { Robot } from '../robot';
import { astar } from './astar';
import { avoid } from './avoid';
import { catching } from './catch';
import { clean } from './clean';
import { court } from './court';
import { drl } from './drl';
import { egg } from './egg';
import { guide } from './guide';
import { han } from './han';
import { door } from './open';
import { safe } from './safe';
import { sata } from './sata';
import { clamp, DEPTH, lerp, smoothstep, type Act, type MakeAct, type RoomParts } from './shared';
import { shot } from './shot';
import { stomp } from './stomp';
import { tri } from './tri';
import { vla } from './vla';

export type { Act, Contact, Handle, MakeAct, RoomParts, RoomState, Touch } from './shared';

const acts: Record<string, MakeAct> = {
  astar,
  drl,
  han,
  egg,
  vla,
  stomp,
  catch: catching,
  safe,
  avoid,
  sata,
  clean,
  tri,
  shot,
  court,
  open: door,
  guide,
};

/** Calls `enter` once when the visitor comes in, and hides a jump by blending the robots' poses. */
function withEntrance(act: Act, robots: Robot[]): Act {
  const { enter } = act;
  if (!enter) return act;
  let was = false;
  let blend = 1;
  let from: number[][] = [];
  return {
    ...act,
    update(state) {
      const inside = !!state.inside;
      if (inside && !was) {
        from = robots.map((robot) => robot.q);
        blend = 0;
        enter();
      }
      was = inside;
      act.update(state);
      if (blend >= 1) return;
      blend = Math.min(1, blend + state.dt / 0.3);
      const f = smoothstep(blend, 0, 1);
      robots.forEach((robot, i) => {
        const old = from[i];
        if (old) robot.pose(robot.q.map((angle, j) => lerp(old[j] ?? angle, angle, f)));
      });
    },
  };
}

/** Seconds that are left out at the beginning, so that everybody who passes a room sees it move. */
const BEGIN: Record<string, number> = { egg: 2.4, catch: 3.6, stomp: 0.8 };

export function makeAct(key: string, parts: RoomParts): Act {
  const k = parts.spec.scale;
  const at = (x: number, y: number, z: number) => new Vector3(x * k, z * k, -(y * k + DEPTH * (1 - k)));
  const act: Act = { update: () => undefined };
  const made = acts[key]?.(
    {
      ...parts,
      still: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
      sound: (name, strength = 1) => {
        if (strength > 0.04) act.onContact?.(name, clamp(strength, 0, 1));
      },
    },
    at,
  );
  if (!made) return act;
  const steps = Math.round((BEGIN[key] ?? 0) * 60);
  for (let i = 0; i < steps; i++)
    made.update({
      t: i / 60,
      dt: 1 / 60,
      hover: false,
      inside: false,
      pointer: () => null,
      floor: () => null,
    });
  return Object.assign(act, withEntrance(made, parts.robots));
}
