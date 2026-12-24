import { test } from "node:test";
import assert from "node:assert/strict";
import { accessFailure, PRIVATE_JOURNEY_COPY } from "./accessDenied.js";

test("403 and 404 mean the journey is private or gone", () => {
  assert.equal(accessFailure(403), "denied");
  assert.equal(accessFailure(404), "denied");
});

test("no answer from the server is a connection problem", () => {
  assert.equal(accessFailure(undefined), "offline");
  assert.equal(accessFailure(0), "offline");
});

test("other server answers blame neither access nor the network", () => {
  for (const status of [400, 401, 409, 500, 503]) assert.equal(accessFailure(status), "other");
});

test("the private copy names the journey, not the network", () => {
  assert.doesNotMatch(PRIVATE_JOURNEY_COPY, /connection|network/i);
});
