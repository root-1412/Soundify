import { invoke } from "@tauri-apps/api/core";

import { toast } from "./app/dom.js";
import { preloadViews, renderCurrentView, setupRouter } from "./app/router.js";
import { renderShell, checkForUpdates } from "./app/shell.js";
import { applyAppearance, state } from "./app/state.js";

function exposeDebug() {
  try {
    if (new URLSearchParams(window.location.search).get("debug") !== "1") return;
    window.__soundify = {
      state,
      marks: performance.getEntriesByType("mark"),
    };
    const marks = Object.fromEntries(
      performance.getEntriesByType("mark").map((mark) => [mark.name, mark.startTime]),
    );
    console.debug("Soundify timings", marks);
  } catch {
    // Debug helpers are optional.
  }
}

async function loadDashboard() {
  const dashboard = await invoke("get_dashboard");
  Object.assign(state, dashboard, { loading: false, error: null });
  try {
    state.settings = await invoke("get_settings");
  } catch {
    state.settings = null;
  }
  performance.mark("dashboard");
  await renderCurrentView();
}

async function boot() {
  applyAppearance();
  renderShell();

  const view = document.getElementById("view");
  if (view) {
    view.dataset.tab = "home";
    const { render: renderHome } = await import("./app/views/home.js");
    renderHome(view, state);
  }
  performance.mark("shell");
  preloadViews();

  if (!window.__TAURI_INTERNALS__) {
    state.loading = false;
    toast("Run this window through Tauri (`npm run tauri dev`).", "info");
    await renderCurrentView();
    exposeDebug();
    return;
  }

  try {
    await loadDashboard();
  } catch (error) {
    state.loading = false;
    state.error = String(error);
    toast(String(error), "error");
    await renderCurrentView();
  }

  setTimeout(() => checkForUpdates(), 5000);
  exposeDebug();
}

window.addEventListener("soundify:retry-dashboard", async () => {
  state.loading = true;
  state.error = null;
  await renderCurrentView();
  try {
    await loadDashboard();
    toast("Dashboard refreshed.");
  } catch (error) {
    state.loading = false;
    state.error = String(error);
    toast(String(error), "error");
    await renderCurrentView();
  }
  exposeDebug();
});

setupRouter();
boot();
