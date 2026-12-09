import { h } from "../dom.js";
import { setTab } from "../router.js";

function mark() {
  return h(
    "span",
    { class: "home-mark", "aria-hidden": "true" },
    h("i", {}),
    h("i", {}),
    h("i", {}),
    h("i", {}),
    h("i", {}),
  );
}

export function render(container) {
  const start = h(
    "button",
    {
      class: "home-action home-action-disabled",
      type: "button",
      disabled: true,
      title: "Mixer and Editor arrive next",
    },
    h("span", { class: "home-action-label" }, "Start a project"),
    h("span", { class: "home-action-caption" }, "Mixer and Editor arrive next"),
  );

  const clean = h(
    "button",
    {
      class: "home-action",
      type: "button",
      onClick: () => setTab("studio"),
    },
    h("span", { class: "home-action-label" }, "Clean audio"),
    h("span", { class: "home-action-arrow", "aria-hidden": "true" }, "→"),
  );

  container.replaceChildren(
    h(
      "section",
      { class: "home" },
      h(
        "div",
        { class: "home-center" },
        mark(),
        h("h1", { class: "home-title" }, "Soundify"),
        h("p", { class: "home-subtitle" }, "Your local audio workspace"),
      ),
      h("div", { class: "home-actions" }, clean, start),
    ),
  );
}
