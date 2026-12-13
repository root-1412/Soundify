// Dashboard freshness rules. Pure functions so they can be tested with
// Node's test runner; the Tauri calls live in main.js.

export const DASHBOARD_TTL_MS = 30_000;

export function isDashboardFresh(lastLoadedAt, now = Date.now(), ttl = DASHBOARD_TTL_MS) {
  if (!Number.isFinite(lastLoadedAt) || lastLoadedAt <= 0) return false;
  return now - lastLoadedAt < ttl;
}
