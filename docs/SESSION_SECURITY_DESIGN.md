# Jon2 Browser Session Security Design

Status: design decision only; implementation and deployment are not approved by this document.

## Current verified architecture

- The browser frontend has used GitHub Pages at `https://jonkabeel-star.github.io`.
- The Worker API is hosted on a separate `workers.dev` origin.
- The Worker currently accepts requests without an Origin header and allows a small CORS origin list.
- D1 contains `jon2_api_keys` and `jon2_sessions` in the isolated test database.
- The Worker does not currently implement browser sessions, one-time link grants, CSRF validation, or session revocation.
- The original Jon2 chat runtime remains disconnected; this work must not imply otherwise.

## Security decision

Do not implement an HttpOnly browser-session cookie directly between the GitHub Pages origin and the `workers.dev` origin.

Those are cross-site origins. Browser third-party-cookie restrictions, including Safari privacy protections, can prevent the cookie from being stored or sent. CORS configuration does not solve cookie partitioning or third-party-cookie blocking.

Do not work around this by putting a long-lived API key or session bearer token in localStorage, sessionStorage, page JavaScript, query strings, or URLs.

## Required browser/API topology

Before implementing browser sessions, provide a same-origin API path for the browser:

1. Browser loads the Jon2 application from a single first-party origin.
2. Browser calls `/api/*` on that same origin.
3. A server-side Cloudflare Pages Function (or equivalent same-origin server-side proxy) forwards the request to the isolated Worker.
4. The browser receives a host-only, Secure, HttpOnly session cookie from the same origin.
5. The server-side proxy forwards only the required request data and does not expose the Worker admin secret or permanent API key to browser code.

The current GitHub Pages site cannot itself run Pages Functions. A Pages-hosted frontend/API gateway would need to become the actual browser origin, or a verified same-site custom-domain arrangement must be established first. Do not silently switch the user's official live site.

## Session policy after same-origin routing exists

- One-time link grant: cryptographically random, single-use, maximum 5-minute lifetime; store only a SHA-256 digest; consume atomically.
- Browser session: 30-day absolute lifetime, with a separately specified idle timeout and rotation policy before implementation.
- Cookie: host-only, `Secure`, `HttpOnly`, and an appropriate `SameSite` setting; never set a broad Domain attribute.
- CSRF: synchronizer token bound to the session; require it for state-changing requests; validate Origin against an exact allowlist.
- Revocation: every authenticated request must verify that the session is active, unexpired, and attached to an active, unexpired API key. Revoking a key invalidates its sessions.
- Identity: derive the key/user identity exclusively from the validated server-side session; never trust a browser-supplied user or key ID.
- Responses: `Cache-Control: no-store`; do not log raw link grants, cookies, session tokens, CSRF tokens, or API keys.

## Required tests before any deployment

1. Link grant expires after 5 minutes.
2. Link grant can be consumed only once, including concurrent redemption attempts.
3. Session cookie is HttpOnly, Secure, host-only, and has the intended SameSite policy.
4. Session expires at the absolute deadline.
5. Session rotation invalidates the previous token.
6. Logout revokes the current session.
7. API-key revocation invalidates all sessions attached to that key.
8. Missing, invalid, or cross-origin Origin is rejected for browser-authenticated operations.
9. Missing or incorrect CSRF token is rejected for state-changing operations.
10. Two different keys cannot read, overwrite, or delete each other's memory.
11. Safari on a real iPhone accepts, stores, sends, and clears the cookie through the actual frontend origin.
12. Production D1, production KV, the production Worker, and the original model files remain untouched during all tests.

## Explicit non-goals

- No production deployment.
- No merge of the draft pull request.
- No change to the official GitHub Pages URL.
- No modification of `cloudflare/worker.js` until the same-origin route is selected and testable.
- No claim that login, sessions, Safari, memory-to-model integration, or Jon2 inference are working until independently tested.


## Deployment inspection (2026-12-02)

A repository inspection found an existing Pages Functions-style entrypoint:

`functions/api/[[path]].js`

It imports `cloudflare/worker.js` and forwards the incoming request to `jon2Worker.fetch(context.request, context.env)`.

However, the checked-in `.github/workflows/pages.yml` builds a GitHub Pages artifact and deploys it with `actions/deploy-pages@v4`. That workflow does not deploy Cloudflare Pages Functions. Therefore, the existence of `functions/api/[[path]].js` in the repository is not evidence that this proxy is active on the live GitHub Pages site.

The repository also contains references to a Cloudflare Pages site, but the active Cloudflare Pages project configuration and deployment settings have not been verified in this inspection.

### Required next verification

