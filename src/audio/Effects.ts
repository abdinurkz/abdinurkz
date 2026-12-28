import { clamp, random, TAU } from "@/world/math";
import type { Heard } from "@/world/World";

/** D minor without its half steps, so that the bells suit every chord of the score. */
const BELLS = [74, 77, 79, 81, 84, 86, 89, 91, 93, 96, 98].map((key) => 440 * 2 ** ((key - 69) / 12));

/** Small sounds that are made on the spot: wind, fire, steps, bells and a stamp. */
export class Effects {
  private readonly noise: AudioBuffer;
  private readonly hall: ConvolverNode;
  private readonly wind: GainNode;
  private readonly roar: GainNode;
  private readonly crackle: GainNode;
  private readonly hearth: StereoPannerNode;
  private readonly rnd = random(77);
  private last: Heard | null = null;

  constructor(private readonly context: AudioContext, private readonly out: AudioNode) {
    this.noise = this.make(2.5, 1, (_, rnd) => rnd() * 2 - 1);
    const echo = this.make(2.2, 2, (t, rnd) => (rnd() * 2 - 1) * Math.exp(-3.4 * t) * Math.min(1, t / 0.012));
    this.hall = new ConvolverNode(context, { buffer: echo });
    this.hall.connect(new GainNode(context, { gain: 0.5 })).connect(out);

    // Wind that comes and goes.
    this.wind = new GainNode(context, { gain: 0 });
    const gusts = new GainNode(context, { gain: 0.6 });
    const pitch = new BiquadFilterNode(context, { type: "bandpass", frequency: 430, Q: 0.8 });
    for (const [rate, loud, high] of [[0.071, 0.26, 130], [0.183, 0.14, 60]]) {
      const slow = new OscillatorNode(context, { frequency: rate });
      slow.connect(new GainNode(context, { gain: loud })).connect(gusts.gain);
      slow.connect(new GainNode(context, { gain: high })).connect(pitch.frequency);
      slow.start();
    }
    this.hiss().connect(pitch).connect(gusts).connect(this.wind).connect(out);

    // The nearest fire: a low roar, and wood that pops.
    this.hearth = new StereoPannerNode(context);
    this.roar = new GainNode(context, { gain: 0 });
    this.crackle = new GainNode(context, { gain: 0 });
    this.hiss().connect(new BiquadFilterNode(context, { type: "lowpass", frequency: 210, Q: 0.4 })).connect(this.roar).connect(this.hearth);
    const pops = new AudioBufferSourceNode(context, { buffer: this.pops(), loop: true });
    pops.connect(new BiquadFilterNode(context, { type: "highpass", frequency: 700 })).connect(this.crackle).connect(this.hearth);
    pops.start();
    this.hearth.connect(out);
  }

  /** Follows what the world reports. After a jump in the story, nothing that was skipped makes a sound. */
  follow(heard: Heard, jumped: boolean) {
    const now = this.context.currentTime;
    this.wind.gain.setTargetAtTime(heard.wind * 0.085, now, 0.8);
    this.roar.gain.setTargetAtTime(heard.fire * 0.5, now, 0.15);
    this.crackle.gain.setTargetAtTime(heard.fire * 0.22, now, 0.15);
    this.hearth.pan.setTargetAtTime(clamp(heard.side, -1, 1) * 0.6, now, 0.2);
    const { last } = this;
    if (last && !jumped) {
      if (heard.steps !== last.steps) this.step(heard.steps % 2 ? 0.14 : -0.14);
      if (heard.lit > last.lit) this.ignite(heard.side);
      if (heard.stars > last.stars) this.bell(BELLS[(heard.stars - 1) % BELLS.length], 0.05, heard.stars % 2 ? 0.45 : -0.45);
      if (heard.strikes > last.strikes) this.stamp(heard.side);
      if (heard.cheers > last.cheers) this.laugh();
    }
    this.last = { ...heard };
  }

  /** A deep bell for the elder. */
  toll() {
    this.bell(146.8, 0.16, 0, 3.6);
  }

  /** Air that catches fire, over a soft blow. */
  private ignite(side: number) {
    const now = this.context.currentTime;
    const out = this.place(side * 0.4, 0.5);
    const air = new BiquadFilterNode(this.context, { type: "bandpass", frequency: 160, Q: 0.7 });
    air.frequency.setValueAtTime(160, now);
    air.frequency.exponentialRampToValueAtTime(1100, now + 0.28);
    air.frequency.exponentialRampToValueAtTime(240, now + 1.7);
    this.hiss(now, 1.9).connect(air).connect(this.swell(now, 0.16, 1.7, 0.42)).connect(out);
    this.blow(now, 92, 40, 0.6, 0.5).connect(out);
  }

