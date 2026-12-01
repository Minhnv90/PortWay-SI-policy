# Policy pack validator and review-only D1 import

## Safety
- This pack is not approved for RAG.
- SQL forces approval_status='needs_review' on inserts and updates.
- Review and verify source full text before approving records.
- Run against staging D1 only. Do not use production credentials.
- Rollback SQL deletes the five pack IDs; inspect the IDs and database before running.

## Validate and generate SQL
```sh
node scripts/validate-policy-pack.mjs knowledge/drafts/vietnam-policy-pack-20261201.json --sql-out /tmp/portway-policy-pack-review.sql
```

## Staging execution (owner-run)
First inspect target database and records:
```sh
wrangler d1 execute portway-si-knowledge-staging --remote --command "SELECT id, approval_status FROM portway_knowledge WHERE id LIKE 'vn-%';"
```
Then, after reviewing generated SQL:
```sh
wrangler d1 execute portway-si-knowledge-staging --remote --file /tmp/portway-policy-pack-review.sql
```
Verify:
```sh
wrangler d1 execute portway-si-knowledge-staging --remote --command "SELECT id, evidence_status, approval_status, source_url FROM portway_knowledge WHERE id IN ('vn-law-23-2026-qh16','vn-decree-386-2026','vn-circular-165-2026-btc','vn-decision-1965-2026','vn-data-policy-health-scope-note') ORDER BY id;"
```
Rollback, only if required:
```sh
wrangler d1 execute portway-si-knowledge-staging --remote --file knowledge/staging/rollback-vietnam-policy-pack-20261201.sql
```
