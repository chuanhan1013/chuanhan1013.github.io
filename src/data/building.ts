/**
 * The home page as a building in section: which room stands on which floor.
 * Floors are places and periods, newest on top, so the building reads like a résumé.
 */
import { person } from './site';

export interface RoomInfo {
  /** Key of the 3D room (public/assets/building/building.json). */
  key: string;
  /** Interior size of the model; its proportions set the shape of the window. */
  w: number;
  h: number;
  /** Project id for rooms that show a project. */
  project?: string;
  /** Text for rooms that are not projects, or a shorter line than the project's own `glance`. */
  name?: string;
  what?: string;
  value?: string;
  note?: string;
  href?: string;
  /** What a visitor can do inside. */
  play?: string;
}
export interface Floor {
  id: string;
  /** Period, then place: the two things to know about a floor. */
  when: string;
  where: string;
  rooms: RoomInfo[];
}

const top = { w: 4.38, h: 2.62 };
const mid = { w: 3.48, h: 2.36 };
const low = { w: 2.88, h: 2.12 };

export const floors: Floor[] = [
  {
    id: 'now',
    when: 'Now',
    where: 'Research & work',
    rooms: [
      {
        key: 'drl',
        ...top,
        project: 'dynamic-manipulator-planning',
        play: 'Move a finger or the pointer through the room: the arm keeps clear.',
      },
      {
        key: 'astar',
        ...top,
        name: 'A*STAR',
        what: 'Automated panel removal',
        value: 'Intern',
        note: 'Nov 2026–Present',
        href: '#experience',
      },
      { key: 'han', ...top, project: 'han-agents', play: 'Click to spin the chair.' },
      {
        key: 'open',
        ...top,
        name: 'Open to roles',
        what: 'Robotics, embodied AI, research',
        value: 'Email me',
        href: `mailto:${person.email}`,
      },
    ],
  },
  {
    id: 'nus',
    when: 'Fall 2026',
    where: 'NUS',
    rooms: [
      { key: 'vla', ...mid, project: 'humanoid-vla', what: 'G1 follows text instructions' },
      { key: 'catch', ...mid, project: 'catchpoint', what: 'Safety for a walking aid', play: 'Click to push the walker.' },
      { key: 'avoid', ...mid, project: 'fr3avoid', what: 'RL arm dodges a moving ball', play: 'The ball follows you. Try to touch the arm.' },
      { key: 'safe', ...mid, project: 'g1-safe-pipeline', what: 'Safety gate for LLM motion', play: 'Click to send an unsafe command.' },
      { key: 'stomp', ...mid, project: 'stomp-constrained-planning', what: 'Arm keeps a cup upright' },
    ],
  },
  {
    id: 'ntu',
    when: '2022–2026',
    where: 'NTU',
    rooms: [
      { key: 'sata', ...low, project: 'sata-locomotion', what: 'Quadruped RL, Isaac Lab' },
      { key: 'egg', ...low, project: 'visual-thermal-fertility', what: 'Visible + thermal imaging' },
      { key: 'shot', ...low, project: 'basketball-sensing', what: 'Wearable shot sensors', play: 'Click to shoot.' },
      {
        key: 'court',
        ...low,
        name: 'NTU Varsity Basketball',
        what: 'Representative player',
        value: '2024–2025',
        href: '#education',
        play: 'Click to bounce the ball.',
      },
      { key: 'clean', ...low, project: 'cleaning-robot', what: 'Vision-guided vacuum' },
      { key: 'tri', ...low, project: 'triathlon-robot', what: 'Tracks for four terrains' },
    ],
  },
];
