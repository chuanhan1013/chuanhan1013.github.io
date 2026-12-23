/**
 * The home page as a building in section: which room stands on which floor, and how its window is cut.
 *
 * To add a room, add one entry to a floor below and a still picture
 * (public/assets/building/still/<key>.webp). With a 3D set of the same key the room comes alive;
 * without one its window keeps the picture. Everything else (page, dock, Directory, room view)
 * follows from this file.
 */
import { person } from './site';

/** Horizontal range inside a room: -1 is the left wall, 1 the right wall. */
export type Range = [from: number, to: number];

export interface RoomInfo {
  /** Key of the 3D room, of its still picture and of the address `/#<key>`. */
  key: string;
  /** Inside of the room in metres: width, height. */
  size: [w: number, h: number];
  /** What the window must always show, and how much of the height it may cut off at the top (0–1). */
  keep: Range;
  cut: number;
  /** What it should show when it is wide enough for it. */
  wide?: Range;
  /** Columns (of 12) and height of the window (in vw): phones, then small tablets. */
  phone: [columns: number, height: number];
  tablet: [columns: number, height: number];
  /** Width on a laptop in metres, when it should differ from the room's own. */
  span?: number;

  /** What the room is about; exactly one of these. */
  project?: string;
  job?: string;
  award?: string;
  contact?: true;

  /** Label under the window. Projects fall back to their own `glance`. */
  name?: string;
  what?: string;
  /** Lab or employer, on the "Work & research" floor. */
  by?: string;
  value?: string;
  /** Follows the value; starts with "· " where the two would not read as one phrase. */
  note?: string;
  href?: string;
  /** false: the project's figures stay on its own page and are not repeated in the building. */
  figures?: false;
  /** Caveat to read inside, where the project's own `note` speaks about its page. */
  caveat?: string;
  /** What a visitor can do inside; "Tap" or "Click" is put in front of it. */
  play?: string;
}

export interface Floor {
  id: string;
  where: string;
  degree?: string;
  when: string;
  /** Height of the rooms in metres. */
  height: number;
  rooms: RoomInfo[];
}

