Jon2 AI API server

Files:
- `server.js`: HTTP API gateway and route wiring.
- `auth.js`: initial account registration, email verification, login, session lookup, CSRF rotation, and logout.
- `db/schema.sql`: PostgreSQL schema foundation.
- `.env.example`: environment variable names and placeholders; never add real secrets here.
- `package.json`: Node 22 runtime and server dependencies.

Important:
- Set secrets only in the backend host's environment settings.
- Apply the SQL schema to a private managed PostgreSQL database before enabling account routes.
- Configure a transactional SMTP provider and a public HTTPS API URL before registration can send verification links.
- GitHub Pages and a separate API host are cross-site. Some mobile browsers block third-party cookies. Use a same-site custom domain for production authentication.
- This is not production-ready until deployed, tested, monitored, and reviewed. No YouTube publishing or AdSense integration is live.


## Public chat release gate

The Node API gateway blocks `POST /api/chat` unless `JON2_CHAT_RELEASE_APPROVED=true` is explicitly set in the server environment. The default is disabled. This is independent of login and CSRF checks: authenticated users are also blocked until the release gate is approved.

Do not set this flag based on CI success, model loading, or automated metrics. Require the exact checkpoint's completed human review record first. The API health response reports `chatReleaseApproved` and `chatEnabled`; `publicLaunchReady` remains false until the broader security and deployment review is complete.

Run the release-gate unit tests with `npm test` or `npm run check`.

## Video Studio backend foundations

The dedicated Arabic mobile UI is `/video-studio.html`. It calls authenticated API routes for:
- `POST /api/youtube/connect` and `GET /api/youtube/oauth/callback` (Google OAuth PKCE).
- `GET /api/youtube/connections` and `DELETE /api/youtube/connections/:id`.
- `POST /api/video/trends` and `GET /api/video/trends`.
- `POST /api/video/channel-profile`.
- `POST /api/video/script` (calls only the configured original Jon2 runtime and stays closed until its release gate passes).
- `POST/GET /api/video/projects`.

Before using these routes, apply the updated existing PostgreSQL schema with the normal migration process. This modifies the configured PostgreSQL database; it does not create a new D1 database.

### Required server-side configuration

See `.env.example` for the exact variable names. Google OAuth needs an approved Google Cloud OAuth client and the exact redirect URI `/api/youtube/oauth/callback`; YouTube Data API trend lookup needs an API key. Store the Google client secret, OAuth state secret, AES-256 token key, and R2 secret only in the backend host's secret manager.

The private R2 adapter expects a dedicated private video bucket and an R2 S3 API token. Do not point it at the private model-checkpoint bucket. The FFmpeg renderer requires FFmpeg and FFprobe installed on a persistent worker, plus private input/output directories. The original Jon2 script endpoint additionally requires the existing Jon2 runtime URL/token and the already-approved release gate.

### Current execution boundary

These are backend/UI foundations, not a deployed service claim. The OAuth flow, PostgreSQL migration, Google consent screen, R2 credentials/bucket, FFmpeg worker process, and live YouTube upload still require environment configuration and end-to-end testing. The job repository supports leases and bounded retry scheduling, but no continuously running production worker is provisioned by this repository. No image/video generation or Arabic TTS provider is configured; the system must not label those stages complete until a provider or locally hosted model is selected and tested.

### Asset upload, rendering and publishing workflow

- Upload private project assets with `PUT /api/video/projects/:id/assets` (authenticated, CSRF-protected; 50 MB request cap).
- Render a scene manifest with `POST /api/video/projects/:id/render`. The worker downloads only project-owned R2 objects, runs FFmpeg/FFprobe, hashes the MP4, and stores the rendered object privately.
- Approve the exact MP4 hash with `POST /api/video/approvals`; rights on every project asset must be marked owned, licensed, or public domain.
- Queue a private upload with `POST /api/video/upload-queue`. Public visibility is deliberately not exposed in this UI.
- Start a persistent YouTube worker with `npm run start:youtube-worker`. It claims jobs using PostgreSQL leases, refreshes the owner's OAuth token, verifies the exact approved MP4 hash, and uploads to YouTube. Ambiguous upload outcomes are not retried automatically to avoid duplicate public videos.
- Start daily/weekly idea discovery with `npm run start:ideas-worker`. It refreshes available public sources and stores daily and weekly ranked plans for connected channels.

The Video Studio page is served from the API origin at `/video-studio.html`; the home page links to it. Keep the UI and API same-site where possible because iOS Safari may block cross-site session cookies.
