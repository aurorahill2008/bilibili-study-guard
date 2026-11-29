"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const script = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const flush = () => new Promise(resolve => setImmediate(resolve));

test("creator edit completion preserves focus form lock", async () => {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      disabled: false, classList: { add() {} }, addEventListener() {}, replaceChildren() {}, reset() {}
    });
    return elements.get(id);
  };
  const state = { enabled: true, configured: true, active: true, editable: false, remainingMs: 1000 };
  const context = vm.createContext({ URLSearchParams, window: { location: { search: "" } },
    document: { getElementById: element, querySelectorAll: () => [...elements.values()] },
    setInterval() {}, chrome: { storage: { onChanged: { addListener() {} } }, runtime: {
      sendMessage: async message => message.type === "GET_FOCUS_STATE"
        ? { ok: true, focus: state } : { ok: true, config: { creators: [] } }
    } }
  });
  vm.runInContext(script("home.js"), context);
  await flush();
  await vm.runInContext('mutate({ type: "REMOVE_CREATOR", id: "123" }, "done")', context);
  for (const id of ["focus-enabled", "focus-start", "focus-end", "focus-save"]) {
    assert.equal(element(id).disabled, true, id);
  }
});

function guardHarness() {
  let now = 1000;
  let style;
  let timer;
  let recheck;
  let destination;
  const pending = [];
  const context = vm.createContext({ URL, Date: class extends Date { static now() { return now; } },
    document: {
      getElementById: () => style,
      createElement: () => ({ remove() { style = null; } }),
      documentElement: { appendChild(value) { style = value; } }
    },
    window: { location: { href: "https://www.bilibili.com/", replace(url) { destination = url; } }, addEventListener() {} },
    setTimeout: fn => { timer = fn; return 1; }, clearTimeout: () => { timer = null; },
    chrome: { runtime: { getURL: file => `chrome-extension://test/${file}`,
      sendMessage: (_, callback) => pending.push(callback),
      onMessage: { addListener(fn) { recheck = fn; } }
    } }
  });
  vm.runInContext(script("guard.js"), context);
  return { pending, setNow(value) { now = value; }, fireTimer() { timer(); },
    recheck() { recheck({ type: "RECHECK" }); }, hidden: () => Boolean(style), destination: () => destination };
}

test("expired pause response cannot reveal the page", async () => {
  const h = guardHarness();
  h.setNow(3000);
  h.pending.shift()({ allowed: true, reason: "paused", allowUntilMs: 2000 });
  await flush();
  assert.equal(h.hidden(), true);
  assert.match(h.destination(), /pause-expired/);
});

test("pause expiry hides page and ignores an older in-flight allow response", async () => {
  const h = guardHarness();
  h.pending.shift()({ allowed: true, reason: "paused", allowUntilMs: 2000 });
  await flush();
  assert.equal(h.hidden(), false);
  h.setNow(2000);
  h.fireTimer();
  assert.equal(h.hidden(), true);
  const old = h.pending.shift();
  h.recheck();
  old({ allowed: true, reason: "paused", allowUntilMs: 5000 });
  await flush();
  assert.equal(h.hidden(), true);
  h.pending.shift()({ allowed: false, reason: "page-not-allowed" });
  await flush();
  assert.match(h.destination(), /page-not-allowed/);
});
