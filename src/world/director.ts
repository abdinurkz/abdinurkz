import { Vector3 } from "three";
import { BOULDER_TOP } from "./beacon";
import type { Action, Face } from "./hero/Nur";
import { SIGN_GAP, type Land } from "./land";
import { clamp, ease, lerp, smoothstep } from "./math";
import type { Beat, Plan } from "./plan";
import { ACROSS, type SightName } from "./sights";
import { blend, Line, type Key } from "./track";
import { CROWN_HEIGHT } from "./yurt";

/** How the scene is framed: the shape of the window, and the size of the name in it. */
export type Frame = { tall: boolean; aspect: number; nameWidth: number; nameTall: number };

/** Everything that depends on how far the story has come. */
export type Moment = {
  hour: number;
  spring: number;
  nur: { s: number; x: number; y: number; z: number; yaw: number; face: Face; elder: number; thread: number; lantern: number };
  acts: Record<Action, number>;
  letters: number;
  nurLetters: number;
  sweep: number;
  /**
   * For each fire: how strongly it burns, how far its light has spread in metres, and how far the story
   * has come through its chapter and through the walk after it, from 0 to 1.
   */
  fires: { power: number; reach: number; into: number; past: number }[];
  door: number;
  hearth: number;
  /** 1 while the camera is inside the yurt. */
  inside: number;
  stars: number;
  screen: { from: number; to: number; turn: number; power: number };
  tree: number;
};

export type View = { target: Vector3; turn: number; rise: number; far: number; fov: number; at: [number, number] };

type Shot = {
  /** The point to look at. */
  target: [number, number, number] | (() => [number, number, number]);
  /** Around the target, in turns of the compass: 0 looks down the road, and a quarter looks across it. */
  turn: number;
  /** Above the target, in radians. */
  rise: number;
  far: number;
  fov: number;
  /** Where the target sits in the window, from -1 to 1. */
  at?: [number, number];
};
type ShotKey = Key & { shot: Shot };

/** A view of a sight, in metres from its fire as the reader sees it: sideways, up, and deeper into the picture. */
type Overlook = { from: [aside: number, up: number, deeper: number]; rise: number; far: number; fov: number; at: [number, number] };

/** The widest view of each sight, for wide and for tall windows. */
const overlooks: Record<SightName, [wide: Overlook, tall: Overlook]> = {
  lanterns: [
    { from: [1.7, 2.9, 0.5], rise: -0.03, far: 10.6, fov: 46, at: [0.34, -0.2] },
    { from: [1.2, 2.9, 0.5], rise: -0.03, far: 13.5, fov: 50, at: [0, 0.31] },
  ],
  caravan: [
    { from: [2.4, 1, 1.5], rise: 0.27, far: 10, fov: 42, at: [0.34, -0.06] },
    { from: [3.4, 1.1, 2.6], rise: 0.36, far: 15.5, fov: 48, at: [0, 0.36] },
  ],
  cinema: [
    { from: [2.3, 2.15, 1.5], rise: 0.07, far: 9.8, fov: 41, at: [0.36, -0.02] },
    { from: [2.9, 2.4, 2], rise: 0.07, far: 14, fov: 46, at: [0, 0.34] },
  ],
  stones: [
    { from: [2.5, 1.7, 1.5], rise: 0.05, far: 9.2, fov: 40, at: [0.36, -0.05] },
    { from: [3.2, 1.9, 1.6], rise: 0.05, far: 14.5, fov: 46, at: [0, 0.34] },
  ],
  signal: [
    { from: [2.4, 2.5, 1.5], rise: 0.03, far: 10, fov: 44, at: [0.34, -0.08] },
    { from: [2.9, 2.7, 1.5], rise: 0.03, far: 14.5, fov: 48, at: [0, 0.34] },
  ],
};

/** The camera's turn under the constellation, so that its horns stand upright. */
export const STARS_TURN = 0.9;

