import test from "node:test";
import assert from "node:assert/strict";
import { dashboardSection, workspaceLink } from "./fellowshipWorkspace.js";

test("workspace links keep the selected fellowship on refresh", () => {
  for (const section of ["overview", "itinerary", "expenses"] as const) {
    const url = new URL(
      workspaceLink("group&2", section),
      "https://example.org",
    );
    assert.equal(url.searchParams.get("fellowship"), "group&2");
    assert.equal(dashboardSection(url.search), section);
  }
});
test("chat stays on the protected member route and unrelated queries default to overview", () => {
  assert.equal(workspaceLink("group", "chat"), "/fellowships/group/chat");
  for (const query of [
    "?view=expenses",
    "?fellowship=group&view=chat",
    "?fellowship=group&view=unknown",
    "?journey=messages",
  ])
    assert.equal(dashboardSection(query), "overview");
});
