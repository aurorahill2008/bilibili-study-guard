"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const yt = require("../youtube.js");
const id = "UC" + "A".repeat(22);
const v = "abcDE1234_-";
test("verify the exact watch, live, short link and embedded video against the list", async t => {
  let current = v;
  let short = false;
  const owner = { videoOwnerRenderer: { navigationEndpoint: { browseEndpoint: { browseId: id } } } };
  t.mock.method(global, "fetch", async (url, options) => {
    assert.equal(options.credentials, "omit");
    const data = {
      metadata: { channelMetadataRenderer: { externalId: id } },
      currentVideoEndpoint: { watchEndpoint: { videoId: current } },
      contents: { twoColumnWatchNextResults: { results: { results: { contents: [{ videoSecondaryInfoRenderer: { owner } }] } } } }
    };
    return { ok: true, url: options.method === "HEAD" && !short ? "https://www.youtube.com/watch?v=" + v : url,
      text: async () => "var ytInitialData = " + JSON.stringify(data) + ";</script>" };
  });
  assert.equal((await yt.parseInput("@example")).id, id);
  for (const path of ["youtube.com/watch?v=", "youtu.be/", "youtube.com/live/", "www.youtube-nocookie.com/embed/"]) {
    const url = "https://" + path + v;
    assert.equal((await yt.check(url, null, [])).allowed, false);
    assert.equal((await yt.check(url, null, [{ id: "other" }])).allowed, false);
    assert.equal((await yt.check(url, null, [{ id }], path.includes("embed"))).allowed, true);
  }
  const watch = "https://youtube.com/watch?v=" + v;
  current = "XXXXXXXXXXX";
  assert.equal((await yt.check(watch, null, [{ id }])).allowed, false);
  current = v;
  short = true;
  assert.equal((await yt.check(watch, null, [{ id }])).allowed, false);
  assert.equal((await yt.check(watch, Date.now()+10000, [{ id }])).allowed, false);
  await assert.rejects(yt.parseInput("https://youtube.com.example.com/@example"));
});
