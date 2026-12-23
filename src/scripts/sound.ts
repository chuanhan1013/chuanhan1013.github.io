/**
 * Music and sound, off until the visitor switches it on. The music is in music.ts. Everything the
 * visitor does adds a marimba note from the same scale, so it is always in tune: every room has one
 * note, low on the lowest floor and high under the roof. This module and its files are loaded with
 * the first click on the switch.
 *
 * Recordings, all CC0: marimba from the Versilian Community Sample Library; cellos and upright piano
 * (recorded by Simon Dalzell, Ivy Audio) from VSCO 2 Community Edition. Sixteen notes, 350 KB; in
 * between, a note is played a little faster or slower.
 */
import type { Contact } from '../building/acts';
import type { ShakeEvent } from '../building/handshake';
import { CONTACTS, type Noise, type Tone } from './contacts';
import { Music, type Voice } from './music';

const BASE = '/assets/sound/';
/** The recorded notes, as MIDI numbers. */
const SAMPLES: [voice: Voice, file: string, note: number][] = [
  ['marimba', 'marimba-g3', 55],
  ['marimba', 'marimba-f4', 65],
  ['marimba', 'marimba-c5', 72],
  ['marimba', 'marimba-g5', 79],
  ['piano', 'piano-f2', 41],
  ['piano', 'piano-cs3', 49],
  ['piano', 'piano-a3', 57],
  ['piano', 'piano-cs4', 61],
  ['piano', 'piano-f4', 65],
  ['piano', 'piano-a4', 69],
  ['piano', 'piano-cs5', 73],
  ['cello', 'cello-e2', 40],
  ['cello', 'cello-b2', 47],
  ['cello', 'cello-f3', 53],
  ['cello', 'cello-c4', 60],
  ['cello', 'cello-e4', 64],
];
/** How a held note begins and ends, in seconds. Marimba notes die away by themselves. */
const TOUCH: Partial<Record<Voice, [begin: number, end: number]>> = {
  piano: [0, 0.16],
  cello: [0.12, 0.22],
};
const SCALE = [0, 2, 4, 7, 9];
const LOWEST = 50; // D3
const note = (step: number) => LOWEST + 12 * Math.floor(step / 5) + (SCALE[step % 5] ?? 0);
const level = (decibels: number) => 10 ** (decibels / 20);
/** How loud the music is on the page, and beside the sounds of a room, in decibels. */
const MUSIC = { page: 6, room: 0 };
/** D major, for the handshake. */
const STROKES = [69, 71, 74];
const CHORD = [62, 69, 78, 86];

export class Sound {
  on = false;
  private readonly out: GainNode;
  /** The music and its echo; what the visitor does goes to `out` directly. */
  private readonly band: GainNode;
  private readonly music: Music;
  private readonly samples: { voice: Voice; note: number; buffer: AudioBuffer }[] = [];
  private readonly steps: Map<string, number>;
  private readonly noise: AudioBuffer;
  private motors: { gain: GainNode; pitch: AudioParam[] } | undefined;
  private lastLamp = 0;
  private lastHover = 0;
  private readonly lastContact = new Map<Contact, number>();
  private strokes = 0;

  /** `rooms` from the lowest floor to the top, each floor from left to right. */
  constructor(
    private readonly context: BaseAudioContext,
    rooms: string[],
  ) {
    const out = context.createGain();
    this.out = out;
    this.steps = new Map(rooms.map((key, i) => [key, i]));
    // several notes at once must not clip
    const limit = context.createDynamicsCompressor();
    limit.threshold.value = -12;
    limit.ratio.value = 3;
    out.gain.value = 0;
    out.connect(limit).connect(context.destination);
    this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.band = context.createGain();
    this.band.gain.value = level(MUSIC.page);
    this.band.connect(out);
    this.echo(this.band, out);
    this.music = new Music(
      () => context.currentTime,
      (voice, midi, decibels, at, pan, length) =>
        this.strike(voice, midi, decibels, at, pan, this.band, length),
    );
    document.addEventListener('visibilitychange', () => this.fade());
  }

