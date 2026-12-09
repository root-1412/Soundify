import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";

const TASK_ORDER = [
  "clean-media",
  "music-4stem",
  "denoise",
  "transcription",
  "text-prompt-separation",
];

const TASK_META = {
  "clean-media": {
    title: "Clean Media",
    subtitle: "Dialogue · Music · Sound effects",
  },
  "music-4stem": {
    title: "Music Stems",
    subtitle: "Vocals · Drums · Bass · Other",
  },
  denoise: {
    title: "Denoise",
    subtitle: "Speech and voice memos",
  },
  transcription: {
    title: "Transcribe",
    subtitle: "Speech to text",
  },
  "text-prompt-separation": {
    title: "Prompt Isolation",
    subtitle: "Isolate any sound by description",
  },
};

const THEMES = [
  {
    id: "system",
    label: "System",
    description: "Follow the OS",
    swatch: "linear-gradient(90deg, #0e1714 50%, #f3f7f5 50%)",
  },
  {
    id: "dark",
    label: "Dark",
    description: "Dark green studio",
    swatch: "linear-gradient(135deg, #0e1714, #1d3a30)",
  },
  {
    id: "amoled",
    label: "AMOLED",
    description: "True black",
    swatch: "linear-gradient(135deg, #000000, #0c1512)",
  },
  {
    id: "midnight",
    label: "Midnight",
    description: "Deep blue",
    swatch: "linear-gradient(135deg, #05070f, #1d2a44)",
  },
  {
    id: "light",
    label: "Light",
    description: "Daylight",
    swatch: "linear-gradient(135deg, #ffffff, #d9e5df)",
  },
];

const ACCENTS = [
  { id: "mint", label: "Mint", color: "#6ee7b7" },
  { id: "blue", label: "Blue", color: "#7dd3fc" },
  { id: "violet", label: "Violet", color: "#c4b5fd" },
  { id: "amber", label: "Amber", color: "#fcd34d" },
  { id: "rose", label: "Rose", color: "#fda4af" },
  { id: "cyan", label: "Cyan", color: "#67e8f9" },
  { id: "lime", label: "Lime", color: "#bef264" },
  { id: "orange", label: "Orange", color: "#fdba74" },
];

const STORAGE = {
  theme: "soundify.theme",
  accent: "soundify.accent",
  tab: "soundify.tab",
};

function readSetting(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeSetting(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // A locked-down webview may reject storage; the current session still works.
  }
}

const state = {
  hardware: null,
  catalog: null,
  tasks: [],
  installed: [],
  tab: readSetting(STORAGE.tab, "models"),
  theme: readSetting(STORAGE.theme, "dark"),
  accent: readSetting(STORAGE.accent, "mint"),
  studio: {
    inputPath: null,
    inputName: null,
    modelId: null,
    running: false,
    progress: 0,
    stage: "",
    result: null,
  },
};

// Deep links are handy for testing and for opening Settings from a shortcut:
//   /?tab=settings&theme=amoled&accent=cyan
//   /?tab=studio&input=/path/to/file.wav&autorun=1
let autorunStudio = false;
try {
  const query = new URLSearchParams(window.location.search);
  const queryTab = query.get("tab");
  if (["models", "studio", "installed", "settings"].includes(queryTab)) state.tab = queryTab;
  const queryTheme = query.get("theme");
  if (THEMES.some((theme) => theme.id === queryTheme)) state.theme = queryTheme;
  const queryAccent = query.get("accent");
  if (ACCENTS.some((accent) => accent.id === queryAccent)) state.accent = queryAccent;
  const queryInput = query.get("input");
  if (queryInput) {
    state.studio.inputPath = queryInput;
    state.studio.inputName = baseName(queryInput);
  }
  autorunStudio = query.get("autorun") === "1";
} catch {
  // URLSearchParams is always available in the webview; ignore malformed URLs.
}

const $ = (id) => document.getElementById(id);

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue;
    if (key === "class") node.className = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else node.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function button(label, className, onClick) {
  return h("button", { class: className, type: "button", onClick }, label);
}

function chip(text, tone = "neutral") {
  return h("span", { class: `chip ${tone}` }, text);
}

