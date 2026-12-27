"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

function harness() {
  const data = {};
  const listeners = {};
  const notifications = [];
  const alarmsCreated = [];
  const alarmsCleared = [];
  const home = "chrome-extension://test-id/home.html";
  const event = name => ({ addListener: fn => { listeners[name] = fn; } });
  const context = vm.createContext({ URL, AbortController, setTimeout, clearTimeout, console,
    fetch: async () => ({ ok: true, json: async () => ({ code: 0, data: { owner: { mid: 383400717 } } }) }),
    chrome: {
      storage: { local: {
        setAccessLevel: async () => {},
        get: async key => {
          const keys = Array.isArray(key) ? key : [key];
          const result = {};
          for (const item of keys) if (Object.hasOwn(data, item)) result[item] = structuredClone(data[item]);
          return result;
        },
        set: async values => { for (const [key, value] of Object.entries(values)) { const oldValue = data[key]; data[key] = structuredClone(value); listeners.storage?.({ [key]: { oldValue, newValue: value } }, "local"); } }
      }, onChanged: event("storage") },
      runtime: {
        id: "test-id",
        getURL: file => home.replace("home.html", file),
        onMessage: event("message"),
        onStartup: event("startup"),
        onInstalled: event("installed")
      },
      tabs: { query: async () => [{ id: 1 }], sendMessage: async (id, message) => notifications.push({ id, message }), create: async () => {} },
      action: { onClicked: event("action") },
      alarms: {
        create: async (name, info) => alarmsCreated.push({ name, info }),
        clear: async name => alarmsCleared.push(name),
        onAlarm: event("alarm")
      },
      webNavigation: { onHistoryStateUpdated: event("navigation") }
    }
  });
  context.importScripts = (...files) => files.forEach(file => vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context));
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../background.js"), "utf8"), context);
  const send = (message, url = home) => new Promise(resolve => listeners.message(message, { id: "test-id", url }, resolve));
  return { send, context, data, notifications, alarmsCreated, alarmsCleared };
}

test("internal management only; added profile allowed and removed profile blocked", async () => {
  const h = harness();
  assert.equal((await h.send({ type: "ADD_CREATOR", input: "123", name: "A" }, "https://www.bilibili.com/home.html")).reason, "not-authorized");
  assert.equal((await h.send({ type: "ADD_CREATOR", input: "123", name: "A" })).ok, true);
  assert.equal((await h.send({ type: "CHECK_PAGE", url: "https://space.bilibili.com/123" })).allowed, true);
  await h.send({ type: "REMOVE_CREATOR", id: "123" });
  assert.equal((await h.send({ type: "CHECK_PAGE", url: "https://space.bilibili.com/123" })).allowed, false);
  assert.ok(h.notifications.some(n => n.message.type === "RECHECK"));
});

test("removal during an in-flight video query cannot reuse old allowlist", async () => {
  const h = harness();
  await h.send({ type: "ADD_CREATOR", input: "383400717", name: "Test creator" });
  let release;
  const started = new Promise(resolve => {
    h.context.fetch = async () => { resolve(); await new Promise(r => { release = r; }); return { ok: true, json: async () => ({ code: 0, data: { owner: { mid: 383400717 } } }) }; };
  });
  const pending = h.send({ type: "CHECK_VIDEO", bvid: "BV1th411z7sn" });
  await started;
  await h.send({ type: "REMOVE_CREATOR", id: "383400717" });
  h.context.fetch = async () => ({ ok: true, json: async () => ({ code: 0, data: { owner: { mid: 383400717 } } }) });
  release();
  assert.equal((await pending).allowed, false);
});

test("new users have an empty list and no implicit profile or video allowances", async () => {
  const h = harness();
  assert.equal((await h.send({ type: "GET_CONFIG" })).config.creators.length, 0);
  assert.equal((await h.send({ type: "CHECK_PAGE", url: "https://space.bilibili.com/383400717" })).allowed, false);
  assert.equal((await h.send({ type: "CHECK_VIDEO", bvid: "BV1th411z7sn" })).allowed, false);
  await h.send({ type: "ADD_CREATOR", input: "383400717", name: "Test creator" });
  assert.equal((await h.send({ type: "CHECK_VIDEO", bvid: "BV1th411z7sn" })).allowed, true);
});

test("invalid config and network failures never allow a page", async () => {
  const h = harness();
  await h.send({ type: "GET_CONFIG" });
  h.context.fetch = async () => { throw Error("offline"); };
  assert.equal((await h.send({ type: "CHECK_VIDEO", bvid: "BV1th411z7sn" })).allowed, false);
  h.data.creatorConfig = { version: 2, creators: [] };
  assert.equal((await h.send({ type: "CHECK_PAGE", url: "https://space.bilibili.com/383400717" })).reason, "config-error");
});


function timeString(date) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function timeString(date) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function windowAroundNow() {
  const now = new Date();
  const start = new Date(now.getTime() - 5 * 60 * 1000);
  const end = new Date(now.getTime() + 5 * 60 * 1000);
  return { start: timeString(start), end: timeString(end) };
}

function windowAwayFromNow() {
  const now = new Date();
  const start = new Date(now.getTime() + 60 * 60 * 1000);
  const end = new Date(now.getTime() + 120 * 60 * 1000);
  return { start: timeString(start), end: timeString(end) };
}

