import { clamp } from "./math";

/** A set of numbers at one time in the story. It comes to rest there unless it only passes through. */
export type Key = { at: number; pass?: boolean };

/**
 * Smooth movement between keys. Two keys at the same time make a cut.
 * `read` returns the numbers for a key, which may depend on what else is happening at the moment.
 */
export function blend<K extends Key>(keys: K[], time: number, read: (key: K) => number[], out: number[]) {
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1].at <= time) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const from = read(a);
  if (!b || time <= a.at) return copy(from, out);
  const span = b.at - a.at;
  const to = read(b);
  /** The speed at a key: none where it rests, or the average speed around it where it passes through. */
  const slope = (k: number) => {
    const key = keys[k];
    if (!key.pass) return null;
    const before = keys[k - 1]?.at < key.at ? keys[k - 1] : key;
    const after = keys[k + 1]?.at > key.at ? keys[k + 1] : key;
    const [p, n] = [read(before), read(after)];
    return p.map((v, j) => ((n[j] - v) / (after.at - before.at)) * span);
  };
  const leave = slope(i);
  const arrive = slope(i + 1);
  const t = clamp((time - a.at) / span);
  const [t2, t3] = [t * t, t * t * t];
  for (let j = 0; j < from.length; j++)
    out[j] =
      from[j] * (2 * t3 - 3 * t2 + 1) + to[j] * (3 * t2 - 2 * t3) +
      (leave ? leave[j] : 0) * (t3 - 2 * t2 + t) + (arrive ? arrive[j] : 0) * (t3 - t2);
  return out;
}

const copy = (from: number[], out: number[]) => {
  for (let i = 0; i < from.length; i++) out[i] = from[i];
  return out;
};

/** One number that changes over the story, given as pairs of time and value. */
export class Line {
  private readonly keys: (Key & { value: number[] })[];
  private readonly out = [0];

  constructor(pairs: [at: number, value: number, pass?: boolean][]) {
    this.keys = pairs.map(([at, value, pass]) => ({ at, value: [value], pass }));
  }

  at(time: number) {
    return blend(this.keys, time, (key) => key.value, this.out)[0];
  }
}
