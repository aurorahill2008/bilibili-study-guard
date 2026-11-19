"use strict";

(function exposePolicy(root, factory) {
  const policy = factory();
  root.BilibiliStudyPolicy = policy;

  if (typeof module === "object" && module.exports) {
    module.exports = policy;
  }
})(globalThis, () => {
  const creators = Object.freeze([
    Object.freeze({ id: "383400717", name: "江协科技", topic: "单片机、嵌入式与电子技术" }),
    Object.freeze({ id: "14871346", name: "硬件茶谈", topic: "电脑硬件原理与装机知识" }),
    Object.freeze({ id: "700855596", name: "穗穗西语", topic: "西班牙语课程与日常表达" })
  ]);

  const allowedCreatorIds = new Set(creators.map((creator) => creator.id));
  const bvidPattern = /^BV[0-9A-Za-z]{10}$/;
  const videoPathPattern = /^\/video\/(BV[0-9A-Za-z]{10})(?:[/?]|$)/i;
  const videoHosts = new Set(["bilibili.com", "www.bilibili.com", "m.bilibili.com"]);

  function isAllowedCreatorId(value) {
    return allowedCreatorIds.has(String(value ?? ""));
  }

  function isValidBvid(value) {
    return bvidPattern.test(String(value ?? ""));
  }

  function classifyBilibiliUrl(rawUrl) {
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
      return creatorId && isAllowedCreatorId(creatorId)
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
    classifyBilibiliUrl
  });
});
