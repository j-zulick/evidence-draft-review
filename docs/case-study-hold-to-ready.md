# Case study: one draft from hold to ready-to-review

This walks one channel draft from `held_for_evidence` to an approved, exact review receipt. Every input is a fictional fixture and the reviewer is a **synthetic label** (`synthetic-reviewer`). No real person made or endorsed this decision. The ledger records whatever label the caller supplies and does not authenticate anyone.

## The question

Can the "Inspection" section of the *Inspection reference refresh* brief go to web, newsletter and social review with a citation for the `atlas-2025` scope?

## What changed between the two runs

| | Revision r1 ([`hold-r1.json`](../fixtures/case-study/hold-r1.json)) | Revision r2 ([`ready-r2.json`](../fixtures/case-study/ready-r2.json)) |
| --- | --- | --- |
| Evidence for `atlas-2025` / `inspection` | None. The only inspection record is `wrong-model`, scoped to `atlas-2024` | Adds record `inspection` (`atlas-2025`, `https://docs.example/case-study/inspection`, observed 2026-11-24) |
| Channel drafts | `held_for_evidence`, section `Inspection` is `insufficient_evidence` with zero citations | `ready_for_review`, all three posts cite `sample-manual/atlas-2025/inspection` |
| Channel review state | `held` (no digest, nothing to approve) | `pending_human_review`, `artifact_sha256` `8804db2fb6c9bb586a0de4b9e97b108d9b8234dedce37197ed42b102ae1a2c02` |
| Outreach sibling | `pending_human_review`, `d0e635615cd3846b03a768239fd7da34dd2ed574057784ecb38966de6cc65541` | Unchanged, same digest |
| Run status | `partial` | `ready_for_review` |

The blocker was scope, not wording. The wrong-model passage has the same text, but the retriever filters it out because its scope is `atlas-2024`. Adding one in-scope record is the only material change; the brief title, heading, question and the other records are identical.

## Who did what

| Step | Actor |
| --- | --- |
| Author r1 and r2 inputs, including the added source record | Fixture author (fictional editorial input written for this case study) |
| Scope filtering, passage selection, drafting, length checks, hold decision | Automated (`draft_channels` and `draft_outreach` workers) |
| Canonical SHA-256 of each ready artifact, `pending_human_review` state | Automated (coordinator `finish`) |
| Decision to approve the r2 channel drafts | **Synthetic reviewer** label `synthetic-reviewer`, scripted |
| Receipt write, replay detection, refusal of held, stale or conflicting decisions | Automated (`tools/review-ledger.mjs`) |

## The receipt

[`docs/examples/local-artifact-review-1.example.json`](examples/local-artifact-review-1.example.json) is the receipt the ledger writes for this approval with the clock fixed at `2026-12-04T12:00:00.000Z`. Its file SHA-256 is `c96387a8437bb57c57d40bd866ffda0939ea624b089b2942c394fb8e586945b3`. The receipt format is described by [`docs/schema/local-artifact-review-1.schema.json`](schema/local-artifact-review-1.schema.json).

```json
{
  "schema": "local-artifact-review/1",
  "artifact_sha256": "8804db2fb6c9bb586a0de4b9e97b108d9b8234dedce37197ed42b102ae1a2c02",
  "revision": "r2",
  "decision": "approve",
  "reviewer": "synthetic-reviewer",
  "observed_at": "2026-12-04T12:00:00.000Z"
}
```

A CLI run records the current time in `observed_at`, so its file hash differs from the example; every other field is identical.

## What the ledger refuses

[`test/case-study.test.mjs`](../test/case-study.test.mjs) asserts each of these against the fixtures above:

- **Held artifacts.** Approving the r1 channel artifact fails with `Artifact is held or is outside the review contract` and writes nothing.
- **Edited content.** Changing "storage cover" to "storage lid" in one post produces a different digest. The old digest is then stale and fails with `Expected exact artifact digest`; the edited artifact needs its own review.
- **Stale revision.** Labelling current content as `r1` also changes the digest and fails.
- **Conflicting decisions.** A later `hold`, or an `approve` under a different reviewer label, for the approved digest fails with `Conflicting review receipt for exact artifact`. The original receipt stays byte-identical.
- **Identical reruns.** Re-running the agent and re-approving yields the original receipt, including its first `observed_at`, and the ledger still holds one file for that digest.
- **Ready siblings.** The outreach draft keeps its digest across r1 and r2 and can be approved on its own.

The same test also routes r2 through the stdio MCP tool `prepare_evidence_drafts` and checks it matches the agent CLI's input and result digests.

## Reproduce

Use Node.js 22 or newer from a clone of this repository.

```sh
node --test test/case-study.test.mjs

mkdir -p output
npm run agent --silent -- fixtures/case-study/hold-r1.json > output/r1.json    # status "partial", channels held
npm run agent --silent -- fixtures/case-study/ready-r2.json > output/r2.json   # status "ready_for_review"
node -e 'process.stdout.write(JSON.stringify(require("./output/r2.json").result.drafts.channels))' > output/channels-r2.json
node tools/review-ledger.mjs --digest output/channels-r2.json                  # 8804db2f...2c02
node tools/review-ledger.mjs --directory output/ledger --reviewer synthetic-reviewer --decision approve \
  --expected 8804db2fb6c9bb586a0de4b9e97b108d9b8234dedce37197ed42b102ae1a2c02 output/channels-r2.json
```

Running the last command again prints the same receipt. Re-running it with `--decision hold` exits non-zero with the conflict error. `output/` is git-ignored.

To send the same input through MCP, start `npm run mcp --silent` and call `prepare_evidence_drafts` with `{"input": <contents of ready-r2.json>}`.

## Limits

This shows the review contract on two fictional fixtures. It does not show a real editor's judgement, authenticated reviewer identity, or behavior on real sources. The reviewer label is caller-supplied text.
