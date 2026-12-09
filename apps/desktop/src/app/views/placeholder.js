import { h } from "../dom.js";

const TITLES = {
  models: "Models",
  studio: "Studio",
  settings: "Settings",
};

const NOTES = {
  models: "Hardware-aware model recommendations are being rebuilt.",
  studio: "Clean Media is being rebuilt on the new shell.",
  settings: "Appearance and processing settings are being rebuilt.",
};

export function render(container, state) {
  const tab = TITLES[state.tab] ? state.tab : "models";
  container.replaceChildren(
    h(
      "section",
      { class: "placeholder" },
      h("p", { class: "eyebrow" }, "Soundify"),
      h("h1", {}, TITLES[tab]),
      h("p", { class: "muted" }, NOTES[tab]),
      state.loading ? h("p", { class: "muted tiny" }, "Loading dashboard…") : null,
    ),
  );
}
