import { test } from "node:test";
import assert from "node:assert/strict";
import { partnerAccess } from "./partnerAccess.js";

test("missing access flags never imply an invitation policy", () => {
  assert.equal(partnerAccess(), "unavailable");
  assert.equal(partnerAccess({ platform: { enabled: true } }), "unavailable");
  assert.equal(partnerAccess({ agency: { enabled: true } }), "unavailable");
});

test("workspace availability takes precedence over application intake", () => {
  for (const enabled of [true, false]) {
    const platform = { enabled };
    assert.equal(partnerAccess({ agency: { enabled: false }, platform }), "disabled");
    assert.equal(partnerAccess({ agency: { enabled: true }, platform }), enabled ? "open" : "invitation");
  }
});
