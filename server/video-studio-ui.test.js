"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const script = fs.readFileSync(path.join(root, "video-studio.js"), "utf8");
const html = fs.readFileSync(path.join(root, "video-studio.html"), "utf8");

test("Video Studio browser script parses", () => {
  assert.doesNotThrow(() => new vm.Script(script));
});

test("every Video Studio DOM reference exists in its HTML", () => {
  const ids = [...new Set([...script.matchAll(/\$\(["']([^"']+)["']\)/g)].map(match => match[1]))];
  const missing = ids.filter(id => !html.includes('id="' + id + '"') && !html.includes("id='" + id + "'"));
  assert.deepEqual(missing, []);
});

test("API helper and binary upload use same-origin relative routes", () => {
  assert.match(script, /fetch\(path, \{ credentials: "include"/);
  assert.match(script, /fetch\("\/api\/video\/projects\//);
  assert.doesNotMatch(script, /fetch\(API_BASE \+/);
});

test("freshly collected trends are retained for the script source list", () => {
  assert.match(script, /latestTrends = data\.candidates \|\| \[\];/);
  assert.match(script, /sources: latestTrends\.slice\(0, 12\)/);
});
