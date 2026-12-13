import test from "node:test";
import assert from "node:assert/strict";

import { DASHBOARD_TTL_MS, isDashboardFresh } from "../src/app/dashboard.js";

test("a dashboard that was never loaded is stale", () => {
  assert.equal(isDashboardFresh(0), false);
  assert.equal(isDashboardFresh(null), false);
  assert.equal(isDashboardFresh(undefined), false);
  assert.equal(isDashboardFresh(Number.NaN), false);
});

test("a recently loaded dashboard is fresh", () => {
  const now = 1_000_000;
  assert.equal(isDashboardFresh(now - 1_000, now), true);
  assert.equal(isDashboardFresh(now, now), true);
});

test("a dashboard older than the TTL is stale", () => {
  const now = 1_000_000;
  assert.equal(isDashboardFresh(now - DASHBOARD_TTL_MS, now), false);
  assert.equal(isDashboardFresh(now - DASHBOARD_TTL_MS - 1, now), false);
});

test("the TTL can be overridden", () => {
  const now = 1_000_000;
  assert.equal(isDashboardFresh(now - 5_000, now, 10_000), true);
  assert.equal(isDashboardFresh(now - 15_000, now, 10_000), false);
});
