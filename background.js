"use strict";

importScripts("policy.js", "config.js", "focus.js", "youtube.js");

const { creators, isAllowedCreatorId, isValidBvid, isBilibiliUrl, classifyBilibiliUrl } = BilibiliStudyPolicy;
const { CONFIG_KEY, createStore } = BilibiliStudyConfig;
const {
  SCHEDULE_KEY,
  PAUSE_KEY,
  getNextBoundaryMs,
  getFocusView,
  createFocusStore
} = BilibiliStudyFocus;
const storageReady = chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
const store = createStore(chrome.storage.local, creators);
const focusStore = createFocusStore(chrome.storage.local);
const FOCUS_ALARM = "bilibili-study-guard-focus-boundary";
const API_TIMEOUT_MS = 5000;
let stateGeneration = 0;

async function readConfig() {
  try {
    await storageReady;
    return await store.read();
  } catch {
    throw new Error("config-error");
  }
}

async function readFocusState() {
  await storageReady;
  const state = await focusStore.read();
  const now = new Date();
  return { ...state, view: getFocusView(state.schedule, state.pause, now) };
}

async function readFocusViewSafe() {
  try {
    return (await readFocusState()).view;
  } catch {
    // A broken focus schedule must never grant a pause. The normal guard
    // remains active and the user can repair the schedule from the home page.
    return null;
  }
}

async function checkVideo(bvid) {
  if (!isValidBvid(bvid)) {
    return {
      allowed: false,
      ownerMid: null,
      reason: "invalid-video-id"
    };
  }

  const focus = await readFocusViewSafe();
  if (focus?.paused) {
    return {
      allowed: true,
      ownerMid: null,
      reason: "paused", allowUntilMs: focus.pauseUntil
    };
  }

  // Validate storage before using the network; never fall back to a fixed allowlist.
  await readConfig();

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const endpoint = new URL("https://api.bilibili.com/x/web-interface/view");
    endpoint.searchParams.set("bvid", bvid);

    const response = await fetch(endpoint.href, {
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      signal: controller.signal
    });

    if (!response.ok) {
      return {
        allowed: false,
        ownerMid: null,
        reason: "api-http-error"
      };
    }

    const payload = await response.json();
    const ownerMid = payload?.code === 0 && payload?.data?.owner?.mid != null
      ? String(payload.data.owner.mid)
      : null;

    if (!ownerMid) {
      return {
        allowed: false,
        ownerMid: null,
        reason: "author-unavailable"
      };
    }

    const config = await readConfig();
    const allowed = isAllowedCreatorId(ownerMid, config.creators);
    return {
      allowed,
      ownerMid,
      reason: allowed ? "allowed" : "author-not-allowed"
    };
  } catch (error) {
    return {
      allowed: false,
      ownerMid: null,
      reason: error?.message === "config-error" ? "config-error" : error?.name === "AbortError" ? "api-timeout" : "api-error"
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function checkPage(url) {
  const focus = await readFocusViewSafe();
  if (focus?.paused && isBilibiliUrl(url)) {
    return { allowed: true, reason: "paused", allowUntilMs: focus.pauseUntil };
  }

  const config = await readConfig();
  const route = classifyBilibiliUrl(url, config.creators);
  if (route.kind === "allowed-profile") return { allowed: true, reason: "allowed" };
  if (route.kind === "video") return checkVideo(route.bvid);
  return { allowed: false, reason: route.reason };
}

function isHomeSender(sender) {
  if (sender.id !== chrome.runtime.id || !sender.url) return false;
  try {
    const url = new URL(sender.url);
    const home = new URL(chrome.runtime.getURL("home.html"));
    return url.protocol === home.protocol && url.host === home.host && url.pathname === home.pathname;
  } catch {
    return false;
  }
}

async function focusResponse() {
  const state = await readFocusState();
  return { ok: true, focus: state.view };
}

async function broadcastRecheck() {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      chrome.tabs.sendMessage(tab.id, { type: "RECHECK" }).catch(() => {});
    }
  } catch {
    // A closed tab or a tab without a content script is not an error.
  }
}

async function syncFocusAlarm() {
  try {
    await storageReady;
    const state = await focusStore.read();
    const now = new Date();
    const view = getFocusView(state.schedule, state.pause, now);
    const candidates = [];
    const boundary = getNextBoundaryMs(state.schedule, now);
    if (Number.isFinite(boundary)) candidates.push(boundary);
    if (view.paused && Number.isFinite(view.pauseUntil)) candidates.push(view.pauseUntil);

    if (candidates.length === 0) {
      await chrome.alarms.clear(FOCUS_ALARM);
      return;
    }

    const when = Math.max(Math.min(...candidates), now.getTime() + 1000);
    await chrome.alarms.create(FOCUS_ALARM, { when });
  } catch {
    // Scheduling is an optimization; page checks still read the current state.
  }
}

const CHANNELS = "youtubeChannels";
let channelQueue = Promise.resolve();
async function channels() {
  await storageReady;
  const items = (await chrome.storage.local.get(CHANNELS))[CHANNELS] ?? [];
  if (!Array.isArray(items)) throw Error("config-error");
  return items;
}

