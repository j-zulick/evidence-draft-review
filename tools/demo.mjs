import { readFileSync } from "node:fs";
import { outreachDraft, channelDrafts } from "../src/drafts.mjs";

const read = name => JSON.parse(readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url)));
const defaultInput = { outreach: read("outreach"), channels: { brief: read("brief"), channels: ["web", "newsletter", "social"] } };
const path = process.argv[2];
try {
  const input = path ? JSON.parse(readFileSync(path === "-" ? 0 : path, "utf8")) : defaultInput;
  const output = {};
  if (input.outreach) output.outreach = outreachDraft(input.outreach);
  if (input.channels) output.channels = channelDrafts(input.channels);
  if (!Object.keys(output).length) throw new TypeError("Supply an outreach or channels object");
  console.log(JSON.stringify(output, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
