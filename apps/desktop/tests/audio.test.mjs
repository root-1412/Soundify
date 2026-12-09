import test from "node:test";
import assert from "node:assert/strict";

import {
  clamp,
  computePeaks,
  dbToGain,
  effectiveMute,
  formatDuration,
  mixDurationSeconds,
  trimRegion,
} from "../src/app/audio.js";

test("dbToGain maps decibels to linear gain", () => {
  assert.ok(Math.abs(dbToGain(0) - 1) < 1e-9);
  assert.ok(Math.abs(dbToGain(6) - 1.9952623) < 1e-6);
  assert.ok(Math.abs(dbToGain(-6) - 0.5011872) < 1e-6);
});

test("clamp keeps values inside the range and rejects NaN", () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-4, 0, 10), 0);
  assert.equal(clamp(14, 0, 10), 10);
  assert.equal(clamp("nope", 2, 10), 2);
});

test("effectiveMute respects mute and solo", () => {
  assert.equal(effectiveMute({ mute: true, solo: false }, false), true);
  assert.equal(effectiveMute({ mute: false, solo: false }, true), true);
  assert.equal(effectiveMute({ mute: false, solo: true }, true), false);
  assert.equal(effectiveMute({ mute: false, solo: false }, false), false);
});

test("formatDuration renders minutes, seconds, and centiseconds", () => {
  assert.equal(formatDuration(0), "0:00.00");
  assert.equal(formatDuration(65.5), "1:05.50");
  assert.equal(formatDuration(-3), "0:00.00");
});

test("computePeaks buckets absolute sample values", () => {
  const peaks = computePeaks(Float32Array.from([0, -0.5, 0.25, 1]), 2);
  assert.equal(peaks.length, 2);
  assert.equal(peaks[0], 0.5);
  assert.equal(peaks[1], 1);
});

test("mixDurationSeconds accounts for positive offsets", () => {
  const stems = [
    { buffer: { duration: 2 }, offsetMs: 0 },
    { buffer: { duration: 1.5 }, offsetMs: 500 },
    { buffer: null, offsetMs: 9000 },
  ];
  assert.equal(mixDurationSeconds(stems), 2);
});

test("trimRegion orders handles and keeps a minimum region", () => {
  assert.deepEqual(trimRegion(200, 100, 1000), { start: 100, end: 200 });
  assert.deepEqual(trimRegion(-10, 50, 1000), { start: 0, end: 50 });
  assert.deepEqual(trimRegion(20, 20, 1000), { start: 20, end: 21 });
  assert.deepEqual(trimRegion(0, 100, 0), { start: 0, end: 0 });
});
