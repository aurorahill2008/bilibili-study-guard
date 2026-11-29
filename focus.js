"use strict";

(function exposeFocus(root, factory) {
  const focus = factory();
  root.BilibiliStudyFocus = focus;

  if (typeof module === "object" && module.exports) {
    module.exports = focus;
  }
})(globalThis, () => {
  const SCHEDULE_KEY = "focusSchedule";
  const PAUSE_KEY = "focusPause";
  const PAUSE_DURATION_MS = 10 * 60 * 1000;
  const DEFAULT_SCHEDULE = Object.freeze({ version: 1, enabled: true, start: null, end: null });
  const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

  function timeToMinutes(value) {
    const match = timePattern.exec(String(value ?? ""));
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  }

  function normalizeTime(value) {
    if (value === null || value === undefined || value === "") return null;
    if (typeof value !== "string" || !timePattern.test(value)) throw new Error("invalid-schedule");
    return value;
  }

  function validateSchedule(input) {
    if (!input || input.version !== 1 || typeof input.enabled !== "boolean") {
      throw new Error("focus-config-error");
    }
    const start = normalizeTime(input.start);
    const end = normalizeTime(input.end);
    if ((start === null) !== (end === null)) throw new Error("focus-config-error");
    if (start !== null && start === end) throw new Error("focus-config-error");
    return { version: 1, enabled: input.enabled, start, end };
  }

  function validateScheduleInput(input) {
    try {
      const schedule = validateSchedule({
        version: 1,
        enabled: input?.enabled === true,
        start: input?.start ?? null,
        end: input?.end ?? null
      });
      if (schedule.enabled && (schedule.start === null || schedule.end === null)) {
        throw new Error("invalid-schedule");
      }
      return schedule;
    } catch (error) {
      if (error.message === "focus-config-error" || error.message === "invalid-schedule") {
        throw new Error("invalid-schedule");
      }
      throw error;
    }
  }

  function isConfigured(schedule) {
    return Boolean(schedule?.enabled && schedule.start && schedule.end);
  }

  function localDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function addDays(date, amount) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
  }

  function dateKey(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  }

  function makeSession(day, schedule) {
    const startMinutes = timeToMinutes(schedule.start);
    const endMinutes = timeToMinutes(schedule.end);
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(startMinutes / 60), startMinutes % 60, 0, 0);
    const endDay = endMinutes <= startMinutes ? addDays(day, 1) : day;
    const end = new Date(endDay.getFullYear(), endDay.getMonth(), endDay.getDate(), Math.floor(endMinutes / 60), endMinutes % 60, 0, 0);
    return {
      startMs: start.getTime(),
      endMs: end.getTime(),
      sessionKey: dateKey(start)
    };
  }

  function getActiveSession(schedule, now = new Date()) {
    if (!isConfigured(schedule)) return null;
    const nowMs = now.getTime();
    const day = localDay(now);
    const candidates = [makeSession(day, schedule), makeSession(addDays(day, -1), schedule)];
    return candidates.find(session => nowMs >= session.startMs && nowMs < session.endMs) ?? null;
  }

  function getNextStart(schedule, now = new Date()) {
    if (!isConfigured(schedule)) return null;
    const nowMs = now.getTime();
    const day = localDay(now);
    const today = makeSession(day, schedule);
    return today.startMs > nowMs ? today.startMs : makeSession(addDays(day, 1), schedule).startMs;
  }

  function getNextBoundaryMs(schedule, now = new Date()) {
    const active = getActiveSession(schedule, now);
    return active ? active.endMs : getNextStart(schedule, now);
  }

  function validatePause(value) {
    if (!value) return null;
    if (value.version !== 1 || typeof value.periodKey !== "string" || !Number.isFinite(value.usedAtMs)) return null;
    if (value.pauseUntilMs !== null && !Number.isFinite(value.pauseUntilMs)) return null;
    return {
      version: 1,
      periodKey: value.periodKey,
      usedAtMs: value.usedAtMs,
      pauseUntilMs: value.pauseUntilMs ?? null,
      quotaSchedule: value.quotaSchedule ? validateSchedule(value.quotaSchedule) : null
    };
  }

  function getOutsidePeriod(schedule, now = new Date()) {
    if (!isConfigured(schedule) || getActiveSession(schedule, now)) return null;
    const nowMs = now.getTime();
    const day = localDay(now);
    const today = makeSession(day, schedule);
    const yesterday = makeSession(addDays(day, -1), schedule);
    const lastStartMs = nowMs < today.startMs ? yesterday.startMs : today.startMs;
    const nextStartMs = getNextStart(schedule, now);
    return {
      key: `outside-${dateKey(new Date(lastStartMs))}`,
      nextStartMs
    };
  }

  function getPauseInfo(pause, schedule, now = new Date()) {
    const period = getOutsidePeriod(schedule, now);
    const record = validatePause(pause);
    const current = period && record?.periodKey === period.key ? record : null;
    const pauseUntilMs = current?.pauseUntilMs != null && current.pauseUntilMs > now.getTime()
      ? current.pauseUntilMs
      : null;
    return {
      periodKey: period?.key ?? null,
      active: pauseUntilMs !== null,
      untilMs: pauseUntilMs,
      remainingMs: pauseUntilMs !== null ? pauseUntilMs - now.getTime() : null,
      used: Boolean(current && Number.isFinite(current.usedAtMs))
    };
  }

  function createPause(schedule, pause, now = new Date()) {
    const period = getOutsidePeriod(schedule, now);
    if (!period) throw new Error("pause-unavailable");
    const info = getPauseInfo(pause, schedule, now);
    if (info.active) throw new Error("already-paused");
    if (info.used) throw new Error("pause-used");
    return {
      version: 1,
      periodKey: period.key,
      usedAtMs: now.getTime(),
      pauseUntilMs: Math.min(now.getTime() + PAUSE_DURATION_MS, period.nextStartMs)
    };
  }

  function resumePause(schedule, pause, now = new Date()) {
    const info = getPauseInfo(pause, schedule, now);
    if (!info.active) throw new Error("not-paused");
    const record = validatePause(pause);
    return { ...record, pauseUntilMs: null };
  }

  function getFocusView(schedule, pause, now = new Date()) {
    const session = getActiveSession(schedule, now);
    const period = getOutsidePeriod(schedule, now);
    const pauseInfo = getPauseInfo(pause, schedule, now);
    return {
      enabled: schedule.enabled,
      configured: isConfigured(schedule),
      start: schedule.start,
      end: schedule.end,
      active: Boolean(session),
      editable: !session,
      startsAt: session?.startMs ?? null,
      endsAt: session?.endMs ?? null,
      remainingMs: session ? session.endMs - now.getTime() : null,
      nextStartAt: getNextStart(schedule, now),
      paused: pauseInfo.active,
      pauseUntil: pauseInfo.untilMs,
      pauseRemainingMs: pauseInfo.remainingMs,
      pauseUsed: pauseInfo.used,
      canPause: Boolean(period) && !pauseInfo.used && !pauseInfo.active
    };
  }

  function createFocusStore(storage) {
    let queue = Promise.resolve();

    function serial(work) {
      const task = queue.then(work);
      queue = task.catch(() => {});
      return task;
    }

    async function readRaw() {
      const data = await storage.get([SCHEDULE_KEY, PAUSE_KEY]);
      const schedule = Object.prototype.hasOwnProperty.call(data, SCHEDULE_KEY)
        ? validateSchedule(data[SCHEDULE_KEY])
        : DEFAULT_SCHEDULE;
      return { schedule, pause: validatePause(data[PAUSE_KEY]) };
    }

    return {
      read: () => serial(readRaw),
      saveSchedule: (input, now = new Date()) => serial(async () => {
        const current = await readRaw();
        if (getFocusView(current.schedule, current.pause, now).active) {
          throw new Error("schedule-locked");
        }
        const schedule = validateScheduleInput(input);
        // Editing must end a pause without refunding it. Keep the last enabled
        // schedule while disabled so toggling off/on cannot discard the quota.
        const quotaSchedule = isConfigured(current.schedule)
          ? current.schedule : current.pause?.quotaSchedule;
        const used = quotaSchedule && getPauseInfo(current.pause, quotaSchedule, now).used;
        const period = getOutsidePeriod(schedule, now);
        const pause = used ? {
          ...current.pause,
          periodKey: period?.key ?? current.pause.periodKey,
          pauseUntilMs: null,
          quotaSchedule: isConfigured(schedule) ? schedule : quotaSchedule
        } : null;
        await storage.set({ [SCHEDULE_KEY]: schedule, [PAUSE_KEY]: pause });
        return { schedule, pause };
      }),
      pauseBilibili: (now = new Date()) => serial(async () => {
        const current = await readRaw();
        const pause = createPause(current.schedule, current.pause, now);
        await storage.set({ [PAUSE_KEY]: pause });
        return { schedule: current.schedule, pause };
      }),
      resumeBilibili: (now = new Date()) => serial(async () => {
        const current = await readRaw();
        const pause = resumePause(current.schedule, current.pause, now);
        await storage.set({ [PAUSE_KEY]: pause });
        return { schedule: current.schedule, pause };
      })
    };
  }

  return Object.freeze({
    SCHEDULE_KEY,
    PAUSE_KEY,
    PAUSE_DURATION_MS,
    DEFAULT_SCHEDULE,
    validateSchedule,
    validateScheduleInput,
    isConfigured,
    getActiveSession,
    getNextStart,
    getNextBoundaryMs,
    getPauseInfo,
    createPause,
    resumePause,
    getFocusView,
    createFocusStore
  });
});
