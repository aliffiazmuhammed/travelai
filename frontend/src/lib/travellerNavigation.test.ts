import { test } from "node:test";
import assert from "node:assert/strict";
import { activeDestination, travellerLinks } from "./travellerNavigation.js";

test("guests discover and start groups only when each capability is available", () => {
  assert.deepEqual(travellerLinks(false, true, true).map(l => l.path), ["/fellowships", "/fellowships/new"]);
  assert.deepEqual(travellerLinks(false, false, false), []);
  assert.deepEqual(travellerLinks(false, true, false).map(l => l.label), ["Travel partners"]);
});

test("journeys, group messages and creation have distinct active links", () => {
  const links = travellerLinks(true, true, true);
  const active = (pathname: string, search = "") => links.filter(l => activeDestination(l.path, { pathname, search })).map(l => l.label);
  assert.deepEqual(active("/dashboard", "?journey=messages"), ["Messages"]);
  assert.deepEqual(active("/dashboard", "?journey=joined"), ["My journeys"]);
  assert.deepEqual(active("/fellowships/new"), ["Start a fellowship"]);
  assert.deepEqual(active("/fellowships/123"), ["Travel partners"]);
});
