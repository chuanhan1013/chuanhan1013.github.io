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
  /** What it should show when it is wide enough for it. Both ranges follow from the plan of the set. */
  wide?: Range;
  /** The same for the window on laptops, where that is much narrower than the room. */
  laptop?: Range;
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
  /** What a visitor can do inside, with a finger or a mouse. */
  play?: string;

  /** Its light is on when the visitor arrives, and its label says more. The others wake up on the way. */
  lit?: true;
  /** Key of the room to see next, for somebody who liked this one. */
  next?: string;
}

export interface Floor {
  id: string;
  where: string;
  degree?: string;
  when: string;
  /** Height of the rooms in metres. */
  height: number;
  /** Share of that height (0–1) that every window keeps on a low laptop screen; the rest is ceiling. */
  least: number;
  rooms: RoomInfo[];
}

export const floors: Floor[] = [
  {
    id: 'work',
    where: 'Work & research',
    when: '2024–Present',
    height: 2.62,
    least: 0.86,
    rooms: [
      {
        key: 'astar',
        size: [4.6, 2.62],
        keep: [-0.42, 0.14],
        wide: [-0.52, 0.42],
        cut: 0.28,
        phone: [12, 48],
        tablet: [3, 24],
        job: 'astar',
        name: 'A*STAR',
        what: 'Automated panel removal',
        value: 'Intern',
        note: '· Nov 2026–Present',
        href: '#experience',
        play: 'Tap a screw',
        next: 'drl',
        lit: true,
      },
      {
        key: 'drl',
        size: [5, 2.62],
        keep: [-0.39, 0.39],
        wide: [-0.52, 0.52],
        cut: 0.18,
        phone: [12, 46],
        tablet: [3, 24],
        project: 'dynamic-manipulator-planning',
        by: 'NUS ARC',
        value: 'Ongoing',
        note: '· simulation',
        caveat: 'Research in progress: unpublished results are not shown.',
        play: 'Throw a ball at the arm',
        next: 'avoid',
        lit: true,
      },
      {
        key: 'han',
        size: [4.4, 2.62],
        keep: [-0.39, 0.5],
        wide: [-0.54, 0.65],
        cut: 0.1,
        phone: [6, 36],
        tablet: [3, 24],
        project: 'han-agents',
        by: 'ChainSea',
        note: '· first tests',
        play: 'Start a task on a screen',
        next: 'safe',
      },
      {
        key: 'egg',
        size: [4, 2.62],
        keep: [-0.49, 0.49],
        wide: [-0.66, 0.66],
        cut: 0.1,
        phone: [6, 36],
        tablet: [3, 24],
        project: 'visual-thermal-fertility',
        by: 'NTU lab',
        what: 'Visible + thermal imaging',
        play: 'Slide the camera along the rail',
        next: 'clean',
      },
    ],
  },
  {
    id: 'nus',
    where: 'NUS',
    degree: 'M.Sc. in Robotics',
    when: 'Aug 2026–Dec 2027 (expected)',
    height: 2.36,
    least: 0.86,
    rooms: [
      {
        key: 'vla',
        size: [4.2, 2.36],
        span: 4.0,
        keep: [-0.6, 0.68],
        wide: [-0.8, 0.7],
        cut: 0.02,
        phone: [7, 36],
        tablet: [7, 28],
        project: 'humanoid-vla',
        what: 'G1 follows text instructions',
        caveat: 'Evaluated in MuJoCo, with simplified object handling.',
        play: 'Give it one of the commands',
        next: 'safe',
      },
      {
        key: 'stomp',
        size: [3.4, 2.36],
        keep: [-0.52, 0.52],
        wide: [-0.69, 0.69],
        cut: 0.24,
        phone: [5, 36],
        tablet: [5, 28],
        project: 'stomp-constrained-planning',
        what: 'Arm keeps a cup upright',
        note: 'clear paths, sim',
        caveat: 'MATLAB simulation of kinematic paths only, with no dynamics.',
        play: 'Move the cup along its path',
        next: 'drl',
      },
      {
        key: 'catch',
        size: [3.4, 2.36],
        span: 3.8,
        keep: [-0.58, 0.46],
        wide: [-0.79, 0.6],
        cut: 0.1,
        phone: [12, 50],
        tablet: [4, 25],
        project: 'catchpoint',
        what: 'Safety for a walking aid',
        play: 'Push the walker sideways',
        next: 'safe',
        lit: true,
      },
      {
        key: 'safe',
        size: [3.6, 2.36],
        keep: [-0.34, 0.64],
        wide: [-0.51, 0.8],
        cut: 0.04,
        phone: [6, 40],
        tablet: [4, 25],
        project: 'g1-safe-pipeline',
        what: 'Safety gate for LLM motion',
        play: 'Send an unsafe command',
        next: 'vla',
      },
      {
        key: 'avoid',
        size: [3.4, 2.36],
        span: 3.2,
        keep: [-0.49, 0.55],
        wide: [-0.79, 0.6],
        cut: 0.22,
        phone: [6, 40],
        tablet: [4, 25],
        project: 'fr3avoid',
        what: 'RL arm dodges a moving ball',
        value: 'Simulation',
        note: '· team of 2',
        figures: false,
        play: 'Throw the ball at the arm',
        next: 'stomp',
      },
    ],
  },
  {
    id: 'ntu',
    where: 'NTU, Taiwan',
    degree: 'B.S. in Biomechatronics Engineering',
    when: '2022–2026',
    height: 2.12,
    least: 0.79,
    rooms: [
      {
        key: 'sata',
        size: [3.2, 2.12],
        keep: [-0.5, 0.5],
        wide: [-0.66, 0.66],
        cut: 0.2,
        phone: [7, 36],
        tablet: [7, 27],
        project: 'sata-locomotion',
        name: 'Quadruped Locomotion',
        what: 'Paper reproduction, Isaac Lab port',
        play: 'Push the dog',
        next: 'catch',
      },
      {
        key: 'clean',
        size: [2.7, 2.12],
        keep: [-0.56, 0.62],
        wide: [-0.72, 0.85],
        cut: 0.4,
        phone: [5, 36],
        tablet: [5, 27],
        project: 'cleaning-robot',
        what: 'Vision-guided vacuum',
        play: 'Lead the robot, or drop litter on the floor',
        next: 'tri',
      },
      {
        key: 'tri',
        size: [2.7, 2.12],
        span: 2.9,
        keep: [-0.53, 0.65],
        wide: [-0.73, 0.84],
        cut: 0.26,
        phone: [4, 40],
        tablet: [4, 19],
        project: 'triathlon-robot',
        name: 'Amphibious Tracked Robot',
        what: 'Tracks for four terrains',
        play: 'Drive the robot into the water',
        next: 'clean',
      },
      {
        key: 'shot',
        size: [3, 2.12],
        keep: [-0.6, 0.46],
        wide: [-0.89, 0.53],
        cut: 0.2,
        phone: [4, 40],
        tablet: [4, 19],
        project: 'basketball-sensing',
        what: 'Wearable shot sensors',
        play: 'Flick the ball at the hoop',
        next: 'court',
      },
      {
        key: 'court',
        size: [3.4, 2.12],
        keep: [-0.62, 0.31],
        wide: [-0.78, 0.46],
        cut: 0.18,
        phone: [4, 40],
        tablet: [4, 19],
        award: 'varsity',
        name: 'NTU Varsity Basketball',
        what: 'Representative player',
        value: '2024–2025',
        href: '#education',
        play: 'Tap for a trick, or throw the ball',
        next: 'shot',
      },
    ],
  },
];

/**
 * Rooms on the ground floor with text on their walls (components/HallText.astro). On the page `id` is
 * their address; in the room view they are stops between the last project and the street door.
 */
export interface Hall {
  id: 'experience' | 'education' | 'skills';
  title: string;
}
export const halls: Hall[] = [
  { id: 'experience', title: 'Experience' },
  { id: 'education', title: 'Education & awards' },
  { id: 'skills', title: 'Skills' },
];
/** Key and address of a hall in the room view, where `#experience` already means the place on the page. */
export const hallKey = (hall: Hall) => `hall-${hall.id}`;

/** The street door on the ground floor. It is a room like the others, beside the bell panel. */
export const door: RoomInfo = {
  key: 'open',
  size: [3, 2.12],
  keep: [-0.26, 0.8],
  wide: [-0.47, 0.95],
  laptop: [-0.05, 0.95],
  cut: 0.14,
  phone: [12, 64],
  tablet: [5, 40],
  contact: true,
  name: 'Get in touch',
  href: `mailto:${person.email}`,
};
