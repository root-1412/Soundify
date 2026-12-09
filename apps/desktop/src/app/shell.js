import { invoke } from "@tauri-apps/api/core";

import { $, toast } from "./dom.js";
import { setTab } from "./router.js";

let pendingUpdate = null;

export function renderShell() {
  document.querySelectorAll("[data-tab]").forEach((node) => {
    node.addEventListener("click", (event) => {
      event.preventDefault();
      setTab(node.dataset.tab);
    });
  });

  $("check-update-button")?.addEventListener("click", () => checkForUpdates({ manual: true }));

  $("update-button")?.addEventListener("click", () => {
    const url = pendingUpdate?.asset?.url;
    if (!url) return;
    invoke("open_download_page", { url }).catch((error) => toast(String(error), "error"));
  });
}

export async function checkForUpdates({ manual = false } = {}) {
  if (!window.__TAURI_INTERNALS__) {
    if (manual) toast("Updates are checked by the installed desktop app.", "info");
    return;
  }

  try {
    const result = await invoke("check_update", { manifestUrl: null });
    if (result.update_available && result.asset) {
      pendingUpdate = result;
      const button = $("update-button");
      if (button) {
        button.textContent = `Update ${result.latest}`;
        button.classList.remove("hidden");
      }
      if (manual) toast(`Soundify ${result.latest} is available.`, "info");
    } else if (manual) {
      toast(`Soundify ${result.current} is up to date.`, "success");
    }
  } catch (error) {
    if (manual) toast(String(error), "error");
  }
}
