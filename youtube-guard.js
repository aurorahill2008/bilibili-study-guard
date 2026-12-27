"use strict";
(() => {
  const embedded = self !== top;
  let playerId;
  let epoch = 0, timer, url, result, restart = false;
  const root = document.documentElement;
  const media = () => document.querySelectorAll("video,audio");
  const valid = () => {
    if (!result?.allowed || location.href !== url) return false;
    if (result.reason === "paused") return result.allowUntilMs > Date.now();
    if (!result.video || (playerId && playerId !== result.video)) return false;
    const current = document.querySelector("ytd-watch-flexy[video-id]")?.getAttribute("video-id");
    return !current || current === result.video;
  };
  function stop(player) {
    if (!player.paused) {
      restart = true;
      player.pause();
    }
  }
  function block() {
    result = null;
    root.style.setProperty("display", "none", "important");
    media().forEach(stop);
  }
  function deny() {
    if (embedded) location.replace("about:blank");
    else location.replace(chrome.runtime.getURL("home.html?reason=youtube-blocked"));
  }
  async function check() {
    const current = ++epoch;
    clearTimeout(timer);
    if (url !== location.href) playerId = undefined;
    url = location.href;
    block();
    const target = embedded && playerId ? "https://www.youtube.com/embed/" + playerId : url;
    let verdict;
    try {
      verdict = await chrome.runtime.sendMessage({ type: "CHECK_YOUTUBE", url: target });
    } catch { /* An unavailable worker cannot grant access. */ }
    if (current !== epoch || url !== location.href) return;
    if (!verdict?.allowed) return deny();
    if (verdict.reason === "paused") {
      const remaining = verdict.allowUntilMs - Date.now();
      if (!(remaining > 0)) return deny();
      timer = setTimeout(check, remaining);
    }
    result = verdict;
    root.style.removeProperty("display");
    if (restart && valid()) document.querySelector("video")?.play().catch(() => {});
    restart = false;
  }
  for (const event of ["play", "playing", "loadedmetadata"]) {
    document.addEventListener(event, e => {
      if (e.target instanceof HTMLMediaElement && !valid()) stop(e.target);
    }, true);
  }
  document.addEventListener("study-guard-video", event => {
    if (typeof event.detail !== "string" || !/^[\w-]{11}$/.test(event.detail)) return;
    playerId = event.detail;
    if (embedded && result?.video !== playerId) check();
    else if (!valid()) media().forEach(stop);
  });
  function navigation() {
    if (url !== location.href) check();
  }
  window.addEventListener("popstate", navigation);
  window.addEventListener("yt-navigate-finish", navigation, true);
  window.addEventListener("pageshow", e => { if (e.persisted) check(); });
  chrome.runtime.onMessage.addListener(message => { if (message.type === "RECHECK") check(); });
  setInterval(() => {
    navigation();
    if (!valid()) media().forEach(stop);
  }, 250);
  check();
})();
