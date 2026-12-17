import assert from "node:assert/strict";
import test from "node:test";
import { withItineraryDefaults } from "./itineraryDefaults";
import { reapplyAgencyItineraryEdits } from "./agencyItineraryConflict";

test("reapplying an itinerary edit keeps unrelated changes made by another planner", () => {
  const base = withItineraryDefaults({ trip_title: "Kerala", budget_per_person: 10000 });
  const draft = { ...base, trip_title: "Kerala client trip" };
  const latest = { ...base, budget_per_person: 12000 };

  assert.deepEqual(reapplyAgencyItineraryEdits(base, draft, latest), {
    ...latest,
    trip_title: draft.trip_title,
  });
});

test("reapplying overlapping day edits keeps the planner's confirmed day list", () => {
  const blank = withItineraryDefaults();
  const day = {
    day: 1,
    title: "Arrival",
    activities: [],
    stay_recommendations: [],
    transport: [],
    food_spots: [],
    pro_tip: [],
    permit_required: false,
  };
  const base = { ...blank, day_by_day_itinerary: [day] };
  const draft = { ...base, day_by_day_itinerary: [{ ...day, activities: ["Check in"] }] };
  const latest = { ...base, day_by_day_itinerary: [{ ...day, activities: ["Airport pickup"] }] };

  assert.deepEqual(reapplyAgencyItineraryEdits(base, draft, latest).day_by_day_itinerary, draft.day_by_day_itinerary);
  assert.deepEqual(latest.day_by_day_itinerary[0].activities, ["Airport pickup"]);
});
