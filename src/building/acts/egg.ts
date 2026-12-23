/**
 * A camera on a rail looks at every egg twice, in visible light and in heat. Move it along the rail, or
 * tap an egg: the light goes through the egg under the lenses, and a frame marks its place in both
 * pictures. Most eggs glow; an odd one stays dark.
 */
import { clamp, Hold, need, Spring, Spring3, type MakeAct } from './shared';

/** The tray in the set's metres: first egg, distance, columns that the pictures show, rows. */
const FIRST = { x: -0.9, y: 1.05 };
const PITCH = 0.2;
const COLUMNS = [2, 7] as const;
const ROWS = 4;
const HEIGHT = 0.875;
/** Eggs that are not like the others (`odd` in tools/building/sets.py). */
const ODD = ['2,0', '6,1', '4,2', '5,3'];
/** The pictures: middle of each, size of one cell. */
const PICTURES = [
  { name: 'cellv', x: -0.39 },
  { name: 'cellh', x: 0.39 },
];
const CELL = { w: 0.64 / 6, h: 0.38 / 4 };
/** Seconds the camera stays over an egg when nobody moves it. */
const STAY = 2.6;

export const egg: MakeAct = ({ nodes, spec, sound, still }, at) => {
  const k = spec.scale;
  const camera = need(nodes.get('cam'), 'cam');
  const rail = camera.position.clone();
  const halo = need(nodes.get('lit'), 'lit');
  const dull = need(nodes.get('dull'), 'dull');
  const cells = PICTURES.map(({ name, x }) => ({ node: need(nodes.get(name), name), x }));
  const size = halo.scale.x;

  const clampColumn = (i: number) => clamp(i, COLUMNS[0], COLUMNS[1]);
  const x = (column: number) => (FIRST.x + column * PITCH) * k;
  const spotOf = (column: number, row: number) => at(FIRST.x + column * PITCH, FIRST.y + row * PITCH, HEIGHT);

  // the camera starts in the middle, as in the still picture
  let column = 5;
  let row = 0;
  let step = 1;
  let wait = STAY;
  /** The visitor chose this egg: take its picture on arrival. */
  let wish = false;
  const car = new Spring(x(column), 8, 0.8);
  const swing = new Spring(0, 13, 0.25);
  const drop = new Spring(0, 19, 0.35);
  const pop = new Spring(0, 21, 0.3);
  const views = cells.map(({ node }) => new Spring3(node.position, 28, 0.62));
  const hold = new Hold(camera.position);
  const at0 = camera.position.clone();

  /** The camera looks down from the front, so the first row is at the top of its pictures. */
  const cellAt = (picture: number) =>
    at(picture + (column - COLUMNS[0] - 2.5) * CELL.w, 2.172, 1.95 + ((ROWS - 1) / 2 - row) * CELL.h);
  cells.forEach(({ node, x: middle }) => node.position.copy(cellAt(middle)));

  const go = (i: number, j: number, click: boolean) => {
    if (i === column && j === row) return;
    column = i;
    row = j;
    pop.v += 5;
    if (click) sound('tick', 0.5);
  };
  const shoot = () => {
    drop.v -= 0.5;
    pop.v += 9;
    sound('shutter', 0.8);
  };

  return {
    handles: [
      {
        name: 'Move the camera over the eggs',
        at: camera.position,
        r: 0.22 * k,
        w: 0.27 * k,
        start: hold.start,
        move: hold.move,
        end: (touch) => {
          hold.end(touch);
          // it rolls on to the next egg in this direction
          const on = Math.round((car.x + touch.v.x * 0.14) / k / PITCH - FIRST.x / PITCH);
          go(clampColumn(on), row, true);
          wish = true;
          wait = STAY * 1.6;
        },
        tap: shoot,
      },
    ],
    update({ dt, hover, inside, pointer }) {
      hold.tick(dt);
      const before = car.v;
      if (hold.on) {
        const to = clamp(hold.to.x, x(COLUMNS[0]) - 0.05, x(COLUMNS[1]) + 0.05);
        car.rate = 26;
        car.step(dt, to);
        go(clampColumn(Math.round((car.x / k - FIRST.x) / PITCH)), row, true);
      } else {
        const near = hover && !inside ? pointer(-at0.z) : null;
        if (near) go(clampColumn(Math.round((near.x / k - FIRST.x) / PITCH)), row, false);
        else if (!still && (wait -= dt) < 0) {
          // along one row and back along the next
          wait = STAY;
          const end = column + step < COLUMNS[0] || column + step > COLUMNS[1];
          if (end) step = -step;
          go(end ? column : column + step, end ? 1 - Math.min(row, 1) : row, false);
        }
        car.rate = wish ? 11 : 6;
        car.ratio = wish ? 0.6 : 0.85;
        car.step(dt, x(column));
        if (wish && Math.abs(car.x - x(column)) < 0.012) {
          wish = false;
          shoot();
        }
      }
      // it hangs from the rail and swings when the carriage starts and stops
      if (dt > 0) swing.v += clamp((car.v - before) * -0.55, -0.5, 0.5);
      camera.position.set(car.x, rail.y + clamp(drop.step(dt, 0), -0.03, 0.03), rail.z);
      camera.rotation.z = clamp(swing.step(dt, 0), -0.22, 0.22);

      const p = clamp(pop.step(dt, 0), -0.25, 0.5);
      const odd = ODD.includes(`${column},${row}`);
      halo.visible = !odd;
      dull.visible = odd;
      for (const node of [halo, dull]) {
        node.position.copy(spotOf(column, row));
        node.scale.setScalar(size * (1 + p * 0.35));
      }
      cells.forEach(({ node, x: middle }, i) => {
        views[i]?.step(dt, cellAt(middle));
        node.scale.setScalar(size * (1 + p * 0.8));
      });
    },
    poke({ floor }) {
      const p = floor(HEIGHT * k);
      if (!p) return;
      const depth = (-p.z - 2.6 * (1 - k)) / k;
      const j = Math.round((depth - FIRST.y) / PITCH);
      if (j < 0 || j >= ROWS || Math.abs(p.x) > 1.05 * k) return;
      go(clampColumn(Math.round((p.x / k - FIRST.x) / PITCH)), j, true);
      wish = true;
      wait = STAY * 2;
    },
  };
};
