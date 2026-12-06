# Jon2 Automation Studio — staged implementation

## Phase 1: visual workflow definition (this branch)
- Arabic-first responsive node editor.
- Add, move, configure, connect, and delete workflow nodes.
- Local draft persistence and JSON import/export.
- Structural validation for missing trigger, invalid endpoints, duplicate edges, self-loops, and cycles.
- Offline preview computes a topological execution plan but never runs nodes or calls external services.
- A local handoff reads configured `scenes` from the script/visuals node, validates them, and transfers them through same-origin local storage to the browser renderer. It requires explicit user action and performs no upload.
- The renderer can invoke the existing local Nabra voice engine through a minimal hidden bridge page. Voice generation starts only after the user clicks the narration button; generated WAV is kept in browser memory and can be previewed before recording.
- A guarded local run ledger records each supported step, requires the user to generate or explicitly skip narration, records browser render completion, and requires near-complete playback before explicitly approving the review step.
- Added owner-protected YouTube OAuth authorization-code flow with PKCE/state, offline access, a minimal `youtube.upload` scope, and encrypted refresh-token storage using AES-GCM with a key derived from the existing `JON2_SESSION_SECRET`.
- Added an owner-only resumable-upload session endpoint. The access token remains on the server; the browser receives only the short-lived resumable session URI and uploads the user-approved video directly to Google in bounded chunks. Private is the default privacy setting; public upload requires a separate confirmation. One-time scheduled publication is supported through YouTube’s `status.publishAt` while the video remains private until the chosen time. Upload metadata also requires explicit child-directed and realistic synthetic-media disclosures.
- Browser-local renderer records real MP4/WebM media from user-selected images and optional audio. It also supports text-only scene cards and captions; it does not generate AI images or video. Optional narration uses the existing local Nabra TTS runtime.

## Phase 2: durable workflow storage (API and migration implemented; Preview not yet configured/verified)
- Add owner-scoped workflow definitions to the existing Preview D1 database through `JON2_VIDEO_DB`.
- Reuse the Jon2 owner session from the owner-auth branch.
- Apply migration `0003_jon2_automation_workflows.sql` to the existing `jon2-flow-preview-db`; do not create another database.
- API supports list, create, load, update of drafts, and archive; validates node types, IDs, edges, cycles, and payload size.
- The editor exposes account save/list/load controls. Local draft/export remains a recovery path.
- Before use, configure the Preview binding and owner-session secrets required by PRs #223/#224; production is intentionally untouched.

## Phase 3: execution engine
- Add a durable job state machine: queued, running, waiting_for_approval, succeeded, failed, cancelled.
- Execute only allowlisted node types; validate input/output schemas at every edge.
- Add bounded retries, idempotency keys, cancellation, execution logs, and per-owner quotas.
- Use a queue/background runtime for long renders; never run long video jobs inside a Pages request.

## Phase 4: video pipeline
- Browser-local rendering is implemented for supplied images/audio and text-only scene cards.
- Automation Studio can hand configured script/visual scenes directly to the local renderer; the user reviews the scenes and starts the actual browser recording.
- Target-device recording compatibility still needs a real iPhone Safari test.
- Next, connect idea/script/scene/voice/render/review nodes to a durable task runner and existing Video Studio services.
- Store generated media in private object storage with owner-scoped access.
- Keep human approval before upload by default.

## Phase 5: YouTube publishing
- Implement OAuth with least-privilege scopes and encrypted token storage.
- Upload as private/unlisted first, then schedule/publish only after explicit owner approval.
- Support title, description, thumbnail, playlist, privacy, and scheduled time.
- Record remote video IDs and reconcile retries to prevent duplicate uploads.

## Non-goals and safety
- No API keys or passwords inside workflow JSON or browser storage.
- No automatic public publishing without an explicit approval node.
- Do not modify YouTube Story Studio.
- Reuse existing D1 resources; do not create a new database for this feature.
