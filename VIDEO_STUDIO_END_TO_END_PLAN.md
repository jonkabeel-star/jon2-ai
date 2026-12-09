# Jon2 Video Studio — End-to-End Delivery Plan

**Status:** implementation contract, not a claim that video generation or YouTube publishing is live.

## Product goal

A mobile-first Arabic workspace where the owner configures a channel once, gives one video brief, and follows one job from research through a rendered MP4 and an approved YouTube upload.

## One-screen experience

- Main command composer: topic, duration, dialect, audience, style, aspect ratio.
- Project timeline: Research → Script → Scenes → Assets → Voice → Edit → Quality review → YouTube.
- One project detail view with preview, generated files, job history, retry controls, and approval.
- Channel settings and automation policy are secondary settings, not a wall of cards.

## Stage A — Channel intelligence and ideas

1. Channel profile: niche, target audience, language/dialect, preferred duration, aspect ratios, cadence, topics to prioritize/avoid, brand voice, rights constraints.
2. Channel analysis: import only channel metadata and videos authorized by the owner through YouTube OAuth; derive topic clusters, upload cadence, title patterns, and public engagement signals. Do not infer private audience analytics without the relevant authorized scope.
3. Trend intake: use documented source adapters (YouTube Data API where permitted, Google Trends/exported trend feeds, and approved RSS/news sources). Store source URL, observed timestamp, locale, and retrieval time. Do not scrape sites that prohibit it.
4. Idea generation: model adapter proposes candidate titles, audience promise, format, hook, and supporting sources. Until a capable approved model endpoint is available, do not label deterministic templates as AI-generated ideas.
5. Ranking: audience interest, channel fit, freshness, production feasibility, and source confidence. The initial deterministic scoring module is in `server/video-ideas.js`; it ranks supplied signals and does not fetch trends itself.
6. Daily/weekly planning: scheduled job creates a shortlist, deduplicates topics, and asks for approval before committing to production.

## Stage B — Script and scene production

1. Build a structured brief with duration, language, dialect, audience age, format, tone, and factuality requirements.
2. Research claims; attach source citations to factual statements and mark claims needing verification.
3. Generate script sections: hook, narration, scene transitions, conclusion, call to action.
4. Produce a scene manifest: scene ID, duration, narration, on-screen text, visual prompt, camera/motion direction, required assets, source/rights metadata.
5. Run safety, factuality, age suitability, repetition, duration, and rights checks. Preserve a human-editable draft.
6. Keep the original Jon2 model as the designated assistant brain. No silent substitution with a commercial model. If its approved inference endpoint is unavailable or fails quality gates, stop and report the blocked stage.

## Stage C — Media generation and rendering

1. Image/video provider adapters must be explicit and capability-tested; a free quota is not a guarantee of unlimited generation.
2. Prefer user-owned, commissioned, or verified-license assets. Track provenance and attribution per asset.
3. Voice adapter supports a consented synthetic voice or user-provided recording; never clone a real person's voice without explicit authorization.
4. Generate subtitles from the final narration/audio, then allow correction.
5. Render with a server-side FFmpeg worker: normalize dimensions/frame rate/audio loudness, mix permitted music, burn or mux captions, and export MP4.
6. Validate output with ffprobe: duration, codec, resolution, audio stream, file size, and successful decode. Store artifacts privately with checksums.
7. Keep rendering in a background worker; never run a multi-minute render in a web request.

## Stage D — YouTube preparation and publishing

1. Connect the channel through Google's official OAuth consent flow with minimum scopes and clear consent.
2. Encrypt refresh tokens at rest using a managed key; keep secrets out of browser code, logs, and Git.
3. Generate title, description, tags, category, language, thumbnail, and optional schedule.
4. Run metadata, copyright/provenance, thumbnail, and duplicate checks.
5. Show the exact rendered video version and metadata to the owner.
6. Record approval against the exact MP4 SHA-256. Any edit invalidates the approval.
7. Upload through YouTube Data API with idempotency and retry handling. Default first upload to private; public/scheduled publication requires the owner's explicit policy and valid platform permissions.
8. Persist YouTube video ID, processing state, privacy, schedule, error, and audit history. Provide disconnect/revocation.

## Stage E — Automation and operations

- Workflow state machine: draft → researching → scripting → awaiting_assets → generating → rendering → quality_review → awaiting_approval → queued → uploading → uploaded/scheduled; failures can be retried from the failed stage.
- Each stage has an idempotency key, bounded retries, timeout, structured logs, and a cancellation path.
- Daily/weekly idea discovery may run automatically. Production and public publishing obey owner-configured quotas, rights checks, and approval policy.
- Dashboard reports queue state, usage, storage, last successful run, next scheduled run, and blocked prerequisites.
- Add per-user authorization, abuse limits, privacy controls, deletion/export, and retention rules before public launch.

## Required infrastructure (not yet configured by this plan)

- Existing PostgreSQL schema and API host, configured and tested; do not create another D1 database.
- Private object storage for source and output media.
- Durable background queue and worker with FFmpeg available.
- Original Jon2 model runtime that passes Arabic quality evaluation.
- Explicitly selected image/video/audio generation adapters with documented free limits or user-provided assets.
- Google OAuth client, consent screen, encrypted token storage, YouTube Data API quota, and tested upload worker.
- Monitoring, backup/restore, security review, and policy/legal pages.

## Acceptance tests

- A channel profile can be saved and only its owner can read/update it.
- Trend candidates carry verifiable source URL and timestamps; stale/unsupported sources are downgraded.
- Idea ranking is reproducible and explains its signals.
- Script and scene manifest pass schema, duration, language, safety, and rights checks.
- Every media asset has provenance; rendering creates a playable MP4 with validated audio/video streams.
- Re-rendering creates a new version and invalidates previous approval.
- YouTube connection can be revoked; revoked tokens cannot enqueue uploads.
- Upload requires exact-version approval, correct owner/channel, and no duplicate active job.
- A private test upload completes end to end before public/scheduled publishing is enabled.

## Current verified boundary

The repository currently contains account/API foundations, a PostgreSQL schema, and an approval-gated YouTube upload queue foundation on an unmerged draft PR. It does not yet contain a live trend connector, a capable approved Jon2 generation runtime, image/video/audio generation adapters, an FFmpeg worker, a deployed object store/queue, a completed Google OAuth callback/token exchange, or an end-to-end YouTube upload. This document and the idea scoring module do not make those external services operational.
