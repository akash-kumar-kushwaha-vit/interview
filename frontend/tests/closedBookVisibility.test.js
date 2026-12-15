import assert from "node:assert/strict";
import test from "node:test";
import { createClosedBookTracker } from "../src/utils/closedBookVisibility.js";

function createFakeClock() {
  let currentMs = 1000;
  let nextTimerId = 1;
  const timers = new Map();

  return {
    now: () => currentMs,
    schedule: (fn, delayMs) => {
      const id = nextTimerId++;
      timers.set(id, { fn, runAt: currentMs + delayMs });
      return id;
    },
    cancelSchedule: (id) => {
      timers.delete(id);
    },
    advanceBy: (ms) => {
      const target = currentMs + ms;
      while (true) {
        let earliest = null;
        for (const [id, entry] of timers.entries()) {
          if (entry.runAt <= target && (!earliest || entry.runAt < earliest.entry.runAt)) {
            earliest = { id, entry };
          }
        }
        if (!earliest) break;
        currentMs = earliest.entry.runAt;
        timers.delete(earliest.id);
        earliest.entry.fn();
      }
      currentMs = target;
    },
    pendingCount: () => timers.size,
  };
}

test("hiding page for less than or equal to 10 seconds creates no warning", () => {
  const clock = createFakeClock();
  const warnings = [];
  let seq = 0;

  const tracker = createClosedBookTracker({
    now: clock.now,
    schedule: clock.schedule,
    cancelSchedule: clock.cancelSchedule,
    createEventId: () => `ep_${++seq}`,
    onEpisodeExceeded: (evt) => warnings.push(evt),
  });

  tracker.setActive(true);
  tracker.handleVisibilityChange("hidden");
  clock.advanceBy(9950);
  tracker.handleVisibilityChange("visible");
  clock.advanceBy(5000);

  assert.equal(warnings.length, 0);
  assert.equal(clock.pendingCount(), 0);

  // Even at exactly 10,000ms (not > 10s), returning cancels without warning
  tracker.handleVisibilityChange("hidden");
  clock.advanceBy(10000);
  tracker.handleVisibilityChange("visible");
  assert.equal(warnings.length, 0);
});

test("hiding page for more than 10 continuous seconds creates exactly one warning per episode", () => {
  const clock = createFakeClock();
  const warnings = [];
  const returns = [];
  let seq = 0;

  const tracker = createClosedBookTracker({
    now: clock.now,
    schedule: clock.schedule,
    cancelSchedule: clock.cancelSchedule,
    createEventId: () => `ep_${++seq}`,
    onEpisodeExceeded: (evt) => warnings.push(evt),
    onReturnAfterTrigger: (evt) => returns.push(evt),
  });

  tracker.setActive(true);

  // Duplicate hidden events during the same episode must be ignored
  tracker.handleVisibilityChange("hidden");
  clock.advanceBy(3000);
  tracker.handleVisibilityChange("hidden");
  clock.advanceBy(7100);

  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].eventId, "ep_1");
  assert.equal(warnings[0].returnedToPage, false);

  // Returning shows notice, does not record a second warning
  tracker.handleVisibilityChange("visible");
  tracker.handleVisibilityChange("visible");
  assert.equal(warnings.length, 1);
  assert.equal(returns.length, 1);
  assert.equal(returns[0].eventId, "ep_1");

  // Separate second hidden episode > 10s creates a second warning with a distinct eventId
  tracker.handleVisibilityChange("hidden");
  clock.advanceBy(11000);
  tracker.handleVisibilityChange("visible");
  assert.equal(warnings.length, 2);
  assert.equal(warnings[1].eventId, "ep_2");
});

test("handles throttled background timers when returning after >10s", () => {
  const clock = createFakeClock();
  const warnings = [];
  let seq = 0;

  // Simulate browser throttling timer so it never fires before visible event
  const tracker = createClosedBookTracker({
    now: clock.now,
    schedule: () => 1,
    cancelSchedule: () => {},
    createEventId: () => `ep_${++seq}`,
    onEpisodeExceeded: (evt) => warnings.push(evt),
  });

  tracker.setActive(true);
  tracker.handleVisibilityChange("hidden");
  clock.advanceBy(12500);
  tracker.handleVisibilityChange("visible");

  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].returnedToPage, true);
  assert.ok(warnings[0].hiddenDurationMs > 10000);
});

test("inactive outside active closed-book round or after disposal", () => {
  const clock = createFakeClock();
  const warnings = [];

  const tracker = createClosedBookTracker({
    now: clock.now,
    schedule: clock.schedule,
    cancelSchedule: clock.cancelSchedule,
    onEpisodeExceeded: (evt) => warnings.push(evt),
  });

  // Before round starts (inactive)
  tracker.handleVisibilityChange("hidden");
  clock.advanceBy(15000);
  tracker.handleVisibilityChange("visible");
  assert.equal(warnings.length, 0);

  // Round starts, hidden for 5s, then round ends before 10s threshold
  tracker.setActive(true);
  tracker.handleVisibilityChange("hidden");
  clock.advanceBy(5000);
  tracker.setActive(false);
  clock.advanceBy(10000);
  assert.equal(warnings.length, 0);
  assert.equal(clock.pendingCount(), 0);

  // Disposal mid-episode cancels timer cleanly
  tracker.setActive(true);
  tracker.handleVisibilityChange("hidden");
  clock.advanceBy(4000);
  tracker.dispose();
  clock.advanceBy(10000);
  assert.equal(warnings.length, 0);
});
