import type { Sound } from "@/audio/Sound";
import type { World } from "@/world/World";
import { clamp, ease, lerp, smoothstep } from "@/world/math";
import { restOf, type Beat, type Plan } from "@/world/plan";

export type JourneyState = {
  /** The chapter on screen. */
  chapter: string;
  playing: boolean;
  /** True once the reader has left the first scene. */
  moved: boolean;
  /** The words turn dark in the bright last scene. */
  ink: "light" | "dark";
};

type Scene = { beat: Beat; section: HTMLElement; shown: string };
type Glide = { from: number; to: number; at: number; length: number; then?: () => void };

/** Slow to start, slow to stop, and an even walk in between. */
const stroll = (t: number) => {
  const ramp = 0.24;
  const pace = 1 / (1 - ramp);
  if (t < ramp) return (pace * t * t) / (2 * ramp);
  if (t > 1 - ramp) return 1 - (pace * (1 - t) * (1 - t)) / (2 * ramp);
  return pace * (t - ramp / 2);
};

/** A long jump closes the eyes for a moment instead of flying through the whole story. */
const LEAP = 2.8;
/** How quickly the story catches up with the scroll position, per second. */
const WEIGHT = 5.5;

/**
 * Turns scrolling, keys and the play button into a place in the story, and draws the world and the
 * words for it. Scrolling is always the browser's own, so links, search and assistive tools keep working.
 */
export class Journey {
  /** Where the story is now, in screen heights. It follows the scroll position with a little weight. */
  time = 0;
  /** The music and the noises, once the reader has asked for them. */
  sound: Sound | null = null;
  private readonly scenes: Scene[];
  private readonly state: JourneyState = { chapter: "title", playing: false, moved: false, ink: "light" };
  private readonly abort = new AbortController();
  private readonly labels: HTMLElement[];
  private readonly star = { x: 0, y: 0, power: 0 };
  private frame = 0;
  private last = 0;
  /** The height of the window, in pixels: one step of story time. */
  private unit = 1;
  /** Where the page is scrolled to, in story time. */
  private goal = 0;
  private intro = 0;
  private glide: Glide | null = null;
  /** A pause while the story plays by itself, and what comes after it. */
  private pause: { left: number; then: () => void } | null = null;
  private leap = { closing: false, veil: 0 };
  private elder = { now: 0, goal: 0 };

  constructor(
    private readonly world: World,
    private readonly plan: Plan,
    private readonly parts: { canvas: HTMLCanvasElement; veil: HTMLElement; road: HTMLElement },
    private readonly onChange: (state: JourneyState) => void,
  ) {
    this.scenes = plan.beats.map((beat) => {
      const section = document.querySelector<HTMLElement>(`[data-chapter="${beat.id}"]`);
      if (!section) throw new Error(`The page has no chapter called ${beat.id}`);
      return { beat, section, shown: "" };
    });
    this.labels = [...document.querySelectorAll<HTMLElement>("[data-star]")];
    const { signal } = this.abort;
    const passive = { signal, passive: true };
    addEventListener("resize", this.measure, { signal });
    addEventListener("keydown", this.key, { signal });
    addEventListener("wheel", this.interrupt, passive);
    addEventListener("touchmove", this.interrupt, passive);
    addEventListener("pointermove", this.point, passive);
    addEventListener("pointerdown", this.touch, passive);
    document.addEventListener("pointerleave", () => (world.pointerActive = false), { signal });
    document.addEventListener("visibilitychange", () => (document.hidden ? this.stop() : this.run()), { signal });
    // A link reached with the Tab key brings its chapter with it.
    for (const { beat, section } of this.scenes)
      section.addEventListener("focusin", () => { if (Math.abs(this.time - restOf(beat)) > 0.9) scrollTo(0, restOf(beat) * this.unit); }, { signal });
    this.measure();
    this.time = this.target;
    if (this.time > 0.4) this.intro = 1;
  }

  private get target() {
    return clamp(scrollY / this.unit, 0, this.plan.length);
  }

