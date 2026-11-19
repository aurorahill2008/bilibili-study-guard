"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseCreatorId, createStore, validateConfig } = require("../config.js");
const { creators, classifyBilibiliUrl, isAllowedCreatorId } = require("../policy.js");

function memory(initial = {}) {
  const data = structuredClone(initial);
  return {
    get: async key => structuredClone(Object.hasOwn(data, key) ? { [key]: data[key] } : {}),
    set: async values => Object.assign(data, structuredClone(values))
  };
}

test("UID and exact personal space links only", () => {
  for (const value of ["123", " https://space.bilibili.com/123/upload/video?x=1 ", "space.bilibili.com/123"]) assert.equal(parseCreatorId(value), "123");
  for (const value of ["0", "-1", "1e3", "00123", "", "https://space.bilibili.com.evil.com/123", "https://evil.com/123", "javascript:123", "https://u@space.bilibili.com/123", "https://space.bilibili.com/123abc"]) assert.equal(parseCreatorId(value), null);
});

test("fresh install starts empty, reload keeps edits and intentional empty list", async () => {
  const storage = memory();
  const store = createStore(storage, creators);
  assert.equal((await store.read()).creators.length, 0);
  await store.add("456", "Test creator");
  await store.remove("456");
  assert.deepEqual((await createStore(storage, creators).read()).creators, []);
  await store.add("https://space.bilibili.com/123", '<script>alert("x")</script> & 名称');
  assert.equal((await createStore(storage, creators).read()).creators[0].name, '<script>alert("x")</script> & 名称');
});

test("upgrading preserves an existing personal list despite empty shipped defaults", async () => {
  const saved = { version: 1, creators: [
    { id: "383400717", name: "江协科技" },
    { id: "14871346", name: "硬件茶谈" },
    { id: "700855596", name: "穗穗西语" }
  ] };
  const storage = memory({ creatorConfig: saved });
  const store = createStore(storage, creators);
  assert.deepEqual(await store.read(), saved);
  assert.deepEqual(await createStore(storage, creators).read(), saved);
});

test("concurrent changes serialize, duplicate and invalid changes reject", async () => {
  const store = createStore(memory(), []);
  await Promise.all([store.add("123", "A"), store.add("456", "B")]);
  assert.equal((await store.read()).creators.length, 2);
  await assert.rejects(store.add("123", "duplicate"), /creator-exists/);
  await assert.rejects(store.add("abc", "A"), /invalid-creator-id/);
  await assert.rejects(store.add("789", "  "), /invalid-creator-name/);
  await assert.rejects(store.add("789", "a".repeat(81)), /invalid-creator-name/);
  assert.equal((await store.read()).creators.length, 2);
});

test("storage failure and corrupt config fail closed without resetting defaults", async () => {
  const store = createStore(memory({ creatorConfig: { version: 99, creators: [] } }), creators);
  await assert.rejects(store.read(), /config-error/);
  await assert.rejects(store.add("123", "A"), /config-error/);
  assert.throws(() => validateConfig({ version: 1, creators: [{ id: "123", name: "A" }, { id: "123", name: "B" }] }), /config-error/);
  const broken = createStore({ get: async () => { throw Error("disk"); } }, creators);
  await assert.rejects(broken.read(), /disk/);
  const unwritable = createStore({ get: async () => ({ creatorConfig: { version: 1, creators: [] } }), set: async () => { throw Error("disk"); } }, creators);
  await assert.rejects(unwritable.add("123", "A"), /disk/);
});

test("all author checks accept the current list including empty lists", () => {
  const list = [{ id: "123", name: "A" }];
  assert.equal(isAllowedCreatorId("123", list), true);
  assert.equal(isAllowedCreatorId("383400717", list), false);
  assert.equal(classifyBilibiliUrl("https://space.bilibili.com/123", list).kind, "allowed-profile");
  assert.equal(classifyBilibiliUrl("https://space.bilibili.com/383400717", []).kind, "blocked");
});
