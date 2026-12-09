import test from "node:test";
import assert from "node:assert/strict";

import { visibleTaskGroups } from "../src/app/views/models.js";

test("visibleTaskGroups keeps only actionable tools in product order", () => {
  const groups = [
    { task: "denoise" },
    { task: "text-prompt-separation" },
    { task: "transcription" },
    { task: "clean-media" },
    { task: "music-4stem" },
  ];

  assert.deepEqual(
    visibleTaskGroups(groups).map((group) => group.task),
    ["clean-media", "music-4stem", "transcription"],
  );
});

test("visibleTaskGroups tolerates missing groups", () => {
  assert.deepEqual(visibleTaskGroups([{ task: "clean-media" }]).map((group) => group.task), [
    "clean-media",
  ]);
});
