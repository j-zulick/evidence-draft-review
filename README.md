# Evidence Draft Review

Prepare evidence-cited drafts and give a human an exact version to review.

## Run the agent

Use Node.js 22 or newer. The default run uses the bundled evidence and runs locally.

```sh
npm run agent --silent
npm run agent --silent -- input.json
npm run agent --silent -- -
```

Supply `outreach`, `channels`, or both, using the included fixture shapes. Save one object from `result.drafts` and compute its key with `node tools/review-ledger.mjs --digest draft.json`. The legacy `tools/demo.mjs` still returns the draft payload directly.

## Features

- Draft outreach and web, newsletter, or social copy in independent workers. Business rules still hold unsupported evidence or over-length posts.
- Keep a ready sibling when the other workflow is held. The coordinator returns a canonical SHA-256 for each ready artifact and marks it pending human review.
- The local review ledger records an explicit approve or hold decision. Replays return the existing receipt. An edited artifact requires a new digest.

[Case study: one draft from hold to ready-to-review](docs/case-study-hold-to-ready.md) walks a held channel draft through added evidence to a synthetic-reviewer approval. Receipts follow the [`local-artifact-review/1` schema](docs/schema/local-artifact-review-1.schema.json); see the [example receipt](docs/examples/local-artifact-review-1.example.json).

## Agent runtime and MCP

A Node.js coordinator dispatches named worker roles with at most four active workers and a fixed role and time budget. Receipts include the input digest, planning order, per-worker outcome and output digest, and final result digest. Worker threads separate execution contexts for trusted built-in tools.

To run the MCP server, use `npm run mcp --silent` or configure an MCP client to launch `node /absolute/path/to/tools/agent.mjs --mcp`. The server exposes `prepare_evidence_drafts`. Pass a JSON object in the tool's `input` argument, or omit the argument for the demo. It supports modern `2026-07-28` discovery and legacy initialization.

The default coordinator uses code to determine role eligibility and execution order. To experiment with model ordering, provide `OPENAI_API_KEY` through your environment and set `--model MODEL_ID`. The Responses API receives eligible role IDs and role types. The coordinator requires the model to return the exact eligible set and uses the local workers to determine results. MCP always uses the keyless path.

## Verify

Run `npm run build`, `git diff --exit-code`, and `npm test`. The tests exercise the domain result, subprocess MCP protocol, cancellation and worker budgets, and a simulated model response. The release workflow packages the source archive, a local demo receipt, and SHA-256 checksums.

Based on the domain code from Innotui’s Evidence Workflow Suite at `8bc4bee4436d29e7599308a4e358bfb316188450`.
