# PORTWAY SI — workspace and zone isolation

## Identity and scope

- Workspace identity is derived only from the verified Cloudflare Access JWT subject and provider.
- A workspace selection is not sufficient by itself. Every protected data request also supplies a `zone_key`.
- The backend resolves the pair `workspace_id + zone_key` against an active zone membership for the verified principal. Client-supplied owner IDs, workspace IDs, or zone IDs never create authorization.
- The frontend obtains workspace memberships from `GET /api/workspaces` and permitted zones from `GET /api/workspace/zones?workspace_id=...`.
- Knowledge search, research-assist, MCP search, trade-evidence routes, and scoped preference-memory operations fail closed without a verified workspace-zone membership.

## Storage invariants

Migration `0004_workspace_zone_guardrails.sql`:
- Creates `pw_workspace_zones` and `pw_workspace_zone_members`.
- Backfills a `default` zone for existing workspaces and active members.
- Adds `zone_key` to organization, lead, partner-review, route, shipment, and trade-evidence tables.
- Adds `workspace_id` and `zone_key` to `portway_knowledge`.
- Marks legacy knowledge `legacy_unassigned/legacy`, with `rag_enabled=0`; it is not visible to any workspace RAG search.
- Adds active-zone and parent/child same-zone SQLite triggers for tenant records.
- Adds append-only `pw_knowledge_review_events`; foreign-key RESTRICT prevents deletion of reviewed knowledge while its audit events exist.

## Knowledge review and RAG

- Ingestion is restricted to `draft` or `needs_review`, sets `rag_enabled=0`, and clears current approval fields.
- Approval requires a separate reviewer token and reviewer identity, distinct from the admin identity.
- Self-approval is rejected.
- Review transitions use compare-and-set state updates and an audit insert in one D1 batch. Competing review requests cannot both succeed.
- RAG search requires all of: exact workspace, exact zone, `approval_status='approved'`, `rag_enabled=1`, HTTPS source URL, and non-empty body.
- Approving a record does not automatically activate RAG; the reviewer must explicitly set `rag_enabled=true`.

## MCP

MCP remains read-only and additionally requires Cloudflare Access identity, the read-only MCP token, and workspace/zone query parameters:
`/api/mcp?workspace_id=...&zone_key=...`.

## Legacy data

Legacy knowledge is intentionally not auto-assigned to a customer workspace or zone. The owner must re-ingest it into the correct workspace and zone and submit it for review. No automatic cross-tenant migration or inference is performed.
