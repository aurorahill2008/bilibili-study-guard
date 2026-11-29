"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const policy = require("../policy.js");

test("ships with no preset creators", () => {
  assert.deepEqual(policy.creators, []);
});

test("validates BVIDs strictly", () => {
  assert.equal(policy.isValidBvid("BV1th411z7sn"), true);
  assert.equal(policy.isValidBvid("av123"), false);
  assert.equal(policy.isValidBvid("BV1short"), false);
});

test("allows approved profiles and rejects other profiles", () => {
  assert.deepEqual(
    policy.classifyBilibiliUrl("https://space.bilibili.com/383400717/upload/video", [{ id: "383400717", name: "Test creator" }]),
    { kind: "allowed-profile", creatorId: "383400717" }
  );
  assert.deepEqual(
    policy.classifyBilibiliUrl("https://space.bilibili.com/123456"),
    { kind: "blocked", reason: "profile-not-allowed", creatorId: "123456" }
  );
});

test("recognizes video pages and blocks ordinary Bilibili entry points", () => {
  assert.deepEqual(
    policy.classifyBilibiliUrl("https://www.bilibili.com/video/BV1th411z7sn?p=2"),
    { kind: "video", bvid: "BV1th411z7sn" }
  );
  assert.deepEqual(
    policy.classifyBilibiliUrl("https://www.bilibili.com/v/popular/all"),
    { kind: "blocked", reason: "page-not-allowed" }
  );
});

test("fails closed for malformed URLs", () => {
  assert.deepEqual(
    policy.classifyBilibiliUrl("not a url"),
    { kind: "blocked", reason: "invalid-url" }
  );
});

test("recognizes only Bilibili domains for pause bypass", () => {
  assert.equal(policy.isBilibiliUrl("https://www.bilibili.com/video/BV1th411z7sn"), true);
  assert.equal(policy.isBilibiliUrl("https://space.bilibili.com/123"), true);
  assert.equal(policy.isBilibiliUrl("https://bilibili.com.evil.test/"), false);
  assert.equal(policy.isBilibiliUrl("https://douyin.com/"), false);
  assert.equal(policy.isBilibiliUrl("not a url"), false);
});
