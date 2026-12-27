"use strict";

const YouTubePolicy = (() => {
  const channel = /^UC[\w-]{22}$/;
  const video = /^[\w-]{11}$/;
  const handle = /^@[\p{L}\p{N}\p{M}_.·-]{1,60}$/u;
  const hosts = ["www.youtube.com", "youtube.com", "m.youtube.com", "youtu.be",
    "www.youtube-nocookie.com", "youtube-nocookie.com"];
  function route(raw) {
    const url = new URL(raw);
    if (!hosts.includes(url.hostname) || !/^https?:$/.test(url.protocol)) return {};
    const path = decodeURIComponent(url.pathname).replace(/\/$/, "");
    if (/^\/shorts(?:\/|$)/i.test(path)) return { shorts: true };
    const parts = path.slice(1).split("/");
    const embed = parts[0] === "embed";
    if (url.hostname.endsWith("youtube-nocookie.com") && !embed) return {};
    let id;
    if (url.hostname === "youtu.be") id = parts[0];
    else if (path === "/watch" && url.searchParams.getAll("v").length === 1) id = url.searchParams.get("v");
    else if ((embed || parts[0] === "live") && parts.length === 2) id = parts[1];
    else {
      const key = parts[0] === "channel" ? parts[1] : parts[0];
      const rest = parts.slice(parts[0] === "channel" ? 2 : 1);
      if (rest[0] === "shorts") return { shorts: true };
      if (rest.length > 1 || (rest.length && !["videos", "streams", "featured", "playlists"].includes(rest[0]))) return {};
      if (channel.test(key) || handle.test(key)) return { key };
    }
    return video.test(id) ? { id, embed } : {};
  }

  async function request(path, method = "GET") {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch("https://www.youtube.com/" + path, {
        credentials: "omit", cache: "no-store", method, signal: controller.signal
      });
      if (!response.ok || new URL(response.url).origin !== "https://www.youtube.com") throw Error("unverified");
      if (method === "HEAD") return route(response.url);
      const html = await response.text();
      const raw = html.match(/var ytInitialData\s*=\s*(\{.*?\});\s*<\/script>/s)?.[1];
      return JSON.parse(raw);
    } finally {
      clearTimeout(timer);
    }
  }

  async function resolve(key) {
    if (channel.test(key)) return key;
    if (!handle.test(key)) throw Error("invalid-channel");
    const data = await request("@" + encodeURIComponent(key.slice(1)));
    const id = data.metadata?.channelMetadataRenderer?.externalId;
    if (!channel.test(id)) throw Error("invalid-channel");
    return id;
  }

  async function parseInput(input) {
    const value = input.trim();
    const key = channel.test(value) || handle.test(value) ? value :
      route(/^https?:\/\//i.test(value) ? value : "https://" + value).key;
    return { id: await resolve(key), name: key };
  }

  async function owner(id) {
    const [kind, data] = await Promise.all([request("shorts/" + id, "HEAD"), request("watch?v=" + id)]);
    if (kind.id !== id || kind.shorts || data.currentVideoEndpoint?.watchEndpoint?.videoId !== id) return null;
    const items = data.contents?.twoColumnWatchNextResults?.results?.results?.contents;
    const author = items?.find(item => item.videoSecondaryInfoRenderer)?.videoSecondaryInfoRenderer
      ?.owner?.videoOwnerRenderer?.navigationEndpoint?.browseEndpoint?.browseId;
    return channel.test(author) ? author : null;
  }

  async function check(raw, pausedUntil, list, frame) {
    const target = route(raw);
    if (target.shorts) return { allowed: false };
    if (pausedUntil > Date.now()) {
      if (target.id && (await request("shorts/" + target.id, "HEAD")).id !== target.id) return { allowed: false };
      return { allowed: true, reason: "paused", allowUntilMs: pausedUntil };
    }
    if (!list.length || (frame && !target.embed)) return { allowed: false };
    const id = target.key ? await resolve(target.key) : target.id ? await owner(target.id) : null;
    return { allowed: !!id && list.some(entry => entry.id === id), video: target.id };
  }
  return { parseInput, check, route, owner };
})();
if (typeof module !== "undefined") module.exports = YouTubePolicy;