async function manageChannels(message) {
  const entry = message.type === "ADD_CHANNEL" ? await YouTubePolicy.parseInput(message.input) : null;
  let items = await channels();
  if (entry) {
    if (items.some(item => item.id === entry.id)) throw Error("creator-exists");
    items.push({ ...entry, name: message.name?.trim().slice(0, 80) || entry.name });
  } else if (message.type === "REMOVE_CHANNEL") {
    items = items.filter(item => item.id !== message.id);
  }
  if (message.type !== "GET_CHANNELS") await chrome.storage.local.set({ [CHANNELS]: items });
  return { ok: true, items };
}

const homeMessageTypes = new Set([
  "GET_CHANNELS", "ADD_CHANNEL", "REMOVE_CHANNEL",
  "GET_CONFIG",
  "ADD_CREATOR",
  "REMOVE_CREATOR",
  "GET_FOCUS_STATE",
  "SET_FOCUS_SCHEDULE",
  "PAUSE_BILIBILI",
  "RESUME_BILIBILI"
]);
const allMessageTypes = new Set([...homeMessageTypes, "CHECK_VIDEO", "CHECK_PAGE", "CHECK_YOUTUBE"]);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = message?.type;
  if (!allMessageTypes.has(type)) return false;
  (async () => {
    if (homeMessageTypes.has(type)) {
      if (!isHomeSender(sender)) return { ok: false, reason: "not-authorized" };
      await storageReady;

      if (type.endsWith("_CHANNEL") || type === "GET_CHANNELS") {
        const task = channelQueue.then(() => manageChannels(message));
        channelQueue = task.catch(() => {});
        return task;
      }
      if (type === "GET_CONFIG") {
        return { ok: true, config: await store.read() };
      }
      if (type === "ADD_CREATOR") {
        return { ok: true, config: await store.add(message.input, message.name) };
      }
      if (type === "REMOVE_CREATOR") {
        return { ok: true, config: await store.remove(message.id) };
      }
      if (type === "GET_FOCUS_STATE") {
        return focusResponse();
      }
      if (type === "SET_FOCUS_SCHEDULE") {
        const current = await readFocusState();
        if (current.view.active) throw new Error("schedule-locked");
        const result = await focusStore.saveSchedule({
          enabled: message.enabled,
          start: message.start,
          end: message.end
        });
        return { ok: true, focus: getFocusView(result.schedule, result.pause, new Date()) };
      }
      if (type === "PAUSE_BILIBILI") {
        const result = await focusStore.pauseBilibili(new Date());
        return { ok: true, focus: getFocusView(result.schedule, result.pause, new Date()) };
      }
      if (type === "RESUME_BILIBILI") {
        const result = await focusStore.resumeBilibili(new Date());
        return { ok: true, focus: getFocusView(result.schedule, result.pause, new Date()) };
      }
    }

    // Retry if a settings change overlaps a lookup, including pause changes.
    for (let attempt = 0; attempt < 3; attempt++) {
      const generation = stateGeneration;
      const result = type === "CHECK_YOUTUBE"
        ? await YouTubePolicy.check(message.url, (await readFocusViewSafe())?.pauseUntil, await channels(), sender.frameId > 0)
        : type === "CHECK_VIDEO" ? await checkVideo(String(message.bvid || "")) : await checkPage(String(message.url || ""));
      if (generation === stateGeneration) {
        if (result.reason === "paused" && Date.now() >= result.allowUntilMs) continue;
        return result;
      }
    }
    return { allowed: false, reason: "config-changing" };
  })().then(sendResponse).catch(error => sendResponse({
    ok: false,
    allowed: false,
    ownerMid: null,
    reason: [
      "invalid-creator-id",
      "invalid-creator-name",
      "creator-exists",
      "invalid-schedule",
      "schedule-locked",
      "pause-unavailable",
      "pause-used",
      "already-paused",
      "not-paused",
      "focus-config-error"
    ].includes(error.message) ? error.message : "config-error"
  }));
  return true;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  const configChanged = Boolean(changes[CONFIG_KEY] || changes[CHANNELS]);
  const focusChanged = Boolean(changes[SCHEDULE_KEY] || changes[PAUSE_KEY]);
  if (!configChanged && !focusChanged) return;
  stateGeneration++;
  if (focusChanged) syncFocusAlarm().catch(() => {});
  broadcastRecheck();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== FOCUS_ALARM) return;
  stateGeneration++;
  broadcastRecheck();
  syncFocusAlarm().catch(() => {});
});

chrome.runtime.onStartup?.addListener(() => {
  syncFocusAlarm().catch(() => {});
});
chrome.runtime.onInstalled?.addListener(() => {
  syncFocusAlarm().catch(() => {});
});

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("home.html") });
});

chrome.webNavigation.onHistoryStateUpdated.addListener((details) => {
  if (details.frameId !== 0) {
    return;
  }

  chrome.tabs.sendMessage(details.tabId, { type: "RECHECK" }).catch(() => {});
}, {
  url: [
    { hostEquals: "bilibili.com" },
    { hostSuffix: ".bilibili.com" }
  ]
});

syncFocusAlarm().catch(() => {});