test("focus schedule is editable only from the home page and locks during a session", async () => {
  const h = harness();
  const initial = await h.send({ type: "GET_FOCUS_STATE" });
  assert.equal(initial.ok, true);
  assert.equal(initial.focus.enabled, true);
  assert.equal(initial.focus.configured, false);
  assert.equal(initial.focus.active, false);

  const unauthorized = await h.send(
    { type: "SET_FOCUS_SCHEDULE", enabled: true, start: "19:00", end: "21:00" },
    "https://www.bilibili.com/"
  );
  assert.equal(unauthorized.reason, "not-authorized");

  const window = windowAroundNow();
  const saved = await h.send({ type: "SET_FOCUS_SCHEDULE", enabled: true, start: window.start, end: window.end });
  assert.equal(saved.ok, true);
  assert.equal(saved.focus.active, true);
  assert.equal((await h.send({ type: "PAUSE_BILIBILI" })).reason, "pause-unavailable");

  const locked = await h.send({ type: "SET_FOCUS_SCHEDULE", enabled: false, start: "", end: "" });
  assert.equal(locked.reason, "schedule-locked");
});

test("Bilibili pause is available outside focus and consumed once per outside period", async () => {
  const h = harness();
  const window = windowAwayFromNow();
  const saved = await h.send({ type: "SET_FOCUS_SCHEDULE", enabled: true, start: window.start, end: window.end });
  assert.equal(saved.ok, true);
  assert.equal(saved.focus.active, false);

  const paused = await h.send({ type: "PAUSE_BILIBILI" });
  assert.equal(paused.ok, true);
  assert.equal(paused.focus.paused, true);

  const video = await h.send({ type: "CHECK_PAGE", url: "https://www.bilibili.com/video/BV1th411z7sn" });
  assert.equal(video.allowed, true);
  assert.equal(video.reason, "paused");

  const social = await h.send({ type: "CHECK_PAGE", url: "https://www.douyin.com/" });
  assert.equal(social.allowed, false);

  const resumed = await h.send({ type: "RESUME_BILIBILI" });
  assert.equal(resumed.ok, true);
  assert.equal(resumed.focus.paused, false);
  assert.equal(resumed.focus.pauseUsed, true);

  const secondPause = await h.send({ type: "PAUSE_BILIBILI" });
  assert.equal(secondPause.reason, "pause-used");
  assert.equal((await h.send({ type: "SET_FOCUS_SCHEDULE", enabled: false, start: "", end: "" })).ok, true);
  assert.ok(h.alarmsCreated.some(item => item.name === "bilibili-study-guard-focus-boundary"));
});

test("outside-focus pause bypasses the video API until resumed", async () => {
  const h = harness();
  const window = windowAwayFromNow();
  await h.send({ type: "SET_FOCUS_SCHEDULE", enabled: true, start: window.start, end: window.end });
  await h.send({ type: "PAUSE_BILIBILI" });
  h.context.fetch = async () => { throw Error("network should not be called"); };
  assert.equal((await h.send({ type: "CHECK_VIDEO", bvid: "BV1th411z7sn" })).allowed, true);
  await h.send({ type: "RESUME_BILIBILI" });
  assert.equal((await h.send({ type: "CHECK_VIDEO", bvid: "BV1th411z7sn" })).allowed, false);
});

test("saving and toggling schedules cannot refund a pause", async () => {
  const h = harness();
  const window = windowAwayFromNow();
  const message = { type: "SET_FOCUS_SCHEDULE", enabled: true, ...window };
  await h.send(message);
  await h.send({ type: "PAUSE_BILIBILI" });
  const allowed = await h.send({ type: "CHECK_PAGE", url: "https://www.bilibili.com/" });
  assert.equal(allowed.reason, "paused");
  assert.ok(allowed.allowUntilMs > Date.now());
  const saved = await h.send(message);
  assert.equal(saved.focus.paused, false);
  assert.equal((await h.send({ type: "PAUSE_BILIBILI" })).reason, "pause-used");
  await h.send({ type: "SET_FOCUS_SCHEDULE", enabled: false, start: "", end: "" });
  await h.send(message);
  assert.equal((await h.send({ type: "PAUSE_BILIBILI" })).reason, "pause-used");
});
test("YouTube channel management is private and separate from Bilibili", async () => {
  const h = harness();
  const id = "UC" + "a".repeat(22);
  const add = { type: "ADD_CHANNEL", input: id };
  const check = url => h.send({ type: "CHECK_YOUTUBE", url });
  const profile = "https://www.youtube.com/channel/" + id + "/videos";
  assert.equal((await h.send(add, "https://youtube.com/")).ok, false);
  assert.equal((await check(profile)).allowed, false);
  assert.equal((await h.send(add)).ok, true);
  assert.equal((await h.send(add)).reason, "creator-exists");
  assert.equal((await check(profile)).allowed, true);
  assert.equal((await check(profile.replace("/videos", "/shorts"))).allowed, false);
  assert.equal((await h.send({ type: "GET_CONFIG" })).config.creators.length, 0);
  await h.send({ type: "REMOVE_CHANNEL", id });
  assert.equal((await check(profile)).allowed, false);
});

test("YouTube and Bilibili share one pause and resume", async () => {
  const h = harness();
  const clock = offset => {
    const time = new Date(Date.now() + offset * 60000);
    return [time.getHours(), time.getMinutes()].map(x => String(x).padStart(2, "0")).join(":");
  };
  await h.send({ type: "SET_FOCUS_SCHEDULE", enabled: true, start: clock(30), end: clock(60) });
  const yt = { type: "CHECK_YOUTUBE", url: "https://www.youtube.com/" };
  await h.send({ type: "PAUSE_BILIBILI" });
  const a = await h.send(yt);
  assert.equal(a.allowed, true);
  assert.equal(a.allowUntilMs, (await h.send({ type: "CHECK_PAGE", url: "https://www.bilibili.com/" })).allowUntilMs);
  assert.equal((await h.send({ ...yt, url: yt.url + "shorts/abcdefghijk" })).allowed, false);
  await h.send({ type: "RESUME_BILIBILI" });
  assert.equal((await h.send(yt)).allowed, false);
});
