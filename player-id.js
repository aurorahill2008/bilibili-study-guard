"use strict";
// Player API lives in the page world. Report only the active video ID, never a grant.
(() => {
  let previous;
  function report() {
    const player = document.getElementById("movie_player");
    const id = player?.getVideoData?.()?.video_id;
    if (id && id !== previous && /^[\w-]{11}$/.test(id)) {
      previous = id;
      document.dispatchEvent(new CustomEvent("study-guard-video", { detail: id }));
    }
  }
  document.addEventListener("play", report, true);
  document.addEventListener("loadedmetadata", report, true);
  setInterval(report, 200);
})();
