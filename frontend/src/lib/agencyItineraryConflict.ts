import type { ItineraryData } from "@/types/trip";

/** Reapply the fields the planner edited over the latest confirmed itinerary. */
export function reapplyAgencyItineraryEdits(
  base: ItineraryData,
  draft: ItineraryData,
  latest: ItineraryData,
): ItineraryData {
  const merged = { ...latest };
  for (const field of Object.keys(draft) as Array<keyof ItineraryData>) {
    if (JSON.stringify(base[field]) !== JSON.stringify(draft[field])) {
      Object.assign(merged, { [field]: draft[field] });
    }
  }
  return merged;
}