const angle = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Turns a point in the story into places, poses, light and a camera. */
export class Director {
  readonly moment: Moment;
  readonly view: View = { target: new Vector3(), turn: 0, rise: 0, far: 10, fov: 40, at: [0, 0] };
  /** The side of the road on which each beacon stands. */
  readonly sides: number[];
  readonly places: Vector3[];
  readonly tree = new Vector3();
  /** The rock Nur stands on in the first scene. */
  readonly boulder = new Vector3();
  private readonly beats: Beat[];
  private readonly nurAt = new Vector3();
  private readonly hour: Line;
  private walk!: Line;
  private aside!: Line;
  private stances: { from: number; to: number; yaw: number }[] = [];
  private shots: ShotKey[] = [];
  private readonly mixed = new Array<number>(9).fill(0);

  constructor(private readonly plan: Plan, private readonly land: Land) {
    this.beats = plan.beats;
    const fires = this.of("fire", "company");
    this.sides = fires.map((beat) => beat.side ?? 1);
    this.places = land.layout.beacons.map((s, i) => {
      const at = land.road(s);
      at.x += this.sides[i] * 2.35;
      at.y = land.height(at.x, at.z);
      return at;
    });
    const { summit } = land.layout;
    this.tree.set(land.roadX(summit) - 2.7, 0, -(summit - 0.9));
    this.tree.y = land.height(this.tree.x, this.tree.z);

    const [title, name] = this.beats;
    const works = this.of("work");
    const [sky] = this.of("sky");
    const [end] = this.of("end");
    const night = fires[fires.length - 1];
    this.hour = new Line([
      [title.start, 0], [title.end, 0.02], [name.start, 0.07, true], [name.end, 0.11, true], [fires[0].start, 0.2, true],
      [fires[0].end, 0.27, true], ...(fires.length > 1 ? ([[night.start, 0.42, true]] as [number, number, boolean][]) : []),
      [works[0].start, 0.52], [sky.start, 0.58], [sky.end, 0.64], [lerp(sky.end, end.start, 0.45), 0.79, true], [end.start, 0.93], [end.end, 0.95],
    ]);

    this.moment = {
      hour: 0, spring: 0,
      nur: { s: 0, x: 0, y: 0, z: 0, yaw: 0, face: "smile", elder: 0, thread: 0, lantern: 1 },
      acts: { wave: 0, raise: 0, light: 0, sit: 0, cheer: 0, point: 0 },
      letters: 0, nurLetters: 0, sweep: 0,
      fires: fires.map(() => ({ power: 0, reach: 0, into: 0, past: 0 })),
      door: 0, hearth: 0, inside: 0, stars: 0,
      screen: { from: 0, to: 0, turn: 0, power: 0 }, tree: 0,
    };
    this.frame({ tall: false, aspect: 1.7, nameWidth: 18, nameTall: 3 });
  }

  private of(...kinds: Beat["kind"][]) {
    return this.beats.filter((b) => kinds.includes(b.kind));
  }

