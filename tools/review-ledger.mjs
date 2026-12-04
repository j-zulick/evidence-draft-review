import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { link, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";

function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  }
  const json = JSON.stringify(value);
  if (json === undefined) throw new TypeError("Artifact must contain JSON values");
  return json;
}

export function digestArtifact(artifact) {
  return createHash("sha256").update(canonical(artifact), "utf8").digest("hex");
}

export async function recordReview({ directory, artifact, expectedDigest, reviewer, decision, now = new Date() }) {
  if (!directory || !/^[a-f0-9]{64}$/.test(expectedDigest ?? "") || expectedDigest !== digestArtifact(artifact)) {
    throw new TypeError("Expected exact artifact digest");
  }
  if (!["editorial_brief", "outreach_draft", "channel_drafts"].includes(artifact?.artifact) || artifact.status !== "ready_for_review") {
    throw new TypeError("Artifact is held or is outside the review contract");
  }
  if (typeof reviewer !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/i.test(reviewer) || !["approve", "hold"].includes(decision)) {
    throw new TypeError("Invalid review decision or reviewer label");
  }
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const receipt = {
    schema: "local-artifact-review/1", artifact_sha256: expectedDigest, revision: artifact.revision,
    decision, reviewer, observed_at: now.toISOString(),
  };
  const path = join(directory, expectedDigest + ".json");
  const temp = join(directory, "." + randomUUID() + ".tmp");
  await writeFile(temp, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  try {
    try {
      await link(temp, path);
      return receipt;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const previous = JSON.parse(await readFile(path, "utf8"));
      if (previous.schema !== receipt.schema || previous.artifact_sha256 !== expectedDigest ||
          previous.reviewer !== reviewer || previous.decision !== decision) {
        throw new Error("Conflicting review receipt for exact artifact");
      }
      return previous;
    }
  } finally {
    await unlink(temp);
  }
}

async function scanStream(stream) {
  let size = 0;
  const chunks = [];
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > 1024 * 1024) throw new TypeError("Artifact input exceeds 1 MiB");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], "file://").href) {
  const { values, positionals } = parseArgs({
    options: { digest: { type: "boolean" }, expected: { type: "string" }, reviewer: { type: "string" },
      decision: { type: "string" }, directory: { type: "string" } }, allowPositionals: true,
  });
  if (positionals.length !== 1) throw new TypeError("Supply one reviewed artifact file");
  const artifact = await scanStream(createReadStream(positionals[0]));
  const output = values.digest ? digestArtifact(artifact) : await recordReview({
    directory: values.directory, artifact, expectedDigest: values.expected, reviewer: values.reviewer, decision: values.decision,
  });
  process.stdout.write((typeof output === "string" ? output : JSON.stringify(output, null, 2)) + "\n");
}
