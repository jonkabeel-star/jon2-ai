"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("public chat stays disabled until the original Jon2 server confirms readiness", () => {
  assert.match(html, /const enabled = !chatBusy && Boolean\(API_BASE_URL\) && chatReady/);
  assert.match(html, /if \(!API_BASE_URL \|\| !chatReady\)/);
});

test("public chat does not present rule-based fallback as a model response", () => {
  const submitStart = html.indexOf('document.getElementById("form").addEventListener("submit"');
  const submitEnd = html.indexOf('loadSavedState();', submitStart);
  assert.ok(submitStart >= 0 && submitEnd > submitStart);
  const submitHandler = html.slice(submitStart, submitEnd);
  assert.doesNotMatch(submitHandler, /limitedPublicReply\s*\(/);
  assert.match(html, /We will not present canned or rule-based replies as model output/);
});

test("a local test checkpoint cannot override the server release gate", () => {
  const start = html.indexOf("window.JON2_REFRESH_CHAT_STATE = function");
  const end = html.indexOf("function syncChatControls", start);
  assert.ok(start >= 0 && end > start);
  const refreshHandler = html.slice(start, end);
  assert.match(refreshHandler, /chatReady = false/);
  assert.doesNotMatch(refreshHandler, /chatReady = true/);
});
