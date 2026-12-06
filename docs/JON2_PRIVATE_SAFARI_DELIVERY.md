# Jon2 private Safari bundle delivery (owner-session preview)

This isolated branch replaces Cloudflare Access JWT verification with a Jon2 owner sign-in session. It is not enabled on production.

## Routes

- `POST /api/private-model/login`: validates the owner password and issues a signed session cookie.
- `GET /api/private-model/session`: reports whether the owner session is valid.
- `POST /api/private-model/logout`: clears the session cookie.
- `GET /api/private-model/manifest.json` and `GET /api/private-model/weights.bin`: serve only the two pinned private assets after session validation.

## Preview-only Pages configuration

Add these as encrypted **Secrets** in the Pages project's Preview environment only:

- `JON2_OWNER_PASSWORD`: a unique, randomly generated password of at least 16 characters. Do not reuse an account password.
- `JON2_SESSION_SECRET`: a separate cryptographically random secret of at least 32 characters.
- `JON2_BLOB_READ_TOKEN`: private Vercel Blob read token.

Add these as Preview environment **Variables** only, after the actual export and upload have been independently verified:

- `JON2_BLOB_STORE_ID`
- `JON2_BLOB_PREFIX`
- `JON2_SAFARI_WEIGHTS_SHA256`
- `JON2_SAFARI_WEIGHTS_BYTES`

Never put secrets in GitHub, source files, browser storage, or chat messages. Do not send the secrets to the assistant.

## Durable login rate limit

- Preview uses the Pages D1 binding `JON2_LOGIN_LIMITS_PREVIEW`, which takes precedence when present. Production continues using the existing `JON2_LOGIN_LIMITS` binding. For this project, reuse the already-created Preview D1 database `jon2-flow-preview-db`: add `JON2_LOGIN_LIMITS_PREVIEW` as a second binding name pointing to that same existing database already used by `JON2_VIDEO_DB`. Do not create another database and do not point either Preview binding at the production API-key database. Keep this alias scoped to Preview only.
- Allows at most 5 login attempts per client IP per fixed 15-minute window; further attempts receive HTTP 429 and a `Retry-After` header.
- The IP is never stored. A keyed HMAC digest of IP + time window is the D1 key.
- The limiter fails closed with HTTP 503 if D1, the IP header, or the migration is unavailable. It does not silently fall back to unprotected login.
- Apply `cloudflare/migrations/0002_owner_login_rate_limits.sql` to the existing `jon2-flow-preview-db` database before enabling Preview login; it adds a separate rate-limit table alongside the video-project table. Keep the production API-key D1 database and its `JON2_DB` binding untouched.

## Security behavior

- Session cookie is HMAC-SHA256 signed, expires after 8 hours, and uses HttpOnly, Secure, SameSite=Strict.
- Login requires same-origin POST and JSON; passwords are compared without early-exit string comparison.
- All auth and asset responses are private/no-store. The owner session is required for each asset request.
- Only `manifest.json` and `weights.bin` are addressable. The original checkpoint SHA is pinned in source, and the Safari weights are checked against configured SHA-256 and exact byte length.
- The private Blob token is used only server-side and upstream redirects are rejected.

## Important limitations before any production use

- The actual Safari export, manifest, weights SHA-256, byte length, Blob path, and upload have not been verified in this change.
- Pages Preview secrets/variables have not been configured, and live login/session/download requests have not been tested.
- The browser-side IndexedDB restore and real Jon2 inference have not yet been exercised on Safari.
- No production deployment, merge, model replacement, or public chat release is part of this branch.
