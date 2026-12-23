/**
 * DRAFT, for the owner to check: the greeting on the roof, and the questions a visitor can ask.
 * The answers repeat facts from the CV, the project pages and `availability` in site.ts; nothing here
 * may say more than those do.
 */
import { person } from './site';

export interface Question {
  q: string;
  /** One or two sentences, in the first person. */
  a: string;
  /** Where to look next: a room (a key from building.ts), and the words of that link. */
  links: { room: string; text: string }[];
}

/** Neutral while a robot stands in for the owner's own figure; with that one it can say its name. */
export const greeting = 'Hi. Pick a room to look inside, or ask me something.';
/** The answers are his, whoever sits on the roof. */
export const title = `Questions for ${person.name.split(' ')[0]}`;

export const questions: Question[] = [
  {
    q: 'When can you start?',
    a: 'With a full-time internship from May to December 2027, or a full-time role from mid-2028. I am based in Singapore.',
    links: [{ room: 'open', text: 'Get in touch' }],
  },
  {
    q: 'What do you do at A*STAR?',
    a: 'I integrate and test a robot that removes panels, from mapping and driving to manipulation with force feedback. I also improve how its cameras locate the targets.',
    links: [{ room: 'astar', text: 'Look into the A*STAR room' }],
  },
  {
    q: 'What is your research about?',
    a: 'At the Advanced Robotics Centre of NUS I work on a robot arm that reaches its goal while it keeps clear of moving obstacles. It is ongoing work, in simulation.',
    links: [{ room: 'drl', text: 'Look into the research room' }],
  },
  {
    q: 'Which project should I see first?',
    a: 'It depends on whom you are looking for. These three show different sides of my work.',
    links: [
      { room: 'astar', text: 'Robot arms: A*STAR' },
      { room: 'sata', text: 'Learned control: Quadruped Locomotion' },
      { room: 'han', text: 'AI engineering: HAN-Agents' },
    ],
  },
  {
    q: 'How do I reach you?',
    a: `By email: ${person.email}. The street door has my CV, GitHub and LinkedIn as well.`,
    links: [{ room: 'open', text: 'Go to the street door' }],
  },
];
