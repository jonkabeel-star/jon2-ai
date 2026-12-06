# Jon2 Video Studio — implementation foundation

## Verified current state

The existing `index.html#videoStudio` is a browser-only creator workspace. It stores the project form in localStorage, accepts local file selections for preview, and explicitly keeps YouTube publishing disabled. The existing voice studio is a separate browser feature. No server-side video renderer, private media storage, YouTube OAuth callback, upload worker, or publish scheduler is currently wired end to end.

## First implementation slice

`server/video-workflow.js` is a dependency-free domain layer. It validates project inputs, enforces sequential production stages, blocks rendering until all rights categories are confirmed, and binds an upload approval to the SHA-256 of the exact MP4 plus the exact YouTube title, description, and visibility. Its tests run with Node's built-in test runner.

This is a safety foundation only. It does not render media, store jobs, call an AI model, connect YouTube, or claim that publishing works.

## Target pipeline

1. **Brief and research:** topic, audience, language, duration, source notes, and provenance.
2. **Script brain:** original script, narration, dialogue, and structured scene list. Must use an actually configured and quality-approved Jon2 runtime; otherwise return an honest unavailable status.
3. **Visual assets:** generate or import licensed/user-owned images; persist character references and style bible per project.
4. **Voice and edit plan:** synthesize narration, validate music/voice rights, create captions, and produce a timestamped edit decision list.
5. **Render worker:** assemble media into MP4 in a background worker, not a Pages request. Store output privately and compute SHA-256 after rendering.
6. **Quality gate:** inspect duration, dimensions, audio peaks/clipping, missing media, caption timing, and rights evidence. Preview before approval.
7. **YouTube:** official Google OAuth with minimum upload scope; encrypt refresh tokens server-side; upload private/unlisted first; store YouTube video ID and job state.
8. **Scheduling:** only after upload and approval flows are proven. Every publish approval is tied to the exact video hash and metadata; any edit invalidates it.

## Local scene narration in Video Studio

The draft branch exposes the existing in-browser Jon2 TTS engine to Video Studio. A creator can synthesize each storyboard scene's narration locally, in order, and concatenate compatible mono PCM16 WAV segments into one WAV file with short pauses between scenes. The resulting audio remains in browser memory and can be previewed or downloaded; it is not uploaded to D1 or object storage. Saved storyboard JSON and prompt packs are restored when the owner reloads a saved project.

This is narration assembly, not MP4 rendering. Scene images are still prompts only; no image generation, licensed asset acquisition, video encoding, or YouTube publishing is activated. The next production stage requires a private asset store and an FFmpeg-capable background render worker; Cloudflare Pages request handlers are not used as long-running media renderers.

## Browser-local scene video assembly (experimental draft)

The Video Studio draft now includes an opt-in browser-local renderer. It requires exactly one user-selected image per storyboard scene and the locally assembled scene-narration WAV. It draws the images in storyboard order to a 854×480 canvas, captures the canvas and audio stream with MediaRecorder, and offers a local preview/download. It prefers MP4 when the current browser advertises support; otherwise it produces WebM and labels that format clearly. Rendering is limited to 15 minutes to reduce mobile-memory risk.

This is a lightweight slideshow assembly path, not a full editor: it does not generate images, apply transitions, time narration precisely against each scene, add subtitles/music, perform quality inspection, or upload assets. The narration begins at the start of the video while scene changes follow the storyboard durations; creators must review synchronization. Browser codec and MediaRecorder support vary, especially on mobile, so no specific output format or successful render is claimed until exercised on the target device. The server-side FFmpeg worker remains unimplemented.

The local renderer now adds a short crossfade between still images and burns each scene's narration text into the frame as Arabic right-to-left captions. It waits for the narration file metadata and extends the video duration when the audio is longer than the planned scene timeline. A separate SRT export is available with one caption cue per scene, timed to that scene's planned duration. This is scene-level captioning, not word-level speech alignment; the subtitle timing can differ from spoken phrase timing and must be reviewed.

