import assert from "node:assert/strict";
import test from "node:test";
import { proctoringConfig } from "../src/utils/proctoringConfig.js";
import {
  computeClientScheduleState,
  formatCountdown,
  localInputToUtcIso,
  utcIsoToLocalInput,
} from "../src/utils/scheduleTime.js";

test("proctoring defaults enforce 5-warning limit and immediate multi-face trigger", () => {
  assert.equal(proctoringConfig.maxWarnings, 5);
  assert.equal(proctoringConfig.tabSwitchThresholdMs, 10_000);
  assert.equal(proctoringConfig.faceMissingThresholdMs, 60_000);
  assert.equal(proctoringConfig.multipleFaceThresholdMs, 0);
});

test("schedule UTC helpers preserve exact instant across local conversions", () => {
  const iso = localInputToUtcIso("2026-12-30T14:45");
  assert.ok(iso.endsWith("Z"));
  const backToLocal = utcIsoToLocalInput(iso);
  assert.equal(backToLocal, "2026-12-30T14:45");
});

test("computeClientScheduleState enforces upcoming, open, and expired windows using server time", () => {
  const start = new Date("2026-12-30T10:00:00.000Z").getTime();
  const end = new Date("2026-12-30T12:00:00.000Z").getTime();
  const item = {
    schedule_start_at: new Date(start).toISOString(),
    schedule_expires_at: new Date(end).toISOString(),
  };

  const before = computeClientScheduleState(item, start - 65_000);
  assert.equal(before.status, "upcoming");
  assert.equal(before.canStart, false);
  assert.equal(before.startsInSec, 65);
  assert.equal(formatCountdown(before.startsInSec), "01:05");

  const active = computeClientScheduleState(item, start + 1_000);
  assert.equal(active.status, "open");
  assert.equal(active.canStart, true);

  const after = computeClientScheduleState(item, end + 1_000);
  assert.equal(after.status, "expired");
  assert.equal(after.canStart, false);
});
