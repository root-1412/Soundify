import test from "node:test";
import assert from "node:assert/strict";

import { isKnownTab, nextTab, parseTab, TABS } from "../src/app/nav.js";

test("header tabs are Home, Projects, Models, Studio only", () => {
  assert.deepEqual(TABS, ["home", "projects", "models", "studio"]);
  assert.equal(TABS.indexOf("projects"), TABS.indexOf("home") + 1);
  assert.equal(TABS.includes("mixer"), false);
  assert.equal(TABS.includes("editor"), false);
  assert.equal(TABS.includes("settings"), false);
  assert.equal(TABS.includes("transcribe"), false);
});

test("parseTab accepts known tabs", () => {
  assert.equal(parseTab("settings"), "settings");
  assert.equal(parseTab("models"), "models");
  assert.equal(parseTab("projects"), "projects");
  assert.equal(parseTab("mixer"), "mixer");
  assert.equal(parseTab("editor"), "editor");
  assert.equal(parseTab("transcribe"), "transcribe");
});

test("parseTab maps legacy installed to models", () => {
  assert.equal(parseTab("installed"), "models");
});

test("parseTab falls back to home for null or unknown values", () => {
  assert.equal(parseTab(null), "home");
  assert.equal(parseTab("bogus"), "home");
});

test("nextTab moves forward and wraps across header tabs", () => {
  assert.equal(nextTab("home", 1), "projects");
  assert.equal(nextTab("studio", 1), "home");
  assert.equal(nextTab("settings", 1), "home");
});

test("nextTab moves backward and wraps across header tabs", () => {
  assert.equal(nextTab("home", -1), "studio");
  assert.equal(nextTab("projects", -1), "home");
});

test("isKnownTab rejects legacy and unknown values", () => {
  assert.equal(isKnownTab("settings"), true);
  assert.equal(isKnownTab("projects"), true);
  assert.equal(isKnownTab("mixer"), true);
  assert.equal(isKnownTab("editor"), true);
  assert.equal(isKnownTab("transcribe"), true);
  assert.equal(isKnownTab("installed"), false);
  assert.equal(isKnownTab("bogus"), false);
});
