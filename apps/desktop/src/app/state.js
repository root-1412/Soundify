import { parseTab } from "./nav.js";
import {
  isValidAccent,
  isValidTheme,
  readSetting,
  resolveTheme,
  STORAGE,
} from "./themes.js";

function prefersLight() {
  try {
    return window.matchMedia?.("(prefers-color-scheme: light)").matches ?? false;
  } catch {
    return false;
  }
}

export const state = {
  tab: parseTab(readSetting(STORAGE.tab, "home")),
  hardware: null,
  catalog: null,
  tasks: [],
  installed: [],
  settings: null,
  studio: {
    inputPath: null,
    inputName: null,
    modelId: null,
    running: false,
    progress: 0,
    stage: "",
    result: null,
  },
  theme: readSetting(STORAGE.theme, "dark"),
  accent: readSetting(STORAGE.accent, "mint"),
  density: readSetting(STORAGE.density, "comfortable"),
  radius: readSetting(STORAGE.radius, "soft"),
  motion: readSetting(STORAGE.motion, "full"),
  fontScale: readSetting(STORAGE.fontScale, "100"),
  loading: true,
  error: null,
};

export function applyAppearance() {
  if (!isValidTheme(state.theme)) state.theme = "dark";
  if (!isValidAccent(state.accent)) state.accent = "mint";

  const resolved = resolveTheme(state.theme, prefersLight());
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.accent = state.accent;
  root.dataset.density = state.density;
  root.dataset.radius = state.radius;
  root.dataset.motion = state.motion;
  root.dataset.fontScale = state.fontScale;
  root.style.colorScheme = resolved === "light" ? "light" : "dark";
}
