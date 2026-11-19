"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

function harness() {
  const data = {};
  const listeners = {};
  const notifications = [];
  const home = "chrome-extension://test-id/home.html";
  const event = name => ({ addListener: fn => { listeners[name] = fn; } });
  const context = vm.createContext({ URL, AbortController, setTimeout, clearTimeout, console,
    fetch: async () => ({ ok: true, json: async () => ({ code: 0, data: { owner: { mid: 383400717 } } }) }),
    chrome: {
      storage: { local: {
        setAccessLevel: async () => {},
        get: async key => Object.hasOwn(data, key) ? { [key]: structuredClone(data[key]) } : {},
        set: async values => { for (const [key, value] of Object.entries(values)) { const oldValue = data[key]; data[key] = structuredClone(value); listeners.storage?.({ [key]: { oldValue, newValue: value } }, "local"); } }
      }, onChanged: event("storage") },
      runtime: { id: "test-id", getURL: file => home.replace("home.html", file), onMessage: event("message") },
      tabs: { query: async () => [{ id: 1 }], sendMessage: async (id, message) => notifications.push({ id, message }), create: async () => {} },
      action: { onClicked: event("action") },
      webNavigation: { onHistoryStateUpdated: event("navigation") }
    }
  });
  context.importScripts = (...files) => files.forEach(file => vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context));
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../background.js"), "utf8"), context);
  const send = (message, url = home) => new Promise(resolve => listeners.message(message, { id: "test-id", url }, resolve));
  return { send, context, data, notifications };
}

test("internal management only; added profile allowed and removed profile blocked", async () => {
  const h = harness();
  assert.equal((await h.send({ type: "ADD_CREATOR", input: "123", name: "A" }, "https://www.bilibili.com/home.html")).reason, "not-authorized");
  assert.equal((await h.send({ type: "ADD_CREATOR", input: "123", name: "A" })).ok, true);
  assert.equal((await h.send({ type: "CHECK_PAGE", url: "https://space.bilibili.com/123" })).allowed, true);
  await h.send({ type: "REMOVE_CREATOR", id: "123" });
  assert.equal((await h.send({ type: "CHECK_PAGE", url: "https://space.bilibili.com/123" })).allowed, false);
  assert.ok(h.notifications.some(n => n.message.type === "RECHECK"));
});

test("removal during an in-flight video query cannot reuse old allowlist", async () => {
  const h = harness();
  await h.send({ type: "ADD_CREATOR", input: "383400717", name: "Test creator" });
  let release;
  const started = new Promise(resolve => {
    h.context.fetch = async () => { resolve(); await new Promise(r => { release = r; }); return { ok: true, json: async () => ({ code: 0, data: { owner: { mid: 383400717 } } }) }; };
  });
  const pending = h.send({ type: "CHECK_VIDEO", bvid: "BV1th411z7sn" });
  await started;
  await h.send({ type: "REMOVE_CREATOR", id: "383400717" });
  h.context.fetch = async () => ({ ok: true, json: async () => ({ code: 0, data: { owner: { mid: 383400717 } } }) });
  release();
  assert.equal((await pending).allowed, false);
});

test("new users have an empty list and no implicit profile or video allowances", async () => {
  const h = harness();
  assert.equal((await h.send({ type: "GET_CONFIG" })).config.creators.length, 0);
  assert.equal((await h.send({ type: "CHECK_PAGE", url: "https://space.bilibili.com/383400717" })).allowed, false);
  assert.equal((await h.send({ type: "CHECK_VIDEO", bvid: "BV1th411z7sn" })).allowed, false);
  await h.send({ type: "ADD_CREATOR", input: "383400717", name: "Test creator" });
  assert.equal((await h.send({ type: "CHECK_VIDEO", bvid: "BV1th411z7sn" })).allowed, true);
});

test("invalid config and network failures never allow a page", async () => {
  const h = harness();
  await h.send({ type: "GET_CONFIG" });
  h.context.fetch = async () => { throw Error("offline"); };
  assert.equal((await h.send({ type: "CHECK_VIDEO", bvid: "BV1th411z7sn" })).allowed, false);
  h.data.creatorConfig = { version: 2, creators: [] };
  assert.equal((await h.send({ type: "CHECK_PAGE", url: "https://space.bilibili.com/383400717" })).reason, "config-error");
});
