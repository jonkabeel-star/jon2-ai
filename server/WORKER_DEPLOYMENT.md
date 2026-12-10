# Jon2 Video Studio — worker deployment

This is a portable deployment recipe, not a hosted service. It does not create an account,
database, bucket, OAuth client, or paid resource. Choose a host that can run persistent
Node.js 22 containers and FFmpeg. The existing Cloudflare Pages static site cannot run
these workers itself.

## Build

Run from the repository root:

```sh
docker build -f server/Dockerfile -t jon2-video-api .
```

Deploy the same image as three separate persistent processes:

| Service | Command |
|---|---|
| API | `node server.js` |
| Daily idea planner | `node video-ideas-worker.js` |
| YouTube uploader | `node youtube-upload-worker.js` |

Do not run multiple copies of the daily planner without coordinating schedules. The
uploader uses database job claiming; it can be horizontally scaled after load testing.

## Required existing services and secrets

Configure the variables from `.env.example` in the host's secret manager, not in Git:
- PostgreSQL: `DATABASE_URL`, `PGSSL`; apply `db/schema.sql` to the existing configured
  PostgreSQL database using the migration process. This is not a new D1 database.
- Google: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, exact HTTPS
  `GOOGLE_REDIRECT_URI`, `YOUTUBE_OAUTH_STATE_SECRET`, and a 32-byte
  `YOUTUBE_TOKEN_ENCRYPTION_KEY`.
- Trends: `YOUTUBE_DATA_API_KEY`. Google Trends RSS can be collected without this key,
  but YouTube's regional most-popular feed requires it.
- Private video storage: dedicated private R2 bucket credentials. Never reuse the model
  checkpoint bucket.
- Original Jon2 runtime: `AI_MODEL_URL` and `JON2_RUNTIME_TOKEN` must point to the
  already-approved original runtime. Do not point these at a substitute model.
- Rendering: `FFMPEG_PATH=/usr/bin/ffmpeg`, `FFPROBE_PATH=/usr/bin/ffprobe`,
  `JON2_MEDIA_ROOT`, and `JON2_OUTPUT_ROOT`.

Keep the database, R2 bucket, OAuth secrets, and runtime token private. The image contains
no credentials. Use a persistent volume for temporary media only if required by the
configured storage adapter; final assets belong in private object storage.

## Release gates and validation

1. Run `npm --prefix server run check` before deployment.
2. Verify API health and account/session flows on a staging origin.
3. Verify Google OAuth with the exact registered callback and confirm the stored refresh
   token is encrypted in PostgreSQL.
4. Verify trend collection returns source URLs and timestamps; a missing YouTube API key
   must not be presented as a successful YouTube trend feed.
5. Verify the original Jon2 runtime health and release gate. Never enable chat/script
   generation just because the API container is healthy.
6. Render a short test MP4; probe its codec, duration, dimensions, and SHA-256.
7. Upload a test as **private** to a test YouTube channel after explicit approval.
8. Verify retries, duplicate prevention, scheduled publishing behavior, and logs.
9. Only then consider enabling production scheduling or automatic publishing.

YouTube OAuth verification/consent, quota, channel permissions, provider terms, and hosting
availability are external prerequisites. A Docker image does not make them free or live.