  async toggle(): Promise<boolean> {
    // loaded first: when that fails, the sound stays off and the next click tries again
    if (!this.samples.length) await this.load();
    this.on = !this.on;
    // iPhones: the visitor asked for sound, so it plays although the ring switch is on silent
    const { audioSession } = navigator as { audioSession?: { type: string } };
    if (audioSession) audioSession.type = this.on ? 'playback' : 'auto';
    this.fade();
    return this.on;
  }
  private fade(): void {
    const heard = this.on && !document.hidden;
    this.out.gain.setTargetAtTime(heard ? 1 : 0, this.context.currentTime, heard ? 0.04 : 0.12);
    if (heard) this.music.start();
    else this.music.stop();
  }
  /** A small wooden hall: noise that dies away within a second and a half. */
  private echo(from: AudioNode, to: AudioNode): void {
    const { context } = this;
    const rate = context.sampleRate;
    const echo = context.createBuffer(2, rate * 1.5, rate);
    for (const side of [0, 1]) {
      const data = echo.getChannelData(side);
      let low = 0;
      for (let i = 0; i < data.length; i++) {
        low += (Math.random() * 2 - 1 - low) * 0.35;
        data[i] = low * Math.exp((-5 * i) / data.length) * Math.min(1, i / 400);
      }
    }
    const hall = context.createConvolver();
    hall.buffer = echo;
    const wet = context.createGain();
    wet.gain.value = level(-9);
    from.connect(hall).connect(wet).connect(to);
  }
  private async load(): Promise<void> {
    const buffers = await Promise.all(
      SAMPLES.map(async ([, file]) => {
        const response = await fetch(`${BASE}${file}.mp3`);
        if (!response.ok) throw new Error(`${file}: ${response.status}`);
        return this.context.decodeAudioData(await response.arrayBuffer());
      }),
    );
    SAMPLES.forEach(([voice, , note], i) => {
      const buffer = buffers[i];
      if (buffer) this.samples.push({ voice, note, buffer });
    });
  }

  // ---------------------------------------------------------------- the instrument

  private play(midi: number, decibels: number, delay = 0, pan = 0): void {
    if (this.on) this.strike('marimba', midi, decibels, this.context.currentTime + delay, pan, this.out);
  }
  private strike(
    voice: Voice,
    midi: number,
    decibels: number,
    at: number,
    pan: number,
    to: AudioNode,
    length = 0,
  ): void {
    const own = this.samples.filter((sample) => sample.voice === voice);
    const nearest = own.sort((a, b) => Math.abs(a.note - midi) - Math.abs(b.note - midi))[0];
    if (!nearest) return;
    const source = this.context.createBufferSource();
    source.buffer = nearest.buffer;
    source.playbackRate.value = 2 ** ((midi - nearest.note) / 12);
    const channel = this.channel(decibels, pan, to);
    source.connect(channel);
    source.start(at);
    const touch = TOUCH[voice];
    if (!touch) return;
    const [begin, end] = touch;
    if (begin) {
      channel.gain.setValueAtTime(0, at);
      channel.gain.linearRampToValueAtTime(level(decibels), at + begin);
    }
    channel.gain.setTargetAtTime(0, at + length, end);
    source.stop(at + length + end * 6);
  }
  private channel(decibels: number, pan: number, to: AudioNode = this.out): GainNode {
    const gain = this.context.createGain();
    gain.gain.value = level(decibels);
    const side = this.context.createStereoPanner();
    side.pan.value = pan;
    gain.connect(side).connect(to);
    return gain;
  }
  private hiss({ from, to, seconds, db, swell = 0.003, delay = 0 }: Noise, pan = 0): void {
    const { context } = this;
    const t = context.currentTime + delay;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.9;
    band.frequency.setValueAtTime(from, t);
    band.frequency.exponentialRampToValueAtTime(to, t + seconds);
    // a filter for low noise lets less of it through
    const loud = db + 10 * Math.log10(14000 / from);
    const channel = this.channel(-80, pan);
    channel.gain.setValueAtTime(0.0001, t);
    channel.gain.exponentialRampToValueAtTime(level(loud), t + swell);
    channel.gain.exponentialRampToValueAtTime(level(loud - 34), t + seconds);
    source.connect(band).connect(channel);
    source.start(t, Math.random() * 0.4, seconds);
  }
  private tone({ from, to, seconds, db }: Tone): void {
    const { context } = this;
    const t = context.currentTime;
    const source = context.createOscillator();
    source.frequency.setValueAtTime(from, t);
    source.frequency.exponentialRampToValueAtTime(to, t + seconds);
    const channel = this.channel(-80, 0);
    channel.gain.setValueAtTime(0.0001, t);
    channel.gain.exponentialRampToValueAtTime(level(db), t + 0.004);
    channel.gain.exponentialRampToValueAtTime(level(db - 44), t + seconds);
    source.connect(channel);
    source.start(t);
    source.stop(t + seconds);
  }
  private room(key: string, decibels: number, { up = 0, delay = 0 } = {}): void {
    const step = this.steps.get(key);
    if (step === undefined) return;
    this.play(note(step + up), decibels, delay, ((step % 5) / 4 - 0.5) * 0.8);
  }

