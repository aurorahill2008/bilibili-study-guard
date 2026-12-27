import { readFile, access } from "node:fs/promises";
import { constants } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = async (name) => JSON.parse(await readFile(path.join(root, name), "utf8"));

const manifest = await readJson("manifest.json");
const rules = await readJson("rules.json");

if (manifest.manifest_version !== 3) throw new Error("Manifest must use version 3");
if (manifest.version !== (await readJson("package.json")).version) throw new Error("Manifest version and package version differ");
if (!manifest.permissions.includes("storage")) throw new Error("Storage permission required");
if (!manifest.permissions.includes("alarms")) throw new Error("Alarms permission required");

const scriptOrder = manifest.content_scripts?.[0]?.js ?? [];
if (scriptOrder[0] !== "policy.js" || scriptOrder[1] !== "guard.js") {
  throw new Error("policy.js must load before guard.js");
}

const ids = rules.map((rule) => rule.id);
if (new Set(ids).size !== ids.length) throw new Error("DNR rule IDs must be unique");
if (rules.some((rule) => !["main_frame", "sub_frame"].includes(rule.condition?.resourceTypes?.[0]))) {
  throw new Error("Social blocking rules must target frame navigation");
}

const referencedFiles = new Set([
  manifest.background.service_worker,
  ...manifest.content_scripts.flatMap(item => item.js),
  ...manifest.declarative_net_request.rule_resources.map((item) => item.path),
  ...manifest.web_accessible_resources.flatMap((item) => item.resources)
]);

for (const file of referencedFiles) {
  await access(path.join(root, file), constants.R_OK);
}

const JavaScriptFiles = ["policy.js", "config.js", "focus.js", "background.js", "guard.js", "home.js", "player-id.js", "youtube.js", "youtube-guard.js", "channels.js"];
for (const file of JavaScriptFiles) {
  const result = spawnSync(process.execPath, ["--check", path.join(root, file)], {
    encoding: "utf8"
  });
  if (result.status !== 0) throw new Error(`${file}: ${result.stderr}`);
}

console.log(`Validated Manifest V3, ${rules.length} navigation rules, and ${JavaScriptFiles.length} JavaScript files.`);
