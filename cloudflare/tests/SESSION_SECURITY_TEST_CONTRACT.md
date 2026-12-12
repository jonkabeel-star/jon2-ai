# Jon2 Browser Session Security Test Contract

Status: specification only. These cases are not implemented or passing yet.

## Isolation
All tests run against an in-memory D1/KV test double. They must never use the production D1 database or production KV namespace. The Preview environment uses only:
- D1: `jon2-memory-session-test`
- KV: `JON2_MEMORY_TEST`

## Proposed browser-session contract
- Exchange a valid Jon2 API key for a short-lived browser session over HTTPS.
- Set the session token only in an HttpOnly, Secure, SameSite=Strict, Path=/ cookie named `__Host-jon2_session`.
- Return a separate CSRF token to the caller; require it for every state-changing cookie-authenticated request.
- Never return the raw session token in JSON, URLs, logs, or storage keys.
- Store only a SHA-256 hash of the session token in D1.
- Session lifetime is bounded (maximum 30 days) and checked on every request.
- Memory keys are namespaced by the authenticated API-key identity, not by caller-supplied user IDs.
- Revoking an API key invalidates all sessions issued from that key.

## Required independent regression cases

1. **Session expiry**
   - A session with `expires_at` in the past is rejected.
   - A session whose expiry equals the current time is rejected.
   - An expired session cannot read or write memory.

2. **Revoked session**
   - Deleting/revoking a session makes its cookie unusable immediately.
   - Replaying the same cookie after revocation is rejected.
   - Revocation does not affect another user's session.

3. **CSRF**
   - A state-changing request without a CSRF token is rejected.
   - A mismatched token is rejected.
   - A valid token paired with the matching session is accepted.
   - Read-only requests do not mutate state.

4. **Untrusted origins**
   - Requests with an unapproved `Origin` are rejected before session or memory operations.
   - An unapproved origin never receives permissive CORS headers.
   - Missing Origin is handled according to the documented same-origin policy; it must not silently bypass CSRF checks on unsafe methods.

5. **User memory isolation**
   - User A cannot read, overwrite, or delete User B's memory by guessing keys.
   - Identical logical memory keys for two users resolve to separate storage entries.
   - Caller-supplied identity fields cannot change the authenticated namespace.

6. **API-key revocation**
   - Revoking an API key invalidates every session associated with it.
   - The revoked key cannot create a new session.
   - Sessions belonging to a different API key remain valid.

## Acceptance criteria
- Each case is an automated Node.js test using isolated in-memory fixtures.
- Tests cover success and rejection paths and assert status codes plus absence of leaked secrets.
- No test calls Production endpoints or writes to real Cloudflare resources.
- Do not connect browser sessions to the original Jon2 model until this suite passes.
