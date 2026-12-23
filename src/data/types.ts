/**
 * Content types. Project/media types are inferred from the Zod schemas in `schemas.ts`
 * (shared with the content collection); the rest are plain interfaces for `src/data/*.ts`.
 */
import type { LogoMark } from './schemas';

export type { Link, LogoMark, MediaItem, ProjectData, TechChip } from './schemas';

export interface Job {
  /** Set when a room of the building shows this job. */
  id?: string;
  /** Periods, separated by " · ". */
  when: string;
  role: string;
  title: string;
  logo: LogoMark;
  /** Official site; the title links to it. */
  url: string;
  text: string;
}

export interface Degree {
  period: string;
  school: string;
  degree: string;
  logo: LogoMark;
  details: string[];
}

export interface Award {
  /** Set when a room of the building shows this award. */
  id?: string;
  title: string;
  text: string;
  logo: { src: string; alt: string };
}

export interface SkillGroup {
  title: string;
  items: string[];
}
