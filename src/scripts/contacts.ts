/**
 * The sound of every contact in the rooms: short bursts of filtered noise (wood, cloth, water), a
 * falling low tone where something has weight, and marimba notes in D major where something is
 * achieved. Made by the browser, so there is nothing to load. sound.ts plays them.
 */
import type { Contact } from '../building/acts';

/** Noise through a filter that moves from one pitch (Hz) to another; `swell`: seconds until it is loudest. */
export interface Noise {
  from: number;
  to: number;
  seconds: number;
  db: number;
  swell?: number;
  delay?: number;
}
/** A tone that falls or stays; together, several make metal. */
export interface Tone {
  from: number;
  to: number;
  seconds: number;
  db: number;
}
interface Recipe {
  noise?: Noise[];
  tone?: Tone[];
  /** Marimba: MIDI number, decibels, delay in seconds. */
  notes?: [midi: number, db: number, delay: number][];
}

export const CONTACTS: Record<Contact, Recipe> = {
  grab: { noise: [{ from: 1500, to: 900, seconds: 0.05, db: -14 }] },
  release: { noise: [{ from: 900, to: 1400, seconds: 0.05, db: -19 }] },
  bounce: {
    tone: [{ from: 170, to: 78, seconds: 0.16, db: -10 }],
    noise: [{ from: 900, to: 300, seconds: 0.05, db: -17 }],
  },
  thump: {
    tone: [{ from: 105, to: 48, seconds: 0.2, db: -10 }],
    noise: [{ from: 500, to: 180, seconds: 0.08, db: -17 }],
  },
  click: { noise: [{ from: 3600, to: 2600, seconds: 0.025, db: -12 }], notes: [[81, -24, 0]] },
  tick: { noise: [{ from: 4800, to: 3800, seconds: 0.018, db: -13 }] },
  shutter: {
    noise: [
      { from: 3200, to: 2200, seconds: 0.03, db: -9 },
      { from: 2200, to: 1500, seconds: 0.045, db: -11, delay: 0.07 },
    ],
  },
  done: {
    notes: [
      [74, -10, 0],
      [81, -11, 0.11],
    ],
  },
  press: { noise: [{ from: 1300, to: 700, seconds: 0.03, db: -20 }], notes: [[62, -15, 0]] },
  whoosh: { noise: [{ from: 380, to: 1100, seconds: 0.32, db: -18, swell: 0.13 }] },
  launch: {
    noise: [{ from: 500, to: 1700, seconds: 0.36, db: -16, swell: 0.07 }],
    tone: [{ from: 90, to: 150, seconds: 0.14, db: -14 }],
  },
  net: { noise: [{ from: 2600, to: 4200, seconds: 0.26, db: -15, swell: 0.05 }] },
  rim: {
    tone: [
      { from: 415, to: 412, seconds: 0.5, db: -20 },
      { from: 1130, to: 1126, seconds: 0.34, db: -24 },
      { from: 2240, to: 2236, seconds: 0.18, db: -29 },
    ],
    noise: [{ from: 1800, to: 900, seconds: 0.04, db: -18 }],
  },
  belt: { noise: [{ from: 420, to: 620, seconds: 0.22, db: -23, swell: 0.08 }] },
  reject: {
    noise: [{ from: 700, to: 1500, seconds: 0.14, db: -18, swell: 0.03 }],
    notes: [
      [57, -14, 0],
      [54, -15, 0.1],
    ],
  },
  splash: {
    noise: [
      { from: 1700, to: 480, seconds: 0.42, db: -15, swell: 0.02 },
      { from: 3400, to: 2000, seconds: 0.2, db: -24, swell: 0.03, delay: 0.09 },
    ],
  },
  steps: {
    tone: [{ from: 130, to: 80, seconds: 0.07, db: -15 }],
    noise: [{ from: 1000, to: 500, seconds: 0.04, db: -19 }],
  },
  door: {
    tone: [{ from: 120, to: 62, seconds: 0.24, db: -11 }],
    noise: [{ from: 650, to: 260, seconds: 0.16, db: -18 }],
    notes: [[50, -14, 0.02]],
  },
  drill: {
    tone: [
      { from: 196, to: 294, seconds: 0.8, db: -24 },
      { from: 588, to: 882, seconds: 0.8, db: -32 },
    ],
    noise: [
      { from: 1500, to: 2300, seconds: 0.8, db: -33, swell: 0.12 },
      { from: 2600, to: 1800, seconds: 0.04, db: -16 },
    ],
  },
  clink: {
    tone: [
      { from: 2350, to: 2346, seconds: 0.22, db: -27 },
      { from: 3720, to: 3716, seconds: 0.13, db: -31 },
    ],
    noise: [{ from: 4200, to: 3400, seconds: 0.02, db: -18 }],
  },
  suck: {
    noise: [
      { from: 600, to: 2300, seconds: 0.17, db: -19, swell: 0.09 },
      { from: 3000, to: 3600, seconds: 0.02, db: -23, delay: 0.13 },
    ],
  },
};
