# Jon2 Video Studio — Cloudflare D1 persistence

This is an isolated Pages Functions persistence path for the video studio. It does not use PostgreSQL, does not touch `JON2_DB`, and does not alter the existing API-key Worker.

## Binding and migration

Reuse the already-existing empty D1 database `jon2-flow-preview-db`; do not create another database and do not repoint `JON2_DB`.

Bind that existing database to the `jon2-ai` Pages project with the exact variable name `JON2_VIDEO_DB`. Configure and verify the Preview environment first. Do not add or change the Production binding until Preview owner login and persistence tests pass.

Apply `migrations/0001_jon2_video_projects.sql` to the selected D1 database before testing writes. The migration creates only the `jon2_video_projects` table and its owner/update index. Confirm the target database name before running it.

## Routes

- `GET /api/video/projects` — list the signed-in owner's projects.
- `POST /api/video/projects` — create a private draft.
- `GET /api/video/projects/:id` — load a project owned by the current owner.
- `POST /api/video/projects/:id/storyboard` — validate and save a storyboard and text-only image prompt pack.

Every route requires the existing Jon2 owner session. Mutating routes also require a same-origin request and JSON content type. Data is scoped to the single authenticated owner identity.

## Important capability boundary

This persistence slice provides project persistence only after the Pages binding and migration are configured. It does not generate scripts or media, render MP4, or upload to YouTube. Prompt packs are explicitly marked `prompt_ready_generation_not_run`.
