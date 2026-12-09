"use strict";

const LANGUAGES = new Set(["ar-EG", "ar", "en"]);
const FORMATS = new Set(["short", "long", "vertical", "horizontal"]);

function cleanText(value, max = 240) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function normalizeChannelProfile(input) {
  if (!input || typeof input !== "object") throw new TypeError("ملف القناة غير صالح.");
  const niche = cleanText(input.niche, 120);
  const audience = cleanText(input.audience, 160);
  const language = LANGUAGES.has(input.language) ? input.language : "ar-EG";
  const formats = Array.isArray(input.formats)
    ? [...new Set(input.formats.filter(value => FORMATS.has(value)))]
    : [];
  const topics = Array.isArray(input.topics)
    ? [...new Set(input.topics.map(value => cleanText(value, 80)).filter(Boolean))].slice(0, 30)
    : [];
  const avoidTopics = Array.isArray(input.avoidTopics)
    ? [...new Set(input.avoidTopics.map(value => cleanText(value, 80)).filter(Boolean))].slice(0, 30)
    : [];
  if (!niche || !audience) throw new TypeError("مجال القناة والجمهور المستهدف مطلوبان.");
  return { niche, audience, language, formats, topics, avoidTopics };
}

function scoreIdea(profileInput, ideaInput, now = Date.now()) {
  const profile = normalizeChannelProfile(profileInput);
  if (!ideaInput || typeof ideaInput !== "object") throw new TypeError("بيانات الفكرة غير صالحة.");
  const title = cleanText(ideaInput.title, 180);
  if (!title) throw new TypeError("عنوان الفكرة مطلوب.");
  const topic = cleanText(ideaInput.topic, 100);
  const format = FORMATS.has(ideaInput.format) ? ideaInput.format : "";
  const interest = clamp(ideaInput.audienceInterest, 0, 100);
  const channelFit = clamp(ideaInput.channelFit, 0, 100);
  const feasibility = clamp(ideaInput.productionFeasibility, 0, 100);
  const sourceConfidence = clamp(ideaInput.sourceConfidence, 0, 100);
  const observedAt = Date.parse(ideaInput.observedAt || "");
  const ageHours = Number.isFinite(observedAt) ? Math.max(0, (now - observedAt) / 3600000) : Infinity;
  const freshness = Number.isFinite(ageHours) ? Math.max(0, 100 - Math.min(100, ageHours / 72 * 100)) : 0;
  const topicText = topic.toLocaleLowerCase();
  const blocked = profile.avoidTopics.some(item => topicText.includes(item.toLocaleLowerCase()));
  const topicMatch = profile.topics.length === 0 || profile.topics.some(item => topicText.includes(item.toLocaleLowerCase()));
  const formatMatch = !format || profile.formats.length === 0 || profile.formats.includes(format);
  const score = blocked ? 0 : Math.round(
    interest * 0.30 +
    channelFit * 0.30 +
    freshness * 0.15 +
    feasibility * 0.15 +
    sourceConfidence * 0.10
  );
  return {
    title,
    score,
    decision: blocked ? "rejected_topic" : score >= 75 && topicMatch && formatMatch ? "recommended" : score >= 55 ? "review" : "low_priority",
    signals: { interest, channelFit, freshness: Math.round(freshness), feasibility, sourceConfidence, topicMatch, formatMatch },
    requiresSourceReview: sourceConfidence < 60 || !ideaInput.sourceUrl,
    sourceUrl: cleanText(ideaInput.sourceUrl, 500)
  };
}

function rankIdeas(profile, ideas, now = Date.now()) {
  if (!Array.isArray(ideas)) throw new TypeError("قائمة الأفكار يجب أن تكون مصفوفة.");
  return ideas.map(idea => scoreIdea(profile, idea, now))
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
}

function clamp(value, min, max) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : 0;
}

module.exports = { normalizeChannelProfile, scoreIdea, rankIdeas };