function formatMb(mb) {
  if (mb === null || mb === undefined) return "—";
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

function formatMinutes(rtf) {
  if (!rtf) return null;
  return `${Math.max(0.1, (240 * rtf) / 60).toFixed(1)} min`;
}

function modelSizeMb(model) {
  const bytes = (model.files ?? []).reduce((sum, file) => sum + (file.size_bytes || 0), 0);
  return bytes / (1024 * 1024);
}

function baseName(path) {
  const parts = String(path ?? "").split(/[\\/]/);
  return parts[parts.length - 1] || String(path ?? "");
}

function featureSummary(features) {
  if (!features) return "baseline";
  const list = [];
  if (features.avx2) list.push("AVX2");
  if (features.avx512f) list.push("AVX-512");
  if (features.fma) list.push("FMA");
  if (features.neon) list.push("NEON");
  return list.length ? list.join(" · ") : "baseline";
}

function verdictTone(verdict) {
  return verdict === "best-quality" ? "violet" : verdict;
}

function verdictLabel(verdict) {
  switch (verdict) {
    case "recommended":
      return "Recommended";
    case "fastest":
      return "Fastest";
    case "best-quality":
      return "Best quality";
    case "compatible":
      return "Compatible";
    default:
      return "Not recommended";
  }
}

async function boot() {
  try {
    const [hardware, catalog, tasks, installed] = await Promise.all([
      invoke("probe_hardware"),
      invoke("get_catalog"),
      invoke("recommend_models", { task: null }),
      invoke("list_installed_models"),
    ]);
    Object.assign(state, { hardware, catalog, tasks, installed });
    render();
    if (autorunStudio && state.studio.inputPath) {
      setTimeout(() => runStudioSeparation(), 800);
    }
  } catch (error) {
    toast(String(error), "error");
  }
}

function resolveTheme(theme) {
  if (theme !== "system") return theme;
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function applyTheme() {
  if (!THEMES.some((theme) => theme.id === state.theme)) state.theme = "dark";
  if (!ACCENTS.some((accent) => accent.id === state.accent)) state.accent = "mint";
  const resolved = resolveTheme(state.theme);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.accent = state.accent;
  document.documentElement.style.colorScheme = resolved === "light" ? "light" : "dark";

  const summary = $("theme-summary");
  if (summary) {
    const themeLabel = THEMES.find((theme) => theme.id === state.theme)?.label ?? state.theme;
    const accentLabel = ACCENTS.find((accent) => accent.id === state.accent)?.label ?? state.accent;
    summary.textContent = `${themeLabel} · ${accentLabel}`;
  }
}

function setTheme(theme) {
  state.theme = theme;
  writeSetting(STORAGE.theme, theme);
  renderSettings();
}

function setAccent(accent) {
  state.accent = accent;
  writeSetting(STORAGE.accent, accent);
  renderSettings();
}

function setTab(tab) {
  if (!["models", "studio", "installed", "settings"].includes(tab)) return;
  state.tab = tab;
  writeSetting(STORAGE.tab, tab);
  syncTabs();
}

function syncTabs() {
  document.querySelectorAll("[data-tab]").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.tab === state.tab);
  });
  document.querySelectorAll("[data-panel]").forEach((panel) => {
    panel.classList.toggle("hidden", panel.dataset.panel !== state.tab);
  });
}

function renderSettings() {
  const themeOptions = $("theme-options");
  if (themeOptions) {
    themeOptions.replaceChildren(
      ...THEMES.map((theme) =>
        h(
          "button",
          {
            type: "button",
            class: `theme-card ${state.theme === theme.id ? "selected" : ""}`,
            onClick: () => setTheme(theme.id),
          },
          h("span", { class: "theme-swatch", style: `background:${theme.swatch}` }),
          h("strong", {}, theme.label),
          h("span", { class: "muted tiny" }, theme.description),
        ),
      ),
    );
  }

  const accentOptions = $("accent-options");
  if (accentOptions) {
    accentOptions.replaceChildren(
      ...ACCENTS.map((accent) =>
        h("button", {
          type: "button",
          class: `accent-swatch ${state.accent === accent.id ? "selected" : ""}`,
          title: accent.label,
          "aria-label": accent.label,
          style: `background:${accent.color}`,
          onClick: () => setAccent(accent.id),
        }),
      ),
    );
  }

  const about = $("about-catalog");
  if (about) about.textContent = state.catalog?.updated_at ?? "—";
  applyTheme();
}

function render() {
  renderDevice();
  renderTasks();
  renderInstalled();
  renderStudio();
  renderSettings();
  syncTabs();
  $("catalog-stamp").textContent = state.catalog?.updated_at
    ? `Catalog ${state.catalog.updated_at}`
    : "";
}