  /** Lays out Nur's stops and the camera's shots for a window of this shape. */
  frame(f: Frame) {
    const { land, beats } = this;
    const { beacons, yurt, summit } = land.layout;
    const [title, name] = beats;
    const fires = this.of("fire", "company");
    const works = this.of("work");
    const [sky] = this.of("sky");
    const [end] = this.of("end");
    const pick = <T,>(wide: T, tall: T) => (f.tall ? tall : wide);
    const between = (a: Beat, b: Beat, t: number) => lerp(a.end, b.start, t);
    /** How far back to stand to fit so many metres across the window. */
    const wide = (fov: number, metres: number) => metres / (2 * Math.tan((fov * Math.PI) / 360) * f.aspect);
    /** A window that is nearly square needs a wider view, so that the sights beside the fires stay in it. */
    const room = pick(clamp((1.72 / f.aspect) ** 0.85, 1, 1.5), 1);
    const widen = (fov: number) => (Math.atan(Math.tan((fov * Math.PI) / 360) * room) * 360) / Math.PI;

    // The first view fits the name into the window. Nur stands on a rock in front of it, at the same place in every window.
    const half = f.nameWidth / 2 + SIGN_GAP;
    /** On two rows the name is tall, so a window that isn't has to show more of the land beside it. */
    const roomFor = (metres: number, rows: number) => pick(metres, Math.max(metres, f.nameTall * rows * f.aspect));
    const opening = { across: roomFor(f.nameWidth * pick(1.4, 1.16), 1.82), fov: 34, x: -half + f.nameWidth * pick(0.095, 0) };
    const away = wide(opening.fov, opening.across);
    // Where Nur stands in each chapter: metres along the road, metres to the right of it, and a direction.
    const walk: [number, number, boolean?][] = [];
    const aside: [number, number, boolean?][] = [];
    this.stances = [];
    const stop = (beat: Beat, s: number, x: number, yaw: number) => {
      walk.push([beat.start, s], [beat.end, s]);
      aside.push([beat.start, x], [beat.end, x]);
      this.stances.push({ from: beat.start, to: beat.end, yaw });
    };
    const near0 = pick(0.543, 0.36);
    const perch = { s: -away * near0, x: opening.x + pick(0.4, 0.37) * opening.across * (1 - near0) };
    this.boulder.set(perch.x, land.height(perch.x, -perch.s), -perch.s);
    stop(title, perch.s, perch.x, pick(-0.3, -0.12));
    stop(name, pick(-1.15, -3.6), pick(-0.55, -2.5), pick(-0.5, -0.45));
    fires.forEach((beat, i) => {
      const side = this.sides[i];
      if (!beat.sight) return stop(beat, beacons[i] - 0.15, side * 0.78, side * (Math.PI / 2 + 0.1));
      // Nur leaves the road to light this fire from the near side, and then turns around to watch.
      const half = lerp(beat.start, beat.end, 0.5);
      stop(beat, beacons[i] - 1.5, side * 2, side * (Math.PI - 0.24));
      this.stances[this.stances.length - 1].to = half;
      this.stances.push({ from: half + 0.3, to: beat.end, yaw: side * (Math.PI - ACROSS * 1.25) });
      aside.splice(-2, 0, [beat.start - 0.55, 0]);
      aside.push([beat.end + 0.45, 0]);
    });
    const seat = { s: yurt - pick(0.15, 0.35), x: pick(2.05, 1.12), yaw: pick(-0.95, -0.7) };
    for (const beat of [...works, sky]) stop(beat, seat.s, seat.x, seat.yaw);
    const cut = between(sky, end, 0.46);
    walk.push([cut, seat.s], [cut, summit - 9], [between(sky, end, 0.55), summit - 8]);
    aside.push([cut, seat.x], [cut, 0]);
    stop(end, summit - 0.2, pick(0.15, 0.2), pick(2.45, 2.5));
    this.walk = new Line(walk);
    this.aside = new Line(aside);

    // The camera.
    const keys: ShotKey[] = [];
    const add = (at: number, shot: Shot, pass?: boolean) => keys.push({ at, shot, pass });
    const near = (x: number, y: number, z: number) => () => [this.nurAt.x + x, this.nurAt.y + y, this.nurAt.z + z] as [number, number, number];
    const name0 = { target: [opening.x, f.nameTall * 0.52, 0] as [number, number, number], fov: opening.fov, at: pick([0, 0.16], [0, 0.26]) as [number, number] };
    // The camera stays just above the grass, however far back it has to stand.
    const low = pick((0.8 - name0.target[1]) / away, -0.02);
    add(title.start, { ...name0, turn: 0.05, rise: low, far: away });
    add(title.end, { ...name0, turn: 0.02, rise: low, far: away * 0.96 });

    const lit = f.nameWidth * pick(0.21, 0.5);
    add(name.start, { target: [-SIGN_GAP - lit + pick(1.3, 0.9), pick(1.7, 2), 0.4], turn: pick(0.3, 0.16), rise: 0.0, far: wide(pick(50, 38), roomFor(lit * 2 + pick(10.8, 3.4), 2.3)), fov: pick(50, 38), at: pick([0.3, -0.26], [0, 0.24]) });
    add(name.end, { target: [-SIGN_GAP - lit + pick(1.5, 1.1), pick(1.7, 2), 0.4], turn: pick(0.18, 0.1), rise: 0.0, far: wide(pick(50, 38), roomFor(lit * 2 + pick(10, 3), 2.25)), fov: pick(50, 38), at: pick([0.3, -0.26], [0, 0.24]) });

    fires.forEach((beat, i) => {
      const side = this.sides[i];
      const before = i ? fires[i - 1] : name;
      const at = this.places[i];
      const mid: [number, number, number] = [at.x - side * 0.75, at.y + 1.75, at.z];
      const x = pick(side * 0.38, 0);
      // Past the last fire the camera swings to the other side of the road, so that nothing comes between it and Nur.
      const clear = before.side === -side ? 0.24 : -0.42;
      add(between(before, beat, 0.36), { target: near(0, 1.15, -1), turn: side * clear, rise: 0.07, far: pick(6.2, 7.6), fov: 40, at: [x * 0.4, pick(-0.08, 0.1)] }, true);
      add(between(before, beat, 0.72), { target: near(0, 1.25, -0.5), turn: side * -0.8, rise: 0.1, far: pick(6.4, 7.6), fov: 38, at: [x, pick(-0.05, 0.16)] }, true);
      add(beat.start, { target: mid, turn: side * -0.62, rise: 0.05, far: pick(7.4, 9.8) * room, fov: 38, at: [x, pick(-0.12, 0.2)] });
      if (!beat.sight) {
        add(beat.end, { target: [mid[0], mid[1] - 0.2, mid[2]], turn: side * -0.34, rise: 0.23, far: pick(9.8, 12.8) * room, fov: 38, at: [x, pick(-0.1, 0.22)] });
        return;
      }
      const { from: [aside, up, deeper], at: [ax, ay], far, fov, rise } = overlooks[beat.sight][pick(0, 1)];
      const target: [number, number, number] = [
        at.x + side * (aside * Math.cos(ACROSS) + deeper * Math.sin(ACROSS)), at.y + up, at.z + aside * Math.sin(ACROSS) - deeper * Math.cos(ACROSS),
      ];
      const view: Shot = { target, turn: side * -ACROSS, rise, far: far * room, fov, at: [side * ax, ay] };
      add(lerp(beat.start, beat.end, 0.64), { ...view, turn: side * -(ACROSS + 0.06), far: view.far * 1.05 });
      add(beat.end, view);
    });

    const last = fires[fires.length - 1];
    const floor = land.height(0, -yurt);
    const inYurt = (x: number, y: number, z: number): [number, number, number] => [x, floor + y, -yurt + z];
    add(between(last, works[0], 0.34), { target: near(0, 1.35, -3), turn: 0.16, rise: 0.09, far: pick(8.4, 10), fov: 40, at: [0, 0.04] }, true);
    add(between(last, works[0], 0.6), { target: inYurt(0, 1.75, 4.6), turn: 0.03, rise: 0.02, far: pick(9.4, 12), fov: 40, at: [0, 0] }, true);
    add(between(last, works[0], 0.82), { target: inYurt(0, 1.5, 0), turn: 0.01, rise: 0.0, far: 4.9, fov: 46, at: [0, 0] }, true);
    const hearth = pick(
      { target: inYurt(0.55, 1.9, 0), turn: 0.05, rise: -0.06, far: 4.2, fov: widen(52), at: [0.34, 0] as [number, number] },
      { target: inYurt(0, 1.75, 0), turn: 0.02, rise: -0.02, far: 4.45, fov: 68, at: [0, 0.2] as [number, number] },
    );
    works.forEach((beat, i) => {
      const sway = i % 2 ? -0.07 : 0.07;
      add(beat.start, { ...hearth, turn: hearth.turn + sway });
      add(beat.end, { ...hearth, turn: hearth.turn + sway * 0.4, far: hearth.far - 0.22 });
    });

    const over = Math.PI - 0.62;
    add(between(works[works.length - 1], sky, 0.55), { target: inYurt(0.2, 3.4, 0), turn: 0.25, rise: -0.62, far: 3.4, fov: 54, at: [0, 0] }, true);
    // Up from the floor and out between the bars of the crown, until there is nothing but sky.
    const stars = { rise: -1.5, fov: pick(widen(46), 58), at: pick([0.36, 0.04], [0, 0.24]) as [number, number] };
    add(sky.start, { ...stars, target: inYurt(0, CROWN_HEIGHT, 0), turn: 0.35, far: 4 });
    add(lerp(sky.start, sky.end, 0.4), { ...stars, target: inYurt(0.56, CROWN_HEIGHT + 3, 0.56), turn: STARS_TURN - 0.12, far: 3.3 }, true);
    add(sky.end, { ...stars, target: inYurt(0.56, CROWN_HEIGHT + 5, 0.56), turn: STARS_TURN + 0.06, far: 3 });
    const up = { turn: over, rise: -1.32, far: 6, fov: 48, at: [0, 0] as [number, number] };
    add(cut, { ...up, target: inYurt(0.4, CROWN_HEIGHT + 9.5, 0.4) }, true);
    const top = land.road(summit);
    add(cut, { ...up, target: [top.x, top.y + 13, top.z] }, true);
    add(between(sky, end, 0.7), { target: [top.x + 0.2, top.y + 4.4, top.z], turn: over + 0.05, rise: -0.34, far: 8.5, fov: 46, at: [0, 0.05] }, true);
    add(end.start, { target: [top.x - pick(0.7, 0.5), top.y + pick(1.7, 1.9), top.z], turn: over + 0.1, rise: pick(0.045, 0.06), far: pick(8.2, 11.4) * room, fov: 42, at: pick([0.4, -0.12], [0.06, -0.3]) });
    add(end.end, { target: [top.x - pick(0.7, 0.5), top.y + pick(1.7, 1.9), top.z], turn: over + 0.17, rise: pick(0.055, 0.07), far: pick(7.8, 10.9) * room, fov: 42, at: pick([0.4, -0.12], [0.06, -0.3]) });
    this.shots = keys;
  }

