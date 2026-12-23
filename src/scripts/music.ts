/**
 * The music: piano, cellos and marimba in D major, 32 bars, played a little differently each time.
 * It is written to sound calm and capable: low instruments, an even pulse, a bass and a tune that
 * climb step by step and arrive, no words. Played note by note from recorded notes (sound.ts), so it
 * costs 350 KB instead of several megabytes.
 *
 * To change it: CHORDS is one chord per bar, the tunes are lists of notes, FORM says who plays when.
 */
export type Voice = 'piano' | 'cello' | 'marimba';
/** Plays one note `at` seconds (clock of the audio context) for `length` seconds. */
export type Player = (
  voice: Voice,
  midi: number,
  /** Decibels. */
  level: number,
  at: number,
  /** From −1 (left) to 1 (right). */
  pan: number,
  length: number,
) => void;

const BEAT = 60 / 84;
const BAR = 4 * BEAT;

/** Bass note, then the notes of the chord for the marimba, low to high (MIDI numbers). */
type Chord = [bass: number, ...notes: [number, number, number, number]];
const D: Chord = [38, 57, 62, 66, 69];
const D_F: Chord = [42, 57, 62, 66, 69];
const D_A: Chord = [45, 57, 62, 66, 69];
const EM: Chord = [40, 55, 59, 64, 67];
const G: Chord = [43, 55, 59, 62, 67];
const A: Chord = [45, 57, 61, 64, 69];
const A_D: Chord = [45, 57, 62, 64, 69];
const BM: Chord = [47, 59, 62, 66, 69];
const CHORDS: Record<'climb' | 'song', Chord[]> = {
  climb: [D, EM, D_F, G, A, BM, G, A],
  song: [BM, D_A, G, D_F, EM, G, A_D, A],
};

/** A tune: bar, beat, note, length in beats, and how loud (0 = normal, in decibels). */
type Tune = [bar: number, beat: number, midi: number, beats: number, accent?: number][];
/** The same short figure, one step higher every two bars. */
const RISE: Tune = [
  [0, 0, 62, 1.5],
  [0, 1.5, 64, 0.5, -3],
  [0, 2, 66, 2, -1],
  [1, 0, 67, 1.5],
  [1, 1.5, 66, 0.5, -3],
  [1, 2, 64, 1, -1],
  [1, 3, 59, 1, -3],
  [2, 0, 66, 1.5],
  [2, 1.5, 67, 0.5, -3],
  [2, 2, 69, 2, -1],
  [3, 0, 71, 1.5],
  [3, 1.5, 69, 0.5, -3],
  [3, 2, 67, 1, -1],
  [3, 3, 62, 1, -3],
  [4, 0, 69, 1.5],
  [4, 1.5, 71, 0.5, -3],
  [4, 2, 73, 2],
  [5, 0, 74, 2, 1],
  [5, 2, 71, 1, -1],
  [5, 3, 66, 1, -3],
];
/** Two endings: the first asks, the second leads on. */
const ASK: Tune = [
  ...RISE,
  [6, 0, 71, 1.5],
  [6, 1.5, 69, 0.5, -3],
  [6, 2, 67, 2, -1],
  [7, 0, 64, 2],
  [7, 2, 61, 2, -2],
];
const LEAD: Tune = [
  ...RISE,
  [6, 0, 67, 1.5],
  [6, 1.5, 69, 0.5, -3],
  [6, 2, 71, 1],
  [6, 3, 74, 1],
  [7, 0, 73, 3, 1],
  [7, 3, 69, 1, -3],
];
/** The cellos under the climbing bass, a tenth above it. */
const TENTHS: Tune = [54, 55, 57, 59, 61, 62, 59, 61].map((midi, bar) => [bar, 0, midi, 4]);
/** The tune of the cellos, and what the piano answers. */
const SONG: Tune = [
  [0, 0, 59, 3],
  [0, 3, 57, 1, -1],
  [1, 0, 62, 3],
  [1, 3, 64, 1, -1],
  [2, 0, 67, 2, 1],
  [2, 2, 62, 2],
  [3, 0, 66, 3],
  [3, 3, 64, 1, -1],
  [4, 0, 64, 3],
  [4, 3, 62, 1, -1],
  [5, 0, 59, 2],
  [5, 2, 62, 2],
  [6, 0, 64, 4],
  [7, 0, 61, 2],
  [7, 2, 57, 2, -1],
];
const ANSWER: Tune = [
  [0, 0, 74, 3, -2],
  [1, 2, 69, 1, -3],
  [1, 3, 74, 1, -2],
  [3, 2, 69, 1, -3],
  [3, 3, 74, 1, -2],
  [5, 2, 71, 1, -3],
  [5, 3, 74, 1, -2],
  [7, 2, 73, 1, -3],
  [7, 3, 76, 1, -2],
];
const ARRIVE: Tune = [
  [0, 0, 74, 4],
  [3, 2, 71, 2, -3],
  [5, 0, 74, 4, -3],
  [7, 2, 69, 2, -3],
];

