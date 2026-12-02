# PORTWAY SI — Claude Skills Library

This library belongs only to PORTWAY SI. It is self-contained; never import HEALTH SI data, configuration, credentials, paths or runtime assumptions.

## Skills
- `security-and-privacy-audit`
- `d1-kv-memory-validation`
- `rag-knowledge-verification`
- `release-acceptance`
- `staging-deployment`
- `portway-evidence-verification`
- `cloudflare-worker-mcp-audit`
- `portway-evidence-verification`
- `cloudflare-worker-mcp-audit`

## PROTECTED
- Work only in this repository and authorized staging branch.
- Owner alone authorizes merges to main and production deployment.
- Never expose secrets or use real customer data in fixtures.
- No cross-product access or data sharing with HEALTH SI.
- No infrastructure, Access, CORS, D1/KV, Cron or secret changes without separate owner approval.
- Unknown/unverified behavior is PENDING; absent capability is NOT IMPLEMENTED.
- Mock/fixture success is not live staging acceptance.

## Verification
Record exact command, commit SHA, result, counts and evidence. Never claim a test ran unless it did.
