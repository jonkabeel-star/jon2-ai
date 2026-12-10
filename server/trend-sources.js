"use strict";

const YOUTUBE_API = "https://www.googleapis.com/youtube/v3";
const GOOGLE_TRENDS_RSS = "https://trends.google.com/trending/rss?geo=EG";

async function fetchJson(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw Object.assign(new Error(`مصدر البيانات أعاد HTTP ${response.status}.`), { status: 502 });
  return response.json();
}

async function fetchText(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": "Jon2VideoStudio/1.0 (+trend research)" },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw Object.assign(new Error(`مصدر RSS أعاد HTTP ${response.status}.`), { status: 502 });
  return response.text();
}

function decodeXml(value = "") {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function parseRssItems(xml, sourceUrl, observedAt = new Date().toISOString()) {
  const items = [];
  for (const match of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const block = match[1];
    const read = tag => decodeXml((block.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i")) || [,""])[1]).trim();
    const title = read("title");
    const link = read("link");
    if (!title || !/^https:\/\//i.test(link)) continue;
    items.push({
      title: title.slice(0, 240),
      topic: title.slice(0, 120),
      source: "Google Trends RSS",
      sourceUrl: link,
      feedUrl: sourceUrl,
      observedAt,
      locale: "EG",
      sourceConfidence: 70
    });
  }
  return items;
}

async function fetchGoogleTrendsEgypt() {
  const xml = await fetchText(GOOGLE_TRENDS_RSS);
  return parseRssItems(xml, GOOGLE_TRENDS_RSS);
}

async function fetchYouTubeTrendsEgypt(apiKey, options = {}) {
  if (typeof apiKey !== "string" || apiKey.length < 20) {
    throw Object.assign(new Error("يلزم ضبط YOUTUBE_DATA_API_KEY لجلب بيانات YouTube العامة."), { status: 503 });
  }
  const regionCode = options.regionCode || "EG";
  const maxResults = Math.max(1, Math.min(50, Number(options.maxResults) || 25));
  const params = new URLSearchParams({
    part: "snippet,statistics",
    chart: "mostPopular",
    regionCode,
    maxResults: String(maxResults),
    key: apiKey
  });
  const data = await fetchJson(`${YOUTUBE_API}/videos?${params}`);
  return (data.items || []).map(item => ({
    title: item.snippet?.title || "",
    topic: item.snippet?.categoryId || "",
    channelTitle: item.snippet?.channelTitle || "",
    videoId: item.id,
    source: "YouTube Data API v3 mostPopular",
    sourceUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(item.id)}`,
    observedAt: new Date().toISOString(),
    locale: regionCode,
    viewCount: Number(item.statistics?.viewCount || 0),
    sourceConfidence: 95
  })).filter(item => item.title && item.videoId);
}

async function collectTrendCandidates(options = {}) {
  const results = await Promise.allSettled([
    fetchGoogleTrendsEgypt(),
    fetchYouTubeTrendsEgypt(options.youtubeApiKey || process.env.YOUTUBE_DATA_API_KEY, options.youtube)
  ]);
  const sources = results.map((result, index) => ({
    source: index === 0 ? "Google Trends RSS" : "YouTube Data API v3",
    ok: result.status === "fulfilled",
    error: result.status === "rejected" ? result.reason.message : null,
    count: result.status === "fulfilled" ? result.value.length : 0
  }));
  const candidates = results.flatMap(result => result.status === "fulfilled" ? result.value : []);
  return { candidates, sources, collectedAt: new Date().toISOString() };
}

module.exports = { parseRssItems, fetchGoogleTrendsEgypt, fetchYouTubeTrendsEgypt, collectTrendCandidates };
