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
    this.checked = false;
    this.clientWidth = 600;
    this.width = 0;
    this.height = 0;
    this.style = { width: "", setProperty() {}, removeProperty() {} };
    this.classList = { toggle() {}, add() {}, remove() {} };
  }

  append(...nodes) {
    for (const node of nodes.flat()) {
      if (node === null || node === undefined || node === false) continue;
      this.children.push(node instanceof FakeNode ? node : new FakeText(String(node)));
    }
  }

  replaceChildren(...nodes) {
    this.children = [];
    this.append(...nodes);
  }

  contains(node) {
    if (this === node) return true;
    return this.children.some((child) => child instanceof FakeNode && child.contains(node));
  }

  addEventListener() {}
  removeEventListener() {}
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  getContext() {
    return {
      setTransform() {},
      clearRect() {},
      fillRect() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
      fillText() {},
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      globalAlpha: 1,
      font: "",
    };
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
globalThis.getComputedStyle = () => ({ getPropertyValue: () => "#2a4036" });
globalThis.window = {
  location: { search: "" },
  devicePixelRatio: 1,
  addEventListener() {},
  removeEventListener() {},
  matchMedia: () => ({ matches: false }),
  history: { replaceState() {} },
};

function findByClass(node, className) {
  if (!(node instanceof FakeNode)) return null;
  if (String(node.className).split(/\s+/).includes(className)) return node;
  for (const child of node.children) {
    const found = findByClass(child, className);
    if (found) return found;
  }
  return null;
}

function countByClass(node, className) {
  if (!(node instanceof FakeNode)) return 0;
  let total = String(node.className).split(/\s+/).includes(className) ? 1 : 0;
  for (const child of node.children) total += countByClass(child, className);
  return total;
}

const home = await import("../src/app/views/home.js");
const mixer = await import("../src/app/views/mixer.js");
const editor = await import("../src/app/views/editor.js");

test("Home renders three working action cards without a disabled Start card", () => {
  const root = new FakeNode("main");
  home.render(root, {});
  assert.equal(countByClass(root, "home-action"), 3);
  assert.equal(countByClass(root, "home-action-disabled"), 0);
  const label = findByClass(root, "home-action-label");
  assert.ok(label);
});

test("Mixer starts empty and exposes a renderable transport", () => {
  const root = new FakeNode("main");
  const state = { tab: "mixer", pendingProject: null };
  mixer.render(root, state);
  assert.equal(findByClass(root, "mixer-empty") !== null, true);
  assert.deepEqual(mixer.debugState(), {
    stems: 0,
    loop: false,
    masterGainDb: 0,
    playing: false,
  });
  assert.equal(findByClass(root, "transport") !== null, true);
  mixer.unmount();
});

test("Editor starts with an empty canvas state and disabled export", () => {
  const root = new FakeNode("main");
  const state = { tab: "editor", pendingProject: null };
  editor.render(root, state);
  assert.deepEqual(editor.debugState(), {
    hasBuffer: false,
    trimStartMs: 0,
    trimEndMs: 0,
    fadeIn: 0,
    fadeOut: 0,
    gainDb: 0,
    playing: false,
  });
  assert.equal(findByClass(root, "editor-canvas") !== null, true);
  editor.unmount();
});
