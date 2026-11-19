const samples = [
  { bvid: "BV1th411z7sn", expectedOwner: "383400717", expectedAllowed: true },
  { bvid: "BV1BG4y137mG", expectedOwner: "14871346", expectedAllowed: true },
  { bvid: "BV1Ck4y1w7SB", expectedOwner: "700855596", expectedAllowed: true },
  { bvid: "BV14Pnp6hEZY", expectedAllowed: false }
];

const allowed = new Set(["383400717", "14871346", "700855596"]);

async function lookup(sample) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const url = new URL("https://api.bilibili.com/x/web-interface/view");
    url.searchParams.set("bvid", sample.bvid);
    const response = await fetch(url, { signal: controller.signal, headers: { "User-Agent": "Bilibili-Study-Guard-Verification/1.1" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    const owner = String(payload?.data?.owner?.mid ?? "");
    const actualAllowed = allowed.has(owner);
    if (sample.expectedOwner && owner !== sample.expectedOwner) {
      throw new Error(`${sample.bvid}: expected owner ${sample.expectedOwner}, got ${owner}`);
    }
    if (actualAllowed !== sample.expectedAllowed) {
      throw new Error(`${sample.bvid}: allowed=${actualAllowed}, expected ${sample.expectedAllowed}`);
    }
    return `${sample.bvid} -> UID ${owner} -> ${actualAllowed ? "ALLOW" : "BLOCK"}`;
  } finally {
    clearTimeout(timer);
  }
}

const results = await Promise.all(samples.map(lookup));
console.log(results.join("\n"));
