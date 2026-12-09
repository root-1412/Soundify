import test from "node:test";
import assert from "node:assert/strict";

import { isKnownTab, nextTab, parseTab, TABS } from "../src/app/nav.js";

test("tab order puts Projects immediately after Home", () => {
  assert.deepEqual(TABS, [
    "home",
    "projects",
    "models",
    "studio",
    "mixer",
    "editor",
    "settings",
  ]);
  assert.equal(TABS.indexOf("projects"), TABS.indexOf("home") + 1);
});

test("parseTab accepts known tabs", () => {
  assert.equal(parseTab("settings"), "settings");
  assert.equal(parseTab("models"), "models");
  assert.equal(parseTab("projects"), "projects");
  assert.equal(parseTab("mixer"), "mixer");
  assert.equal(parseTab("editor"), "editor");
});

test("parseTab maps legacy installed to models", () => {
  assert.equal(parseTab("installed"), "models");
});

test("parseTab falls back to home for null or unknown values", () => {
  assert.equal(parseTab(null), "home");
  assert.equal(parseTab("bogus"), "home");
});

test("nextTab moves forward and wraps", () => {
  assert.equal(nextTab("home", 1), "projects");
  assert.equal(nextTab("editor", 1), "settings");
  assert.equal(nextTab("settings", 1), "home");
});

test("nextTab moves backward and wraps", () => {
  assert.equal(nextTab("home", -1), TABS[TABS.length - 1]);
  assert.equal(nextTab("projects", -1), "home");
});

test("isKnownTab rejects legacy and unknown values", () => {
  assert.equal(isKnownTab("settings"), true);
  assert.equal(isKnownTab("projects"), true);
  assert.equal(isKnownTab("mixer"), true);
  assert.equal(isKnownTab("editor"), true);
  assert.equal(isKnownTab("installed"), false);
  assert.equal(isKnownTab("bogus"), false);
});
