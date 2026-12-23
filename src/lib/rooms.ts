/** Rooms of the building with their project, label and link filled in; shared by pages and components. */
import { door, floors, type Floor, type Range, type RoomInfo } from '@/data/building';
import { getAllProjects, projectUrl, type ProjectEntry } from './projects';

export interface Room extends RoomInfo {
  name: string;
  href: string;
  /** Missing for the street door. */
  floor?: Floor;
  entry?: ProjectEntry;
}

/** Every room in walking order: top floor first, the street door last. */
export async function getRooms(): Promise<Room[]> {
  const projects = new Map((await getAllProjects()).map((entry) => [entry.id, entry]));

  const describe = (room: RoomInfo, floor?: Floor): Room => {
    const entry = room.project ? projects.get(room.project) : undefined;
    if (room.project && !entry) throw new Error(`Room "${room.key}": there is no project "${room.project}"`);
    const { glance, shortTitle, title } = entry?.data ?? {};
    const name = room.name ?? glance?.name ?? shortTitle ?? title;
    const href = entry ? projectUrl(entry) : room.href;
    if (!name || !href) throw new Error(`Room "${room.key}" needs a name and a link`);
    const label = { what: glance?.what, value: glance?.value, note: glance?.note };
    return {
      ...Object.fromEntries(Object.entries(label).filter(([, text]) => text)),
      ...room,
      name,
      href,
      ...(floor && { floor }),
      ...(entry && { entry }),
    };
  };

  return [...floors.flatMap((floor) => floor.rooms.map((room) => describe(room, floor))), describe(door)];
}

/** Inner width of a phone or tablet building per vw, and the gap between two of its 12 columns. */
const INNER_WIDTH = 96;
const GAP = 2;

/**
 * The part of a room that a window shows: its wide range if that fits into the shape of the window at
 * full room height, otherwise the range that must stay in view.
 */
export function rangeFor(room: RoomInfo, shape: number): Range {
  const { wide, keep, size } = room;
  if (!wide) return keep;
  const needed = ((wide[1] - wide[0]) / 2) * (size[0] / size[1]);
  return shape >= needed ? wide : keep;
}

/** Width divided by height of a window that is `columns` of 12 wide and `height` vw high. */
export const windowShape = ([columns, height]: [number, number]) =>
  ((INNER_WIDTH + GAP) * columns) / 12 / height - GAP / height;
