"use strict";

importScripts("policy.js", "config.js");

const { creators, isAllowedCreatorId, isValidBvid, classifyBilibiliUrl } = BilibiliStudyPolicy;
const { CONFIG_KEY, createStore } = BilibiliStudyConfig;
const storageReady = chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
const store = createStore(chrome.storage.local, creators);
let configGeneration = 0;
const API_TIMEOUT_MS = 5000;

async function readConfig() {
  try {
    await storageReady;
    return await store.read();
  } catch { throw new Error("config-error"); }
}

async function checkVideo(bvid) {
  // Validate storage before using the network; never fall back to a fixed allowlist.
  await readConfig();
  if (!isValidBvid(bvid)) {
    return {
      allowed: false,
      ownerMid: null,
      reason: "invalid-video-id"
    };
  }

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
  const config = await readConfig();
  const route = classifyBilibiliUrl(url, config.creators);
  if (route.kind === "allowed-profile") return { allowed: true, reason: "allowed" };
  if (route.kind === "video") return checkVideo(route.bvid);
  return { allowed: false, reason: route.reason };
}

function isHomeSender(sender) {
  if (sender.id !== chrome.runtime.id || !sender.url) return false;
  const url = new URL(sender.url);
  const home = new URL(chrome.runtime.getURL("home.html"));
  return url.protocol === home.protocol && url.host === home.host && url.pathname === home.pathname;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = message?.type;
  if (!["CHECK_VIDEO", "CHECK_PAGE", "GET_CONFIG", "ADD_CREATOR", "REMOVE_CREATOR"].includes(type)) return false;
  (async () => {
    if (["GET_CONFIG", "ADD_CREATOR", "REMOVE_CREATOR"].includes(type)) {
      if (!isHomeSender(sender)) return { ok: false, reason: "not-authorized" };
      await storageReady;
      const config = type === "ADD_CREATOR" ? await store.add(message.input, message.name)
        : type === "REMOVE_CREATOR" ? await store.remove(message.id) : await store.read();
      return { ok: true, config };
    }
    // Retry if a settings change overlaps a lookup, including profile checks.
    for (let attempt = 0; attempt < 3; attempt++) {
      const generation = configGeneration;
      const result = type === "CHECK_VIDEO" ? await checkVideo(String(message.bvid || "")) : await checkPage(String(message.url || ""));
      if (generation === configGeneration) return result;
    }
    return { allowed: false, reason: "config-changing" };
  })().then(sendResponse).catch(error => sendResponse({
    ok: false, allowed: false, ownerMid: null,
    reason: ["invalid-creator-id", "invalid-creator-name", "creator-exists"].includes(error.message) ? error.message : "config-error"
  }));
  return true;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes[CONFIG_KEY]) return;
  configGeneration++;
  chrome.tabs.query({ url: ["*://*.bilibili.com/*", "*://bilibili.com/*", chrome.runtime.getURL("home.html") + "*"] }).then(tabs => {
    for (const tab of tabs) chrome.tabs.sendMessage(tab.id, { type: "RECHECK" }).catch(() => {});
  }).catch(() => {});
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
