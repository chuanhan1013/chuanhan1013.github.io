/** The "Education & awards" and "Skills" rooms. */
import { logoFiles } from './logos';
import type { Award, Degree, SkillGroup } from './types';

export const education: Degree[] = [
  {
    period: 'Aug 2026–Dec 2027 (expected)',
    school: 'National University of Singapore',
    degree: 'M.Sc. in Robotics',
    logo: { src: logoFiles.nusFullColor, shape: 'wide' },
    details: ['Advanced Robotics Centre (ARC) · Prof. Marcelo H. Ang Jr.'],
  },
  {
    period: '2022–2026',
    school: 'National Taiwan University',
    degree: 'B.S. in Biomechatronics Engineering',
    logo: { src: logoFiles.ntuEmblem, shape: 'square' },
    details: [
      'GPA 3.75 / 4.3 · AI + Mechatronics & Control certificates',
      'Lab of Machine Learning and Machine Vision · Prof. Yan-Fu Kuo',
    ],
  },
];

export const awards: Award[] = [
  {
    title: 'Fu Bell Award',
    text: "NTU · department's top-ranked incoming student · 2022",
    logo: { src: logoFiles.ntuEmblem, alt: 'National Taiwan University emblem' },
  },
  {
    id: 'varsity',
    title: 'NTU Varsity Basketball',
    text: 'Varsity player, 2024–2025 · Department team captain, 2023–2025',
    logo: { src: logoFiles.ntuOwls, alt: 'National Taiwan University Owls basketball emblem' },
  },
];

/** Mirrors the CV's skill groups, with a few extra items for the web page. */
export const skills: SkillGroup[] = [
  {
    title: 'Robotics',
    items: [
      'ROS / ROS 2',
      'motion planning',
      'collision checking',
      'forward/inverse kinematics',
      'PID/PD control',
      'state machines',
    ],
  },
  {
    title: 'Robot Learning',
    items: [
      'reinforcement learning (RL)',
      'deep RL (DRL)',
      'PPO',
      'RL environment design',
      'PyTorch',
      'TensorFlow',
    ],
  },
  {
    title: 'Simulation',
    items: ['MuJoCo', 'Gazebo', 'CoppeliaSim', 'Isaac Gym', 'Isaac Lab', 'Gymnasium'],
  },
  {
    title: 'AI / Perception',
    items: ['OpenCV', 'NumPy', 'YOLO', 'CNNs', 'VLMs', 'sensor fusion', 'multimodal perception'],
  },
  {
    title: 'Software / Engineering',
    items: [
      'Python',
      'C/C++',
      'Java',
      'TypeScript/JavaScript',
      'React',
      'Linux',
      'Docker',
      'Git',
      'CI/CD',
      'automated testing',
      'AI coding agents (Claude Code, Codex)',
    ],
  },
  {
    title: 'Hardware / CAD',
    items: ['Raspberry Pi', 'Arduino', 'SolidWorks', '3D printing', 'mechatronic system integration'],
  },
  { title: 'Languages', items: ['Mandarin (native)', 'English'] },
];
