/** How much of the world to build. It is chosen once, for each kind of device. */
export type Quality = {
  /** The most device pixels to draw for each CSS pixel. */
  pixels: number;
  samples: number;
  grass: number;
  farGrass: number;
  feathers: number;
  tulips: number;
  fur: number;
  /** Distance between the points of the ground, in metres. */
  step: number;
  detail: number;
  shadow: number;
  motes: number;
  sparks: number;
  texture: number;
};

export const QUALITY = {
  high: { pixels: 2, samples: 4, grass: 58000, farGrass: 46000, feathers: 2400, tulips: 1700, fur: 20, step: 0.5, detail: 1, shadow: 1536, motes: 110, sparks: 46, texture: 1 },
  medium: { pixels: 1.6, samples: 2, grass: 30000, farGrass: 26000, feathers: 1300, tulips: 1000, fur: 13, step: 0.75, detail: 0.7, shadow: 1024, motes: 60, sparks: 30, texture: 0.75 },
  low: { pixels: 1.3, samples: 0, grass: 15000, farGrass: 14000, feathers: 700, tulips: 560, fur: 9, step: 1, detail: 0.5, shadow: 1024, motes: 36, sparks: 20, texture: 0.5 },
} satisfies Record<string, Quality>;
export type Tier = keyof typeof QUALITY;

/** A first guess from what the browser tells us. The world then measures how fast the device really is. */
export function guessTier(): Tier {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 8;
  const touch = matchMedia("(pointer: coarse)").matches;
  if (memory <= 3 || cores <= 3) return "low";
  if (touch || memory <= 6 || cores <= 6) return "medium";
  return "high";
}

/** What can change at any time: the pixels drawn for each CSS pixel, the samples that smooth each one, and the share of the plants. */
export type Step = { pixels: number; samples: number; plants: number };

/** From the best looking to the quickest. Extra-sharp screens give up pixels first, and then the grass and the smoothing go before the sharpness. */
const ladder: Step[] = [
  { pixels: 1.5, samples: 4, plants: 1 },
  { pixels: 1.5, samples: 2, plants: 0.9 },
  { pixels: 1.25, samples: 2, plants: 0.85 },
  { pixels: 1, samples: 2, plants: 0.75 },
  { pixels: 0.86, samples: 2, plants: 0.65 },
  { pixels: 0.74, samples: 2, plants: 0.5 },
  { pixels: 0.62, samples: 2, plants: 0.4 },
];
const cost = ({ pixels, samples, plants }: Step) => pixels ** 2 * (1 + 0.12 * samples) * (0.8 + 0.2 * plants);

/** The steps that make a difference on a screen with this many device pixels for each CSS pixel. */
function stepsFor({ pixels, samples }: Quality, ratio: number) {
  const steps: Step[] = [{ pixels: Math.min(pixels, ratio), samples, plants: 1 }];
  for (const step of ladder) {
    const next = { pixels: Math.min(step.pixels, steps[0].pixels), samples: Math.min(step.samples, samples), plants: step.plants };
    if (cost(next) < cost(steps[steps.length - 1]) * 0.9) steps.push(next);
  }
  return steps;
}

/** Frames come this many milliseconds apart when a device can't quite keep up with 60 of them in a second. */
const SLOW = 18.5;
/** The number of frames to look at before judging. */
const STRETCH = 45;

/** Keeps the walk smooth by drawing less on a device that falls behind. */
export class Governor {
  private steps: Step[];
  private index = 0;
  /** The frames since the last judgement. */
  private stretch = { frames: 0, time: 0, worst: 0 };
  /** How many slow stretches came one after the other. */
  private slow = 0;
  /** Where the present run of cuts began, and how far apart the frames were there. */
  private before: { index: number; ms: number } | null = null;
  private settled = false;

  constructor(private readonly quality: Quality) {
    this.steps = stepsFor(quality, 1);
  }

  get step() {
    return this.steps[this.index];
  }

  /** Call it when the page moves to another screen, or when its zoom changes. */
  fit(ratio: number) {
    this.steps = stepsFor(this.quality, ratio);
    this.index = Math.min(this.index, this.steps.length - 1);
  }

  /** Goes to the first step at which a frame that now takes `ms` should stay within the budget. */
  aim(ms: number, budget: number) {
    const now = cost(this.step);
    while (this.index < this.steps.length - 1 && (ms * cost(this.step)) / now > budget) this.index++;
  }

  /** Takes the time from one frame to the next in milliseconds, and says if the step changed. */
  sample(ms: number) {
    // A long gap means that the tab was hidden or the page was busy, not that drawing is slow.
    if (ms > 250 || this.settled) return false;
    const { stretch } = this;
    stretch.frames++;
    stretch.time += ms;
    stretch.worst = Math.max(stretch.worst, ms);
    if (stretch.frames < STRETCH) return false;
    // A single hitch doesn't make a stretch slow.
    const average = (stretch.time - stretch.worst) / (stretch.frames - 1);
    this.stretch = { frames: 0, time: 0, worst: 0 };
    if (average <= SLOW) {
      this.slow = 0;
      this.before = null;
      return false;
    }
    if (++this.slow < 2) return false;
    this.before ??= { index: this.index, ms: average };
    const last = this.index === this.steps.length - 1;
    const cuts = this.index - this.before.index;
    // Three steps take away half of the work. If that changes nothing, something else sets the pace, such as a battery saver.
    if ((last || cuts >= 3) && average > this.before.ms * 0.93) {
      this.index = this.before.index;
      this.settled = true;
      return cuts > 0;
    }
    if (last) return false;
    this.index++;
    return true;
  }
}
