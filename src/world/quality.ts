/** How much of the world to draw. The amounts are set for each kind of device and then adjusted to its speed. */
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
  high: { pixels: 2, samples: 4, grass: 58000, farGrass: 46000, feathers: 2400, tulips: 1700, fur: 20, step: 0.5, detail: 1, shadow: 2048, motes: 110, sparks: 46, texture: 1 },
  medium: { pixels: 1.6, samples: 2, grass: 30000, farGrass: 26000, feathers: 1300, tulips: 1000, fur: 13, step: 0.75, detail: 0.7, shadow: 1024, motes: 60, sparks: 30, texture: 0.75 },
  low: { pixels: 1.3, samples: 0, grass: 15000, farGrass: 14000, feathers: 700, tulips: 560, fur: 9, step: 1, detail: 0.5, shadow: 1024, motes: 36, sparks: 20, texture: 0.5 },
} satisfies Record<string, Quality>;
export type Tier = keyof typeof QUALITY;

/** A first guess from what the browser tells us. The world lowers it by itself if frames come too slowly. */
export function guessTier(): Tier {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 8;
  const touch = matchMedia("(pointer: coarse)").matches;
  if (memory <= 3 || cores <= 3) return "low";
  if (touch || memory <= 6 || cores <= 6) return "medium";
  return "high";
}

/** Keeps the frame rate up by drawing fewer pixels and fewer plants when a device falls behind. */
export class Governor {
  /** From 1, everything, down to 0.35. */
  level = 1;
  private slow = 0;
  private quick = 0;
  private average = 16;
  /** The level and the speed before the last cut. */
  private before: { level: number; ms: number } | null = null;
  private settled = false;

  /** Takes the length of a frame in milliseconds, and says if the level changed. */
  sample(ms: number) {
    // A long gap means that the tab was hidden or the page was busy, not that drawing is slow.
    if (ms > 250 || this.settled) return false;
    this.average += (ms - this.average) * 0.06;
    this.slow = ms > 23 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    this.quick = ms < 17.5 ? this.quick + 1 : 0;
    if (this.slow > 40 && this.level > 0.35) {
      this.slow = 0;
      if (this.before && this.level < 0.7 && this.average > this.before.ms * 0.93) {
        // Drawing less did not help, so something else sets the pace, such as a battery saver.
        this.level = this.before.level;
        this.settled = true;
        return true;
      }
      this.before ??= { level: this.level, ms: this.average };
      this.level = Math.max(0.35, this.level * 0.82);
      return true;
    }
    if (this.quick > 900 && this.level < 1) {
      this.level = Math.min(1, this.level * 1.12);
      this.quick = 0;
      return true;
    }
    return false;
  }
}
