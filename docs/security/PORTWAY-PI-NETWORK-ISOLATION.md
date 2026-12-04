# PORTWAY SI — Pi Testnet/Mainnet isolation

## Non-negotiable deployment model

Pi Developer Portal fixes an app to one network at registration. A Pi app cannot switch networks at runtime. Register two distinct Pi apps:

- **PORTWAY SI Testnet**: a separate Developer Portal app, separate URL, Testnet network, sandbox enabled.
- **PORTWAY SI Mainnet**: a separate Developer Portal app, separate URL, Mainnet network, sandbox disabled.

Official references:
- Register App: https://developers.minepi.com/docs/build-first-app/RegisterApp
- Pi SDK reference (sandbox): https://developers.minepi.com/docs/api-reference/SdkReference
- Platform API (/me): https://developers.minepi.com/docs/api-reference/Platform

Use the owner-editable example at `wrangler.portway.example.toml` as a template only; it contains placeholders and is not deployable until owner-provisioned IDs and origins are filled.\n\n## Required isolated Worker configuration

Each app must use its own Worker service/environment and its own origin. Do not route both Pi apps through a single shared mutable network setting.

| Variable | Testnet Worker | Mainnet Worker |
|---|---|---|
| `PI_APP_NETWORK` | `testnet` | `mainnet` |
| `PI_APP_ID` | Testnet Developer Portal app ID | Mainnet Developer Portal app ID |
| `PI_APP_ORIGIN` | Exact Testnet app origin | Exact Mainnet app origin |
| `ALLOWED_ORIGINS` | Testnet origin only | Mainnet origin only |
| `PI_SERVER_API_KEY` | Testnet key, if a server-key API is later used | Mainnet key, if a server-key API is later used |

Never store real keys in source control. Do not reuse API keys, app wallets, D1 databases, KV namespaces, or secrets across the two environments.

## Runtime enforcement

- `GET /api/pi/config` returns the server-selected `network` and `sandbox` only when the request Origin exactly matches `PI_APP_ORIGIN`.
- The frontend API base is selected by `window.PORTWAY_API_BASE` or the `portway-api-base` meta tag. The Testnet build points only to the Testnet Worker; the Mainnet build must point only to the Mainnet Worker.\n- The frontend calls `Pi.init({ version: "2.0", sandbox })` using the server response. A query-string flag cannot select or override the network.
- `POST /api/pi/verify` checks the same exact origin/network configuration before verifying the bearer token with the official Platform API `GET https://api.minepi.com/v2/me`.
- The Platform API's `/me` URL is common to the documented Platform API; do not invent a separate Testnet identity endpoint. The network boundary comes from the immutable Developer Portal app registration plus separate app IDs, origins, Worker deployments, and secrets.
- Memory endpoints are also gated by the configured app network and exact origin.
- A missing network, app ID, origin, or mismatched origin fails closed. No caller-supplied `network` parameter is trusted.

## Release gate

This code only prepares the isolation controls. It does not create/register Pi apps, provision Cloudflare resources, set secrets, deploy either Worker, or authorize Mainnet. The project owner must review the evidence bundle and explicitly approve each environment before any staging or deployment action.
