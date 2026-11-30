# Evidence Draft Review

Prepare source-cited outreach and web, newsletter, and social drafts. Record a human decision against the exact version they reviewed.

## Try the synthetic example

With Node.js 22+, run `npm run demo --silent`. The output includes the full drafts and their supporting passages. The social example holds copy over its length limit, and missing evidence holds the relevant draft.

To record a review, save the exact `outreach` or `channels` JSON object to `draft.json`. From the checkout, run:

~~~sh
digest=$(node tools/review-ledger.mjs --digest draft.json)
node tools/review-ledger.mjs --directory output/reviews --expected "$digest" --reviewer demo-editor --decision approve draft.json
~~~

The local ledger writes one SHA-256-bound receipt. Repeat an identical decision to replay the existing receipt. Changed bytes need a new digest and review. Conflicting or held decisions produce an error. Review status is local and the tool only prepares drafts.

Import [outreach-draft.json](workflows/outreach-draft.json) or [channel-drafts.json](workflows/channel-drafts.json) into n8n, leave the imports inactive, and run the manual trigger. Use `npm run build` and `npm test` to verify the export and the local ledger.

Source components come from Innotui’s Evidence Workflow Suite at `8bc4bee4436d29e7599308a4e358bfb316188450`.
