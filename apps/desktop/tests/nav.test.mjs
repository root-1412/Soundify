import test from "node:test";
import assert from "node:assert/strict";

import { isKnownTab, nextTab, parseTab, TABS } from "../src/app/nav.js";

test("parseTab accepts known tabs", () => {
  assert.equal(parseTab("settings"), "settings");
  assert.equal(parseTab("models"), "models");
});

test("parseTab maps legacy installed to models", () => {
  assert.equal(parseTab("installed"), "models");
});

test("parseTab falls back to home for null or unknown values", () => {
  assert.equal(parseTab(null), "home");
  assert.equal(parseTab("bogus"), "home");
});

test("nextTab moves forward and wraps", () => {
  assert.equal(nextTab("home", 1), "models");
  assert.equal(nextTab("settings", 1), "home");
});

test("nextTab moves backward and wraps", () => {
  assert.equal(nextTab("home", -1), TABS[TABS.length - 1]);
});

test("isKnownTab rejects legacy and unknown values", () => {
  assert.equal(isKnownTab("settings"), true);
  assert.equal(isKnownTab("installed"), false);
  assert.equal(isKnownTab("bogus"), false);
});
