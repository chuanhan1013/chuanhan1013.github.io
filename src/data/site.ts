/** Identity, contact details and page-level copy shared by the portfolio and the CV. */
import type { IconName } from '@/lib/icon-names';
import type { Link } from './types';

export const person = {
  name: 'Chuan-Han Li',
  location: 'Singapore',
  email: 'chuanhan1013@gmail.com',
  website: 'https://chuanhan1013.github.io',
  github: 'https://github.com/chuanhan1013',
  linkedin: 'https://linkedin.com/in/chuanhan-li',
} as const;

/** The CV as a page, and the same text as a file (made by `npm run cv:pdf`). */
export const cvLinks = { page: '/cv.html', pdf: '/assets/chuan-han-li-cv.pdf' } as const;

/**
 * When and for what I can be hired: `short` stands on the roof, `open` in the CV, `full` elsewhere.
 * The dates stand in guide.ts as well.
 */
const open = 'Open to a full-time internship from May to December 2027, and a full-time role from mid-2028';
export const availability = {
  short:
    'Based in Singapore. Open to a full-time internship, May to December 2027, and a full-time role from mid-2028.',
  open: `${open}.`,
  full: `Based in Singapore. ${open}, in robotics, embodied AI and research engineering.`,
  /** The first thing recruiters in Singapore have to know. The same is said in guide.ts. */
  pass: 'The internship is for course credit, on a student pass. A full-time role after graduation needs a work pass.',
} as const;

export const seo = {
  title: 'Chuan-Han Li — Robotics & Embodied AI',
  description:
    'Chuan-Han Li — Robotics, embodied AI, motion planning, multimodal perception, and reliable autonomy.',
  ogDescription:
    'Research and engineering portfolio in robotics, embodied AI, motion planning, multimodal perception, and AI engineering.',
  /** Colour of the browser's own bars: the top of the sky. */
  themeColor: '#c6c8c3',
} as const;

/** Ground-floor rooms, in page order. */
export const nav = [
  { label: 'Experience', href: '#experience' },
  { label: 'Education', href: '#education' },
  { label: 'Skills', href: '#skills' },
  { label: 'Contact', href: '#contact' },
] satisfies Link[];

export const profile = {
  avatar: { src: '/assets/media/profile-chuanhan.jpg', alt: 'Chuan-Han Li' },
  /** One line each. */
  role: ['Robotics research intern at A*STAR,', 'M.Sc. Robotics at NUS'],
  links: [
    { icon: 'mail', label: 'Email', href: `mailto:${person.email}`, text: person.email },
    { icon: 'github', label: 'GitHub', href: person.github, external: true, text: 'github.com/chuanhan1013' },
    {
      icon: 'linkedin',
      label: 'LinkedIn',
      href: person.linkedin,
      external: true,
      text: 'linkedin.com/in/chuanhan-li',
    },
  ] satisfies (Link & { icon: IconName; text: string })[],
};

export const contactTitle = 'Contact';

export const footer = {
  credits:
    'The rooms are illustrations. Robot models: Unitree, Franka, Universal Robots, via MuJoCo Menagerie.',
};