- Identify the exact Cloudflare Pages project connected to this repository and its production branch.
- Verify whether it is configured to deploy the `functions/` directory and whether its environment has the required D1/KV bindings.
- Verify whether its deployed URL is the same first-party origin intended for the browser application.
- Do not change the GitHub Pages workflow or switch the official live site as part of this verification.
- Do not deploy the existing Pages Function until its bindings and isolated test configuration are confirmed.

Until those checks are complete, the same-origin session gateway is a candidate architecture, not an active service.


## Preview gateway verification (2026-12-02)

The isolated Cloudflare Pages Preview deployment at
`https://b1874e4f.jon2-ai.pages.dev` returned:

```json
{"project":"Jon2 Cloud","status":"ready","d1_ready":true,"kv_ready":true,"diagnostic":"read_only_binding_check"}
```

The repository contains `functions/api/[[path]].js`, which forwards same-origin
`/api/*` requests to the Worker. The successful Preview storage-health response
confirms that this Pages Function path is active in that Preview deployment and
can access the configured Preview D1/KV bindings. This is not evidence that the
GitHub Pages production site runs Pages Functions, nor that browser sessions work.

The Pages Preview hostname is a suitable isolated candidate origin for browser
session testing. Before browser tests, the Worker must allow that exact Preview
origin through environment configuration; do not add a wildcard for all
`*.jon2-ai.pages.dev` hosts. Production origin allowlists must remain unchanged.

## Authentication bootstrap decision still required

A browser session must be bootstrapped without exposing the permanent API key or
admin master secret to page JavaScript. The proposed method is an admin-created,
single-use login grant:
- Generate the grant only from a trusted server-side/admin context.
- Store only its SHA-256 digest, bind it to one API-key identity, and expire it
  within five minutes.
- Redeem it once through the same-origin Pages Function, set the HttpOnly cookie,
  and immediately remove the grant from the browser address bar.
- Never put the master secret or permanent API key in the login URL or frontend.

Do not implement grant issuance until the owner approves how the trusted admin
will request and securely deliver a one-time login link. Typing a permanent API
key into a browser login form is not the default because page JavaScript can read it.


## Local Safari model restore audit (2026-12-02)

A source inspection of `index.html`, `pocket/jon2-safari-client.js`,
`pocket/jon2-safari-bundle.js`, and `ai_engine/export_safari_bundle.py`
found the following:

- The browser restore path reads a record named
  `original-jon2-v1` from IndexedDB database `jon2-private-model`.
- It checks the pinned original checkpoint SHA-256
  `edf96971187f93642f36282e270c2d2f3a6db39565b30d7898e856a49e0eaec2`
  and Safari weights SHA-256
  `814f39f3a02e66cdd387efaa09e6000f0f5ee42f67fae4a3207c7f6e14e94884`.
- The restore path starts the local Web Worker only after both hashes and the
  bundle structure pass validation.
- A `saveJon2Bundle(bundle)` IndexedDB writer exists, but this source version
  has no call site that supplies and saves a bundle. No automatic secure
  provisioning/download path was found in the inspected `index.html`.
- The browser loader expects a converted `jon2-safari-f32-v1` manifest plus
  `weights.bin`; it cannot load the raw PyTorch `.pt` checkpoint directly.
- The repository exporter can convert a compatible original `.pt` file, and
  the private export notebook pins both checkpoint and Safari weights hashes.
  Repository source alone does not prove that the export notebook has been run
  or that a matching private bundle is currently available to the browser.
- The public chat path deliberately does not call local inference while the
  checkpoint remains under quality review. A successful worker load is not
  equivalent to approval for public chat or acceptable Arabic answer quality.

### Required next steps (no file picker, no production changes)

1. Confirm the private Safari bundle exists and that its manifest and weights
   match both pinned hashes. Do not expose the bundle or its hashes publicly.
2. Decide on a same-origin, authenticated delivery path from the isolated
   Cloudflare Pages Preview to the browser. It must not expose a permanent API
   key, admin secret, or public model URL.
3. Implement download-to-IndexedDB only after the session and delivery route
   are secured; verify bytes and hashes before saving, then let the existing
   restore path load the worker.
4. Test persistence and restore on real Safari/iPhone, then separately test
   local inference. Keep the public quality/release gate closed until human
   review.
5. Do not merge PR #217, switch the official GitHub Pages origin, or touch
   Production as part of this work.

The exact UI sentence observed by the owner must be compared with the deployed
HTML version: the inspected branch currently contains a "no local model is
saved" message when the IndexedDB record is absent. If the live page instead
reports that a local copy exists, the deployed page and this branch may differ;
verify the active deployment source before treating that message as a storage
fact.
