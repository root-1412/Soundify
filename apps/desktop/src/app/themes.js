export const THEMES = [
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

export const ACCENTS = [
  { id: "mint", label: "Mint", color: "#6ee7b7" },
  { id: "blue", label: "Blue", color: "#7dd3fc" },
  { id: "violet", label: "Violet", color: "#c4b5fd" },
  { id: "amber", label: "Amber", color: "#fcd34d" },
  { id: "rose", label: "Rose", color: "#fda4af" },
  { id: "cyan", label: "Cyan", color: "#67e8f9" },
  { id: "lime", label: "Lime", color: "#bef264" },
  { id: "orange", label: "Orange", color: "#fdba74" },
];

export const STORAGE = {
  theme: "soundify.theme",
  accent: "soundify.accent",
  density: "soundify.density",
  radius: "soundify.radius",
  motion: "soundify.motion",
  fontScale: "soundify.fontScale",
  tab: "soundify.tab",
  accentCustom: "soundify.accentCustom",
};

export function readSetting(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeSetting(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // A locked-down webview may reject storage; the current session still works.
  }
}

export function isValidTheme(id) {
  return THEMES.some((theme) => theme.id === id);
}

export function isHexColor(value) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

export function isValidAccent(id) {
  return ACCENTS.some((accent) => accent.id === id) || isHexColor(id);
}

export function resolveTheme(theme, prefersLight = false) {
  if (theme === "system") return prefersLight ? "light" : "dark";
  return isValidTheme(theme) ? theme : "dark";
}
