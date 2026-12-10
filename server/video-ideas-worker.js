"use strict";

const crypto = require("crypto");
const repository = require("./video-repository");
const { collectTrendCandidates } = require("./trend-sources");
const { rankTrendCandidates } = require("./video-ideas");

function utcDate(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function mondayUtc(date = new Date()) {
  const day = date.getUTCDay();
  const delta = (day + 6) % 7;
  const monday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - delta));
  return utcDate(monday);
}

async function runOnce() {
  const profiles = await repository.listActiveChannelProfiles();
  if (!profiles.length) return { profiles: 0, plans: 0 };
  const collected = await collectTrendCandidates({
    youtubeApiKey: process.env.YOUTUBE_DATA_API_KEY,
    youtube: { regionCode: "EG", maxResults: 50 }
  });
  let plans = 0;
  for (const profile of profiles) {
    await repository.saveTrendCandidates(profile.user_id, collected.candidates);
    const candidates = await repository.listTrendCandidates(profile.user_id, 100);
    const ranked = rankTrendCandidates({
      niche: profile.niche,
      audience: profile.audience,
      language: profile.language,
      formats: profile.preferred_formats,
      topics: profile.preferred_topics,
      avoidTopics: profile.excluded_topics
    }, candidates.map(item => ({
      title: item.title,
      topic: item.topic,
      source: item.source_name,
      sourceUrl: item.source_url,
      observedAt: item.observed_at,
      sourceConfidence: item.source_confidence,
      viewCount: item.signals?.viewCount
    })));
    const sources = collected.sources.map(source => ({ ...source, collectedAt: collected.collectedAt }));
    await repository.saveIdeaPlan(profile.user_id, profile.connection_id, "daily", utcDate(), ranked.slice(0, 10), sources);
    await repository.saveIdeaPlan(profile.user_id, profile.connection_id, "weekly", mondayUtc(), ranked.slice(0, 25), sources);
    plans += 2;
  }
  return { profiles: profiles.length, plans, sourceStatus: collected.sources };
}

async function start() {
  const workerId = process.env.IDEA_WORKER_ID || `jon2-ideas-${crypto.randomUUID()}`;
  process.stdout.write(`Jon2 ideas worker started: ${workerId}\n`);
  while (true) {
    try {
      const result = await runOnce();
      process.stdout.write(JSON.stringify({ event: "idea_plans_updated", ...result }) + "\n");
    } catch (error) {
      process.stderr.write(JSON.stringify({ event: "idea_worker_error", message: error.message }) + "\n");
    }
    await new Promise(resolve => setTimeout(resolve, 24 * 60 * 60 * 1000));
  }
}

if (require.main === module) {
  start().catch(error => {
    process.stderr.write(`Ideas worker stopped: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { runOnce, utcDate, mondayUtc };
