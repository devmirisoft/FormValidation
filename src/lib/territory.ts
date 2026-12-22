// Sales territory: regions (admins map states to them on /staff/regions) and the state → city list
// from public/data/places.json. Pure module: safe in client components.
import places from "../../public/data/places.json";
import type { SalesRegion } from "../generated/prisma/enums";

export type { SalesRegion };

export const SALES_REGIONS = [
  "NORTH_1",
  "NORTH_2",
  "SOUTH_1",
  "SOUTH_2",
  "WEST_1",
  "WEST_2",
  "EAST",
  "ROM",
  "CENTRAL",
] as const satisfies readonly SalesRegion[];

export const REGION_LABELS: Record<SalesRegion, string> = {
  NORTH_1: "North 1",
  NORTH_2: "North 2",
  SOUTH_1: "South 1",
  SOUTH_2: "South 2",
  WEST_1: "West 1",
  WEST_2: "West 2",
  EAST: "East",
  ROM: "ROM",
  CENTRAL: "Central",
};

/** State or union territory → its cities. Names match the customer master's INDIAN_STATES. */
export const CITIES_BY_STATE: ReadonlyMap<string, readonly string[]> = new Map(
  [...places.states, ...places.union_territories].map((s) => [s.name, s.cities]),
);

export const STATE_NAMES: readonly string[] = [...CITIES_BY_STATE.keys()].sort((a, b) => a.localeCompare(b));

/** A city is stored with its state: some names exist in two states (Bilaspur, Udaipur). */
export const cityKey = (state: string, city: string) => `${city}, ${state}`;

/** The state of a stored city key, or null if it isn't a city in places.json. */
export function stateOfCity(key: string): string | null {
  const i = key.lastIndexOf(", ");
  const state = key.slice(i + 2);
  return i > 0 && CITIES_BY_STATE.get(state)?.includes(key.slice(0, i)) ? state : null;
}

/** The city name of a stored key ("Bilaspur, Chhattisgarh" → "Bilaspur"). */
export function cityName(key: string): string {
  const i = key.lastIndexOf(", ");
  return i > 0 ? key.slice(0, i) : key;
}

// ---- Reports: a customer's region ----

/** Every INTERNATIONAL customer, whatever its state. */
export const INTERNATIONAL = "International";
/** A domestic customer whose state isn't mapped to a region yet. */
export const UNMAPPED = "Unmapped";
export const REPORT_REGIONS: readonly string[] = [...SALES_REGIONS, INTERNATIONAL, UNMAPPED];

export const regionLabel = (key: string): string => REGION_LABELS[key as SalesRegion] ?? key;

/** Same rule as regionSql in modules/reports/dimensions.ts. */
export function regionOf(type: "DOMESTIC" | "INTERNATIONAL", state: string, regionByState: ReadonlyMap<string, SalesRegion>): string {
  if (type === "INTERNATIONAL") return INTERNATIONAL;
  return regionByState.get(state) ?? UNMAPPED;
}
