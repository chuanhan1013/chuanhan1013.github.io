/** Organisation logos: official files only, in `public/assets/icons/`. */
import type { LogoMark } from './types';

const icon = (file: string) => `/assets/icons/${file}`;

export const logoFiles = {
  nusFullColor: icon('nus-fullcolor.jpg'),
  ntuEmblem: icon('ntu-emblem.webp'),
  /** Emblem of the NTU basketball team, as published by the university league (UBA). */
  ntuOwls: icon('ntu-owls.webp'),
} as const;

/** NUS vertical mark, used for the Advanced Robotics Centre. */
export const arcLogo: LogoMark = { src: icon('nus-vertical.jpg'), shape: 'portrait' };
export const mlmvLogo: LogoMark = { src: icon('mlmv-lab.png'), shape: 'square' };
export const chainseaLogo: LogoMark = { src: icon('chainsea-official.png'), shape: 'wide' };
/** A*STAR corporate logo, as used in the header of the IAIC site. */
export const astarLogo: LogoMark = { src: icon('astar-official.png'), shape: 'wide' };