export const floors: Floor[] = [
  {
    id: 'work',
    where: 'Work & research',
    when: '2024–Present',
    height: 2.62,
    rooms: [
      {
        key: 'astar',
        size: [4.6, 2.62],
        keep: [-0.24, 0.52],
        wide: [-0.75, 0.6],
        cut: 0.2,
        phone: [12, 48],
        tablet: [3, 24],
        job: 'astar',
        name: 'A*STAR',
        what: 'Automated panel removal',
        value: 'Intern',
        note: '· Nov 2026–Present',
        href: '#experience',
      },
      {
        key: 'drl',
        size: [5, 2.62],
        keep: [-0.36, 0.36],
        wide: [-0.5, 0.75],
        cut: 0.18,
        phone: [4, 47],
        tablet: [3, 24],
        project: 'dynamic-manipulator-planning',
        by: 'NUS ARC',
        value: 'Ongoing',
        note: '· simulation',
        caveat: 'Research in progress: unpublished results are not shown.',
        play: 'near the arm: it keeps clear',
      },
      {
        key: 'han',
        size: [4.4, 2.62],
        keep: [-0.37, 0.46],
        wide: [-0.75, 0.46],
        cut: 0.1,
        phone: [4, 47],
        tablet: [3, 24],
        project: 'han-agents',
        by: 'ChainSea',
        note: '· first tests',
      },
      {
        key: 'egg',
        size: [3, 2.12],
        span: 3.7,
        keep: [-0.52, 0.32],
        wide: [-0.52, 0.55],
        cut: 0.26,
        phone: [4, 47],
        tablet: [3, 24],
        project: 'visual-thermal-fertility',
        by: 'NTU lab',
        what: 'Visible + thermal imaging',
      },
    ],
  },
  {
    id: 'nus',
    where: 'NUS',
    degree: 'M.Sc. in Robotics',
    when: 'Aug 2026–Dec 2027 (expected)',
    height: 2.36,
    rooms: [
      {
        key: 'vla',
        size: [4.2, 2.36],
        keep: [-0.18, 0.24],
        wide: [-0.66, 0.24],
        cut: 0.16,
        phone: [7, 36],
        tablet: [7, 23],
        project: 'humanoid-vla',
        what: 'G1 follows text instructions',
        caveat: 'Evaluated in MuJoCo, with simplified object handling.',
      },
      {
        key: 'stomp',
        size: [3.4, 2.36],
        keep: [-0.52, 0.46],
        cut: 0.24,
        phone: [5, 36],
        tablet: [5, 23],
        project: 'stomp-constrained-planning',
        what: 'Arm keeps a cup upright',
        note: 'collision-free, sim',
      },
      {
        key: 'catch',
        size: [3.4, 2.36],
        keep: [-0.4, 0.4],
        wide: [-0.72, 0.4],
        cut: 0.1,
        phone: [4, 47],
        tablet: [4, 25],
        project: 'catchpoint',
        what: 'Safety for a walking aid',
        play: 'to push the walker',
      },
      {
        key: 'safe',
        size: [3.6, 2.36],
        keep: [-0.43, 0.36],
        wide: [-0.43, 0.68],
        cut: 0.04,
        phone: [4, 47],
        tablet: [4, 25],
        project: 'g1-safe-pipeline',
        what: 'Safety gate for LLM motion',
        play: 'to send an unsafe command',
      },
      {
        key: 'avoid',
        size: [3.4, 2.36],
        keep: [-0.44, 0.44],
        wide: [-0.75, 0.44],
        cut: 0.22,
        phone: [4, 47],
        tablet: [4, 25],
        project: 'fr3avoid',
        what: 'RL arm dodges a moving ball',
        value: 'Simulation',
        note: '· team of 2',
        figures: false,
        play: 'to aim the ball at the arm',
      },
    ],
  },
  {
    id: 'ntu',
    where: 'NTU',
    degree: 'B.S. in Biomechatronics Engineering',
    when: '2022–2026',
    height: 2.12,
    rooms: [
      {
        key: 'sata',
        size: [3.2, 2.12],
        keep: [-0.32, 0.42],
        wide: [-0.32, 0.45],
        cut: 0.2,
        phone: [12, 40],
        tablet: [7, 19],
        project: 'sata-locomotion',
        name: 'Quadruped Locomotion',
        what: 'Paper reproduction, Isaac Lab port',
      },
      {
        key: 'clean',
        size: [2.7, 2.12],
        keep: [-0.5, 0.28],
        wide: [-0.5, 0.62],
        cut: 0.4,
        phone: [5, 33],
        tablet: [5, 19],
        project: 'cleaning-robot',
        what: 'Vision-guided vacuum',
      },
      {
        key: 'tri',
        size: [2.7, 2.12],
        span: 2.9,
        keep: [-0.4, 0.1],
        wide: [-0.4, 0.7],
        cut: 0.26,
        phone: [7, 33],
        tablet: [4, 19],
        project: 'triathlon-robot',
        name: 'Amphibious Tracked Robot',
        what: 'Tracks for four terrains',
      },
      {
        key: 'shot',
        size: [3, 2.12],
        keep: [-0.46, 0.64],
        wide: [-0.55, 0.64],
        cut: 0.2,
        phone: [6, 33],
        tablet: [4, 19],
        project: 'basketball-sensing',
        what: 'Wearable shot sensors',
        play: 'to shoot',
      },
      {
        key: 'court',
        size: [3.4, 2.12],
        keep: [-0.08, 0.8],
        wide: [-0.45, 0.8],
        cut: 0.18,
        phone: [6, 33],
        tablet: [4, 19],
        award: 'varsity',
        name: 'NTU Varsity Basketball',
        what: 'Representative player',
        value: '2024–2025',
        href: '#education',
        play: 'to bounce the ball',
      },
    ],
  },
];

/** The street door on the ground floor. It is a room like the others, beside the bell panel. */
export const door: RoomInfo = {
  key: 'open',
  size: [4, 2.62],
  keep: [0.08, 0.64],
  wide: [-0.4, 0.64],
  cut: 0.14,
  phone: [12, 64],
  tablet: [5, 40],
  contact: true,
  name: 'Get in touch',
  href: `mailto:${person.email}`,
};
