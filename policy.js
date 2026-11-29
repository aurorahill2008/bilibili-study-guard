"use strict";

(function exposePolicy(root, factory) {
  const policy = factory();
  root.BilibiliStudyPolicy = policy;

  if (typeof module === "object" && module.exports) {
    module.exports = policy;
  }
})(globalThis, () => {
  // New installations start empty. Existing browser storage is never replaced.
  const creators = Object.freeze([]);

  const bvidPattern = /^BV[0-9A-Za-z]{10}$/;
  const videoPathPattern = /^\/video\/(BV[0-9A-Za-z]{10})(?:[/?]|$)/i;
  const videoHosts = new Set(["bilibili.com", "www.bilibili.com", "m.bilibili.com"]);
  const bilibiliDomainPattern = /(^|\.)bilibili\.com$/i;

  function isBilibiliUrl(rawUrl) {
    try {
      return bilibiliDomainPattern.test(new URL(rawUrl).hostname);
    } catch {
      return false;
    }
  }

  function isAllowedCreatorId(value, list = creators) {
    return list.some((creator) => creator.id === String(value ?? ""));
  }

  function isValidBvid(value) {
    return bvidPattern.test(String(value ?? ""));
  }

  function classifyBilibiliUrl(rawUrl, list = creators) {
    let url;
    try {
      url = new URL(rawUrl);
    } catch {
      return { kind: "blocked", reason: "invalid-url" };
    }

    const hostname = url.hostname.toLowerCase();

    if (hostname === "space.bilibili.com") {
      const match = url.pathname.match(/^\/(\d+)(?:\/|$)/);
      const creatorId = match?.[1] ?? null;
      return creatorId && isAllowedCreatorId(creatorId, list)
        ? { kind: "allowed-profile", creatorId }
        : { kind: "blocked", reason: "profile-not-allowed", creatorId };
    }

    if (videoHosts.has(hostname)) {
      const match = url.pathname.match(videoPathPattern);
      if (match) {
        return { kind: "video", bvid: match[1] };
      }
    }

    return { kind: "blocked", reason: "page-not-allowed" };
  }

  return Object.freeze({
    creators,
    isAllowedCreatorId,
    isValidBvid,
    isBilibiliUrl,
    classifyBilibiliUrl
  });
});
