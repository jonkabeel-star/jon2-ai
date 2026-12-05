const OWNER_ID = "owner";
const MAX_BODY = 64 * 1024;
const LANGUAGES = new Set(["ar-EG", "ar", "en"]);
const DURATIONS = new Set([60, 180, 300, 600]);

export function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer"
    }
  });
}

export async function requireOwner(request, env, write = false) {
  const { hasOwnerSecrets, validateOwnerSession } = await import("../private-model/_auth.js");
  if (!hasOwnerSecrets(env)) return json(503, { error: "إعداد جلسة المالك غير مكتمل." });
  if (write) {
    const origin = request.headers.get("Origin");
    if (!origin || origin !== new URL(request.url).origin) {
      return json(403, { error: "مصدر الطلب غير مسموح." });
    }
    if (!(request.headers.get("Content-Type") || "").toLowerCase().includes("application/json")) {
      return json(415, { error: "يجب إرسال بيانات JSON." });
    }
  }
  if (!await validateOwnerSession(request, env)) {
    return json(401, { error: "سجّل دخول المالك أولًا." });
  }
  return null;
}

export function requireVideoDb(env) {
  if (!env.JON2_VIDEO_DB || typeof env.JON2_VIDEO_DB.prepare !== "function") {
    return json(503, { error: "قاعدة مشاريع الفيديو غير مربوطة بعد. لم يتم استخدام قاعدة Jon2 الأساسية." });
  }
  return null;
}

export async function readJson(request) {
  const reader = request.body?.getReader();
  if (!reader) return {};
  const chunks = [];
  let total = 0;
  let done = false;
  while (!done) {
    const part = await reader.read();
    done = part.done;
    if (done) break;
    total += part.value.byteLength;
    if (total > MAX_BODY) {
      await reader.cancel();
      throw Object.assign(new Error("حجم البيانات أكبر من الحد المسموح."), { status: 413 });
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder().decode(bytes);
  try { return JSON.parse(text || "{}"); }
  catch { throw Object.assign(new Error("بيانات JSON غير صالحة."), { status: 400 }); }
}

export function normalizeProject(input) {
  const title = typeof input.title === "string" ? input.title.trim().slice(0, 100) : "";
  const idea = typeof input.idea === "string" ? input.idea.trim() : "";
  const audience = typeof input.audience === "string" ? input.audience.trim() : "";
  const language = input.language;
  const durationSeconds = Number(input.durationSeconds);
  const genre = typeof input.genre === "string" ? input.genre.trim().slice(0, 80) : "general";
  if (idea.length < 20 || idea.length > 3000) throw Object.assign(new Error("الفكرة يجب أن تكون بين 20 و3000 حرف."), { status: 400 });
  if (!audience || audience.length > 120) throw Object.assign(new Error("حدد الجمهور المستهدف."), { status: 400 });
  if (!LANGUAGES.has(language)) throw Object.assign(new Error("لغة الفيديو غير مدعومة."), { status: 400 });
  if (!DURATIONS.has(durationSeconds)) throw Object.assign(new Error("مدة الفيديو غير مدعومة."), { status: 400 });
  return {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    title: title || idea.slice(0, 80),
    idea, audience, language, durationSeconds, genre,
    stage: "idea",
    rights: { script: false, visuals: false, audio: false, voice: false, third_party_material: false },
    storyboard: null,
    promptPack: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

export function normalizeStoryboard(project, input) {
  const scenes = input.scenes;
  if (!Array.isArray(scenes) || scenes.length < 1 || scenes.length > 60) {
    throw Object.assign(new Error("يجب إضافة مشهد واحد إلى 60 مشهدًا."), { status: 400 });
  }
  const shots = new Set(["wide", "medium", "closeup", "detail"]);
  const moves = new Set(["static", "pan", "tilt", "dolly", "tracking", "zoom"]);
  const normalized = scenes.map((scene, index) => {
    const durationSeconds = Number(scene?.durationSeconds);
    const visualDescription = typeof scene?.visualDescription === "string" ? scene.visualDescription.trim() : "";
    const narration = typeof scene?.narration === "string" ? scene.narration.trim() : "";
    const shotType = scene?.shotType || "medium";
    const cameraMovement = scene?.cameraMovement || "static";
    const dialogue = Array.isArray(scene?.dialogue) ? scene.dialogue : [];
    if (!Number.isInteger(durationSeconds) || durationSeconds < 3 || durationSeconds > 120 ||
        !visualDescription || visualDescription.length > 1200 ||
        narration.length > 2500 || !shots.has(shotType) || !moves.has(cameraMovement) ||
        dialogue.length > 8 || dialogue.some(line => !line || typeof line.speaker !== "string" ||
          !line.speaker.trim() || line.speaker.length > 60 || typeof line.text !== "string" ||
          !line.text.trim() || line.text.length > 600)) {
      throw Object.assign(new Error("بيانات المشهد رقم " + (index + 1) + " غير صالحة."), { status: 400 });
    }
    return {
      sceneNumber: index + 1, durationSeconds, visualDescription, narration,
      shotType, cameraMovement,
      dialogue: dialogue.map(line => ({ speaker: line.speaker.trim(), text: line.text.trim() }))
    };
  });
  const plannedDurationSeconds = normalized.reduce((sum, scene) => sum + scene.durationSeconds, 0);
  if (plannedDurationSeconds < Math.floor(project.durationSeconds * 0.8) ||
      plannedDurationSeconds > Math.ceil(project.durationSeconds * 1.2)) {
    throw Object.assign(new Error("إجمالي زمن المشاهد يجب أن يكون بين 80% و120% من مدة الفيديو."), { status: 400 });
  }
  const visualStyle = typeof input.visualStyle === "string" ? input.visualStyle.trim().slice(0, 1000) : "";
  const promptPack = normalized.map(scene => ({
    sceneNumber: scene.sceneNumber,
    prompt: [
      "Create one original cinematic video frame.",
      visualStyle || "Use one coherent family-friendly cinematic visual style.",
      "Maintain character, clothing, color, and location continuity.",
      "Shot: " + scene.shotType + "; camera movement: " + scene.cameraMovement + ".",
      "Scene: " + scene.visualDescription,
      "No captions, logos, watermarks, or readable text."
    ].join("\n"),
    status: "prompt_ready_generation_not_run"
  }));
  return {
    schemaVersion: 1,
    projectId: project.id,
    language: project.language,
    targetDurationSeconds: project.durationSeconds,
    plannedDurationSeconds,
    scenes: normalized,
    visualStyle,
    promptPack,
    createdAt: new Date().toISOString()
  };
}

export { OWNER_ID };
