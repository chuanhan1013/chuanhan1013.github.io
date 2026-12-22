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
  themeColor: '#0a0a0b',
} as const;

export const nav: Link[] = [
  { label: 'Research', href: '#research' },
  { label: 'Projects', href: '#projects' },
  { label: 'Experience', href: '#experience' },
  { label: 'Education', href: '#education' },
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
  eyebrow: 'Robotics · Embodied AI',
  /** One plain line under the name. */
  tagline: 'I build robotic systems across perception, planning, and reliable autonomy.',
  /** Scannable facts instead of paragraphs. `live` marks the availability line. */
  facts: [
    {
      term: 'Now',
      value: 'M.Sc. Robotics at NUS · research at the Advanced Robotics Centre and A*STAR IAIC',
    },
    { term: 'Research', value: 'Deep RL for manipulator motion planning in dynamic environments' },
    { term: 'Based in', value: person.location },
    { term: 'Open to', value: 'Robotics, embodied AI and research engineering roles', live: true },
  ] as { term: string; value: string; live?: boolean }[],
  /** The live arm behind the page (src/arm). It is a demo, not the research method. */
  live: {
    model: '/assets/models/fr3.glb',
    poster: '/assets/media/stage/hero.webp',
    posterNarrow: '/assets/media/stage/hero-narrow.webp',
    hint: 'Live demo with a simple controller. Move the ball, the arm keeps clear.',
    hintTouch: 'Live demo with a simple controller. Tap to move the ball.',
  },
};

export const contact = {
  title: 'Get in touch',
  text: 'Based in Singapore. Open to robotics, embodied AI and research engineering roles.',
};

export const footer = {
  text: 'Robotics and embodied AI portfolio. Built with Astro.',
  links: [
    { label: 'Email', href: `mailto:${person.email}` },
    { label: 'GitHub', href: person.github },
    { label: 'LinkedIn', href: person.linkedin },
  ] satisfies Link[],
};
