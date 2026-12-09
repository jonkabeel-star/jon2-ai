"use strict";

const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const repository = require("./video-repository");
const youtubeConnections = require("./youtube-connections");
const objectStore = require("./private-object-store");
const { uploadApprovedVideo } = require("./youtube-upload");

const WORKER_ID = process.env.YOUTUBE_WORKER_ID || `youtube-worker-${crypto.randomUUID()}`;

async function runOnce() {
  const claimed = await repository.claimNextUploadJob(WORKER_ID);
  if (!claimed) return { idle: true };
  let tempDir = null;
  try {
    const job = await repository.getUploadJob(claimed.id, WORKER_ID);
    const accessToken = await youtubeConnections.getAccessToken(job.user_id, job.connection_id);
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "jon2-youtube-upload-"));
    const videoPath = path.join(tempDir, "approved-video.mp4");
    await objectStore.getFile(job.mp4_object_key, videoPath);
    let thumbnailPath = null;
    if (job.thumbnail_object_key) {
      thumbnailPath = path.join(tempDir, "thumbnail.jpg");
      await objectStore.getFile(job.thumbnail_object_key, thumbnailPath);
    }
    const result = await uploadApprovedVideo({
      accessToken,
      videoPath,
      thumbnailPath,
      approval: { approved: true, sha256: job.mp4_sha256 },
      metadata: {
        title: job.title || job.project_title,
        description: job.description || "",
        tags: job.tags || [],
        categoryId: job.category_id || "22",
        language: job.video_metadata?.language || "ar",
        privacyStatus: "private",
        publishAt: job.scheduled_at || null
      }
    });
    const saved = await repository.completeUploadJob(claimed.id, WORKER_ID, result);
    return { uploaded: true, job: saved };
  } catch (error) {
    const code = error.code || (error.status === 403 ? "APPROVAL_OR_PERMISSION_BLOCKED" :
      error.status === 502 ? "YOUTUBE_OR_STORAGE_UPSTREAM_ERROR" : "UPLOAD_WORKER_ERROR");
    const retry = await repository.failUploadJob(claimed.id, WORKER_ID, code).catch(() => null);
    process.stderr.write(JSON.stringify({ event: "youtube_upload_failed", jobId: claimed.id, code, retryStatus: retry?.status || null }) + "\n");
    return { uploaded: false, job: retry, code };
  } finally {
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function start() {
  process.stdout.write(`Jon2 YouTube upload worker started: ${WORKER_ID}\n`);
  while (true) {
    try {
      const result = await runOnce();
      if (result.idle) await new Promise(resolve => setTimeout(resolve, 5000));
    } catch (error) {
      process.stderr.write(JSON.stringify({ event: "youtube_worker_loop_error", message: error.message }) + "\n");
      await new Promise(resolve => setTimeout(resolve, 10000));
    }
  }
}

if (require.main === module) {
  start().catch(error => {
    process.stderr.write(`YouTube worker stopped: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { runOnce };