function renderDevice() {
  const hardware = state.hardware;
  if (!hardware) return;

  $("device-platform").textContent = `${hardware.os} · ${hardware.arch}`;

  const stats = [
    ["CPU", hardware.cpu_brand || "unknown"],
    ["Memory", `${formatMb(hardware.total_ram_mb)} total · ${formatMb(hardware.available_ram_mb)} free`],
    ["Cores", `${hardware.physical_cores} physical · ${hardware.logical_cores} logical`],
    ["Disk", `${formatMb(hardware.free_disk_mb)} free`],
    ["CPU features", featureSummary(hardware.cpu_features)],
  ];

  $("device-stats").replaceChildren(
    ...stats.map(([label, value]) =>
      h(
        "div",
        { class: "stat" },
        h("span", { class: "stat-label" }, label),
        h("span", { class: "stat-value" }, value),
      ),
    ),
  );

  $("device-note").textContent = hardware.is_low_ram_device
    ? "Low-RAM device detected. Soundify will prefer the lighter models."
    : "Soundify picked the models that fit this device. You can still install any model manually.";
}

function findBest(recommendations) {
  return recommendations.find((recommendation) => recommendation.verdict !== "not-recommended");
}

function renderTasks() {
  const catalog = state.catalog;
  const modelsById = new Map((catalog?.models ?? []).map((model) => [model.id, model]));
  const results = [...state.tasks].sort(
    (a, b) => TASK_ORDER.indexOf(a.task) - TASK_ORDER.indexOf(b.task),
  );

  $("task-grid").replaceChildren(
    ...results.map(({ task, recommendations }) => {
      const meta = TASK_META[task] ?? { title: task, subtitle: "" };
      const best = findBest(recommendations);
      const card = h("article", { class: "task-card" });

      card.append(
        h(
          "div",
          { class: "task-heading" },
          h("div", {}, h("h3", {}, meta.title), h("p", { class: "muted small" }, meta.subtitle)),
          best ? chip(verdictLabel(best.verdict), verdictTone(best.verdict)) : chip("No fit", "danger"),
        ),
      );

      if (!best) {
        const rejected = recommendations[0];
        card.append(
          h(
            "p",
            { class: "muted" },
            rejected?.reasons?.[0] ?? "No model in the catalog fits this device.",
          ),
        );
        return card;
      }

      const model = best.model;
      const metaChips = [
        chip(`${formatMb(model.requirements.min_ram_mb)} RAM`),
        chip(`${model.license}`),
        formatMinutes(model.requirements.estimated_rtf)
          ? chip(`${formatMinutes(model.requirements.estimated_rtf)} / 4-min file`)
          : null,
        model.files.length > 1 ? chip(`${model.files.length} files`) : null,
      ].filter(Boolean);

      card.append(
        h(
          "div",
          { class: "model-line" },
          h("div", { class: "model-name" }, h("strong", {}, model.name), h("span", { class: "muted small" }, model.version)),
          h("span", { class: "download-size" }, formatMb(modelSizeMb(model))),
        ),
        h("p", { class: "model-description" }, model.description),
        h("div", { class: "chips" }, ...metaChips),
      );

      if (best.warnings.length) {
        card.append(
          h(
            "ul",
            { class: "warnings" },
            ...best.warnings.map((warning) => h("li", {}, warning)),
          ),
        );
      }

      card.append(
        h(
          "div",
          { class: "card-actions" },
          button("Open install page", "primary", () => openDownloadPage(model)),
          button(
            model.files.length > 1 ? "Add model folder" : "Add model file",
            "secondary",
            () => addModel(model),
          ),
        ),
      );

      if (model.files.length > 1) {
        card.append(
          h(
            "p",
            { class: "muted tiny" },
            "Download all files into one folder, then select that folder.",
          ),
        );
      }

      const alternatives = recommendations.filter(
        (recommendation) => recommendation !== best && recommendation.verdict !== "not-recommended",
      );
      if (alternatives.length) {
        const details = h(
          "details",
          { class: "alternatives" },
          h("summary", {}, `Other options (${alternatives.length})`),
          ...alternatives.map((recommendation) => {
            const alternative = recommendation.model;
            return h(
              "div",
              { class: "alternative-row" },
              h("div", {}, h("strong", {}, alternative.name), h("span", { class: "muted small" }, ` · ${formatMb(modelSizeMb(alternative))} · ${alternative.license}`)),
              h("div", { class: "chips" }, chip(verdictLabel(recommendation.verdict), verdictTone(recommendation.verdict))),
              button("Get", "tiny", () => openDownloadPage(alternative)),
            );
          }),
        );
        card.append(details);
      }

      // Keep the model id reachable for debugging without showing it in the UI.
      card.dataset.modelId = model.id;
      card.dataset.engine = modelsById.get(model.id)?.engine ?? model.engine;
      return card;
    }),
  );
}

