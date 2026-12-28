import { placeOf as cellAt, LOCATIONS } from "@groundwork/core";
import type { findings } from "../db/schema.js";

type Place = Pick<typeof findings.$inferSelect, "id" | "location" | "span">;

/** By place in the work. The database gives them in the order of the rules, which would say
 * something about them. For the same place the id decides, which is random. */
export function byPlace(a: Place, b: Place): number {
  const [x, y] = [placeOf(a), placeOf(b)];
  return x.part - y.part || x.start - y.start || (a.id < b.id ? -1 : 1);
}

const PARTS = Object.keys(LOCATIONS);
function placeOf({ location, span }: Place) {
  const start = !span ? 0 : "start" in span ? span.start : cellAt(span.cells[0] ?? "A0").row;
  return { part: PARTS.indexOf(location), start };
}