The local slideshow renderer also applies a subtle Ken Burns-style zoom/pan to each still image and can mix an optional user-selected local music track beneath narration at a reduced gain, with short fade-in/fade-out automation. Music is not uploaded or stored. These effects are browser-side and remain subject to mobile performance and codec support.

## Required infrastructure before end-to-end activation

- Authenticated user identity and per-user project authorization.
- Persistent PostgreSQL job/project records and private object storage.
- A background queue/worker with retry limits and idempotency keys.
- A real generation provider/runtime selected by project policy; no fake responses or silent third-party substitution.
- FFmpeg-capable render worker with resource/time limits.
- Google OAuth consent configuration and encrypted token storage.
- A human approval record before any upload; default visibility private.

## Release gates

Do not enable a button or label a stage Available until its server route, persistence, error handling, tests, and end-to-end evidence exist. Never upload publicly without an explicit owner approval tied to the exact final artifact. Keep the existing YouTube Story Studio untouched.

## Persistent owner-scoped project API (implemented in this branch)

- `GET /api/video/projects`: list the authenticated user's video projects.
- `POST /api/video/projects`: validate a project brief and persist a private draft.
- `GET /api/video/projects/:id`: retrieve one project only when owned by the authenticated user.
- `POST /api/video/projects/:id/draft`: update brief fields only while the project remains a draft at the initial `idea` stage.
- Mutating routes require the existing authenticated session and CSRF token.
- Records use the existing `user_projects` PostgreSQL table with `project_type='video'`; every query includes `user_id`.
- The API returns 503 when PostgreSQL is not configured. It does not silently fall back to local-only storage.

This adds persistent project management, not an AI generation endpoint. Script/storyboard generation, media upload, rendering, OAuth and YouTube upload remain disabled until their dedicated workers and security checks are implemented.

## Storyboard planning (implemented in the draft branch)

The workflow layer now validates a structured storyboard without pretending to generate a script or media:
- 1–60 scenes, each with bounded duration, visual description, narration, optional dialogue, shot type, and camera movement.
- Total planned scene duration must remain within 80%–120% of the requested project duration.
- An image prompt pack can be prepared from the validated scene descriptions and a shared visual style.
- Every prompt is marked `prompt_ready_generation_not_run`; no image provider, model, or rendering job is invoked by this feature.

This is a deterministic planning/validation layer only. AI-authored scripts, persistent storyboard storage, character-reference asset management, image generation, audio generation, FFmpeg rendering, and YouTube integration remain unimplemented.

## Persistent storyboard endpoint (implemented in this draft branch)

- `POST /api/video/projects/:id/storyboard` requires the existing authenticated session and CSRF token.
- The project is loaded by both project ID and owner ID before validation; the write repeats owner scoping in SQL.
- A valid storyboard and its text-only image prompt pack are stored inside the owner's `private_payload`.
- Storyboard editing is restricted to a draft still at the initial `idea` stage. Saving it does not falsely advance the workflow to `script_ready` or claim an AI script was generated.
- The project UUID is now generated once by the domain layer and used as the database row ID, keeping storyboard project references consistent.
- Response field `generation: "not_run"` is deliberate: no image model or external generation service is called.

## Browser-session and hosting compatibility gate (not yet resolved)

The current account API is a Node.js HTTP server, not a Cloudflare Worker module. Its runtime dependencies include PostgreSQL's `pg` client, native `argon2`, and `nodemailer`; its entry point calls `server.listen()`. It cannot be deployed by simply copying it into the existing API-key Worker or a Pages Function.

The current browser frontend is served from `https://jonkabeel-star.github.io`, while the planned API would be on a different site. The session cookie is HttpOnly and uses `SameSite=None; Secure` for cross-site requests, but Safari privacy controls may block third-party cookies. CORS and `credentials: include` do not override browser third-party-cookie restrictions. Therefore, a successful API build alone is not proof that Safari owner sessions work.

Before enabling account save/load, select and verify one of these architectures:

