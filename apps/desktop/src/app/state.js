import { baseName } from "./format.js";
import { parseTab } from "./nav.js";
import {
  ACCENTS,
  isHexColor,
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

function query(name) {
  try {
    return new URLSearchParams(window.location.search).get(name);
  } catch {
    return null;
  }
}

const initialTheme = query("theme");
const initialAccent = query("accent");
const initialInput = query("input");
const autorun = query("autorun") === "1";

export const state = {
  tab: parseTab(readSetting(STORAGE.tab, "home")),
  hardware: null,
  catalog: null,
  tasks: [],
  installed: [],
  settings: null,
  studio: {
    inputPath: initialInput,
    inputName: initialInput ? baseName(initialInput) : null,
    autorun,
    modelId: null,
    running: false,
    progress: 0,
    stage: "",
    result: null,
  },
  theme: isValidTheme(initialTheme) ? initialTheme : readSetting(STORAGE.theme, "dark"),
  accent: isValidAccent(initialAccent) ? initialAccent : readSetting(STORAGE.accent, "mint"),
  density: readSetting(STORAGE.density, "comfortable"),
  radius: readSetting(STORAGE.radius, "soft"),
  motion: readSetting(STORAGE.motion, "full"),
  fontScale: readSetting(STORAGE.fontScale, "100"),
  loading: true,
  error: null,
};

const DENSITIES = ["compact", "comfortable"];
const RADII = ["square", "soft", "round"];
const MOTIONS = ["full", "reduced"];
const FONT_SCALES = ["90", "100", "110"];

export function applyAppearance() {
  if (!isValidTheme(state.theme)) state.theme = "dark";
  if (!isValidAccent(state.accent)) state.accent = "mint";
  if (!DENSITIES.includes(state.density)) state.density = "comfortable";
  if (!RADII.includes(state.radius)) state.radius = "soft";
  if (!MOTIONS.includes(state.motion)) state.motion = "full";
  if (!FONT_SCALES.includes(String(state.fontScale))) state.fontScale = "100";

  const resolved = resolveTheme(state.theme, prefersLight());
  const customAccent = isHexColor(state.accent) && !ACCENTS.some((accent) => accent.id === state.accent);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.accent = customAccent ? "custom" : state.accent;
  root.dataset.density = state.density;
  root.dataset.radius = state.radius;
  root.dataset.motion = state.motion;
  root.dataset.fontScale = state.fontScale;
  root.style.colorScheme = resolved === "light" ? "light" : "dark";
  if (customAccent) {
    root.style.setProperty("--accent", state.accent);
    root.style.setProperty("--accent-strong", state.accent);
  } else {
    root.style.removeProperty("--accent");
    root.style.removeProperty("--accent-strong");
  }
}
