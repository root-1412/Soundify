import test from "node:test";
import assert from "node:assert/strict";

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
  };
}

globalThis.localStorage = fakeStorage();

const {
  PROJECTS_KEY,
  createId,
  getProject,
  kindLabel,
  listProjects,
  removeProject,
  saveProject,
} = await import("../src/app/projects.js");

function reset() {
  globalThis.localStorage.clear();
}

test("listProjects returns saved projects newest first", () => {
  reset();
  saveProject({ kind: "mixer", name: "Older", updated_at: 1000, data: { a: 1 } });
  saveProject({ kind: "editor", name: "Newer", updated_at: 2000, data: { b: 2 } });

  const projects = listProjects();
  assert.deepEqual(
    projects.map((project) => project.name),
    ["Newer", "Older"],
  );
  assert.deepEqual(projects[0].data, { b: 2 });
});

test("saveProject upserts by id without duplicating", () => {
  reset();
  const first = saveProject({ kind: "mixer", name: "Take 1", updated_at: 1000 });
  const second = saveProject({
    id: first.id,
    kind: "mixer",
    name: "Take 2",
    updated_at: 3000,
    data: { masterGainDb: -3 },
  });

  const projects = listProjects();
  assert.equal(projects.length, 1);
  assert.equal(projects[0].id, first.id);
  assert.equal(projects[0].name, "Take 2");
  assert.equal(second.updated_at, 3000);
  assert.deepEqual(getProject(first.id).data, { masterGainDb: -3 });
});

test("saveProject fills a default name and ignores unknown kinds", () => {
  reset();
  const project = saveProject({ kind: "bogus", data: null });
  assert.equal(project.kind, "mixer");
  assert.equal(project.name, "Mixer");
  assert.deepEqual(project.data, {});
});

test("removeProject deletes only the matching project", () => {
  reset();
  const keep = saveProject({ kind: "mixer", name: "Keep", updated_at: 1 });
  const gone = saveProject({ kind: "editor", name: "Gone", updated_at: 2 });

  assert.equal(removeProject(gone.id), true);
  assert.equal(getProject(gone.id), undefined);
  assert.ok(getProject(keep.id));
  assert.equal(removeProject("does-not-exist"), false);
});

test("malformed JSON falls back to an empty shelf", () => {
  reset();
  globalThis.localStorage.setItem(PROJECTS_KEY, "{not json");
  assert.deepEqual(listProjects(), []);
});

test("invalid entries are filtered out of storage", () => {
  reset();
  globalThis.localStorage.setItem(
    PROJECTS_KEY,
    JSON.stringify([
      null,
      { id: "missing-kind" },
      { id: "ok", kind: "editor", name: "Valid", updated_at: 5, data: {} },
    ]),
  );
  assert.deepEqual(
    listProjects().map((project) => project.id),
    ["ok"],
  );
});

test("createId produces distinct ids and kind labels are friendly", () => {
  assert.notEqual(createId(), createId());
  assert.equal(kindLabel("mixer"), "Mixer");
  assert.equal(kindLabel("editor"), "Editor");
  assert.equal(kindLabel("clean"), "Clean");
  assert.equal(kindLabel("music"), "Music stems");
  assert.equal(kindLabel("bogus"), "Project");
});

test("music stem projects keep their kind and result data", () => {
  reset();
  const saved = saveProject({
    kind: "music",
    name: "Song stems",
    data: {
      output_dir: "/tmp/opencode/music",
      files: [{ label: "vocals", path: "/tmp/opencode/music/vocals.wav", peak: 0.8 }],
      peak: 0.8,
    },
  });
  const loaded = getProject(saved.id);
  assert.equal(loaded.kind, "music");
  assert.equal(loaded.name, "Song stems");
  assert.equal(loaded.data.files[0].label, "vocals");
});
