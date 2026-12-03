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

## Security behavior

- Session cookie is HMAC-SHA256 signed, expires after 8 hours, and uses HttpOnly, Secure, SameSite=Strict.
- Login requires same-origin POST and JSON; passwords are compared without early-exit string comparison.
- All auth and asset responses are private/no-store. The owner session is required for each asset request.
- Only `manifest.json` and `weights.bin` are addressable. The original checkpoint SHA is pinned in source, and the Safari weights are checked against configured SHA-256 and exact byte length.
- The private Blob token is used only server-side and upstream redirects are rejected.

## Important limitations before any production use

- This initial owner-session implementation does not yet include a durable login rate limiter or account recovery flow. Keep the Preview private and do not treat it as production-ready until a persistent rate limit is added and tested.
- The actual Safari export, manifest, weights SHA-256, byte length, Blob path, and upload have not been verified in this change.
- Pages Preview secrets/variables have not been configured, and live login/session/download requests have not been tested.
- The browser-side IndexedDB restore and real Jon2 inference have not yet been exercised on Safari.
- No production deployment, merge, model replacement, or public chat release is part of this branch.
