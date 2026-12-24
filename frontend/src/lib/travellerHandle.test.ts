import { test } from "node:test";
import assert from "node:assert/strict";
import {
  availabilityMessage,
  handleReturnState,
  handleProblem,
  isHandleRequired,
  normalizeHandle,
  publishFailure,
  returnIdeaId,
} from "./travellerHandle.js";

class FakeApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

test("handles are normalized the way the server stores them", () => {
  assert.equal(normalizeHandle("  @@Ada_Travels "), "ada_travels");
  assert.equal(normalizeHandle(""), "");
});

test("local handle checks name the fix", () => {
  assert.equal(handleProblem(""), "Choose a handle to publish.");
  assert.equal(handleProblem("ab"), "Handles must be 3–24 characters.");
  assert.equal(handleProblem("a".repeat(25)), "Handles must be 3–24 characters.");
  assert.equal(
    handleProblem("ada-travels"),
    "Handles can use lowercase letters, numbers and underscores only.",
  );
  assert.equal(handleProblem("ada_travels"), null);
});

test("a known unavailable result blocks only the handle it checked", () => {
  const taken = { handle: "ada", available: false, reason: "taken" as const };
  assert.equal(handleProblem("ada", taken), "That handle is already taken.");
  assert.equal(handleProblem("ada2", taken), null);
  assert.equal(handleProblem("ada", { handle: "ada", available: true }), null);
});

test("availability messages match the profile page copy", () => {
  assert.equal(availabilityMessage({ available: true }), "That handle is available.");
  assert.equal(
    availabilityMessage({ available: false, reason: "reserved" }),
    "That word is reserved. Please choose another.",
  );
  assert.equal(
    availabilityMessage({ available: false, reason: "invalid" }),
    "Use 3–24 lowercase letters, numbers or underscores.",
  );
});

test("the missing-handle publish error is recognised by code or message", () => {
  assert.equal(isHandleRequired(new FakeApiError("x", 400, "HANDLE_REQUIRED")), true);
  assert.equal(
    isHandleRequired(new FakeApiError("Choose a traveller handle in your profile first.", 400)),
    true,
  );
  assert.equal(isHandleRequired(new FakeApiError("Update the travel dates before publishing.", 400)), false);
  assert.equal(isHandleRequired(undefined), false);
});

test("publish failures state the server's reason, or an honest fallback", () => {
  assert.equal(
    publishFailure(new FakeApiError("Update the travel dates before publishing.", 400)),
    "Update the travel dates before publishing.",
  );
  assert.equal(
    publishFailure(new Error("")),
    "We couldn’t confirm publication. Check the invitation in My journeys before trying again.",
  );
  assert.equal(
    publishFailure(new TypeError("Failed to fetch")),
    "We couldn’t confirm publication. Check the invitation in My journeys before trying again.",
  );
});

test("profile return state round-trips only a journey id", () => {
  const id = "a".repeat(24);
  assert.equal(returnIdeaId(handleReturnState(id)), id);
  assert.equal(returnIdeaId({ returnTo: { ideaId: "../admin" } }), undefined);
  assert.equal(returnIdeaId(null), undefined);
  assert.equal(returnIdeaId({}), undefined);
});
