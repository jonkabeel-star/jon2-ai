"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeChannelProfile, scoreIdea, rankIdeas } = require("./video-ideas");

const profile = {
  niche: "علوم وفضاء للأطفال",
  audience: "أطفال 7 إلى 12 سنة",
  language: "ar-EG",
  formats: ["vertical", "long"],
  topics: ["الفضاء", "الكواكب"],
  avoidTopics: ["رعب"]
};
const now = Date.parse("2026-12-10T12:00:00Z");

test("normalizes and validates a channel profile", () => {
  assert.equal(normalizeChannelProfile(profile).language, "ar-EG");
  assert.throws(() => normalizeChannelProfile({ niche: "", audience: "أطفال" }));
});

test("scores an idea from explicit measurable signals and a source timestamp", () => {
  const result = scoreIdea(profile, {
    title: "لماذا زحل لديه حلقات؟",
    topic: "الكواكب والفضاء",
    format: "vertical",
    audienceInterest: 90,
    channelFit: 95,
    productionFeasibility: 80,
    sourceConfidence: 90,
    observedAt: "2026-12-10T10:00:00Z",
    sourceUrl: "https://example.org/research"
  }, now);
  assert.equal(result.decision, "recommended");
  assert.equal(result.requiresSourceReview, false);
  assert.ok(result.score >= 75);
});

test("rejects ideas containing a channel exclusion topic", () => {
  const result = scoreIdea(profile, { title: "قصة رعب", topic: "رعب", audienceInterest: 100, channelFit: 100 }, now);
  assert.equal(result.decision, "rejected_topic");
  assert.equal(result.score, 0);
});

test("flags missing or weak trend evidence for human/source review", () => {
  const result = scoreIdea(profile, { title: "خبر فضائي", topic: "الفضاء", sourceConfidence: 20 }, now);
  assert.equal(result.requiresSourceReview, true);
});

test("ranks idea candidates by score without fabricating trend evidence", () => {
  const ranked = rankIdeas(profile, [
    { title: "فكرة أ", topic: "الفضاء", audienceInterest: 40, channelFit: 50, productionFeasibility: 60, sourceConfidence: 50 },
    { title: "فكرة ب", topic: "الكواكب", audienceInterest: 95, channelFit: 95, productionFeasibility: 90, sourceConfidence: 90, observedAt: "2026-12-10T11:00:00Z", sourceUrl: "https://example.org" }
  ], now);
  assert.equal(ranked[0].title, "فكرة ب");
});

test("ranks sourced trends against channel topics and exclusions", () => {
  const { rankTrendCandidates } = require("./video-ideas");
  const ranked = rankTrendCandidates(profile, [
    { title: "اكتشاف جديد عن الكواكب", topic: "الفضاء", source: "YouTube", sourceUrl: "https://youtube.com/watch?v=1", observedAt: "2026-12-10T11:00:00Z", sourceConfidence: 95, viewCount: 120000 },
    { title: "قصة رعب جديدة", topic: "رعب", source: "RSS", sourceUrl: "https://example.org/a", observedAt: "2026-12-10T11:00:00Z", sourceConfidence: 80 }
  ], now);
  assert.equal(ranked[0].title, "اكتشاف جديد عن الكواكب");
  assert.equal(ranked[0].decision, "recommended");
  assert.equal(ranked[1].decision, "rejected_topic");
});
