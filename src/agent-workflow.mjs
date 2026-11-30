import { readFile } from "node:fs/promises";
import { channelDrafts, outreachDraft } from "./drafts.mjs";
import { digestArtifact } from "../tools/review-ledger.mjs";

const fixture = async name => JSON.parse(await readFile(new URL("../fixtures/" + name + ".json", import.meta.url)));

export const workflow = {
  name: "evidence-draft-review",
  toolName: "prepare_evidence_drafts",
  description: "Prepare cited drafts and bind each ready artifact to an exact review digest.",
  inputDescription: "An outreach input, a channels input, or both. Omit to run both demos.",
  async demo() {
    return { outreach: await fixture("outreach"),
      channels: { brief: await fixture("brief"), channels: ["web", "newsletter", "social"] } };
  },
  prepare(input) {
    if (!input.outreach && !input.channels) throw new TypeError("Supply outreach or channels");
    return input;
  },
  allowPartial: true,
  roles: { draft_outreach: outreachDraft, draft_channels: channelDrafts },
  stages: [({ outreach, channels }) => [
    ...(outreach ? [{ id: "outreach", role: "draft_outreach", input: outreach }] : []),
    ...(channels ? [{ id: "channels", role: "draft_channels", input: channels }] : []),
  ]],
  finish(_input, outcomes) {
    const drafts = {};
    const review = {};
    for (const [id, outcome] of outcomes) {
      if (outcome.state === "completed") drafts[id] = outcome.output;
      review[id] = drafts[id]?.status === "ready_for_review"
        ? { status: "pending_human_review", artifact_sha256: digestArtifact(drafts[id]) }
        : { status: "held", reason: outcome.reason ?? drafts[id]?.status };
    }
    const ready = Object.values(review).filter(row => row.status === "pending_human_review").length;
    return { status: ready === outcomes.size ? "ready_for_review" : ready ? "partial" : "held", drafts, review };
  },
};
