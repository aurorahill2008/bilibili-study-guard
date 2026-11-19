"use strict";

importScripts("policy.js");

const { isAllowedCreatorId, isValidBvid } = BilibiliStudyPolicy;
const API_TIMEOUT_MS = 5000;

async function checkVideo(bvid) {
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

    const allowed = isAllowedCreatorId(ownerMid);
    return {
      allowed,
      ownerMid,
      reason: allowed ? "allowed" : "author-not-allowed"
    };
  } catch (error) {
    return {
      allowed: false,
      ownerMid: null,
      reason: error?.name === "AbortError" ? "api-timeout" : "api-error"
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "CHECK_VIDEO") {
    return false;
  }

  checkVideo(String(message.bvid || ""))
    .then(sendResponse)
    .catch(() => sendResponse({
      allowed: false,
      ownerMid: null,
      reason: "internal-error"
    }));

  return true;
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