  /** The seal comes down on the stone. */
  private stamp(side: number) {
    const now = this.context.currentTime;
    const out = this.place(side * 0.4, 0.7);
    this.blow(now, 130, 46, 0.32, 0.55).connect(out);
    this.hiss(now, 0.12).connect(new BiquadFilterNode(this.context, { type: "lowpass", frequency: 1700 })).connect(this.swell(now, 0.002, 0.09, 0.3)).connect(out);
  }

  /** A small boot in the grass. */
  private step(side: number) {
    const now = this.context.currentTime;
    const grass = new BiquadFilterNode(this.context, { type: "bandpass", frequency: 620 + this.rnd() * 420, Q: 0.9 });
    this.hiss(now, 0.16).connect(grass).connect(this.swell(now, 0.012, 0.1, 0.045 + this.rnd() * 0.025)).connect(this.place(side, 0));
  }

  /** Two quick wooden notes. */
  private laugh() {
    const now = this.context.currentTime;
    const out = this.place(0, 0.3);
    [587.3, 880, 1174.7].forEach((frequency, i) => {
      const at = now + i * 0.085;
      const note = new OscillatorNode(this.context, { type: "triangle", frequency });
      note.connect(this.swell(at, 0.004, 0.24, 0.12)).connect(out);
      note.start(at);
      note.stop(at + 0.4);
    });
  }

  private bell(frequency: number, loud: number, side: number, long = 1.9) {
    const now = this.context.currentTime;
    const out = this.place(side, 0.9);
    for (const [ratio, level, part] of [[1, 1, 1], [2.01, 0.45, 0.6], [2.76, 0.28, 0.45], [5.4, 0.12, 0.22]]) {
      const tone = new OscillatorNode(this.context, { frequency: frequency * ratio });
      tone.connect(this.swell(now, 0.004, long * part, loud * level)).connect(out);
      tone.start(now);
      tone.stop(now + long * part * 1.6);
    }
  }

  /** A low note that falls, like a hand on a big drum. */
  private blow(at: number, from: number, to: number, length: number, loud: number) {
    const tone = new OscillatorNode(this.context, { frequency: from });
    tone.frequency.setValueAtTime(from, at);
    tone.frequency.exponentialRampToValueAtTime(to, at + length * 0.6);
    tone.start(at);
    tone.stop(at + length * 1.7);
    return tone.connect(this.swell(at, 0.006, length, loud));
  }

  /** Rises, and then dies away. */
  private swell(at: number, rise: number, fall: number, loud: number) {
    const gain = new GainNode(this.context, { gain: 0 });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loud, at + rise);
    gain.gain.setTargetAtTime(0, at + rise, fall / 3.2);
    return gain;
  }

  /** A place to the left or the right, and how much of the hall answers it. */
  private place(side: number, wet: number) {
    const pan = new StereoPannerNode(this.context, { pan: clamp(side, -1, 1) });
    pan.connect(this.out);
    if (wet) pan.connect(new GainNode(this.context, { gain: wet })).connect(this.hall);
    return pan;
  }

  /** White noise, from a random point in its loop. */
  private hiss(at = this.context.currentTime, length?: number) {
    const source = new AudioBufferSourceNode(this.context, { buffer: this.noise, loop: true });
    source.start(at, this.rnd() * 2);
    if (length) source.stop(at + length * 1.7);
    return source;
  }

  private make(seconds: number, channels: number, wave: (t: number, rnd: () => number) => number) {
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(channels, Math.round(seconds * sampleRate), sampleRate);
    for (let c = 0; c < channels; c++) {
      const rnd = random(31 + c);
      const data = buffer.getChannelData(c);
      for (let i = 0; i < data.length; i++) data[i] = wave(i / sampleRate, rnd);
    }
    return buffer;
  }

  /** Six seconds of burning wood. Most pops are faint, and a few are sharp. */
  private pops() {
    const { sampleRate } = this.context;
    const buffer = this.make(6, 2, () => 0);
    const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)];
    const rnd = random(41);
    for (let n = 0; n < 190; n++) {
      const start = Math.floor(rnd() * left.length);
      const loud = 0.08 + rnd() ** 5 * 0.9;
      const fade = (0.0006 + rnd() ** 2 * 0.005) * sampleRate;
      const side = rnd();
      const ring = (0.05 + rnd() * 0.12) * TAU;
      for (let i = 0; i < fade * 6; i++) {
        const wave = (rnd() * 1.4 - 0.7 + Math.sin(i * ring) * 0.5) * Math.exp(-i / fade) * loud;
        const at = (start + i) % left.length;
        left[at] += wave * (1 - side * 0.7);
        right[at] += wave * (0.3 + side * 0.7);
      }
    }
    return buffer;
  }
}
