import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { authDestination, safeAuthReturn } from "./safeAuthReturn.js";
import {
  fromSearch,
  readIdeaSession,
  toForm,
  toIdea,
} from "./fellowshipDraft.js";

test("search prefill retains flexible windows and does not invent costs", () => {
  const draft = fromSearch(
    8,
    "?q=Coorg&origin=Pune&from=2090-03&to=2090-04&pace=active&interests=Hiking%2C+food&max=500&currency=USD",
  );
  assert.deepEqual(draft, {
    ...toForm(8),
    destination: "Coorg",
    origin: "Pune",
    pace: "active",
    interests: "Hiking, food",
    flexibleDetails: "From 2090-03 through 2090-04",
    max: "500",
    currency: "USD",
  });
  assert.equal(fromSearch(8, "?from=2090-03&to=2090-03").month, "2090-03");
});

const values = {
  ...toForm(8),
  title: "Weekend",
  destination: "Coorg",
  introduction: "Easy hikes",
};

test("flexible dates and unknown costs stay absent, including after resuming", () => {
  const idea = toIdea(values, 8);
  assert.equal(idea.month, undefined);
  assert.equal(idea.budget, undefined);
  assert.deepEqual(toForm(8, idea.title, idea), values);
  const specified = {
    ...values,
    min: "0",
    max: "650",
    month: "2027-06",
    capacity: "2",
  };
  assert.deepEqual(toForm(8, specified.title, toIdea(specified, 8)), specified);
});

test("capacity, incomplete budgets, whitespace and inverted ranges are rejected", () => {
  assert.equal(toForm(3).capacity, "3");
  for (const invalid of [
    { capacity: "1" },
    { capacity: "6" },
    { title: " " },
    { max: "900" },
    { min: "90", max: "20" },
  ]) {
    assert.throws(() => toIdea({ ...values, ...invalid }, 5));
  }
});

test("refresh restores step, attempt and edits only for the matching storage key", (t) => {
  const saved = { values, step: 2, attempt: randomUUID(), baseRev: 3 };
  const previous = Object.getOwnPropertyDescriptor(
    globalThis,
    "sessionStorage",
  );
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key: string) =>
        key === "owner:idea" ? JSON.stringify(saved) : "bad data",
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "sessionStorage", previous);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  });
  for (const step of [1, 2, 3, 4]) {
    saved.step = step;
    assert.deepEqual(
      readIdeaSession("owner:idea"),
      step === 4 ? undefined : saved,
    );
  }
  assert.equal(readIdeaSession("other:idea"), undefined);
});

test("sign-in only returns to local paths", () => {
  assert.equal(safeAuthReturn("/fellowships/new"), "/fellowships/new");
  for (const path of [
    "//other.example",
    "/\\other.example",
    "https://other.example",
    null,
    {},
  ]) {
    assert.equal(safeAuthReturn(path), "/dashboard");
  }
});

test("only direct sign-ups enter the welcome flow", () => {
  assert.equal(authDestination(undefined, true), "/welcome");
  assert.equal(authDestination(undefined, false), "/dashboard");
  for (const signup of [true, false]) {
    assert.equal(
      authDestination({ pathname: "/invite/example" }, signup),
      "/invite/example",
    );
    assert.equal(
      authDestination({ pathname: "/fellowships/new" }, signup),
      "/fellowships/new",
    );
    assert.equal(
      authDestination({ pathname: "/profile", hash: "#travel-style" }, signup),
      "/profile#travel-style",
    );
    assert.equal(
      authDestination(
        { pathname: "/dashboard", search: "?fellowship=a&view=expenses" },
        signup,
      ),
      "/dashboard?fellowship=a&view=expenses",
    );
    assert.equal(
      authDestination({ pathname: "//other.example", search: "?x=1" }, signup),
      "/dashboard",
    );
  }
});
