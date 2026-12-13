import test from "node:test";
import assert from "node:assert/strict";

import {
  formatTimestamp,
  languageLabel,
  plainText,
  toSrt,
  toVtt,
} from "../src/app/transcript.js";

test("formatTimestamp shows minutes, seconds, and tenths", () => {
  assert.equal(formatTimestamp(65.5), "01:05.5");
  assert.equal(formatTimestamp(0), "00:00.0");
  assert.equal(formatTimestamp(2.5), "00:02.5");
});

test("formatTimestamp rolls over to the next minute", () => {
  assert.equal(formatTimestamp(59.96), "01:00.0");
  assert.equal(formatTimestamp(119.96), "02:00.0");
});

test("formatTimestamp shows hours once the audio is longer than an hour", () => {
  assert.equal(formatTimestamp(3661.5), "01:01:01.5");
});

test("formatTimestamp clamps negative values to zero", () => {
  assert.equal(formatTimestamp(-4), "00:00.0");
});

test("toSrt writes numbered cues with SubRip timestamps", () => {
  const srt = toSrt([{ start: 0, end: 2.5, text: "مرحبا" }]);
  assert.ok(srt.includes("00:00:00,000 --> 00:00:02,500"));
  assert.ok(srt.includes("مرحبا"));
  assert.ok(srt.startsWith("1\n"));
});

test("toSrt separates cues with a blank line", () => {
  const srt = toSrt([
    { start: 0, end: 1, text: "أولى" },
    { start: 1, end: 2, text: "ثانية" },
  ]);
  assert.equal(srt, "1\n00:00:00,000 --> 00:00:01,000\nأولى\n\n2\n00:00:01,000 --> 00:00:02,000\nثانية\n");
});

test("toVtt starts with the WEBVTT header and uses dot timestamps", () => {
  const vtt = toVtt([{ start: 1.25, end: 3, text: "اختبار" }]);
  assert.ok(vtt.startsWith("WEBVTT"));
  assert.ok(vtt.includes("00:00:01.250 --> 00:00:03.000"));
  assert.ok(vtt.includes("اختبار"));
});

test("toVtt has no cue numbers", () => {
  const vtt = toVtt([{ start: 1.25, end: 3, text: "اختبار" }]);
  assert.equal(vtt.includes("1\n00:00:01.250"), false);
});

test("toSrt keeps a cue on one line when the text has a line break", () => {
  const srt = toSrt([{ start: 0, end: 1, text: "سطر\nثانٍ" }]);
  assert.equal(srt, "1\n00:00:00,000 --> 00:00:01,000\nسطر ثانٍ\n");
});

test("toVtt keeps a cue on one line when the text has a line break", () => {
  const vtt = toVtt([{ start: 0, end: 1, text: "first\nsecond" }]);
  assert.equal(vtt, "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nfirst second\n\n");
});

test("plainText collapses a line break inside a segment", () => {
  assert.equal(plainText([{ start: 0, end: 1, text: "first\nsecond" }]), "first second");
});

test("plainText joins the segment text with newlines", () => {
  const text = plainText([
    { start: 0, end: 1, text: "مرحبا" },
    { start: 1, end: 2, text: "بالعالم" },
  ]);
  assert.equal(text, "مرحبا\nبالعالم");
});

test("plainText of no segments is empty", () => {
  assert.equal(plainText([]), "");
  assert.equal(plainText(undefined), "");
});

test("languageLabel names the known languages", () => {
  assert.equal(languageLabel("ar"), "Arabic");
  assert.equal(languageLabel("en"), "English");
  assert.equal(languageLabel("auto"), "Auto detect");
  assert.equal(languageLabel(""), "Unknown");
});
