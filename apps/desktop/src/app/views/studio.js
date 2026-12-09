import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";

import { button, h, toast } from "../dom.js";
import { baseName } from "../format.js";
import { saveProject } from "../projects.js";
import { setTab } from "../router.js";

const AUDIO_EXTENSIONS = ["wav", "flac", "mp3", "m4a", "aac", "mp4", "mkv", "mov", "webm"];

let activeState = null;
let refs = null;
let progressListening = false;
let renderedResultKey = null;

function cleanMediaModels(appState) {
  return (appState.installed ?? []).filter((model) => model.task === "clean-media");
}

function resultKey(result) {
  return result ? `${result.output_dir}|${result.peak_clean}` : "";
}

function build() {
  renderedResultKey = null;
  const root = h("section", { class: "view-studio" });
  const fileValue = h("span", { class: "studio-value" }, "No file selected");
  const chooseButton = button("Choose file", "secondary", pickStudioFile);
  const modelSelect = h("select", { class: "studio-select", "aria-label": "Clean Media model" });
  const modelNote = h("p", { class: "muted tiny" }, "Install a Clean Media model in Models.");
  const goModels = button("Install a model", "link", () => setTab("models"));
  const runButton = button("Separate", "primary", runStudioSeparation);
  const status = h("p", { class: "studio-status muted" }, "Choose a file");
  const progressFill = h("div", { class: "progress-fill" });
  const progressTrack = h("div", { class: "progress-track" }, progressFill);
  const result = h("div", { class: "studio-result" });

  root.append(
    h(
      "header",
      { class: "view-head" },
      h("p", { class: "eyebrow" }, "Clean Media"),
      h("h2", {}, "Studio"),
      h(
        "p",
        { class: "muted" },
        "Separate dialogue, music, and effects, then listen to each stem.",
      ),
    ),
    h(
      "section",
      { class: "panel studio-grid" },
      h(
        "div",
        { class: "studio-field" },
        h("label", {}, "Source file"),
        h("div", { class: "studio-value-row" }, fileValue, chooseButton),
      ),
      h(
        "div",
        { class: "studio-field" },
        h("label", { for: "studio-model" }, "Model"),
        modelSelect,
        modelNote,
        goModels,
      ),
      h(
        "div",
        { class: "studio-actions" },
        runButton,
        h("div", { class: "studio-progress" }, status, progressTrack),
      ),
      result,
    ),
  );

  refs = { root, fileValue, modelSelect, modelNote, goModels, runButton, status, progressFill, result };
  return root;
}

function updateStatus() {
  const studio = activeState.studio;
  refs.fileValue.textContent = studio.inputName || "No file selected";
  refs.runButton.disabled = studio.running || !studio.inputPath || !studio.modelId;
  refs.status.textContent = studio.running
    ? `${Math.round(studio.progress * 100)}% · ${studio.stage || "Working…"}`
    : studio.result
      ? "Done"
      : studio.inputPath
        ? "Ready"
        : "Choose a file";
  refs.progressFill.style.width = `${studio.result ? 100 : studio.progress * 100}%`;
}

function renderResult() {
  const key = resultKey(activeState.studio.result);
  if (key === renderedResultKey) return;
  renderedResultKey = key;

  const result = activeState.studio.result;
  if (!result) {
    refs.result.replaceChildren();
    return;
  }

  const openFolder = button("Open folder", "secondary", async () => {
    try {
      await invoke("open_path", { path: result.output_dir });
    } catch (error) {
      toast(String(error), "error");
    }
  });

  const saveResult = button("Save to Projects", "secondary", () => {
    const project = saveProject({
      kind: "clean",
      name: baseName(result.output_dir) || "Clean session",
      data: {
        output_dir: result.output_dir,
        files: result.files ?? [],
        peak_clean: result.peak_clean,
      },
    });
    toast(`Saved “${project.name}”.`, "success");
  });

  refs.result.replaceChildren(
    h(
      "div",
      { class: "studio-result-head" },
      h("strong", {}, "Stems written"),
      h("div", { class: "card-actions" }, saveResult, openFolder),
    ),
    h("p", { class: "studio-path muted tiny" }, result.output_dir),
    h(
      "div",
      { class: "stem-list" },
      ...(result.files ?? []).map((path) =>
        h(
          "div",
          { class: "stem-row" },
          h("span", { class: "stem-name" }, baseName(path)),
          h("audio", { controls: true, preload: "none", src: convertFileSrc(path) }),
        ),
      ),
    ),
    h("p", { class: "muted tiny" }, `Peak clean ${Number(result.peak_clean).toFixed(3)}`),
  );
}