function renderStudio() {
  const studio = state.studio;
  const fileNode = $("studio-file");
  if (fileNode) fileNode.textContent = studio.inputName ?? "No file selected";

  const installedClean = state.installed.filter((model) => model.task === "clean-media");
  if (!installedClean.some((model) => model.id === studio.modelId)) {
    studio.modelId = installedClean[0]?.id ?? null;
  }

  const select = $("studio-model");
  if (select) {
    select.replaceChildren(
      ...installedClean.map((model) =>
        h("option", { value: model.id }, `${model.name} · ${model.version}`),
      ),
    );
    select.value = studio.modelId ?? "";
    select.disabled = studio.running || installedClean.length === 0;
  }

  const note = $("studio-model-note");
  if (note) {
    note.textContent = installedClean.length
      ? "Installed model"
      : "Install a Clean Media model in the Models tab.";
  }
  const goModels = $("studio-go-models");
  if (goModels) goModels.classList.toggle("hidden", installedClean.length > 0);

  const run = $("studio-run");
  if (run) run.disabled = studio.running || !studio.inputPath || !studio.modelId;

  const status = $("studio-status");
  if (status) {
    if (studio.running) status.textContent = `${Math.round(studio.progress * 100)}% · ${studio.stage}`;
    else if (studio.result) status.textContent = "Done";
    else if (studio.inputPath) status.textContent = "Ready";
    else status.textContent = "Choose a file";
  }

  const progress = $("studio-progress");
  if (progress) {
    const fraction = studio.result ? 1 : studio.progress;
    progress.style.width = `${Math.round(fraction * 100)}%`;
  }

  const resultBox = $("studio-result");
  if (!resultBox) return;
  if (!studio.result) {
    resultBox.replaceChildren();
    return;
  }
  resultBox.replaceChildren(
    h(
      "div",
      { class: "studio-result-head" },
      h("strong", {}, "Stems written"),
      h(
        "button",
        {
          class: "secondary",
          type: "button",
          onClick: () =>
            invoke("open_path", { path: studio.result.output_dir }).catch((error) =>
              toast(String(error), "error"),
            ),
        },
        "Open folder",
      ),
    ),
    h("div", { class: "studio-path muted tiny" }, studio.result.output_dir),
    h(
      "div",
      { class: "stem-list" },
      ...studio.result.files.map((path) =>
        h(
          "div",
          { class: "stem-row" },
          h("span", { class: "stem-name" }, baseName(path)),
          h("audio", { controls: "", preload: "none", src: convertFileSrc(path) }),
        ),
      ),
    ),
    h("div", { class: "muted tiny" }, `Peak clean ${Number(studio.result.peak_clean).toFixed(3)}`),
  );
}

async function pickStudioFile() {
  try {
    const selected = await open({
      multiple: false,
      filters: [
        {
          name: "Audio or video",
          extensions: ["wav", "flac", "mp3", "m4a", "aac", "mp4", "mkv", "mov", "webm"],
        },
      ],
    });
    if (!selected) return;
    state.studio.inputPath = selected;
    state.studio.inputName = baseName(selected);
    state.studio.result = null;
    state.studio.progress = 0;
    state.studio.stage = "";
    renderStudio();
  } catch (error) {
    toast(String(error), "error");
  }
}

async function runStudioSeparation() {
  const studio = state.studio;
  const installed = state.installed.find((model) => model.id === studio.modelId);
  const modelPath = installed?.files?.[0]?.path;
  if (!modelPath) {
    toast("Install a Clean Media model first.", "error");
    return;
  }
  if (!studio.inputPath) {
    toast("Choose an audio or video file first.", "error");
    return;
  }

  studio.running = true;
  studio.progress = 0;
  studio.stage = "Starting…";
  studio.result = null;
  renderStudio();

  try {
    const result = await invoke("run_separation", {
      modelPath,
      inputPath: studio.inputPath,
      outputDir: null,
    });
    studio.result = result;
    studio.progress = 1;
    studio.stage = "Done";
    toast("Separation finished.", "success");
  } catch (error) {
    studio.stage = "Failed";
    toast(String(error), "error");
  } finally {
    studio.running = false;
    renderStudio();
  }
}

async function setupProgressListener() {
  try {
    await listen("separation-progress", (event) => {
      state.studio.progress = Number(event.payload?.fraction) || 0;
      state.studio.stage = String(event.payload?.stage ?? "");
      if (state.tab === "studio") renderStudio();
    });
  } catch {
    // Live progress is optional; the separation still completes without it.
  }
}

