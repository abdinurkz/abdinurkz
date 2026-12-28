import type { Plan } from "@/world/plan";
import type { Heard } from "@/world/World";
import { Effects } from "./Effects";
import { Score } from "./Score";

/** MP3 keeps nothing above 16 kHz, so a slower clock loses nothing and saves a third of the memory. */
const RATE = 32000;

/**
 * The music and the sounds of the world. Browsers allow sound only after a click, so make this inside the
 * click that asks for it.
 */
export class Sound {
  private readonly context: AudioContext;
  private readonly master: GainNode;
  private readonly score: Score;
  private readonly effects: Effects;
  private readonly abort = new AbortController();
  private on = false;
  private place = 0;
  private sleep: ReturnType<typeof setTimeout> | undefined;

  constructor(plan: Plan) {
    this.context = createContext();
    const { context } = this;
    const limit = new DynamicsCompressorNode(context, { threshold: -10, knee: 8, ratio: 8, attack: 0.004, release: 0.22 });
    this.master = new GainNode(context, { gain: 0 });
    limit.connect(this.master).connect(context.destination);
    this.score = new Score(context, limit, plan);
    this.effects = new Effects(context, limit);
    this.score.follow(0);
    document.addEventListener("visibilitychange", this.update, { signal: this.abort.signal });
  }

  set(on: boolean) {
    this.on = on;
    this.update();
  }

  /** Fades in or out. A page in the background is silent. */
  private readonly update = () => {
    const { context, master } = this;
    const playing = this.on && !document.hidden;
    clearTimeout(this.sleep);
    if (playing) void context.resume();
    else this.sleep = setTimeout(() => void context.suspend(), 1400);
    master.gain.setTargetAtTime(playing ? 0.62 : 0, context.currentTime, playing ? 0.7 : 0.22);
  };

  /** Follows the story and what there is to hear in it. */
  follow(time: number, heard: Heard) {
    if (!this.on) return;
    const jumped = Math.abs(time - this.place) > 0.6;
    this.place = time;
    this.score.follow(time);
    this.effects.follow(heard, jumped);
  }

  /** How hard the drums strike at this moment, from 0 to 1. */
  get pulse() {
    return this.on ? this.score.pulse : 0;
  }

  /** How long to wait, so that something that happens so many seconds later falls on the first beat of a bar. */
  untilBar(seconds: number) {
    return this.on ? this.score.untilBar(seconds) : 0;
  }

  toll() {
    if (this.on) this.effects.toll();
  }

  dispose() {
    clearTimeout(this.sleep);
    this.abort.abort();
    void this.context.close();
  }
}

function createContext() {
  try {
    return new AudioContext({ sampleRate: RATE, latencyHint: "balanced" });
  } catch {
    return new AudioContext();
  }
}
