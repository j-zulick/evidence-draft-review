import assert from "node:assert/strict";
import test from "node:test";
import { workflow } from "../src/agent-workflow.mjs";
import { runWorkflow } from "../src/agent-harness/run.mjs";

import { digestArtifact } from "../tools/review-ledger.mjs";
import { outreachDraft } from "../src/drafts.mjs";

test("draft workers bind exact artifacts and retain each valid sibling result", async () => {
  const demo = await workflow.demo();
  const report = await runWorkflow(workflow, demo);
  assert.deepEqual(report.result.drafts.outreach, outreachDraft(demo.outreach));
  assert.equal(report.result.review.outreach.artifact_sha256, digestArtifact(report.result.drafts.outreach));
  assert.equal(report.result.review.channels.status, "pending_human_review");
  const partial = await runWorkflow(workflow, { ...demo, channels: { channels: ["invalid"] } });
  assert.equal(partial.status, "partial");
  assert.equal(partial.result.review.channels.status, "held");
  assert.equal(partial.result.review.outreach.status, "pending_human_review");
});