function renderInstalled() {
  const installed = state.installed ?? [];
  $("installed-count").textContent = installed.length ? `${installed.length} installed` : "none yet";

  if (!installed.length) {
    $("installed-list").replaceChildren(
      h("p", { class: "muted" }, "No models yet. Pick a recommendation above and add the downloaded file."),
    );
    return;
  }

  $("installed-list").replaceChildren(
    ...installed.map((model) =>
      h(
        "div",
        { class: "installed-row" },
        h(
          "div",
          {},
          h("strong", {}, model.name),
          h(
            "span",
            { class: "muted small" },
            ` · ${model.task} · ${model.files.length} file${model.files.length === 1 ? "" : "s"} · ${model.engine}`,
          ),
        ),
        h("div", { class: "chips" }, chip("Ready", "recommended")),
        button("Remove", "ghost danger-text", () => removeModel(model)),
      ),
    ),
  );
}

async function openDownloadPage(model) {
  try {
    await invoke("open_download_page", { url: model.download_page });
    toast("Opened the download page in your browser.", "info");
  } catch (error) {
    toast(String(error), "error");
  }
}

async function addModel(model) {
  try {
    const multiple = model.files.length > 1;
    const selected = await open({
      multiple: false,
      directory: multiple,
      title: multiple ? `Select the folder with ${model.name}` : `Select ${model.name}`,
    });
    if (!selected) return;

    toast("Verifying SHA-256…", "info");
    const installed = await invoke("import_model", { path: selected, modelId: model.id });
    state.installed = await invoke("list_installed_models");
    renderInstalled();
    toast(`${installed.name} is ready.`, "success");
  } catch (error) {
    toast(String(error), "error");
  }
}

async function removeModel(model) {
  try {
    await invoke("remove_model", { id: model.id });
    state.installed = await invoke("list_installed_models");
    renderInstalled();
    toast(`${model.name} removed.`, "info");
  } catch (error) {
    toast(String(error), "error");
  }
}

let toastTimer = null;
function toast(message, tone = "info") {
  const node = $("toast");
  node.textContent = message;
  node.className = `toast show ${tone}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    node.className = "toast";
  }, 4500);
}

let pendingUpdate = null;

document.querySelectorAll("[data-tab]").forEach((tab) => {
  tab.addEventListener("click", () => setTab(tab.dataset.tab));
});
$("settings-button").addEventListener("click", () => setTab("settings"));
$("studio-pick").addEventListener("click", pickStudioFile);
$("studio-run").addEventListener("click", runStudioSeparation);
$("studio-go-models").addEventListener("click", () => setTab("models"));
$("studio-model").addEventListener("change", (event) => {
  state.studio.modelId = event.target.value || null;
  renderStudio();
});

window.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === "1") setTab("models");
  else if (event.key === "2") setTab("studio");
  else if (event.key === "3") setTab("installed");
  else if (event.key === "4") setTab("settings");
  else if (event.key.toLowerCase() === "t") {
    const index = THEMES.findIndex((theme) => theme.id === state.theme);
    setTheme(THEMES[(index + 1) % THEMES.length].id);
  }
});

window.matchMedia?.("(prefers-color-scheme: light)").addEventListener?.("change", () => {
  if (state.theme === "system") applyTheme();
});

applyTheme();
syncTabs();

async function checkForUpdates({ manual = false } = {}) {
  try {
    const result = await invoke("check_update", { manifestUrl: null });
    if (result.update_available && result.asset) {
      pendingUpdate = result;
      const button = $("update-button");
      button.textContent = `Update ${result.latest}`;
      button.classList.remove("hidden");
      if (manual) toast(`Soundify ${result.latest} is available.`, "info");
    } else if (manual) {
      toast(`Soundify ${result.current} is up to date.`, "success");
    }
  } catch (error) {
    if (manual) toast(String(error), "error");
  }
}

$("check-update-button").addEventListener("click", () => checkForUpdates({ manual: true }));
$("update-button").addEventListener("click", () => {
  const url = pendingUpdate?.asset?.url;
  if (!url) return;
  invoke("open_download_page", { url }).catch((error) => toast(String(error), "error"));
});

if (window.__TAURI_INTERNALS__) {
  setupProgressListener();
  boot();
  setTimeout(() => checkForUpdates(), 2000);
} else {
  toast("Run this window through Tauri (`npm run tauri dev`).", "info");
}