export function renderStudio() {
  if (!refs || !activeState) return;

  const installed = cleanMediaModels(activeState);
  if (!installed.some((model) => model.id === activeState.studio.modelId)) {
    activeState.studio.modelId = installed[0]?.id ?? null;
  }

  const previous = refs.modelSelect.value;
  refs.modelSelect.replaceChildren(
    ...installed.map((model) =>
      h("option", { value: model.id }, `${model.name} · ${model.version}`),
    ),
  );
  refs.modelSelect.value = activeState.studio.modelId ?? previous;
  refs.modelSelect.disabled = activeState.studio.running || installed.length === 0;
  refs.modelNote.textContent = installed.length
    ? "Installed model"
    : "Install a Clean Media model in Models.";
  refs.goModels.classList.toggle("hidden", installed.length > 0);

  updateStatus();
  renderResult();
}

export function render(container, appState) {
  activeState = appState;

  if (appState.pendingProject?.kind === "clean") {
    const project = appState.pendingProject;
    appState.pendingProject = null;
    const data = project.data ?? {};
    if (data.output_dir) {
      appState.studio.result = {
        output_dir: data.output_dir,
        files: Array.isArray(data.files) ? data.files : [],
        peak_clean: Number(data.peak_clean) || 0,
      };
      renderedResultKey = null;
    }
  }

  if (!refs || !container.contains(refs.root)) {
    container.replaceChildren(build());
    refs.modelSelect.addEventListener("change", () => {
      activeState.studio.modelId = refs.modelSelect.value;
      updateStatus();
    });
  }
  renderStudio();

  if (!progressListening) {
    progressListening = true;
    listen("separation-progress", (event) => {
      if (!activeState) return;
      activeState.studio.progress = Number(event.payload?.fraction) || 0;
      activeState.studio.stage = String(event.payload?.stage ?? "");
      if (activeState.tab === "studio" && refs) {
        updateStatus();
      }
    }).catch(() => {
      progressListening = false;
    });
  }

  if (activeState.studio.autorun && activeState.studio.inputPath && !activeState.studio.running) {
    activeState.studio.autorun = false;
    setTimeout(() => runStudioSeparation(), 100);
  }
}

export async function pickStudioFile() {
  try {
    const selected = await open({
      multiple: false,
      filters: [{ name: "Audio or video", extensions: AUDIO_EXTENSIONS }],
    });
    if (!selected || Array.isArray(selected)) return;
    activeState.studio.inputPath = selected;
    activeState.studio.inputName = baseName(selected);
    activeState.studio.result = null;
    activeState.studio.progress = 0;
    activeState.studio.stage = "";
    renderedResultKey = null;
    renderStudio();
  } catch (error) {
    toast(String(error), "error");
  }
}

export async function runStudioSeparation() {
  if (!activeState) return;
  const studio = activeState.studio;
  const installed = cleanMediaModels(activeState);
  const model = installed.find((entry) => entry.id === studio.modelId);
  const modelPath = model?.files?.[0]?.path;

  if (!studio.inputPath) {
    toast("Choose an audio or video file first.", "error");
    return;
  }
  if (!modelPath) {
    toast("Install a Clean Media model first.", "error");
    return;
  }

  studio.running = true;
  studio.progress = 0;
  studio.stage = "Starting…";
  studio.result = null;
  renderedResultKey = null;
  renderStudio();

  try {
    studio.result = await invoke("run_separation", {
      modelPath,
      inputPath: studio.inputPath,
      outputDir: null,
    });
    studio.progress = 1;
    studio.stage = "Done";
    toast("Separation finished.");
  } catch (error) {
    studio.stage = "Failed";
    toast(String(error), "error");
  } finally {
    studio.running = false;
    renderStudio();
  }
}
