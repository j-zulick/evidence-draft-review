import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { workflow } from "../src/agent-workflow.mjs";
import { runWorkflow } from "../src/agent-harness/run.mjs";
import { digestArtifact, recordReview } from "../tools/review-ledger.mjs";

// Values documented in docs/case-study-hold-to-ready.md. A change here must update the case study.
const OUTREACH_SHA = "d0e635615cd3846b03a768239fd7da34dd2ed574057784ecb38966de6cc65541";
const CHANNELS_R2_SHA = "8804db2fb6c9bb586a0de4b9e97b108d9b8234dedce37197ed42b102ae1a2c02";
const FIXED_CLOCK = new Date("2026-12-04T12:00:00.000Z");
const REVIEWER = "synthetic-reviewer";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const held = JSON.parse(read("fixtures/case-study/hold-r1.json"));
const ready = JSON.parse(read("fixtures/case-study/ready-r2.json"));

async function ledger(t) {
  const directory = await mkdtemp(join(tmpdir(), "case-study-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test("case study: r1 is held for evidence while the outreach sibling stays ready", async () => {
  const report = await runWorkflow(workflow, held);
  assert.equal(report.status, "partial");
  assert.deepEqual(report.result.review.channels, { status: "held", reason: "held_for_evidence" });
  assert.deepEqual(report.result.drafts.channels.missing,
    [{ heading: "Inspection", status: "insufficient_evidence", citations: [] }]);
  assert.deepEqual(report.result.review.outreach, { status: "pending_human_review", artifact_sha256: OUTREACH_SHA });
});

test("case study: r2 adds one in-scope source and becomes ready with a new digest", async () => {
  const report = await runWorkflow(workflow, ready);
  assert.equal(report.status, "ready_for_review");
  const channels = report.result.drafts.channels;
  assert.equal(channels.revision, "r2");
  assert.ok(channels.posts.every(post => post.status === "ready_for_review"
    && post.sources[0].key === "sample-manual/atlas-2025/inspection"));
  assert.deepEqual(report.result.review.channels, { status: "pending_human_review", artifact_sha256: CHANNELS_R2_SHA });
  // The unaffected sibling keeps the exact digest it had while channels were held.
  assert.deepEqual(report.result.review.outreach, { status: "pending_human_review", artifact_sha256: OUTREACH_SHA });
});

test("case study: held artifacts cannot be approved", async t => {
  const directory = await ledger(t);
  const artifact = (await runWorkflow(workflow, held)).result.drafts.channels;
  assert.equal(artifact.status, "held_for_evidence");
  await assert.rejects(recordReview({ directory, artifact, expectedDigest: digestArtifact(artifact),
    reviewer: REVIEWER, decision: "approve" }), /held/);
  assert.deepEqual(await readdir(directory), []);
});

test("case study: the synthetic approval reproduces the public example receipt and replays once", async t => {
  const directory = await ledger(t);
  const report = await runWorkflow(workflow, ready);
  const artifact = report.result.drafts.channels;
  const request = { directory, artifact, expectedDigest: CHANNELS_R2_SHA, reviewer: REVIEWER, decision: "approve", now: FIXED_CLOCK };
  const first = await recordReview(request);
  const bytes = await readFile(join(directory, CHANNELS_R2_SHA + ".json"), "utf8");
  assert.equal(bytes, read("docs/examples/local-artifact-review-1.example.json"));
  // An identical rerun, even later and from a fresh agent run, returns the original receipt.
  const rerun = (await runWorkflow(workflow, ready)).result.drafts.channels;
  assert.deepEqual(await recordReview({ ...request, artifact: rerun, now: new Date() }), first);
  assert.deepEqual(await readdir(directory), [CHANNELS_R2_SHA + ".json"]);
  assert.equal(await readFile(join(directory, CHANNELS_R2_SHA + ".json"), "utf8"), bytes);
});

test("case study: edits need a new digest; stale and conflicting approvals fail", async t => {
  const directory = await ledger(t);
  const { drafts } = (await runWorkflow(workflow, ready)).result;
  const artifact = drafts.channels;
  const approve = { directory, artifact, expectedDigest: CHANNELS_R2_SHA, reviewer: REVIEWER, decision: "approve", now: FIXED_CLOCK };
  const original = await recordReview(approve);

  const edited = structuredClone(artifact);
  edited.posts[1].draft = edited.posts[1].draft.replace("storage cover", "storage lid");
  const editedSha = digestArtifact(edited);
  assert.notEqual(editedSha, CHANNELS_R2_SHA);
  // Stale: the approved digest no longer describes the edited content.
  await assert.rejects(recordReview({ ...approve, artifact: edited }), /digest/);
  // Stale: the r1 revision label on otherwise current content also changes the digest.
  await assert.rejects(recordReview({ ...approve, artifact: { ...artifact, revision: "r1" } }), /digest/);
  // Conflicting: a different decision or reviewer for the same exact digest.
  await assert.rejects(recordReview({ ...approve, decision: "hold" }), /Conflicting/);
  await assert.rejects(recordReview({ ...approve, reviewer: "synthetic-second-reviewer" }), /Conflicting/);
  assert.deepEqual(await recordReview(approve), original);

  // The edited artifact is a new review subject with its own receipt.
  const fresh = await recordReview({ ...approve, artifact: edited, expectedDigest: editedSha, decision: "hold" });
  assert.equal(fresh.artifact_sha256, editedSha);

  // The unaffected ready sibling can still be approved independently.
  const sibling = await recordReview({ ...approve, artifact: drafts.outreach, expectedDigest: OUTREACH_SHA });
  assert.equal(sibling.artifact_sha256, OUTREACH_SHA);
  assert.deepEqual((await readdir(directory)).sort(), [CHANNELS_R2_SHA, OUTREACH_SHA, editedSha].map(sha => sha + ".json").sort());
});

test("case study: agent CLI and stdio MCP prepare_evidence_drafts agree on r2", () => {
  const options = { encoding: "utf8", timeout: 15_000, maxBuffer: 8 * 1024 * 1024 };
  const cli = JSON.parse(execFileSync(process.execPath, ["tools/agent.mjs", "fixtures/case-study/ready-r2.json"], options));
  const wire = [
    { id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } },
    { method: "notifications/initialized" },
    { id: 2, method: "tools/call", params: { name: workflow.toolName, arguments: { input: ready } } },
  ].map(message => JSON.stringify({ jsonrpc: "2.0", ...message })).join("\n") + "\n";
  const replies = execFileSync(process.execPath, ["tools/agent.mjs", "--mcp"], { ...options, input: wire })
    .trim().split("\n").map(line => JSON.parse(line));
  const call = replies.find(reply => reply.id === 2).result;
  assert.equal(call.isError, false);
  const mcp = JSON.parse(call.content[0].text);
  assert.equal(mcp.input_sha256, cli.input_sha256);
  assert.equal(mcp.result_sha256, cli.result_sha256);
  assert.equal(mcp.result.review.channels.artifact_sha256, CHANNELS_R2_SHA);
});

test("receipt example matches the published schema's fields and patterns", () => {
  const schema = JSON.parse(read("docs/schema/local-artifact-review-1.schema.json"));
  const example = JSON.parse(read("docs/examples/local-artifact-review-1.example.json"));
  assert.deepEqual(Object.keys(example).sort(), [...schema.required].sort());
  assert.equal(example.schema, schema.properties.schema.const);
  for (const key of ["artifact_sha256", "revision", "reviewer"]) {
    assert.match(example[key], new RegExp(schema.properties[key].pattern));
  }
  assert.ok(schema.properties.decision.enum.includes(example.decision));
  assert.equal(new Date(example.observed_at).toISOString(), example.observed_at);
});