1. Serve the frontend and authenticated API from the same site/origin, using a Node.js-compatible host and a serverless adapter or server process that is actually supported there; or
2. Keep a separate API origin only if a real Safari test proves cookie/session behavior under the target browser privacy settings. Do not assume it works from CORS configuration alone.

The existing Node server also needs a hosting adapter decision: either retain a long-running Node HTTP process on a compatible host, or refactor its request handler into a serverless-compatible handler and test all routes. PostgreSQL, email delivery, secrets, migrations, and session cookies must be tested together. Any free-tier option must be checked for its current limits and acceptable personal/commercial-use terms before adoption.

No hosting provider, database, SMTP account, custom domain, or deployment has been selected or configured by this change. Do not add credentials to GitHub files or frontend JavaScript. Keep account persistence marked unavailable until the complete Safari sign-in → create project → reload project → sign out flow passes against the deployed service.

## Vercel Node function adapter (implemented, deployment not yet verified)

- `server/server.js` now exports `handleRequest(req, res)` and starts a local HTTP listener only when executed directly. This allows the same route implementation to be reused by a serverless adapter without opening a listener during function import.
- `api/[...path].js` forwards Vercel API requests to that handler and disables eager body parsing so the existing bounded streaming JSON reader remains in control.
- The root package declares the pinned runtime dependencies used by the account/API service: `pg`, `argon2`, and `nodemailer`; Node.js is pinned to 22.x for the function bundle.
- Added handler tests for health response, same-origin preflight, and rejection of an untrusted origin.

**Not yet verified:** Vercel currently reports the existing project framework as FastAPI and its ignored-build-step command skipped the recent preview deployments (exit code 0). Project build settings must be corrected before this adapter can be built. The Vercel preview has not yet executed the Node function, connected PostgreSQL, sent email, or completed a Safari session test.

The current GitHub Pages origin remains cross-site from the Vercel preview. Safari may block its session cookie when used as a third-party cookie. The clean verification path is to test the frontend and API together on the same Vercel preview origin first; this does not change the official GitHub Pages URL or make the preview production. Moving the official frontend requires a separate explicit release decision.

The in-memory rate limiter is per function instance and is not a shared abuse-control mechanism. Do not treat it as production-ready; add a shared store or edge-level rate limiting before public launch.

## Current Vercel project configuration (updated during implementation)

The linked Vercel project `jon2-ai` is now configured with no framework preset (generic Node/static deployment), Node.js 22.x, and an ignored-build command of `exit 1` so preview commits are not silently skipped. This setting forces builds to run; it does not deploy to production by itself. The prior FastAPI preset caused a build error because the repository root did not contain a Node server entrypoint in the location that preset expected. A fresh preview build after switching to the generic preset is required before declaring the serverless adapter deployable.

## Nested Vercel API routing — live preview test

The first preview exposed a routing mismatch: the root catch-all `api/[...path].js` answered the health route and single-segment unknown paths, but nested `/api/auth/me` and `/api/video/projects` were returned as Vercel platform 404s. Explicit nested function entrypoints were added for the owner session and video project routes, all forwarding to the same `server/server.js` request handler through `server/vercel-handler.js`.

Live preview verification on deployment `jon2-ra77mk39a-jon-2-ai.vercel.app`:
- `GET /api/health` → HTTP 200 with the expected safe status payload.
- `GET /api/auth/me` → HTTP 503 JSON: database not configured (route is now reached; authentication is not ready).
- `GET /api/video/projects` → HTTP 503 JSON: database not configured (route is now reached; project persistence is not ready).
- `GET /api/video/projects/{valid-UUID}` → HTTP 503 JSON: database not configured.
- `GET /api/video/projects/{valid-UUID}/draft` and `/storyboard` → HTTP 503 JSON: database not configured.

These 503 responses are an expected configuration failure, not a successful database test. The Vercel project currently has no `DATABASE_URL` environment variable. SMTP/auth configuration is also not confirmed. The next gate is provisioning/configuring PostgreSQL and required mail settings securely, applying the schema, then testing registration/login, CSRF, create/list/reload, and Safari cookie persistence. No database has been created and no secret values were read or added by this change.
