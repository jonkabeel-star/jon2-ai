"use strict";

const { validateVideoBrief, validateScenePlan } = require("./video-pipeline");

function extractJson(text) {
  if (typeof text !== "string") throw new TypeError("لم يُرجع Jon2 نصًا صالحًا.");
  const trimmed = text.trim().replace(/^\uFEFF/, "");
  const fenced = trimmed.match(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i);
  const candidate = fenced ? fenced[1] : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("لم يُرجع Jon2 بنية JSON قابلة للتحقق.");
  return JSON.parse(candidate.slice(start, end + 1));
}

async function generateVideoPackage(originalJon2Generate, input) {
  if (typeof originalJon2Generate !== "function") throw new TypeError("يلزم تمرير موصل عقل Jon2 الأصلي.");
  const brief = validateVideoBrief(input.brief);
  const sources = Array.isArray(input.sources) ? input.sources.slice(0, 12).map(source => ({
    title: String(source.title || "").slice(0, 200),
    url: String(source.url || "").slice(0, 500)
  })) : [];
  const prompt = [
    "أنت محرك إعداد فيديو داخل Jon2 الأصلي. أخرج JSON فقط دون Markdown.",
    "لا تخترع حقائق أو مصادر. إذا كان الفيديو وثائقيًا، اربط الادعاءات بالمصادر المقدمة وعلّم ما يحتاج تحققًا.",
    "اكتب نصًا عربيًا طبيعيًا باللهجة المطلوبة، غير متقطع وغير مكرر.",
    "المخطط المطلوب: {title, description, tags, narration, scenes:[{id,durationSeconds,narration,visualPrompt,onScreenText,assetRights}], factualClaims:[{claim,sourceUrl,needsVerification}]}",
    "اجعل مجموع مدد المشاهد مساويًا لمدة الفيديو المطلوبة تقريبًا. لا تضع روابط أو علامات HTML في النص.",
    `موجز الفيديو: ${JSON.stringify(brief)}`,
    `المصادر المتاحة: ${JSON.stringify(sources)}`
  ].join("\n\n");
  const raw = await originalJon2Generate(prompt);
  const result = extractJson(raw);
  if (!result || typeof result !== "object" || Array.isArray(result)) throw new Error("استجابة Jon2 ليست كائن JSON.");
  const title = clean(result.title, 100);
  const description = clean(result.description, 5000);
  const narration = clean(result.narration, 20000);
  const tags = Array.isArray(result.tags) ? result.tags.map(tag => clean(tag, 40)).filter(Boolean).slice(0, 30) : [];
  if (!title || !description || !narration) throw new Error("حزمة الفيديو من Jon2 ناقصة.");
  const scenePlan = validateScenePlan(result.scenes, brief.durationSeconds);
  const factualClaims = Array.isArray(result.factualClaims) ? result.factualClaims.slice(0, 80).map(item => ({
    claim: clean(item.claim, 500),
    sourceUrl: clean(item.sourceUrl, 500),
    needsVerification: item.needsVerification !== false
  })).filter(item => item.claim) : [];
  return {
    engine: "jon2_original_only",
    brief,
    title,
    description,
    tags,
    narration,
    scenes: scenePlan.scenes,
    totalDurationSeconds: scenePlan.totalDurationSeconds,
    rightsReviewRequired: scenePlan.rightsReviewRequired,
    factualClaims,
    generatedAt: new Date().toISOString(),
    requiresHumanReview: scenePlan.rightsReviewRequired || factualClaims.some(item => item.needsVerification)
  };
}

function clean(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

module.exports = { extractJson, generateVideoPackage };
