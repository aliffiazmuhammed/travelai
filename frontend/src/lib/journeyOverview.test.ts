import test from "node:test";
import assert from "node:assert/strict";
import type { Trip } from "@/types/trip";
import { journeyOverview } from "./journeyOverview.js";

function row(fields: Partial<Trip>) {
  return journeyOverview({ role: "owner", ...fields } as Trip, "2027-01-01");
}
const fellowship = {
  destination: "Coorg",
  introduction: "Walk with us",
  capacity: 4,
};

test("host requests take precedence over chat and private plans", () => {
  const host = row({ fellowship, pendingJoinRequests: 2, recruitment: "open" });
  assert.equal(host.queue, true);
  assert.equal(host.chat, false);
  assert.ok(host.priority < row({ status: "ongoing" }).priority);
  assert.equal(
    row({ role: "viewer", pendingJoinRequests: 1, fellowship }).queue,
    false,
  );
});
test("solo drafts stay private and joined groups link to chat", () => {
  const draft = row({ isIdeaDraft: true, fellowship });
  assert.equal(draft.category, "plans");
  assert.equal(draft.action, "Review draft");
  assert.equal(row({ role: "viewer", fellowship }).chat, true);
  assert.equal(
    row({ fellowship, recruitment: "paused" }).action,
    "Manage invitation",
  );
});
test("past trips never suggest active requests or chat", () => {
  for (const trip of [
    { cancelledAt: "2026-09-01" },
    { endDate: "2026-12-31" },
    { status: "completed" as const },
  ]) {
    const result = row({ ...trip, pendingJoinRequests: 1, fellowship });
    assert.equal(result.category, "past");
    assert.equal(result.queue || result.chat, false);
  }
});
