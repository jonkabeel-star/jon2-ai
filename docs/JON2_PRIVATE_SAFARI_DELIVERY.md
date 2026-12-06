# Jon2 private Safari bundle delivery (owner-session, existing KV)

This isolated alternative branch keeps the owner-only signed session and private model delivery, but removes the mandatory D1 rate-limit binding and migration. It is not enabled on production.

## Routes

- `POST /api/private-model/login`: validates the owner password and issues a signed session cookie.
- `GET /api/private-model/session`: reports whether the owner session is valid.
- `POST /api/private-model/logout`: clears the session cookie.
- `GET /api/private-model/manifest.json` and `GET /api/private-model/weights.bin`: serve only the two pinned private assets after session validation.

## Preview-only Pages configuration

Required encrypted Preview secrets:
- `JON2_OWNER_PASSWORD`: unique random password of at least 16 characters.
- `JON2_SESSION_SECRET`: separate cryptographically random secret of at least 32 characters.
- `JON2_BLOB_READ_TOKEN`: private Blob read token.

Required Preview variables (only after the exported bundle is verified):
- `JON2_BLOB_STORE_ID`
- `JON2_SAFARI_WEIGHTS_SHA256`
- `JON2_SAFARI_WEIGHTS_BYTES`
- `JON2_BLOB_PREFIX` only if the assets are stored under a prefix.

The Pages Preview project must already have the existing KV namespace bound as `JON2_MEMORY`. This branch does not create a database, add a D1 binding, or require a D1 migration. Do not point it at a production-only namespace. Never put secrets in GitHub, source files, browser storage, or chat messages.

## Login throttling trade-off

- Login attempts use the existing `JON2_MEMORY` KV namespace, with a 15-minute bucket and a limit of 5 attempts per IP bucket.
- Raw IP addresses are not stored; the bucket key is an HMAC digest using the session secret.
- KV read/modify/write is not atomic and KV is eventually consistent. This is best-effort throttling, not a strict distributed rate limiter. Concurrent requests may exceed the nominal limit.
- The route fails closed with HTTP 503 if the KV binding or client IP header is unavailable. It does not silently allow unprotected login.
- For stronger protection later, add Cloudflare Turnstile or a genuinely atomic rate limiter. No new paid service is required for Turnstile, but it requires site/secret keys.

## Security behavior

- Session cookie is HMAC-SHA256 signed, expires after 8 hours, and uses HttpOnly, Secure, SameSite=Strict.
- Login requires same-origin POST and JSON; password comparison avoids early-exit string comparison.
- All auth and asset responses are private/no-store. The owner session is required for each private asset request.
- Only `manifest.json` and `weights.bin` are addressable. The original checkpoint SHA is pinned, and Safari weights are checked against configured SHA-256 and exact byte length.
- The private Blob token is used only server-side and upstream redirects are rejected.

## Not yet verified

- The Pages Preview `JON2_MEMORY` binding is not visible through the GitHub repository and must be confirmed in Cloudflare.
- Preview secrets/variables, live owner login, session cookie, private asset download, Safari IndexedDB restore, and real inference have not been tested by this branch.
- No production deployment, merge, model replacement, or public chat release is part of this change.
