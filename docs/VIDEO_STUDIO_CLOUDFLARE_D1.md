# Jon2 Video Studio — Cloudflare D1 persistence

This is an isolated Pages Functions persistence path for the video studio. It does not use PostgreSQL, does not touch `JON2_DB`, and does not alter the existing API-key Worker.

## Binding and migration

Create a dedicated D1 database named `jon2-video-projects` and bind it to both Preview and Production of the `jon2-ai` Pages project with the exact variable name `JON2_VIDEO_DB`. Do not reuse `JON2_DB`.

Apply `migrations/0001_jon2_video_projects.sql` to that new database before testing writes.

## Routes

- `GET /api/video/projects` — list the signed-in owner's projects.
- `POST /api/video/projects` — create a private draft.
- `GET /api/video/projects/:id` — load a project owned by the current owner.
- `POST /api/video/projects/:id/storyboard` — validate and save a storyboard and text-only image prompt pack.

Every route requires the existing Jon2 owner session. Mutating routes also require a same-origin request and JSON content type. Data is scoped to the single authenticated owner identity.

## Important capability boundary

This persistence slice fixes the PostgreSQL dependency for the Cloudflare Pages video API only after the dedicated D1 binding and migration are configured. It does not generate scripts or media, render MP4, or upload to YouTube. Prompt packs are explicitly marked `prompt_ready_generation_not_run`.
