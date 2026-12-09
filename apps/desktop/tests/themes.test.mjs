import test from "node:test";
import assert from "node:assert/strict";

import { isValidAccent, isValidTheme, resolveTheme } from "../src/app/themes.js";

test("system resolves to light when the OS prefers light", () => {
  assert.equal(resolveTheme("system", true), "light");
});

test("system resolves to dark when the OS prefers dark", () => {
  assert.equal(resolveTheme("system", false), "dark");
});

test("an explicit theme is not overridden by the OS preference", () => {
  assert.equal(resolveTheme("amoled", true), "amoled");
});

test("invalid theme and accent IDs are rejected", () => {
  assert.equal(isValidTheme("bogus"), false);
  assert.equal(isValidTheme("amoled"), true);
  assert.equal(isValidAccent("bogus"), false);
  assert.equal(isValidAccent("mint"), true);
});
