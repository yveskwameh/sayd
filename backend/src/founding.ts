// How many founding member places there are (Yves, 7 Nov 2026). It was fixed at 500; now the owner changes it
// in the admin dashboard (Finance, Pricing, Founding member card) and everything reads it from here:
// the sold-out check, GET /v1/founding and /v1/prices (the website and both apps), and the founder email.
// Kept in the settings table as 'founding_places'. Never below the places already taken.

import type { Env } from "./env";
import { FOUNDING_SEATS, foundersTaken } from "./polar";
import { rebuildWebsiteNow } from "./prices";
import { now } from "./util";

export const MAX_FOUNDING_PLACES = 10_000;

export class FoundingError extends Error {}

/** The number of founding places. 500 (the launch number) until the owner changes it, or if settings can't be read. */
export async function foundingPlaces(env: Env): Promise<number> {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'founding_places'").first<{ value: string }>().catch(() => null);
  const n = Number(row?.value);
  return Number.isInteger(n) && n > 0 ? n : FOUNDING_SEATS;
}

/** Changes the number of founding places. Returns the new number, the places taken and whether the website is rebuilding. */
export async function setFoundingPlaces(env: Env, places: number, by: string, waitUntil: (p: Promise<unknown>) => void) {
  if (!Number.isInteger(places) || places > MAX_FOUNDING_PLACES) {
    throw new FoundingError(`Use a whole number between 1 and ${MAX_FOUNDING_PLACES.toLocaleString("en-US")}.`);
  }
  const [from, taken] = await Promise.all([foundingPlaces(env), foundersTaken(env)]);
  if (places < taken) {
    throw new FoundingError(`${taken} ${taken === 1 ? "place is" : "places are"} already taken, so there must be at least ${taken}.`);
  }
  if (places < 1) throw new FoundingError("There must be at least 1 place.");
  if (places === from) throw new FoundingError(`There are already ${from} places.`);
  await env.DB.prepare(
    "INSERT INTO settings (key, value, updated_at, updated_by) VALUES ('founding_places', ?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by"
  )
    .bind(String(places), now(), by)
    .run();
  console.log(JSON.stringify({ event: "founding_places_changed", from, to: places, taken, by }));
  // The website builds the number into its pages, so it rebuilds now, like a price change.
  const websiteRebuilding = await rebuildWebsiteNow(env, waitUntil);
  return { fromPlaces: from, places, taken, websiteRebuilding };
}