  /** Works out the state of the world at a point in the story. */
  at(time: number): Moment {
    const m = this.moment;
    const { beats, land } = this;
    const { yurt } = land.layout;
    const [title, name] = beats;
    const fires = this.of("fire", "company");
    const works = this.of("work");
    const [sky] = this.of("sky");
    const [end] = this.of("end");
    const within = (a: number, b: number) => clamp((time - a) / (b - a));
    /** Rises as a chapter arrives and falls as it goes, with room on both sides. */
    const during = (beat: Beat, lead = 0.25, trail = 0.35) => smoothstep(beat.start - lead, beat.start, time) * (1 - smoothstep(beat.end, beat.end + trail, time));

    m.hour = this.hour.at(time);
    m.spring = smoothstep(lerp(sky.end, end.start, 0.45), end.start, time);

    // Nur.
    const n = m.nur;
    n.s = this.walk.at(time);
    const road = land.road(n.s, this.nurAt);
    road.x += this.aside.at(time);
    road.y = Math.abs(n.s - yurt) < 5 ? land.height(0, -yurt) + 0.045 : land.height(road.x, road.z);
    road.y += BOULDER_TOP * (1 - smoothstep(0.5, 1.15, Math.hypot(road.x - this.boulder.x, road.z - this.boulder.z)));
    [n.x, n.y, n.z] = [road.x, road.y, road.z];
    // The way Nur is going, which can leave the road for a few steps.
    const [s0, s1] = [this.walk.at(time - 0.01), this.walk.at(time + 0.01)];
    const step = land.roadX(s1) + this.aside.at(time + 0.01) - land.roadX(s0) - this.aside.at(time - 0.01);
    const heading = land.heading(n.s);
    let yaw = s1 - s0 > 0.004 && s1 - s0 < 2 ? heading + angle(heading, Math.atan2(step, s0 - s1)) : heading;
    for (const stance of this.stances) {
      const k = smoothstep(stance.from - 0.42, stance.from - 0.06, time) * (1 - smoothstep(stance.to + 0.02, stance.to + 0.3, time));
      yaw += angle(yaw, stance.yaw) * k;
    }
    n.yaw = yaw;

    const a = m.acts;
    a.wave = during(title, 1, 0.3);
    a.raise = during(name, 0.1, 0.25);
    a.light = 0;
    a.cheer = 0;
    a.point = 0;
    m.fires.forEach((fire, i) => {
      const beat = fires[i];
      const into = within(beat.start, beat.end);
      a.light = Math.max(a.light, smoothstep(beat.start - 0.22, beat.start, time) * (1 - smoothstep(0.3, 0.44, into)));
      a.cheer = Math.max(a.cheer, smoothstep(0.42, 0.54, into) * (beat.sight ? 1 - smoothstep(0.72, 0.84, into) : 1 - smoothstep(beat.end - 0.05, beat.end + 0.15, time)));
      fire.into = into;
      fire.past = within(beat.end, beat.end + beat.travel);
      fire.power = smoothstep(0.08, 0.34, into);
      fire.reach = ease(clamp((into - 0.14) / 0.8)) * 25;
      if (time < beat.start) fire.power = fire.reach = 0;
    });
    a.sit = smoothstep(works[0].start - 0.45, works[0].start - 0.12, time) * (time < sky.end + 1 ? 1 : 0);
    if (time > lerp(sky.end, end.start, 0.46)) {
      a.sit = 0;
      a.wave = smoothstep(end.start - 0.2, end.start, time);
    }
    n.face = a.cheer > 0.5 || time > end.start - 0.3 ? "laugh" : "smile";
    n.thread = smoothstep(name.start, name.end, time) * 0.45 + 0.55 * smoothstep(fires[0].start, fires[0].end, time);
    n.lantern = 1 + a.raise * 0.9 + a.light * 0.5 - m.spring * 0.35;
    n.elder = Math.max(0, ...works.map((beat) => (beat.elder ? during(beat, 0.3, 0.5) : 0)));

    // The name.
    m.sweep = ease(within(name.start - 0.12, name.end - 0.35)) * 30;
    m.nurLetters = smoothstep(name.start - 0.15, name.start + 0.2, time) * 1.15;
    m.letters = 0.1 * smoothstep(title.start, title.end, time);

    // The yurt, its pictures and the sky above it.
    const [first, last] = [works[0], works[works.length - 1]];
    const before = fires[fires.length - 1];
    m.door = smoothstep(lerp(before.end, first.start, 0.4), lerp(before.end, first.start, 0.62), time);
    m.hearth = smoothstep(before.end - 0.4, before.end + 0.5, time) * (0.8 + 0.2 * m.door);
    m.inside = time > lerp(before.end, first.start, 0.86) && time < sky.end + 0.7 ? 1 : 0;
    let index = 0;
    while (index < works.length - 1 && time > works[index].end) index++;
    m.screen.to = index;
    m.screen.from = Math.max(0, index - 1);
    m.screen.turn = index ? within(works[index - 1].end, works[index].start) : 1;
    m.screen.power = smoothstep(first.start - 0.3, first.start + 0.1, time) * (1 - smoothstep(last.end, last.end + 0.35, time));
    m.stars = smoothstep(sky.start - 0.1, sky.end - 0.4, time) * (1 - smoothstep(sky.end + 0.05, sky.end + 0.45, time));
    m.tree = time > sky.end ? 1 : 0;
    return m;
  }

  /** Works out the camera. Call it after `at`, because some shots follow Nur. */
  look(time: number) {
    const view = this.view;
    const read = ({ shot }: ShotKey) => {
      const [x, y, z] = typeof shot.target === "function" ? shot.target() : shot.target;
      const [ax, ay] = shot.at ?? [0, 0];
      return [x, y, z, shot.turn, shot.rise, Math.log(shot.far), shot.fov, ax, ay];
    };
    const [x, y, z, turn, rise, far, fov, ax, ay] = blend(this.shots, time, read, this.mixed);
    view.target.set(x, y, z);
    view.turn = turn;
    view.rise = rise;
    view.far = Math.exp(far);
    view.fov = fov;
    view.at[0] = ax;
    view.at[1] = ay;
    return view;
  }

  get length() {
    return this.plan.length;
  }
}
