# 0.2.1

Adds what the 0.2.0 download was missing. The agent, the MCP tool and the review ledger work as before.

- The download now includes the MIT license.
- A JSON Schema and an example for the review ledger's `local-artifact-review/1` receipts.
- A case study that follows one draft from hold to ready-to-review, with its fixtures and tests.

# 0.2.0

Code-first agent release for Evidence Draft Review. Adds a coordinator, bounded worker roles, a replayable JSON receipt, an MCP tool and optional model ordering. The verified agent path runs without workflow orchestration setup.

- Draft outreach and web, newsletter, or social copy in independent workers. Business rules still hold unsupported evidence or over-length posts.
- Keep a ready sibling when the other workflow is held. The coordinator returns a canonical SHA-256 for each ready artifact and marks it pending human review.
- The local review ledger records an explicit approve or hold decision. Replays return the existing receipt. An edited artifact requires a new digest.
