"use strict";

(() => {
  const { classifyBilibiliUrl } = BilibiliStudyPolicy;
  const BLOCK_STYLE_ID = "bilibili-study-guard-pending";
  const STUDY_HOME_URL = chrome.runtime.getURL("home.html");

  let checkEpoch = 0;

  function hidePage() {
    if (document.getElementById(BLOCK_STYLE_ID)) {
      return;
    }

    const style = document.createElement("style");
    style.id = BLOCK_STYLE_ID;
    style.textContent = "html { visibility: hidden !important; }";
    (document.documentElement || document).appendChild(style);
  }

  function revealPage() {
    document.getElementById(BLOCK_STYLE_ID)?.remove();
  }

  function goToStudyHome(reason) {
    const destination = new URL(STUDY_HOME_URL);
    destination.searchParams.set("reason", reason);
    window.location.replace(destination.href);
  }

  function requestVideoCheck(bvid) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: "CHECK_VIDEO", bvid }, (response) => {
        if (chrome.runtime.lastError || !response) {
          resolve({
            allowed: false,
            ownerMid: null,
            reason: "extension-communication-error"
          });
          return;
        }

        resolve(response);
      });
    });
  }

  async function evaluateCurrentPage() {
    const epoch = ++checkEpoch;
    hidePage();

    const currentUrl = window.location.href;
    const route = classifyBilibiliUrl(currentUrl);

    if (route.kind === "allowed-profile") {
      revealPage();
      return;
    }

    if (route.kind === "video") {
      const result = await requestVideoCheck(route.bvid);

      if (epoch !== checkEpoch || window.location.href !== currentUrl) {
        return;
      }

      if (result.allowed) {
        revealPage();
        return;
      }

      goToStudyHome(result.reason || "video-not-allowed");
      return;
    }

    goToStudyHome(route.reason || "page-not-allowed");
  }

  hidePage();

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "RECHECK") {
      evaluateCurrentPage();
    }
  });

  window.addEventListener("pageshow", evaluateCurrentPage);
  window.addEventListener("popstate", evaluateCurrentPage);
  evaluateCurrentPage();
})();
