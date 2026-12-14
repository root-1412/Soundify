import { invoke } from "@tauri-apps/api/core";

import { $, toast } from "./dom.js";
import { setTab } from "./router.js";
import { state } from "./state.js";
import { createUpdater } from "./updater.js";

function renderUpdateButton(snapshot) {
  const button = $("update-button");
  if (!button) return;
  if (snapshot.phase === "idle") {
    button.classList.add("hidden");
    button.textContent = "Update";
    button.disabled = false;
    button.title = "Update available";
    return;
  }
  button.classList.remove("hidden");
  button.textContent = snapshot.label || "Update";
  button.disabled = snapshot.disabled;
  button.title = snapshot.notes || "Update available";
}

const updater = createUpdater({
  invoke,
  toast,
  getState: () => state,
  onChange: renderUpdateButton,
});

export function renderShell() {
  document.querySelectorAll("[data-tab]").forEach((node) => {
    node.addEventListener("click", (event) => {
      event.preventDefault();
      setTab(node.dataset.tab);
    });
  });

  $("check-update-button")?.addEventListener("click", () =>
    updater.check({ manual: true }),
  );
  $("update-button")?.addEventListener("click", () => {
    void updater.activate();
  });
  renderUpdateButton(updater.snapshot());
}

export function checkForUpdates({ manual = false } = {}) {
  if (!window.__TAURI_INTERNALS__) {
    if (manual) toast("Updates are checked by the installed desktop app.", "info");
    return Promise.resolve();
  }
  return updater.check({ manual });
}
