"use strict";

const fs = require("fs/promises");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { execFile } = require("child_process");
const { promisify } = require("util");
const run = promisify(execFile);

function safeLocalFile(filePath, root) {
  if (typeof filePath !== "string" || !path.isAbsolute(filePath)) throw new TypeError("مسار ملف الوسائط يجب أن يكون مطلقًا.");
  const resolvedRoot = path.resolve(root);
  const resolvedFile = path.resolve(filePath);
  if (resolvedFile !== resolvedRoot && !resolvedFile.startsWith(resolvedRoot + path.sep)) {
    throw new Error("ملف الوسائط خارج مجلد الأصول المسموح.");
  }
  return resolvedFile;
}

async function assertFile(filePath) {
  const stat = await fs.stat(filePath);
  if (!stat.isFile() || stat.size === 0) throw new Error("ملف وسائط غير صالح أو فارغ.");
}

async function renderMp4(options) {
  const ffmpeg = options.ffmpegPath || process.env.FFMPEG_PATH || "ffmpeg";
  const ffprobe = options.ffprobePath || process.env.FFPROBE_PATH || "ffprobe";
  const root = options.assetRoot || process.env.JON2_MEDIA_ROOT;
  if (!root) throw Object.assign(new Error("مجلد أصول الوسائط غير مهيأ."), { status: 503 });
  if (!Array.isArray(options.scenes) || !options.scenes.length) throw new TypeError("لا توجد مشاهد لإنتاج الفيديو.");
  const width = options.aspectRatio === "16:9" ? 1920 : 1080;
  const height = options.aspectRatio === "16:9" ? 1080 : 1920;
  const scenes = options.scenes.map(scene => ({
    image: safeLocalFile(scene.imagePath, root),
    duration: Number(scene.durationSeconds)
  }));
  for (const scene of scenes) {
    if (!Number.isFinite(scene.duration) || scene.duration <= 0 || scene.duration > 300) throw new TypeError("مدة أحد المشاهد غير صالحة.");
    await assertFile(scene.image);
  }
  const narration = options.narrationPath ? safeLocalFile(options.narrationPath, root) : null;
  const music = options.musicPath ? safeLocalFile(options.musicPath, root) : null;
  if (narration) await assertFile(narration);
  if (music) await assertFile(music);
  const outputRoot = options.outputRoot || process.env.JON2_OUTPUT_ROOT;
  if (!outputRoot) throw Object.assign(new Error("مجلد إخراج الفيديو غير مهيأ."), { status: 503 });
  await fs.mkdir(outputRoot, { recursive: true });
  const output = path.join(outputRoot, `jon2-${crypto.randomUUID()}.mp4`);
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "jon2-render-"));
  const concatFile = path.join(temp, "scenes.txt");
  try {
    const entries = [];
    for (const scene of scenes) {
      const escaped = scene.image.replace(/'/g, "'\\''");
      entries.push(`file '${escaped}'\nduration ${scene.duration}`);
    }
    const last = scenes[scenes.length - 1].image.replace(/'/g, "'\\''");
    entries.push(`file '${last}'`);
    await fs.writeFile(concatFile, entries.join("\n"), { mode: 0o600 });
    const args = [
      "-hide_banner", "-loglevel", "error", "-y",
      "-f", "concat", "-safe", "0", "-i", concatFile
    ];
    if (narration) args.push("-i", narration);
    if (music) args.push("-stream_loop", "-1", "-i", music);
    const narrationIndex = narration ? 1 : -1;
    const musicIndex = music ? (narration ? 2 : 1) : -1;
    const duration = scenes.reduce((sum, scene) => sum + scene.duration, 0);
    args.push(
      "-vf", `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p,fps=30`,
      "-t", String(duration),
      "-c:v", "libx264", "-preset", "medium", "-crf", "22"
    );
    if (narrationIndex >= 0 && musicIndex >= 0) {
      args.push("-filter_complex", `[1:a]volume=1.0[narr];[${musicIndex}:a]volume=0.12[mus];[narr][mus]amix=inputs=2:duration=first:dropout_transition=2[aout]`, "-map", "0:v:0", "-map", "[aout]");
    } else if (narrationIndex >= 0) {
      args.push("-map", "0:v:0", "-map", "1:a:0");
    } else if (musicIndex >= 0) {
      args.push("-map", "0:v:0", "-map", `${musicIndex}:a:0`, "-shortest");
    } else {
      args.push("-map", "0:v:0", "-an");
    }
    args.push("-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output);
    await run(ffmpeg, args, { timeout: 30 * 60 * 1000, maxBuffer: 2 * 1024 * 1024 });
    const probe = await run(ffprobe, [
      "-v", "error", "-show_entries", "format=duration,size:stream=codec_type,codec_name,width,height",
      "-of", "json", output
    ], { timeout: 30000, maxBuffer: 1024 * 1024 });
    const metadata = JSON.parse(probe.stdout);
    const streams = metadata.streams || [];
    if (!streams.some(stream => stream.codec_type === "video") || narration && !streams.some(stream => stream.codec_type === "audio")) {
      throw new Error("فشل التحقق من مسارات الصوت أو الفيديو في الملف الناتج.");
    }
    const file = await fs.readFile(output);
    return {
      outputPath: output,
      sha256: crypto.createHash("sha256").update(file).digest("hex"),
      sizeBytes: file.length,
      durationSeconds: Number(metadata.format?.duration || 0),
      width, height,
      videoCodec: streams.find(stream => stream.codec_type === "video")?.codec_name || null,
      audioCodec: streams.find(stream => stream.codec_type === "audio")?.codec_name || null
    };
  } catch (error) {
    await fs.rm(output, { force: true }).catch(() => {});
    throw error;
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

module.exports = { renderMp4, safeLocalFile };
