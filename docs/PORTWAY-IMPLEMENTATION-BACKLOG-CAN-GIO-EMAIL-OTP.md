PORTWAY SI implementation backlog — 2026-12-01

Decision: Cloudflare Access Email OTP is the default business login. Pi Login is optional and never required for core workflows. Initial corridor: Can Gio–Cai Mep/Thi Vai–Phu My–Vung Tau.

Next steps:
1. Owner creates Cloudflare Access application with One-time PIN and pilot allowlist.
2. Validate Access JWT or use ctx.access identity, then derive workspace membership/role from D1. Never trust client-supplied email, role or workspace ID.
3. Keep public status/Pi auth paths separate; do not accidentally break existing Pi Login or Pi-dependent memory.
4. Complete D1 with RFQ, quotes, quote cost items and audit events; test cross-tenant read/write/delete and revoked membership before applying migration 0002 in staging.
5. Implement protected workspace, Lead Finder, Partner Finder, Route Planner, RFQ Builder and CRM APIs; current B2BWorkflow is only a local draft coach.
6. Keep Can Gio port APPROVED_NOT_OPERATIONAL; VIMC -18.5m channel upgrade is PLANNED_OR_PROPOSED; HCMC waterway corridor planning does not establish a live barge service.
7. Keep all new research packets needs_review and rag_enabled=false until human review.
8. Pilot paid research and RFQ coordination with customer authorization; no guaranteed leads, savings, rates, capacity or contracts.

No production deploy, D1 migration, customer outreach or outbound RFQ was performed in this update.