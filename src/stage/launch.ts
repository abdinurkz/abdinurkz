import { CanvasTexture, SRGBColorSpace } from "three";
import { drawPicture } from "@/content/pictures";
import type { Plan } from "@/world/plan";
import { guessTier, QUALITY } from "@/world/quality";
import { World, type FireStyle } from "@/world/World";
import { Journey, type JourneyState } from "./Journey";

export type LaunchOptions = {
  canvas: HTMLCanvasElement;
  veil: HTMLElement;
  road: HTMLElement;
  plan: Plan;
  name: string;
  fires: FireStyle[];
  works: { id: string; tint: string }[];
  stars: number;
  onChange: (state: JourneyState) => void;
};

/** Loads the world and starts the story. */
export async function launch({ canvas, veil, road, plan, name, fires, works, stars, onChange }: LaunchOptions) {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-rubik") || "sans-serif";
  // Banners and pictures are drawn once, so Rubik has to be there first. Only the first name in the list
  // is asked for, because the stand-in font after it is missing on some devices, and that counts as a failure.
  const [rubik] = family.split(",");
  await Promise.allSettled([document.fonts.load(`900 100px ${rubik}`), document.fonts.load(`800 100px ${rubik}`, "₸")]);
  const pictures = works.map(({ id, tint }) => {
    const texture = new CanvasTexture(drawPicture(id, family));
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    return { texture, tint };
  });
  const world = await World.create({ canvas, plan, name, fires, stars, pictures, quality: QUALITY[guessTier()] });
  world.resize(canvas.clientWidth, canvas.clientHeight, devicePixelRatio || 1);
  await world.prepare();
  const journey = new Journey(world, plan, { canvas, veil, road }, onChange);
  journey.run();
  return journey;
}
