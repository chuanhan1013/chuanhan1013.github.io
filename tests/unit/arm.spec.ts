/** The controller behind the live arm on the home page, driven harder than a visitor can. */
import { expect, test } from '@playwright/test';
import { ArmController, HOME } from '../../src/arm/controller';
import { CAPSULES, Q_MAX, Q_MIN, type Vec3 } from '../../src/arm/model';

const DT = 1 / 120;

/** Repeatable pseudo-random numbers in [0, 1). */
function random(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

for (const speed of [0.6, 1, 1.5]) {
  test(`keeps clear of a ball thrown around at ${speed} m/s`, () => {
    const arm = new ArmController();
    const rnd = random(7);
    const ball = { p: [0.5, 0.6, 0.5] as Vec3, v: [0, 0, 0] as Vec3, r: 0.055 };
    let goal: Vec3 = [0.5, 0, 0.5];
    const least = { ball: Infinity, self: Infinity, floor: Infinity, joint: Infinity };
    for (let k = 0; k < 60 / DT; k++) {
      const t = k * DT;
      if (k % Math.floor((0.5 + rnd() * 1.2) / DT) === 0)
        goal = [-0.2 + rnd(), -0.5 + rnd(), 0.1 + rnd() * 0.95];
      arm.chase(ball, goal, DT, speed);
      arm.step(DT, [0.5, 0.22 * Math.sin(t * 0.7), 0.42 + 0.08 * Math.sin(t * 1.1)], ball);
      least.ball = Math.min(least.ball, arm.measure(ball).distance);
      const { self, floor } = arm.selfCheck();
      least.self = Math.min(least.self, self);
      least.floor = Math.min(least.floor, floor);
      arm.q.forEach((q, i) => {
        least.joint = Math.min(least.joint, (Q_MAX[i] as number) - q, q - (Q_MIN[i] as number));
      });
    }
    expect(least.ball, 'ball').toBeGreaterThan(0);
    expect(least.self, 'self').toBeGreaterThan(0);
    expect(least.floor, 'floor').toBeGreaterThan(0);
    expect(least.joint, 'joint limits').toBeGreaterThanOrEqual(0);
  });
}

test('settles in the pose it is asked to hold', () => {
  const arm = new ArmController();
  const goal = HOME.map((q, i) => q + (i % 2 ? 0.2 : -0.2));
  for (let k = 0; k < 4 / DT; k++) arm.settle(DT, goal, 38);
  arm.q.forEach((q, i) => expect(q).toBeCloseTo(goal[i] as number, 2));
});

test('the collision model covers every moving link', () => {
  const links = new Set(CAPSULES.map((c) => c.link));
  for (let link = 0; link <= 7; link++) expect(links.has(link), `link ${link}`).toBe(true);
});
