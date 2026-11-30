import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const read = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const fixture = async name => JSON.parse(await read(`fixtures/${name}.json`));
const folder = new URL("../workflows/", import.meta.url);
await mkdir(folder, { recursive: true });
const flows = [
  { slug: "outreach-draft", name: "Prepare cited outreach draft", input: await fixture("outreach"), entry: "outreachDraft", modules: ["feed","retrieve","serp","search-features","structured","content-work","channels","drafts"] },
  { slug: "channel-drafts", name: "Prepare cited channel drafts", input: { brief: await fixture("brief"), channels: ["web", "newsletter", "social"] }, entry: "channelDrafts", modules: ["feed","retrieve","serp","search-features","structured","content-work","channels","drafts"] },
];
function id(seed) {
  const h = createHash("sha256").update(seed).digest("hex");
  return [h.slice(0, 8), h.slice(8, 12), "4"+h.slice(13, 16), "8"+h.slice(17, 20), h.slice(20, 32)].join("-");
}
for (const flow of flows) {
  const source = (await Promise.all(flow.modules.map(m => read(`src/${m}.mjs`))))
    .join("\n").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
  const jsCode = [
    source, "const input = $input.first().json;", "const sample = " + JSON.stringify(flow.input) + ";",
    "return [{ json: " + flow.entry + "(Object.keys(input).length ? input : sample) }];",
  ].join("\n");
  const workflow = {
    name: flow.name, active: false,
    nodes: [
      { name: "Manual Trigger", id: id(flow.slug + "-start"), position: [0, 0],
        type: "n8n-nodes-base.manualTrigger", typeVersion: 1, parameters: {} },
      { name: "Evaluate sample", id: id(flow.slug + "-eval"), position: [240, 0],
        type: "n8n-nodes-base.code", typeVersion: 2,
        parameters: { mode: "runOnceForAllItems", jsCode } },
    ],
    connections: { "Manual Trigger": { main: [[{ node: "Evaluate sample", type: "main", index: 0 }]] } },
    settings: { executionOrder: "v1" },
  };
  await writeFile(new URL(flow.slug + ".json", folder), JSON.stringify(workflow, null, 2) + "\n");
}
