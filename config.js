"use strict";

(function (root) {
  const CONFIG_KEY = "creatorConfig";
  function parseCreatorId(input) {
    const raw = String(input ?? "").trim();
    if (/^[1-9]\d{0,19}$/.test(raw)) return raw;
    try {
      const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
      if (!["https:", "http:"].includes(url.protocol) || url.hostname !== "space.bilibili.com" || url.port || url.username || url.password) return null;
      return url.pathname.match(/^\/([1-9]\d{0,19})(?:\/|$)/)?.[1] ?? null;
    } catch { return null; }
  }

  function validateConfig(config) {
    if (!config || config.version !== 1 || !Array.isArray(config.creators)) throw new Error("config-error");
    const ids = new Set();
    for (const item of config.creators) {
      if (!item || !/^[1-9]\d{0,19}$/.test(item.id) || typeof item.id !== "string" || typeof item.name !== "string" || !item.name.trim() || item.name.length > 80 || ids.has(item.id)) throw new Error("config-error");
      ids.add(item.id);
    }
    return { version: 1, creators: config.creators.map(({ id, name }) => ({ id, name })) };
  }

  // Serialize initialization and edits so multiple open home pages cannot lose updates.
  function createStore(storage, defaults) {
    let queue = Promise.resolve();
    function serial(work) {
      const task = queue.then(work);
      queue = task.catch(() => {});
      return task;
    }
    async function read() {
      const data = await storage.get(CONFIG_KEY);
      if (!Object.prototype.hasOwnProperty.call(data, CONFIG_KEY)) {
        const initial = validateConfig({ version: 1, creators: defaults });
        await storage.set({ [CONFIG_KEY]: initial });
        return initial;
      }
      return validateConfig(data[CONFIG_KEY]);
    }
    return {
      read: () => serial(read),
      add: (input, displayName) => serial(async () => {
        const id = parseCreatorId(input);
        const name = typeof displayName === "string" ? displayName.trim() : "";
        if (!id) throw new Error("invalid-creator-id");
        if (!name || name.length > 80) throw new Error("invalid-creator-name");
        const config = await read();
        if (config.creators.some(item => item.id === id)) throw new Error("creator-exists");
        config.creators.push({ id, name });
        await storage.set({ [CONFIG_KEY]: config });
        return config;
      }),
      remove: (id) => serial(async () => {
        const config = await read();
        config.creators = config.creators.filter(item => item.id !== id);
        await storage.set({ [CONFIG_KEY]: config });
        return config;
      })
    };
  }
  root.BilibiliStudyConfig = { CONFIG_KEY, parseCreatorId, validateConfig, createStore };
  if (typeof module === "object" && module.exports) module.exports = root.BilibiliStudyConfig;
})(globalThis);
