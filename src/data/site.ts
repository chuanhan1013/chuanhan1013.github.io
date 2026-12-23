/** Identity, contact details and page-level copy shared by the portfolio and the CV. */
import type { IconName } from '@/lib/icons';
import type { Link } from './types';

export const person = {
  name: 'Chuan-Han Li',
  location: 'Singapore',
  email: 'chuanhan1013@gmail.com',
  website: 'https://chuanhan1013.github.io',
  github: 'https://github.com/chuanhan1013',
  linkedin: 'https://linkedin.com/in/chuanhan-li',
} as const;

export const seo = {
  title: 'Chuan-Han Li — Robotics & Embodied AI',
  description:
    'Chuan-Han Li — Robotics, embodied AI, motion planning, multimodal perception, and reliable autonomy.',
  ogDescription:
    'Research and engineering portfolio in robotics, embodied AI, motion planning, multimodal perception, and AI engineering.',
  themeColor: '#cfd7da',
} as const;

export const nav: Link[] = [
  { label: 'Projects', href: '#projects' },
  { label: 'Experience', href: '#experience' },
  { label: 'Education', href: '#education' },
  { label: 'Skills', href: '#skills' },
];

export const profile = {
  avatar: { src: '/assets/media/profile-chuanhan.jpg', alt: 'Chuan-Han Li' },
  role: 'M.Sc. Robotics · National University of Singapore',
  links: [
    { icon: 'mail', label: 'Email', href: `mailto:${person.email}` },
    { icon: 'github', label: 'GitHub', href: person.github, external: true },
    { icon: 'linkedin', label: 'LinkedIn', href: person.linkedin, external: true },
  ] satisfies (Link & { icon: IconName })[],
};

export const hero = {
  /** Where I am now; the building below holds the rest. */
  role: 'Robotics research intern at A*STAR, M.Sc. Robotics at NUS',
  tagline: 'I build robotic systems across perception, planning, and reliable autonomy.',
};

export const contact = {
  title: 'Get in touch',
  text: 'Based in Singapore. Open to robotics, embodied AI and research engineering roles.',
};

export const footer = {
  text: 'Robot models: Unitree, Franka, Universal Robots, via MuJoCo Menagerie.',
  links: [
    { label: 'Email', href: `mailto:${person.email}` },
    { label: 'GitHub', href: person.github },
    { label: 'LinkedIn', href: person.linkedin },
  ] satisfies Link[],
};