  run() {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  dispose() {
    this.stop();
    this.abort.abort();
    this.world.dispose();
  }

  private readonly measure = () => {
    const { canvas } = this.parts;
    const before = this.unit;
    this.unit = (this.scenes[0].section.firstElementChild as HTMLElement).clientHeight || innerHeight;
    // The reader keeps their place when the window changes, for example when a phone is turned.
    if (this.frame && this.unit !== before) scrollTo(0, this.goal * this.unit);
    this.world.resize(canvas.clientWidth, canvas.clientHeight, devicePixelRatio || 1);
  };

  private readonly tick = (now: number) => {
    const dt = clamp((now - this.last) / 1000, 0.001, 1);
    this.last = now;
    this.frame = requestAnimationFrame(this.tick);
    this.move(Math.min(dt, 0.1));
    this.world.pulse = this.sound?.pulse ?? 0;
    this.world.frame(this.time, dt);
    this.sound?.follow(this.time, this.world.heard);
    this.paint();
  };

  private move(dt: number) {
    this.intro = Math.min(1, this.intro + dt / 1.7);
    this.play(dt);
    const goal = (this.goal = this.target);
    const { leap } = this;
    if (Math.abs(goal - this.time) > LEAP && !this.glide) leap.closing = true;
    if (leap.closing) {
      leap.veil = Math.min(1, leap.veil + dt / 0.26);
      if (leap.veil === 1) {
        this.time = goal;
        leap.closing = false;
      }
    } else {
      leap.veil = Math.max(0, leap.veil - dt / 0.55);
      this.time += (goal - this.time) * (1 - Math.exp(-dt * WEIGHT));
      if (Math.abs(goal - this.time) < 0.0004) this.time = goal;
    }
    this.parts.veil.style.opacity = String(ease(leap.veil));
    this.elder.now += (this.elder.goal - this.elder.now) * (1 - Math.exp(-dt * 7));
    this.world.elder = this.elder.now < 0.01 ? 0 : this.elder.now;
  }

  /** Moves the page by itself, for the keys and for the play button. */
  private play(dt: number) {
    const { pause } = this;
    if (pause) {
      pause.left -= dt;
      if (pause.left > 0) return;
      this.pause = null;
      pause.then();
      return;
    }
    const g = this.glide;
    if (!g) return;
    g.at = Math.min(1, g.at + dt / g.length);
    scrollTo(0, (g.from + (g.to - g.from) * stroll(g.at)) * this.unit);
    if (g.at === 1) {
      this.glide = null;
      g.then?.();
    }
  }

  private index() {
    const { beats } = this.plan;
    let i = 0;
    while (i < beats.length - 1 && this.target > (beats[i].end + beats[i + 1].start) / 2) i++;
    return i;
  }

  /** Walks to a chapter. A chapter far away is reached with a blink. */
  go(id: string) {
    const to = this.plan.beats.findIndex((beat) => beat.id === id);
    if (to < 0) return;
    this.halt();
    if (Math.abs(to - this.index()) > 1) scrollTo(0, restOf(this.plan.beats[to]) * this.unit);
    else this.glide = this.wayTo(to);
  }

  private wayTo(to: number, then?: () => void): Glide {
    const from = this.target;
    const goal = restOf(this.plan.beats[to]);
    return { from, to: goal, at: 0, length: clamp(Math.abs(goal - from) * 1.55, 0.9, 7.5), then };
  }

  /** Stops whatever moves the page by itself. */
  private halt() {
    this.glide = null;
    this.pause = null;
    this.set({ playing: false });
  }

  /** The next stop while the story plays by itself. */
  private next() {
    const { beats } = this.plan;
    const to = this.index() + 1;
    if (to >= beats.length) return this.halt();
    const way = this.wayTo(to, () => {
      if (to === beats.length - 1) return this.halt();
      // Time to read, by the length of the words.
      const count = this.scenes[to].section.innerText.split(/\s+/).length;
      this.pause = { left: 2.4 + count * 0.2, then: () => this.next() };
    });
    // With the sound on, Nur sets off so that the fire catches on the first beat of a bar.
    this.pause = { left: this.sound?.untilBar(this.untilMoment(to, way)) ?? 0, then: () => (this.glide = this.wayTo(to, way.then)) };
  }

  /** The seconds from the start of a walk until the fire catches, or until the words appear where there is no fire. */
  private untilMoment(to: number, { from, to: goal, length }: Glide) {
    const { kind, start, end } = this.plan.beats[to];
    const share = clamp(((kind === "fire" || kind === "company" ? lerp(start, end, 0.16) : start) - from) / (goal - from || 1));
    let [low, high] = [0, 1];
    for (let i = 0; i < 16; i++) {
      const middle = (low + high) / 2;
      if (stroll(middle) < share) low = middle;
      else high = middle;
    }
    return low * length + 1 / WEIGHT;
  }

  toggle(playing = !this.state.playing) {
    this.halt();
    if (!playing) return;
    this.set({ playing });
    // At the end, playing starts the story again.
    if (this.index() === this.plan.beats.length - 1) {
      scrollTo(0, 0);
      this.pause = { left: 2.2, then: () => this.next() };
    } else this.next();
  }

  setElder(on: boolean) {
    this.elder.goal = on ? 1 : 0;
  }

  private readonly interrupt = () => {
    if (this.glide || this.state.playing) this.halt();
  };

  private readonly key = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const on = event.target as HTMLElement;
    const busy = on.closest("a, button, input, textarea, select");
    const forward = event.key === "ArrowDown" || event.key === "ArrowRight" || event.key === "PageDown" || (event.key === " " && !event.shiftKey);
    const back = event.key === "ArrowUp" || event.key === "ArrowLeft" || event.key === "PageUp" || (event.key === " " && event.shiftKey);
    if (!forward && !back) return;
    if (busy && event.key === " ") return;
    event.preventDefault();
    if (event.repeat) return;
    const { beats } = this.plan;
    const heading = this.glide ? beats.findIndex((beat) => Math.abs(restOf(beat) - this.glide!.to) < 1e-6) : this.index();
    const to = clamp(heading + (forward ? 1 : -1), 0, beats.length - 1);
    this.halt();
    this.glide = this.wayTo(to);
  };

