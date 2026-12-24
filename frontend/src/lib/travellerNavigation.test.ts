import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeDestination,
  mobileLinks,
  travellerLinks,
} from "./travellerNavigation.js";

test("guests discover and start groups only when each capability is available", () => {
  assert.deepEqual(
    travellerLinks(false, true, true).map((l) => l.path),
    ["/fellowships", "/fellowships/new"],
  );
  assert.deepEqual(travellerLinks(false, false, false), []);
  assert.deepEqual(
    travellerLinks(false, true, false).map((l) => l.label),
    ["Discover"],
  );
});

test("journeys, group messages and creation have distinct active links", () => {
  const links = travellerLinks(true, true, true);
  const active = (pathname: string, search = "") =>
    links
      .filter((l) => activeDestination(l.path, { pathname, search }))
      .map((l) => l.label);
  assert.deepEqual(active("/dashboard", "?journey=messages"), ["Messages"]);
  assert.deepEqual(active("/dashboard", "?journey=joined"), ["My journeys"]);
  assert.deepEqual(active("/fellowships/new"), ["Start a fellowship"]);
  assert.deepEqual(active("/fellowships/123"), ["Discover"]);
});

test("mobile destinations respect session and available features", () => {
  assert.deepEqual(
    mobileLinks(true, true, true).map((i) => i.label),
    ["Discover", "Journeys", "Start", "Messages", "Profile"],
  );
  assert.deepEqual(
    mobileLinks(false, true, true).map((i) => i.path),
    ["/fellowships", "/fellowships/new", "/plan"],
  );
  assert.deepEqual(
    mobileLinks(true, false, false).map((i) => i.path),
    ["/fellowships", "/dashboard", "/profile"],
  );
});

test("every mobile tab has an accessible name containing its visible label", () => {
  for (const signedIn of [true, false]) {
    const tabs = mobileLinks(signedIn, true, true);
    for (const tab of tabs) {
      assert.ok(tab.name, "missing name for " + tab.path);
      assert.ok(
        tab.name.toLowerCase().includes(tab.label.toLowerCase()),
        tab.name + " should contain " + tab.label,
      );
    }
  }
  assert.deepEqual(
    mobileLinks(true, true, true).map((i) => i.name),
    ["Discover", "My journeys", "Start a fellowship", "Messages", "Profile"],
  );
  assert.deepEqual(
    mobileLinks(false, true, true).map((i) => i.name),
    ["Discover", "Start a fellowship", "Plan privately"],
  );
});

test("chat and itinerary routes highlight only their owning destination", () => {
  for (const [pathname, expected] of [
    ["/fellowships/a/chat", "Messages"],
    ["/fellowships/a/plan", "Journeys"],
    ["/profile", "Profile"],
    ["/settings", "Profile"],
    ["/fellowships/new/", "Start"],
  ]) {
    const matches = mobileLinks(true, true, true).filter((i) =>
      activeDestination(i.path, { pathname, search: "" }),
    );
    assert.deepEqual(
      matches.map((i) => i.label),
      [expected],
    );
  }
});
