# Jon2 private Safari bundle delivery (isolated preview)

This branch adds a fail-closed Cloudflare Pages Function at:

- `GET /api/private-model/manifest.json`
- `GET /api/private-model/weights.bin`

It is intentionally not enabled by configuration or production deployment in this change.

## Trust boundary

1. Cloudflare Access must protect the exact path `/api/private-model/*` and require the owner's identity.
2. The Pages Function independently verifies `Cf-Access-Jwt-Assertion`: RS256 signature against the configured Access JWKS, exact issuer, audience, expiry, not-before, and exact owner email.
3. The Function fetches only the two fixed asset names from the private Vercel Blob store. The Blob read token exists only as an encrypted Pages Function secret.
4. The Function returns no-store responses. It never returns or logs the Blob token, the Access assertion, or upstream provider errors.
5. The original checkpoint SHA-256 is pinned in source. The converted Safari weights SHA-256 and exact byte length must be set as server-side configuration after a verified export.
6. The manifest must identify the approved original checkpoint and match the separately pinned weights hash and length. The weights response is independently SHA-256 checked before it is sent.

## Required Pages Function settings (Preview only)

Encrypted secrets:
- `JON2_BLOB_READ_TOKEN`: private Vercel Blob read/write token (never put in GitHub, Pages vars, or browser code).
- `CF_ACCESS_TEAM_DOMAIN`: e.g. `https://<team-name>.cloudflareaccess.com`.
- `CF_ACCESS_AUD`: audience tag for the Access application protecting `/api/private-model/*`.
- `JON2_OWNER_EMAIL`: exact owner email allowed by the route.

Non-secret variables:
- `JON2_BLOB_STORE_ID`: private Vercel Blob store ID.
- `JON2_BLOB_PREFIX`: exact folder-like pathname prefix containing the bundle, e.g. `jon2-safari-v1`.
- `JON2_SAFARI_WEIGHTS_SHA256`: exact SHA-256 from the exported `weights.bin`.
- `JON2_SAFARI_WEIGHTS_BYTES`: exact byte length from the exported `weights.bin`.

Do not configure these values until the bundle has actually been exported and uploaded. Do not reuse a guessed pathname or hash.

## Deployment and verification sequence

1. Configure an Access self-hosted application for the exact route and allow only the owner's identity. Keep the rest of the site public.
2. Configure all variables/secrets in the Pages Preview environment only, then deploy a Preview.
3. Verify unauthenticated requests receive 403/Access login; authenticated non-owner requests receive 403; owner requests receive the exact approved manifest and weights.
4. Verify wrong audience, wrong issuer, expired JWT, missing JWT, changed manifest hash, wrong byte length, oversized files, missing Blob objects, and Blob upstream failures all fail closed.
5. Integrate automatic Safari download only after these endpoint checks pass. Verify SHA-256 again in the Safari client, store in IndexedDB, reload from IndexedDB, and run real generation on Safari.
6. The Preview page now attempts an authenticated same-origin download when IndexedDB has no saved bundle, verifies the manifest metadata and then delegates the binary SHA-256 and tensor checks to the Safari loader. It stores the bundle in IndexedDB only after the loader reports ready. Keep chat release disabled until original-model inference and independent Arabic quality review pass.

## Current limitations

- The original checkpoint is known, but the Safari `manifest.json` and `weights.bin` export hashes and actual uploaded path have not yet been verified.
- Cloudflare Access application, Pages Preview secrets/variables, and endpoint requests have not been configured or tested by this code change.
- The Preview page contains the auto-download and IndexedDB integration, but this integration has not yet been exercised against a configured Access application and real private Blob objects. A deployed route alone does not prove the download works.
- No production deployment, domain switch, merge, model replacement, or public chat release is part of this branch.