/** Which of the four chord notes the marimba plays on each half beat; −1 is a rest. */
const FIGURES = [
  [0, 2, 1, 3, -1, 2, 1, 2],
  [0, 2, 3, 2, 1, -1, 3, 2],
  [0, 1, 2, -1, 3, 2, 1, 2],
];
/** Every eight bars rise and settle again (decibels). */
const SWELL = [0, 0, 0.5, 1, 1.5, 2, 1, 0];

/** Eight bars each. `octave`: the piano doubles its tune below. */
const FORM: { chords: 'climb' | 'song'; piano: Tune; cello: Tune; octave?: boolean }[] = [
  { chords: 'climb', piano: ASK, cello: TENTHS.slice(4) },
  { chords: 'climb', piano: LEAD, cello: TENTHS, octave: true },
  { chords: 'song', piano: ANSWER, cello: SONG },
  { chords: 'climb', piano: ARRIVE, cello: TENTHS },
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
    // the next time it begins with the tune, not in the middle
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
    const chord = section && CHORDS[section.chords][bar];
    if (!section || !chord) return;
    const swell = SWELL[bar] ?? 0;
    // people are never exactly on time, nor equally loud
    const hit = (voice: Voice, midi: number, level: number, beat: number, beats: number, pan: number) =>
      this.play(
        voice,
        midi,
        level + swell - Math.random(),
        start + beat * BEAT + Math.random() * 0.012,
        pan,
        beats * BEAT,
      );
    const [bass, ...notes] = chord;

    // the pulse
    const figure = FIGURES[(bar + Math.floor(count / 8)) % FIGURES.length] ?? [];
    figure.forEach((which, i) => {
      const midi = notes[which];
      if (midi !== undefined) hit('marimba', midi, i === 0 ? -20 : i % 2 ? -25 : -23, i / 2, 2, -0.35);
    });
    // the left hand of the piano: bass, octave, tenth, held to the end of the bar
    const tenth = notes.find((midi) => [3, 4].includes((midi - bass) % 12)) ?? notes[1];
    hit('piano', bass, -11, 0, 4, -0.1);
    hit('piano', bass + 12, -18, 1.5, 2.5, -0.1);
    hit('piano', tenth, -19, 3, 1, -0.05);

    for (const [on, beat, midi, beats, accent = 0] of section.piano) {
      if (on !== bar) continue;
      hit('piano', midi, -9 + accent, beat, beats, 0.1);
      // passing notes stay single, below they would be muddy
      if (section.octave && beats >= 1) hit('piano', midi - 12, -16 + accent, beat, beats, 0.05);
    }
    const leads = section.cello === SONG;
    for (const [on, beat, midi, beats, accent = 0] of section.cello)
      if (on === bar) hit('cello', midi, (leads ? -10 : -17) + accent, beat, beats, 0.3);
    // the lowest cellos hold the bass, from the middle of the first tune on
    if (count > 3) hit('cello', bass, -19, 0, 4, 0.2);
  }
}
