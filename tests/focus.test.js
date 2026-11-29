"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const focus = require("../focus.js");

function schedule(start, end, enabled = true) {
  return focus.validateScheduleInput({ enabled, start, end });
}

function localDate(month, day, hour, minute) {
  return new Date(2026, month - 1, day, hour, minute, 0, 0);
}

function memory(initial = {}) {
  const data = structuredClone(initial);
  return {
    get: async keys => {
      const result = {};
      for (const key of Array.isArray(keys) ? keys : [keys]) {
        if (Object.hasOwn(data, key)) result[key] = structuredClone(data[key]);
      }
      return result;
    },
    set: async values => Object.assign(data, structuredClone(values))
  };
}

test("default schedule is enabled but unconfigured and validates time inputs", () => {
  assert.deepEqual(focus.DEFAULT_SCHEDULE, { version: 1, enabled: true, start: null, end: null });
  assert.equal(focus.isConfigured(focus.DEFAULT_SCHEDULE), false);
  assert.equal(focus.getFocusView(focus.DEFAULT_SCHEDULE, null, localDate(11, 27, 12, 0)).canPause, false);
  assert.deepEqual(schedule("19:00", "21:00"), { version: 1, enabled: true, start: "19:00", end: "21:00" });
  assert.deepEqual(schedule("22:00", "02:00"), { version: 1, enabled: true, start: "22:00", end: "02:00" });
  assert.deepEqual(schedule("", "", false), { version: 1, enabled: false, start: null, end: null });

  for (const value of ["9:00", "24:00", "19:60", "19:00:00", "abc"]) {
    assert.throws(() => schedule(value, "21:00"), /invalid-schedule/);
  }
  assert.throws(() => schedule("19:00", "19:00"), /invalid-schedule/);
  assert.throws(() => schedule("19:00", ""), /invalid-schedule/);
});

test("same-day focus windows include start and exclude end", () => {
  const value = schedule("19:00", "21:00");
  const before = localDate(11, 27, 18, 59);
  const start = localDate(11, 27, 19, 0);
  const middle = localDate(11, 27, 20, 30);
  const end = localDate(11, 27, 21, 0);

  assert.equal(focus.getActiveSession(value, before), null);
  assert.equal(focus.getActiveSession(value, start).sessionKey, "2026-11-27");
  assert.equal(focus.getActiveSession(value, middle).sessionKey, "2026-11-27");
  assert.equal(focus.getActiveSession(value, end), null);
  assert.equal(focus.getNextBoundaryMs(value, before), start.getTime());
  assert.equal(focus.getNextBoundaryMs(value, middle), end.getTime());
});

test("cross-midnight focus windows belong to the date they started", () => {
  const value = schedule("22:00", "02:00");
  const before = localDate(11, 27, 21, 59);
  const firstNight = localDate(11, 27, 23, 30);
  const afterMidnight = localDate(11, 28, 1, 30);
  const ended = localDate(11, 28, 2, 0);

  assert.equal(focus.getActiveSession(value, before), null);
  assert.equal(focus.getActiveSession(value, firstNight).sessionKey, "2026-11-27");
  assert.equal(focus.getActiveSession(value, afterMidnight).sessionKey, "2026-11-27");
  assert.equal(focus.getActiveSession(value, ended), null);
  assert.equal(focus.getNextStart(value, ended), localDate(11, 28, 22, 0).getTime());
});

test("pause is unavailable during focus and available once outside focus", () => {
  const value = schedule("19:00", "21:00");
  const outside = localDate(11, 27, 18, 0);
  const pause = focus.createPause(value, null, outside);

  assert.equal(pause.periodKey, "outside-2026-11-26");
  assert.equal(pause.pauseUntilMs, localDate(11, 27, 18, 10).getTime());
  assert.throws(() => focus.createPause(value, null, localDate(11, 27, 19, 30)), /pause-unavailable/);
  assert.equal(focus.getPauseInfo(pause, value, localDate(11, 27, 18, 11)).active, false);
  assert.equal(focus.getPauseInfo(pause, value, localDate(11, 27, 18, 11)).used, true);
  assert.throws(() => focus.createPause(value, pause, outside), /already-paused/);
  assert.throws(() => focus.createPause(value, pause, localDate(11, 27, 18, 11)), /pause-used/);
});

