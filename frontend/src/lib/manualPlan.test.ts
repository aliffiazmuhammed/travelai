import assert from "node:assert/strict";
import { test } from "node:test";
import { prefillManualPlan, proposalToManualPlanPayload, toManualPlanPayload } from "./manualPlan.js";
import type { Trip } from "@/types/trip";

const baseTrip: Trip = {
  _id: "000000000000000000000099",
  title: "Coorg weekend",
  isIdeaDraft: true,
  rev: 3,
  startDate: "2027-04-02T00:00:00.000Z",
  endDate: "2027-04-04T00:00:00.000Z",
  fellowship: {
    destination: "Coorg",
    introduction: "Easy trails",
    capacity: 4,
    pace: "active",
    budget: { min: 4000, max: 6000, currency: "INR" },
  },
  tripDetails: {
    trip_title: "Coorg weekend",
    day_by_day_itinerary: [],
  } as Trip["tripDetails"],
  createdAt: "2026-12-22T00:00:00.000Z",
  updatedAt: "2026-12-22T00:00:00.000Z",
};

test("prefillManualPlan preserves agreed dates, pace, and budget without inventing days", () => {
  const values = prefillManualPlan(baseTrip);
  assert.equal(values.mode, "blank");
  assert.equal(values.title, "Coorg weekend");
  assert.equal(values.destination, "Coorg");
  assert.equal(values.startDate, "2027-04-02");
  assert.equal(values.endDate, "2027-04-04");
  assert.equal(values.budgetPerPerson, "6000");
  assert.equal(values.pace, "packed");
  assert.equal(values.days.length, 3);
});

test("prefillManualPlan keeps undecided dates and budget blank", () => {
  const values = prefillManualPlan({
    ...baseTrip,
    startDate: undefined,
    endDate: undefined,
    fellowship: { destination: "Hampi", introduction: "Flexible", capacity: 3 },
  });
  assert.equal(values.startDate, "");
  assert.equal(values.endDate, "");
  assert.equal(values.budgetPerPerson, "");
  assert.equal(values.pace, "balanced");
  assert.equal(values.days.length, 1);

  const payload = toManualPlanPayload(values, 3, "attempt-1");
  assert.equal(payload.startDate, null);
  assert.equal(payload.endDate, null);
  assert.equal(payload.budgetPerPerson, null);
  assert.deepEqual(payload.days, []);
  assert.equal(payload.attemptId, "attempt-1");
});

test("toManualPlanPayload validates draft days and rejects invalid ranges", () => {
  const values = prefillManualPlan(baseTrip);
  values.mode = "draft";
  values.days[0].title = "Arrival";
  values.days[0].activitiesText = " Check in \n\n Coffee walk ";
  const payload = toManualPlanPayload(values, 5);
  assert.equal(payload.days.length, 3);
  assert.deepEqual(payload.days[0], { title: "Arrival", activities: ["Check in", "Coffee walk"] });

  assert.throws(() => toManualPlanPayload({ ...values, endDate: "" }, 5));
  assert.throws(() => toManualPlanPayload({ ...values, endDate: "2027-04-01" }, 5));
  assert.throws(() => toManualPlanPayload({ ...values, budgetPerPerson: "-1" }, 5));
});

test("proposalToManualPlanPayload reuses the manual apply contract with rich activities", () => {
  const payload = proposalToManualPlanPayload(
    {
      title: "Coorg AI Weekend",
      durationDays: 2,
      budgetPerPerson: 5500,
      season: "Winter",
      highlights: ["Coffee"],
      provider: "gemini",
      cached: false,
      days: [
        {
          title: "Arrival",
          activities: [
            { title: "Homestay check-in", time: "14:00", location_name: "Madikeri" },
          ],
        },
      ],
    },
    { startDate: "2027-04-02", endDate: "2027-04-03", pace: "relaxed" },
    4,
    "apply-1"
  );
  assert.equal(payload.mode, "draft");
  assert.equal(payload.baseRev, 4);
  assert.equal(payload.attemptId, "apply-1");
  assert.equal(payload.startDate, "2027-04-02");
  assert.equal(payload.budgetPerPerson, 5500);
  assert.deepEqual(payload.days[0].activities[0], {
    title: "Homestay check-in",
    time: "14:00",
    location_name: "Madikeri",
  });
});
