/**
 * The music: a small band of marimba, vibraphone and plucked bass in D major that plays a written
 * piece of 32 bars, a little differently each time. It is played note by note from eight recorded
 * notes (sound.ts), so it costs 100 KB instead of a sound file of several megabytes.
 *
 * To change it: CHORDS is one chord per bar, THEME and ANSWER are the tunes, FORM says who plays when.
 */
export type Voice = 'marimba' | 'vibes' | 'bass';
/** Plays one note `at` seconds (clock of the audio context); `level` in decibels, `pan` from −1 to 1. */
export type Player = (voice: Voice, midi: number, level: number, at: number, pan: number) => void;

const BEAT = 60 / 92;
const BAR = 4 * BEAT;

/** Bass note, then the notes of the chord for the marimba, low to high (MIDI numbers). */
type Chord = [bass: number, ...notes: [number, number, number, number]];
const D: Chord = [38, 62, 66, 69, 74];
const BM: Chord = [47, 62, 66, 69, 71];
const G: Chord = [43, 59, 62, 67, 71];
const A: Chord = [45, 59, 62, 64, 69];
const FSM: Chord = [42, 61, 64, 69, 73];
const EM: Chord = [40, 59, 62, 64, 67];
const CHORDS: Record<'a' | 'b', Chord[]> = {
  a: [D, BM, G, A, D, G, EM, A],
  b: [G, FSM, EM, A, BM, G, EM, A],
};

/** A tune: bar, beat, note, and how loud (0 = normal, in decibels). */
type Tune = [bar: number, beat: number, midi: number, accent?: number][];
const THEME: Tune = [
  [0, 0, 78],
  [0, 1.5, 76, -3],
  [0, 2, 74],
  [0, 3, 69, -2],
  [1, 0.5, 71],
  [1, 1.5, 74, -2],
  [1, 2.5, 78],
  [2, 0, 76],
  [2, 1, 74, -2],
  [2, 2, 71],
  [3, 0, 69],
  [3, 1.5, 76],
  [4, 0, 78],
  [4, 1.5, 76, -3],
  [4, 2, 74],
  [4, 3, 78, -2],
  [5, 0, 81],
  [5, 1.5, 78, -2],
  [5, 2.5, 76],
  [6, 0.5, 74],
  [6, 1.5, 71, -2],
  [6, 2.5, 74],
  [7, 0, 76],
];
const ANSWER: Tune = [
  [0, 0, 83],
  [0, 1.5, 81, -3],
  [0, 3, 78, -2],
  [1, 0.5, 81],
  [1, 2, 76, -2],
  [2, 0, 78],
  [2, 1.5, 76, -3],
  [2, 3, 74, -2],
  [3, 0, 76],
  [4, 0, 74],
  [4, 1.5, 78, -2],
  [4, 3, 81],
  [5, 0, 83],
  [5, 2, 81, -3],
  [6, 0, 78],
  [6, 1.5, 76, -2],
  [6, 2.5, 74],
  [7, 0, 76],
  [7, 2, 69, -3],
];
/** Which of the four chord notes the marimba plays on each half beat; −1 is a rest. */
const FIGURES = [
  [0, 2, 1, 3, -1, 2, 1, 2],
  [0, 2, 3, 2, 1, -1, 3, 2],
  [0, 1, 2, -1, 3, 2, 1, 2],
];

/** Eight bars each: harmony, tune, bass. */
const FORM: { part: 'a' | 'b'; tune?: Tune; bass: boolean }[] = [
  { part: 'a', tune: THEME, bass: true },
  { part: 'a', bass: true },
  { part: 'b', tune: ANSWER, bass: true },
  { part: 'a', bass: false },
];

export class Music {
  private timer: ReturnType<typeof setInterval> | undefined;
  private bar = 0;
  private due = 0;

  constructor(
    private readonly now: () => number,
    private readonly play: Player,
  ) {}

  start(): void {
    if (this.timer !== undefined) return;
    this.due = this.now() + 0.25;
    this.timer = setInterval(() => this.fill(), 400);
    this.fill();
  }
  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    // the next time it begins with the tune, not in the middle of a pause
    this.bar = 0;
  }
  /** Writes the bars that begin within the next seconds; the browser plays them on time by itself. */
  fill(ahead = 1.2): void {
    const now = this.now();
    // after a pause of the page: go on from here instead of catching up
    if (this.due < now) this.due = now + 0.1;
    while (this.due < now + ahead) {
      this.writeBar(this.bar, this.due);
      this.bar++;
      this.due += BAR;
    }
  }

  private writeBar(count: number, start: number): void {
    const round = count % (FORM.length * 8);
    const section = FORM[Math.floor(round / 8)];
    const bar = round % 8;
    const chord = section && CHORDS[section.part][bar];
    if (!section || !chord) return;
    // people are never exactly on time
    const at = (beat: number) => start + beat * BEAT + Math.random() * 0.012;
    const [bass, ...notes] = chord;

    const first = count === 0;
    const figure = FIGURES[(bar + Math.floor(count / 8)) % FIGURES.length] ?? [];
    figure.forEach((which, i) => {
      const midi = notes[which];
      if (midi === undefined) return;
      const accent = i === 0 ? 0 : i % 2 ? -5 : -3;
      this.play('marimba', midi, -13 + accent - (first ? 3 : 0) - Math.random() * 1.5, at(i / 2), -0.25);
    });
    if (section.bass) {
      this.play('bass', bass, -8, at(0), 0);
      if (bar % 2) this.play('bass', bass, -12, at(2.5), 0);
      if (bar === 7) this.play('bass', bass + 2, -13, at(3.5), 0);
    }
    for (const [on, beat, midi, accent = 0] of section.tune ?? [])
      if (on === bar) this.play('vibes', midi, -12 + accent - Math.random(), at(beat), 0.25);
    // without a tune the vibraphone only colours the chord
    if (!section.tune && bar % 2 === 0) {
      this.play('vibes', notes[3], -19, at(0), 0.25);
      this.play('vibes', notes[2] + 12, -20, at(0.06), 0.35);
    }
  }
}
