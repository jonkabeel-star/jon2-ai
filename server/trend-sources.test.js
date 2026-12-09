"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseRssItems } = require("./trend-sources");

test("parses sourced RSS trend items and decodes XML entities", () => {
  const items = parseRssItems(`<rss><channel><item><title><![CDATA[الفضاء &amp; الكواكب]]></title><link>https://example.com/trend</link></item></channel></rss>`, "https://example.com/rss", "2026-12-10T10:00:00Z");
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "الفضاء & الكواكب");
  assert.equal(items[0].sourceUrl, "https://example.com/trend");
  assert.equal(items[0].observedAt, "2026-12-10T10:00:00Z");
});

test("ignores RSS items without safe HTTPS source links", () => {
  const items = parseRssItems("<rss><item><title>Bad</title><link>javascript:alert(1)</link></item></rss>", "https://example.com/rss");
  assert.equal(items.length, 0);
});