test("an outside-focus pause is capped at the next focus start", () => {
  const value = schedule("19:00", "21:00");
  const pause = focus.createPause(value, null, localDate(11, 27, 18, 55));

  assert.equal(pause.pauseUntilMs, localDate(11, 27, 19, 0).getTime());
  assert.equal(focus.getPauseInfo(pause, value, localDate(11, 27, 19, 0)).active, false);
});

test("early resume preserves the one-pause-per-outside-period limit", () => {
  const value = schedule("19:00", "21:00");
  const now = localDate(11, 27, 18, 0);
  const pause = focus.createPause(value, null, now);
  const resumed = focus.resumePause(value, pause, now);

  assert.equal(resumed.pauseUntilMs, null);
  assert.equal(focus.getPauseInfo(resumed, value, now).active, false);
  assert.equal(focus.getPauseInfo(resumed, value, now).used, true);
  assert.throws(() => focus.createPause(value, resumed, now), /pause-used/);
});

test("a new outside period gives the user a new pause", () => {
  const value = schedule("19:00", "21:00");
  const first = localDate(11, 27, 18, 0);
  const nextDay = localDate(11, 28, 18, 0);
  const pause = focus.createPause(value, null, first);
  const nextPause = focus.createPause(value, pause, nextDay);

  assert.equal(nextPause.periodKey, "outside-2026-11-27");
  assert.ok(nextPause.pauseUntilMs > nextDay.getTime());
});

test("focus view locks editing during focus and enables pause outside focus", () => {
  const value = schedule("22:00", "02:00");
  const activeNow = localDate(11, 27, 23, 0);
  const outsideNow = localDate(11, 27, 20, 0);
  const activeView = focus.getFocusView(value, null, activeNow);
  const outsideView = focus.getFocusView(value, null, outsideNow);

  assert.equal(activeView.active, true);
  assert.equal(activeView.editable, false);
  assert.equal(activeView.canPause, false);
  assert.equal(activeView.start, "22:00");
  assert.equal(activeView.end, "02:00");
  assert.equal(activeView.remainingMs, localDate(11, 28, 2, 0).getTime() - activeNow.getTime());
  assert.equal(outsideView.active, false);
  assert.equal(outsideView.editable, true);
  assert.equal(outsideView.canPause, true);
});

test("focus store persists schedule and pause state", async () => {
  const storage = memory();
  const store = focus.createFocusStore(storage);
  assert.equal((await store.read()).schedule.enabled, true);
  assert.equal((await store.read()).schedule.start, null);

  await store.saveSchedule({ enabled: true, start: "19:00", end: "21:00" });
  const saved = await focus.createFocusStore(storage).read();
  assert.deepEqual(saved.schedule, { version: 1, enabled: true, start: "19:00", end: "21:00" });
  assert.equal(saved.pause, null);
});

for (const [start, end] of [["19:00", "21:00"], ["22:00", "02:00"]]) {
  test(`editing ${start} schedule ends pause without refund, including off/on`, async () => {
    const now = localDate(11, 27, 18, 0);
    const store = focus.createFocusStore(memory());
    await store.saveSchedule({ enabled: true, start, end }, now);
    await store.pauseBilibili(now);
    const changed = await store.saveSchedule({ enabled: true, start: "20:00", end: "23:00" }, now);
    assert.equal(focus.getFocusView(changed.schedule, changed.pause, now).paused, false);
    await assert.rejects(store.pauseBilibili(now), /pause-used/);
    await store.saveSchedule({ enabled: false, start: "", end: "" }, now);
    // Reconstructing the store models a service worker/browser restart.
    const state = await store.read();
    const restarted = focus.createFocusStore(memory({ focusSchedule: state.schedule, focusPause: state.pause }));
    await restarted.saveSchedule({ enabled: true, start, end }, now);
    await assert.rejects(restarted.pauseBilibili(now), /pause-used/);
    const tomorrow = localDate(11, 28, 18, 0);
    assert.ok((await restarted.pauseBilibili(tomorrow)).pause.pauseUntilMs > tomorrow.getTime());
  });
}

test("changing the outside period key cannot refund a consumed pause", async () => {
  const now = localDate(11, 27, 18, 0);
  const store = focus.createFocusStore(memory());
  await store.saveSchedule({ enabled: true, start: "19:00", end: "21:00" }, now);
  await store.pauseBilibili(now);
  const state = await store.saveSchedule({ enabled: true, start: "10:00", end: "12:00" }, now);
  assert.equal(state.pause.periodKey, "outside-2026-11-27");
  await assert.rejects(store.pauseBilibili(now), /pause-used/);
});
