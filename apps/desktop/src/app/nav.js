export const TABS = ["home", "models", "studio", "settings"];

export function isKnownTab(value) {
  return TABS.includes(value);
}

export function parseTab(value) {
  if (value === "installed") return "models";
  return isKnownTab(value) ? value : "home";
}

export function nextTab(current, direction) {
  const index = TABS.indexOf(parseTab(current));
  const step = direction >= 0 ? 1 : -1;
  return TABS[(index + step + TABS.length) % TABS.length];
}