  // ---------------------------------------------------------------- what happens on the page

  /** Inside a room the music steps back a little, so that its own sounds are heard. */
  private duck(inside: boolean): void {
    const loud = level(inside ? MUSIC.room : MUSIC.page);
    this.band.gain.setTargetAtTime(loud, this.context.currentTime, 0.5);
  }
  hover(key: string): void {
    const now = performance.now();
    if (now - this.lastHover < 90) return;
    this.lastHover = now;
    this.room(key, -19);
  }
  /** Lamps that go on while scrolling play the scale; many at once would be noise. */
  lamp(key: string): void {
    const now = performance.now();
    if (now - this.lastLamp < 45) return;
    this.lastLamp = now;
    this.room(key, -22);
  }
  enter(key: string): void {
    this.duck(true);
    this.room(key, -7);
    this.room(key, -9, { up: 2, delay: 0.08 });
  }
  walk(key: string, side: 1 | -1): void {
    // air: the camera passes a wall
    if (this.on) this.hiss({ from: 300, to: 900, seconds: 0.38, db: -22, swell: 0.19 }, side * 0.4);
    this.room(key, -10, { delay: 0.12 });
  }
  leave(key: string): void {
    this.duck(false);
    this.room(key, -12, { up: 2 });
    this.room(key, -12, { delay: 0.08 });
  }
  poke(key: string): void {
    this.room(key, -9, { up: 5 });
  }
  /** Something in a room touches something; `strength` from 0 to 1. */
  contact(name: Contact, strength: number): void {
    const now = performance.now();
    if (!this.on || now - (this.lastContact.get(name) ?? -Infinity) < 45) return;
    this.lastContact.set(name, now);
    const softer = 16 * Math.log10(Math.min(Math.max(strength, 0.08), 1));
    // never exactly the same twice
    const shift = 0.95 + Math.random() * 0.1;
    const { noise = [], tone = [], notes = [] } = CONTACTS[name];
    for (const one of noise)
      this.hiss({ ...one, from: one.from * shift, to: one.to * shift, db: one.db + softer });
    for (const one of tone)
      this.tone({ ...one, from: one.from * shift, to: one.to * shift, db: one.db + softer });
    for (const [midi, db, delay] of notes) this.play(midi, db + softer / 2, delay);
  }
  shake(event: ShakeEvent): void {
    if (event === 'grip') {
      this.strokes = 0;
      this.play(50, -5);
    } else if (event === 'stroke') {
      this.play(STROKES[Math.min(this.strokes, 2)] ?? 74, -9);
      this.strokes++;
    } else {
      this.motor(0);
      CHORD.forEach((midi, i) => this.play(midi, -10, i * 0.03));
    }
  }
  /** The arm's motors, tuned to D and A; `effort` from 0 to 1. */
  motor(effort: number): void {
    if (!this.on) return;
    this.motors ??= this.startMotors();
    const t = this.context.currentTime;
    this.motors.gain.gain.setTargetAtTime(effort * level(-26), t, 0.03);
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
