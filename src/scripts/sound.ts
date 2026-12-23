/**
 * Sound, off until the visitor switches it on. The building is a marimba: every room has one note
 * of a D major pentatonic scale, low on the lowest floor and high under the roof, so whatever the
 * visitor does is in tune. This module and its files are loaded with the first click on the switch.
 *
 * Samples: Marimba from the Versilian Community Sample Library (CC0), four notes, 30 KB together.
 * In between, a note is played a little faster or slower.
 */
import type { ShakeEvent } from '../building/handshake';

const BASE = '/assets/sound/marimba-';
/** The recorded notes, as MIDI numbers. */
const SAMPLES: [file: string, note: number][] = [
  ['g3', 55],
  ['f4', 65],
  ['c5', 72],
  ['g5', 79],
];
const SCALE = [0, 2, 4, 7, 9];
const LOWEST = 50; // D3
const note = (step: number) => LOWEST + 12 * Math.floor(step / 5) + (SCALE[step % 5] ?? 0);
const level = (decibels: number) => 10 ** (decibels / 20);
/** D major, for the handshake. */
const STROKES = [69, 71, 74];
const CHORD = [62, 69, 78, 86];

export class Sound {
  on = false;
  private readonly out: GainNode;
  private readonly samples: { note: number; buffer: AudioBuffer }[] = [];
  private readonly steps: Map<string, number>;
  private readonly noise: AudioBuffer;
  private motors: { gain: GainNode; pitch: AudioParam[] } | undefined;
  private lastLamp = 0;
  private lastHover = 0;
  private strokes = 0;

  /** `rooms` from the lowest floor to the top, each floor from left to right. */
  constructor(
    private readonly context: AudioContext,
    rooms: string[],
  ) {
    const out = context.createGain();
    this.out = out;
    this.steps = new Map(rooms.map((key, i) => [key, i]));
    // several notes at once must not clip
    const limit = context.createDynamicsCompressor();
    limit.threshold.value = -18;
    limit.ratio.value = 3;
    out.gain.value = 0;
    out.connect(limit).connect(context.destination);
    this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    document.addEventListener('visibilitychange', () => this.fade());
  }

  async toggle(): Promise<boolean> {
    // loaded first: when that fails, the sound stays off and the next click tries again
    if (!this.samples.length) await this.load();
    this.on = !this.on;
    this.fade();
    if (this.on) {
      this.play(note(5), -20);
      this.play(note(7), -20, 0.09);
    }
    return this.on;
  }
  private fade(): void {
    this.out.gain.setTargetAtTime(this.on && !document.hidden ? 0.8 : 0, this.context.currentTime, 0.04);
  }
  private async load(): Promise<void> {
    const buffers = await Promise.all(
      SAMPLES.map(async ([file]) => {
        const response = await fetch(`${BASE}${file}.mp3`);
        if (!response.ok) throw new Error(`${file}: ${response.status}`);
        return this.context.decodeAudioData(await response.arrayBuffer());
      }),
    );
    buffers.forEach((buffer, i) => this.samples.push({ note: SAMPLES[i]?.[1] ?? 0, buffer }));
  }

  // ---------------------------------------------------------------- the instrument

  private play(midi: number, decibels: number, delay = 0, pan = 0): void {
    const { context, samples } = this;
    const nearest = [...samples].sort((a, b) => Math.abs(a.note - midi) - Math.abs(b.note - midi))[0];
    if (!this.on || !nearest) return;
    const source = context.createBufferSource();
    source.buffer = nearest.buffer;
    source.playbackRate.value = 2 ** ((midi - nearest.note) / 12);
    source.connect(this.channel(decibels, pan));
    source.start(context.currentTime + delay);
  }
  private channel(decibels: number, pan: number): GainNode {
    const gain = this.context.createGain();
    gain.gain.value = level(decibels);
    const side = this.context.createStereoPanner();
    side.pan.value = pan;
    gain.connect(side).connect(this.out);
    return gain;
  }
  /** Air: the camera passes a wall. */
  private air(side: number): void {
    if (!this.on) return;
    const { context } = this;
    const [t, length] = [context.currentTime, 0.38];
    const source = context.createBufferSource();
    source.buffer = this.noise;
    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.9;
    band.frequency.setValueAtTime(300, t);
    band.frequency.exponentialRampToValueAtTime(900, t + length);
    const gain = this.channel(-80, side * 0.4);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level(-30), t + length * 0.5);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    source.connect(band).connect(gain);
    source.start(t, Math.random() * 0.5, length);
  }
  private room(key: string, decibels: number, { up = 0, delay = 0 } = {}): void {
    const step = this.steps.get(key);
    if (step === undefined) return;
    this.play(note(step + up), decibels, delay, ((step % 5) / 4 - 0.5) * 0.8);
  }

  // ---------------------------------------------------------------- what happens on the page

  hover(key: string): void {
    const now = performance.now();
    if (now - this.lastHover < 90) return;
    this.lastHover = now;
    this.room(key, -26);
  }
  /** Lamps that go on while scrolling play the scale; many at once would be noise. */
  lamp(key: string): void {
    const now = performance.now();
    if (now - this.lastLamp < 45) return;
    this.lastLamp = now;
    this.room(key, -28);
  }
  enter(key: string): void {
    this.room(key, -14);
    this.room(key, -17, { up: 2, delay: 0.08 });
  }
  walk(key: string, side: 1 | -1): void {
    this.air(side);
    this.room(key, -18, { delay: 0.12 });
  }
  leave(key: string): void {
    this.room(key, -20, { up: 2 });
    this.room(key, -20, { delay: 0.08 });
  }
  poke(key: string): void {
    this.room(key, -16, { up: 5 });
  }
  shake(event: ShakeEvent): void {
    if (event === 'grip') {
      this.strokes = 0;
      this.play(50, -10);
    } else if (event === 'stroke') {
      this.play(STROKES[Math.min(this.strokes, 2)] ?? 74, -16);
      this.strokes++;
    } else {
      this.motor(0);
      CHORD.forEach((midi, i) => this.play(midi, -15, i * 0.03));
    }
  }
  /** The arm's motors, tuned to D and A; `effort` from 0 to 1. */
  motor(effort: number): void {
    if (!this.on) return;
    this.motors ??= this.startMotors();
    const t = this.context.currentTime;
    this.motors.gain.gain.setTargetAtTime(effort * level(-32), t, 0.03);
    for (const detune of this.motors.pitch) detune.setTargetAtTime(effort * 520, t, 0.03);
  }
  private startMotors(): { gain: GainNode; pitch: AudioParam[] } {
    const { context } = this;
    const low = context.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 600;
    const gain = this.channel(-80, 0);
    low.connect(gain);
    const pitch = [73.4, 110].map((frequency) => {
      const tone = context.createOscillator();
      tone.type = 'triangle';
      tone.frequency.value = frequency;
      tone.connect(low);
      tone.start();
      return tone.detune;
    });
    return { gain, pitch };
  }
}