  private readonly point = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    this.world.pointerActive = true;
    this.world.pointer.set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2);
  };

  private readonly touch = (event: PointerEvent) => {
    if ((event.target as HTMLElement).closest("a, button")) return;
    const { world } = this;
    const at = world.pointer.clone().set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2);
    if (world.touches(at)) world.cheer();
  };

  private set(patch: Partial<JourneyState>) {
    const keys = Object.keys(patch) as (keyof JourneyState)[];
    if (keys.every((key) => this.state[key] === patch[key])) return;
    Object.assign(this.state, patch);
    this.onChange({ ...this.state });
  }

  /** Lights the words of the chapter on screen and moves the lantern along the progress road. */
  private paint() {
    const { time } = this;
    const { beats, length } = this.plan;
    for (const scene of this.scenes) {
      const { beat, section } = scene;
      const hold = beat.end - beat.start;
      const fire = beat.kind === "fire" || beat.kind === "company";
      const lit = beat.kind === "title" ? ease(this.intro) : fire ? smoothstep(beat.start + hold * 0.08, beat.start + hold * 0.5, time) : smoothstep(beat.start - 0.32, beat.start + 0.14, time);
      const gone = beat.kind === "end" ? 0 : smoothstep(beat.end - 0.02, beat.end + 0.27, time);
      const shown = lit <= 0 || gone >= 1 ? "off" : lit >= 1 && gone <= 0 ? "on" : `${lit.toFixed(3)} ${gone.toFixed(3)}`;
      if (shown === scene.shown) continue;
      scene.shown = shown;
      section.dataset.light = shown === "off" || shown === "on" ? shown : "moving";
      section.style.setProperty("--lit", lit.toFixed(3));
      section.style.setProperty("--gone", gone.toFixed(3));
    }
    this.labels.forEach((label, i) => {
      const { x, y, power } = this.world.star(i, this.star);
      const half = label.offsetWidth / 2;
      const left = clamp(x - half, 12, innerWidth - half * 2 - 12);
      label.style.transform = `translate(${left.toFixed(1)}px, ${y.toFixed(1)}px)`;
      label.style.opacity = power.toFixed(3);
    });
    // Progress is even from chapter to chapter, whatever their length.
    const i = beats.findLastIndex((beat) => time >= beat.start);
    const next = beats[i + 1];
    const along = i < 0 ? 0 : i + (next ? clamp((time - beats[i].end) / (next.start - beats[i].end)) : 0);
    this.parts.road.style.setProperty("--along", (along / (beats.length - 1)).toFixed(4));
    this.set({ chapter: beats[this.index()].id, moved: time > 0.35, ink: time > length - 1.15 ? "dark" : "light" });
  }
}
