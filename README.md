# PORTWAY SI

**PORTWAY SI** is a Vietnamese-first business intelligence and workflow workspace for logistics, maritime trade and supply-chain operations. Its initial operating geography is the Gành Rái economic area: Cái Mép–Thị Vải / Cái Mép Hạ, Phú Mỹ–Long Sơn, Cần Giờ, Vũng Tàu and hinterland connections.

The product is designed to create practical business value through customer and partner discovery, route and quote research, shipment evidence, warehouse evidence, receivables readiness and structured operational intelligence. It is independent of any token or blockchain price thesis.

## Current application

The active application is the Next.js frontend in `frontend/`, packaged for Cloudflare Workers with OpenNext.

Capabilities currently present in the staging codebase:

- Vietnamese-first conversational research workspace with multilingual UI support.
- Evidence-aware answers that distinguish verified information, review-needed material, inference and rumor.
- Logistics / maritime knowledge modules for ports, shipping, industrial and energy assets, hinterland links and trade workflows.
- Business workspace onboarding protected by Cloudflare Access.
- Workspace-scoped Trade Asset Evidence cases for shipments, warehouse inventory and receivables.
- Evidence metadata, provenance notes, verification workflow labels and audit events.
- Saved-case detail view, evidence provenance display and analyst/admin/owner case-status updates.
- CSV export for trade evidence checklists.
- PQC supplier-readiness screening worksheet (local CSV export).
- USDM1 / Stellar RWA case study, including the SEC Schedule B prospectus update, as research material—not an investment recommendation or a token issuance feature.

## Evidence and safety boundaries

- A source-declared document is not independently verified merely because it is stored in PORTWAY.
- A hash is metadata in the current workflow; the application does not upload, scan or independently hash source files.
- A blockchain token, wallet balance or digital copy does not automatically create legal title, registered ownership, a perfected security interest or priority over competing creditors.
- Research packets in `knowledge/drafts/` are not approved live knowledge records unless reviewed and ingested through the approved knowledge process.
- PORTWAY SI is workflow and research software. It does not lend, underwrite securities, custody assets, broker investments, mint tokens or provide legal/financial advice.

## Staging architecture

- Frontend: Next.js / OpenNext Cloudflare Worker.
- API: Cloudflare Worker in `worker.js`.
- Business authentication: Cloudflare Access JWT, verified server-side.
- Tenant data: dedicated staging D1 database `portway-si-staging`.
- Trade Evidence schema: `migrations/0003_trade_evidence.sql`, dependent on workspace schema `migrations/0002_commercial_workspace.sql`.
- API routes and roles are documented in [Trade Evidence staging runbook](docs/PORTWAY-TRADE-EVIDENCE-API-STAGING-RUNBOOK.md).

**Important:** code merged to `staging/si-handover` does not mean it is deployed or activated. Remote D1 migrations, Cloudflare Access issuer/audience, Worker bindings and staging deployments must be verified separately. Do not run a generic `wrangler deploy` from an unreviewed working directory; target the explicitly named staging Worker only.

## Run locally

```bash
cd frontend
npm ci
npm run dev
```

Run frontend checks:

```bash
npm run build
npm run lint
```

Worker tests from the repository root:

```bash
node --test tests/*.test.mjs
```

Use the repository's GitHub Actions workflows for the full P0, security, repeat-regression, frontend and OpenNext staging-package checks.

## Key documents

- [Trade Evidence API and staging runbook](docs/PORTWAY-TRADE-EVIDENCE-API-STAGING-RUNBOOK.md)
- [USDM1 / Stellar RWA case study](docs/USDM1-STELLAR-RWA-CASE-STUDY.md)
- [PQC supply-chain readiness](docs/PQC-SUPPLY-CHAIN-READINESS.md)
- [Vietnam trade evidence workflow](docs/VIETNAM-TRADE-EVIDENCE-WORKFLOW.md)

## Release policy

1. Work on a feature branch based on `staging/si-handover`.
2. Run the full required CI checks and review the diff.
3. Merge to staging only after acceptance.
4. Apply D1 migrations and configure Access only on dedicated staging resources.
5. Test authentication, tenant isolation, role permissions, audit events and data recovery with synthetic data.
6. Keep production Workers, D1, KV, secrets and domains untouched until a separate explicit production release approval.
