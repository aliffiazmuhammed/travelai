import { test } from "node:test";
import assert from "node:assert/strict";
import { groupDecisions, travelRange } from "./groupDecisions.js";

const poll = { _id: "open", votes: [] };
const polls = [
  { ...poll, _id: "closed", closedAt: "2027-01-01" },
  {
    ...poll,
    _id: "answered",
    votes: [
      { userId: "me", label: "Traveller", choice: "sealed", at: "2026-12-01" },
    ],
  },
  poll,
  { ...poll, _id: "removed", deletedAt: "2027-01-01" },
  { ...poll, _id: "agreed" },
];

test("unanswered polls come first, skipping removed and confirmed polls", () => {
  const result = groupDecisions(polls, ["agreed"], "me", true);
  assert.deepEqual(
    result.ordered.map((p) => p._id),
    ["open", "answered", "closed"],
  );
  assert.equal(result.pending, 1);
  assert.equal(result.open, 2);
  assert.equal(groupDecisions(polls, ["agreed"], "other", true).pending, 2);
});
test("viewers see polls without prompts to vote", () => {
  const result = groupDecisions(polls, ["agreed"], "me", false);
  assert.equal(result.pending, 0);
  assert.equal(result.open, 2);
});
test("dates display consistently and unrecognised options stay readable", () => {
  assert.equal(travelRange("2027-03-01 to 2027-03-01"), "1 Mar 2027");
  assert.equal(
    travelRange("2027-03-01 to 2027-03-04"),
    "1 Mar 2027 – 4 Mar 2027",
  );
  assert.equal(travelRange("not a date"), "not a date");
});
