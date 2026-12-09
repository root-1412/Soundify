import test from "node:test";
import assert from "node:assert/strict";

class FakeNode {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.className = "";
    this.textContent = "";
    this.value = "";
    this.disabled = false;
    this.hidden = false;
    this.style = {
      width: "",
      setProperty() {},
      removeProperty() {},
    };
    this.classList = {
      toggle() {},
      add() {},
      remove() {},
    };
  }

  append(...nodes) {
    for (const node of nodes.flat()) {
      if (node === null || node === undefined || node === false) continue;
      this.children.push(
        node instanceof FakeNode || node instanceof FakeText ? node : new FakeText(String(node)),
      );
    }
  }

  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }

  contains(node) {
    if (this === node) return true;
    return this.children.some(
      (child) => child instanceof FakeNode && child.contains(node),
    );
  }

  addEventListener() {}

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
}

class FakeText {
  constructor(text) {
    this.textContent = text;
  }
}

globalThis.Node = FakeNode;
globalThis.document = {
  documentElement: new FakeNode("html"),
  createElement: (tag) => new FakeNode(tag),
  createTextNode: (text) => new FakeText(text),
  getElementById: () => null,
};
globalThis.window = {
  location: { search: "" },
  matchMedia: () => ({ matches: false }),
  __TAURI_INTERNALS__: {
    convertFileSrc: (path) => `asset://${path}`,
    invoke: async () => 1,
    transformCallback: () => ({}),
  },
};

const { render, setStudioMode } = await import("../src/app/views/studio.js");

function findByClass(node, className) {
  if (node instanceof FakeNode) {
    if (String(node.className).split(/\s+/).includes(className)) return node;
    for (const child of node.children) {
      const found = findByClass(child, className);
      if (found) return found;
    }
  }
  return null;
}

function appState() {
  return {
    tab: "studio",
    installed: [
      {
        id: "bandit-v2-int8",
        name: "Bandit v2",
        version: "1.0.0",
        task: "clean-media",
        files: [{ path: "/models/bandit-v2-multi-int8.onnx" }],
      },
    ],
    studio: {
      mode: "clean",
      inputPath: "/tmp/opencode/mix48.wav",
      inputName: "mix48.wav",
      modelId: "bandit-v2-int8",
      running: false,
      progress: 1,
      stage: "Done",
      result: {
        output_dir: "/tmp/opencode/sep",
        files: ["/tmp/opencode/sep/dialogue.wav", "/tmp/opencode/sep/music.wav"],
        peak_clean: 0.638,
      },
    },
  };
}

test("Studio keeps its result after navigating away and back", () => {
  const state = appState();
  const first = new FakeNode("main");
  render(first, state);
  assert.ok(findByClass(first, "stem-list"), "first render shows the stems");

  state.tab = "models";
  const second = new FakeNode("main");
  render(second, state);

  state.tab = "studio";
  render(second, state);
  const stems = findByClass(second, "stem-list");
  assert.ok(stems, "returning to Studio re-renders the saved result");
  assert.equal(stems.children.length, 2);
});

test("Studio switches to Music Stems and renders labeled music stems", () => {
  const state = appState();
  state.installed.push({
    id: "bs-roformer-4stem-onnx",
    name: "BS-RoFormer 4-Stem",
    version: "1.0.0",
    task: "music-4stem",
    files: [{ path: "/models/bs_roformer.onnx" }],
  });
  state.studio.modelId = null;
  state.studio.result = null;

  const root = new FakeNode("main");
  render(root, state);
  setStudioMode("music");

  assert.equal(state.studio.mode, "music");
  assert.equal(state.studio.modelId, "bs-roformer-4stem-onnx");
  assert.equal(state.studio.result, null);

  state.studio.result = {
    output_dir: "/tmp/opencode/music",
    files: [
      { label: "drums", path: "/tmp/opencode/music/drums.wav", peak: 0.2 },
      { label: "vocals", path: "/tmp/opencode/music/vocals.wav", peak: 0.8 },
    ],
    peak: 0.8,
  };
  render(root, state);

  const stems = findByClass(root, "stem-list");
  assert.ok(stems);
  assert.equal(stems.children.length, 2);
  assert.equal(findByClass(stems, "stem-name").children[0].textContent, "drums");
});
