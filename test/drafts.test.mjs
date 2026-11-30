import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { channelDrafts, outreachDraft } from "../src/drafts.mjs";
import { digestArtifact, recordReview } from "../tools/review-ledger.mjs";

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const outreach = read("fixtures/outreach.json");
const channels = { brief: read("fixtures/brief.json"), channels: ["web", "newsletter", "social"] };

test("drafts carry citations across outreach and all three channels", () => {
  const email = outreachDraft(outreach);
  assert.equal(email.status, "ready_for_review");
  assert.ok(email.body.includes(email.citations[0].url));
  const bundle = channelDrafts(channels);
  assert.equal(bundle.artifact, "channel_drafts");
  assert.equal(bundle.status, "ready_for_review");
  assert.deepEqual(bundle.posts.map(post => post.channel), channels.channels);
  assert.ok(bundle.posts.every(post => post.sources.length && post.draft.includes(post.sources[0].url)));
});

test("missing evidence and overlong social copy are held", () => {
  const uncertain = structuredClone(channels);
  uncertain.brief.sections[0].request.feeds = [];
  assert.equal(channelDrafts(uncertain).status, "held_for_evidence");
  const long = structuredClone(channels);
  const row = long.brief.sections[0].request.feeds[0].records[0];
  row.text = row.text.split("\n")[0] + " Inspect and document.".repeat(30);
  const report = channelDrafts(long);
  assert.equal(report.posts.find(post => post.channel === "social").status, "held_for_length");
});

test("exact review receipts are replay-safe and reject edits, conflicts, or held drafts", async t => {
  const directory = await mkdtemp(join(tmpdir(), "draft-review-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const artifact of [outreachDraft(outreach), channelDrafts(channels)]) {
    const request = { directory, artifact, expectedDigest: digestArtifact(artifact), reviewer: "editor", decision: "approve" };
    const first = await recordReview(request);
    assert.deepEqual(await recordReview(request), first);
    await assert.rejects(recordReview({ ...request, artifact: { ...artifact, revision: "v2-edited" } }), /digest/);
    await assert.rejects(recordReview({ ...request, decision: "hold" }), /Conflicting/);
    const held = { ...artifact, status: "held_for_evidence" };
    await assert.rejects(recordReview({ ...request, artifact: held, expectedDigest: digestArtifact(held) }), /held/);
  }
  assert.equal((await readdir(directory)).length, 2);
});

test("both inactive workflows match the library with synthetic inputs", () => {
  for (const [slug, expected] of [["outreach-draft", outreachDraft(outreach)], ["channel-drafts", channelDrafts(channels)]]) {
    const workflow = read(`workflows/${slug}.json`);
    assert.equal(workflow.active, false);
    const actual = runInNewContext("(function () {" + workflow.nodes[1].parameters.jsCode + "\n})()", {
      $input: { first: () => ({ json: {} }) },
    });
    assert.deepEqual(JSON.parse(JSON.stringify(actual[0].json)), expected);
  }
});
