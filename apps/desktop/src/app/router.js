import { applyAppearance, state } from "./state.js";
import { nextTab, parseTab } from "./nav.js";
import { THEMES, writeSetting, STORAGE } from "./themes.js";

const VIEWS = {
  home: () => import("./views/home.js"),
  models: () => import("./views/placeholder.js"),
  studio: () => import("./views/placeholder.js"),
  settings: () => import("./views/placeholder.js"),
};

let renderToken = 0;

export function syncNav() {
  document.querySelectorAll(".tab[data-tab]").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.tab === state.tab);
  });
}

export async function renderCurrentView() {
  const container = document.getElementById("view");
  if (!container) return;
  const token = ++renderToken;
  const loader = VIEWS[state.tab] ?? VIEWS.home;
  const module = await loader();
  if (token !== renderToken) return;
  container.replaceChildren();
  module.render(container, state);
}

export function setTab(tab, { updateUrl = true } = {}) {
  const next = parseTab(tab);
  state.tab = next;
  writeSetting(STORAGE.tab, next);
  syncNav();
  if (updateUrl) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url);
    } catch {
      // History is optional in a locked-down webview.
    }
  }
  void renderCurrentView();
}

export function cycleTheme() {
  const index = THEMES.findIndex((theme) => theme.id === state.theme);
  const next = THEMES[(index + 1) % THEMES.length];
  state.theme = next.id;
  writeSetting(STORAGE.theme, next.id);
  applyAppearance();
  document.dispatchEvent(new CustomEvent("soundify:appearance"));
}

function tabFromUrl() {
  try {
    return parseTab(new URLSearchParams(window.location.search).get("tab"));
  } catch {
    return "home";
  }
}

function isTyping(target) {
  return (
    target instanceof HTMLElement &&
    (target.matches("input, textarea, select") || target.isContentEditable)
  );
}

export function setupRouter() {
  const queryTab = tabFromUrl();
  if (new URLSearchParams(window.location.search).has("tab")) state.tab = queryTab;
  syncNav();

  window.addEventListener("popstate", () => {
    state.tab = tabFromUrl();
    syncNav();
    void renderCurrentView();
  });

  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;

    if (event.key === "1") setTab("home");
    else if (event.key === "2") setTab("models");
    else if (event.key === "3") setTab("studio");
    else if (event.key === "ArrowRight") setTab(nextTab(state.tab, 1));
    else if (event.key === "ArrowLeft") setTab(nextTab(state.tab, -1));
    else if (event.key.toLowerCase() === "t") cycleTheme();
    else if (event.key === "Escape") {
      document.dispatchEvent(new CustomEvent("soundify:escape"));
    }
  });

  window.matchMedia?.("(prefers-color-scheme: light)").addEventListener?.("change", () => {
    if (state.theme === "system") applyAppearance();
  });
}
