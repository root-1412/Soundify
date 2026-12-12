export const TABS = ["home", "projects", "models", "studio"];

export const VIEW_TABS = [...TABS, "mixer", "editor", "settings", "transcribe"];

export function isKnownTab(value) {
  return VIEW_TABS.includes(value);
}

export function parseTab(value) {
  if (value === "installed") return "models";
  return isKnownTab(value) ? value : "home";
}

export function nextTab(current, direction) {
  const index = TABS.indexOf(current);
  if (index === -1) {
    return direction >= 0 ? TABS[0] : TABS[TABS.length - 1];
  }
  const step = direction >= 0 ? 1 : -1;
  return TABS[(index + step + TABS.length) % TABS.length];
}
