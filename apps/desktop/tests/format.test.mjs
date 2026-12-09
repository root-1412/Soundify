import test from "node:test";
import assert from "node:assert/strict";

import { baseName, formatMb, modelSizeMb } from "../src/app/format.js";

test("formatMb keeps values below one gigabyte in megabytes", () => {
  assert.equal(formatMb(512), "512 MB");
});

test("formatMb renders gigabytes with one decimal", () => {
  assert.equal(formatMb(2048), "2.0 GB");
});

test("baseName returns the final path component on either separator", () => {
  assert.equal(baseName("/a/b/c.wav"), "c.wav");
  assert.equal(baseName("C:\\audio\\mix.flac"), "mix.flac");
});

test("modelSizeMb sums every file in a multi-file model", () => {
  const model = {
    files: [{ size_bytes: 1024 * 1024 }, { size_bytes: 1024 * 1024 }],
  };
  assert.equal(modelSizeMb(model), 2);
});
