import { Caravan } from "./Caravan";
import { Cinema } from "./Cinema";
import { Lanterns } from "./Lanterns";
import type { Spot } from "./Sight";
import { Signal } from "./Signal";
import { Stones } from "./Stones";

/** What can stand beside a company's fire. */
const sights = { lanterns: Lanterns, caravan: Caravan, cinema: Cinema, stones: Stones, signal: Signal };
export type SightName = keyof typeof sights;

export const createSight = (name: SightName, spot: Spot) => new sights[name](spot);
export { ACROSS, loadKit, type Kit, type Sight } from "./Sight";
