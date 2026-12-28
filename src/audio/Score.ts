import { clamp } from "@/world/math";
import type { Plan } from "@/world/plan";
import { blend, type Key } from "@/world/track";

/** The parts share one loop of sixteen bars, so each can fade in or out at any moment. scripts/music/score.py makes them. */
const PARTS = ["steppe", "road", "fire", "dawn", "hearth"] as const;
const BEAT = 0.7;
const BAR = 4 * BEAT;
const LOOP = 16 * BAR;
/** Every file holds a little more of the loop at both ends, because MP3 blurs the first and last moments. */
const LEAD = 0.25;

/** When the great drums strike in a bar, in beats, and how hard. */
const DRUMS = [[0, 1], [0.75, 0.45], [1.5, 0.65], [2, 0.8], [2.75, 0.45], [3.5, 0.6]];

type MixKey = Key & { levels: number[] };

/** How loud each part is over the story. Every fire is a little grander than the one before it. */
function mixFor({ beats }: Plan) {
  const keys: MixKey[] = [];
  const add = (at: number, steppe: number, road: number, fire: number, dawn: number, hearth: number) =>
    keys.push({ at, levels: [steppe, road, fire, dawn, hearth] });
  const fires = beats.filter(({ kind }) => kind === "fire" || kind === "company");
  beats.forEach((beat, i) => {
    const { kind, start, end } = beat;
    if (kind === "title") add(end, 1, 0, 0, 0, 0);
    else if (kind === "name") {
      add(start, 1, 0.25, 0, 0, 0);
      add(end, 0.9, 0.45, 0, 0, 0);
    } else if (kind === "work") {
      add(start, 0, 0, 0, 0, 1);
      add(end, 0, 0, 0, 0, 1);
    } else if (kind === "sky") {
      add(start, 0, 0, 0, 0, 1);
      add(end, 0, 0, 0, 0.3, 0.85);
    } else if (kind === "end") {
      add((beats[i - 1].end + start) / 2, 0, 0.55, 0.4, 0.45, 0.2);
      add(start, 0, 0.45, 0.55, 1, 0);
    } else {
      const grown = fires.indexOf(beat) / Math.max(1, fires.length - 1);
      add(start, 0.5, 0.8, 0.1 + 0.2 * grown, 0, 0);
      add(start + (end - start) * 0.34, 0.15, 0.75, 0.6 + 0.4 * grown, 0, 0);
      add(end, 0.25, 0.7, 0.45 + 0.4 * grown, 0, 0);
    }
  });
  return keys;
}

type Part = { gain: GainNode; level: number; state: "wanted" | "loading" | "playing"; from: number };

/** Plays the score. The parts are loaded when the story gets near them. */
export class Score {
  private readonly parts: Part[];
  private readonly mix: MixKey[];
  private readonly levels = PARTS.map(() => 0);
  private readonly begin: number;

  constructor(private readonly context: AudioContext, out: AudioNode, plan: Plan) {
    this.mix = mixFor(plan);
    this.begin = context.currentTime + 0.1;
    this.parts = PARTS.map((_, i) => {
      const gain = new GainNode(context, { gain: 0 });
      gain.connect(out);
      const first = this.mix.findIndex(({ levels }) => levels[i] > 0);
      return { gain, level: 0, state: "wanted", from: first > 0 ? this.mix[first - 1].at : 0 };
    });
  }

  /** Fades to the mix for this place in the story. */
  follow(time: number) {
    blend(this.mix, time, (key) => key.levels, this.levels);
    this.parts.forEach((part, i) => {
      if (part.state === "wanted" && time > part.from - 2.5) void this.load(i);
      const level = this.levels[i];
      if (part.state !== "playing" || Math.abs(level - part.level) < 0.005) return;
      part.level = level;
      part.gain.gain.setTargetAtTime(level, this.context.currentTime, 0.4);
    });
  }

  private async load(i: number) {
    const { context, begin } = this;
    const part = this.parts[i];
    part.state = "loading";
    try {
      const file = await fetch(`/music/${PARTS[i]}.mp3`);
      if (!file.ok) throw new Error(`The part ${PARTS[i]} did not load: ${file.status}`);
      const buffer = await context.decodeAudioData(await file.arrayBuffer());
      const source = new AudioBufferSourceNode(context, { buffer, loop: true, loopStart: LEAD, loopEnd: LEAD + LOOP });
      source.connect(part.gain);
      const at = Math.max(context.currentTime + 0.05, begin);
      source.start(at, LEAD + ((at - begin) % LOOP));
      part.state = "playing";
    } catch (error) {
      // The other parts go on without it.
      console.warn(error);
    }
  }

  /** Seconds since the first bar, as they reach the ear. */
  private get now() {
    const { currentTime, outputLatency, baseLatency } = this.context;
    return Math.max(0, currentTime - (outputLatency || baseLatency || 0) - this.begin);
  }

  /** How hard the drums strike at this moment, from 0 to 1. */
  get pulse() {
    const place = this.now % BAR;
    const strike = Math.max(...DRUMS.map(([beat, force]) => force * Math.exp(-5 * ((place - beat * BEAT + BAR) % BAR))));
    const [, road, fire] = this.parts;
    return strike * clamp(fire.level + road.level * 0.3);
  }

  /** How long to wait, so that something that happens so many seconds later falls on the first beat of a bar. */
  untilBar(seconds: number) {
    return BAR - ((this.now + seconds) % BAR);
  }
}
