---
name: cloudflare-worker-mcp-audit
description: Audit PORTWAY Workers, Access, D1/KV/Cron bindings, MCP permissions and read-only guarantees.
---
# Purpose
Verify service boundaries and least-privilege behavior.
# PROTECTED
Never deploy, mutate production, read secrets, alter Access policies, delete data or grant write permissions.
# Inputs
Worker source, staging/production configs and synthetic identity/MCP fixtures.
# Workflow
1. Inventory Worker routes, environments, bindings and scheduled triggers.
2. Verify Access identity server-side; do not trust client email/tenant headers.
3. Compare D1/KV names and database identifiers across configs; report discrepancies only.
4. Inspect Cron handler scope and actual read/write behavior.
5. Enumerate MCP tools; ensure read-only operations cannot reach write/delete paths.
6. Test unauthorized, missing-identity, cross-workspace and denied-operation cases.
7. Separate static evidence, local fixture results and live Cloudflare checks.
# Output
Worker/config matrix, Access flow, Cron permissions, MCP capability matrix, findings and PENDING checks.
# PASS
Access server-side, workspace isolation holds, MCP read-only in tested paths and config discrepancies resolved/accepted.
# FAIL
Unauthorized access, cross-workspace data, prohibited MCP write/delete or unsafe Cron mutation.
# Stop conditions
Unknown environment, secret exposure, production access or destructive operation.
# Approval
Owner approval for Access, CORS, bindings, Cron, D1/KV, secrets and deploy.
# Version
1.0.0
# Changelog
- 1.0.0: Initial PORTWAY Worker and MCP audit protocol.
