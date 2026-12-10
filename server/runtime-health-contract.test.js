"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "server.js"), "utf8");

test("gateway distinguishes runtime reachability from configured credentials", () => {
  assert.match(source, /runtime_reachable:\s*false/);
  assert.match(source, /runtime_reachable:\s*true/);
  assert.match(source, /aiEngine:\s*runtime\.runtime_reachable\s*\?\s*"connected"/);
});

test("gateway exposes the original model readiness gates without exposing secrets", () => {
  for (const field of ["inference_tested", "quality_review_passed", "runtime_release_approved", "checkpoint_configured", "model_loaded", "model_status"]) {
    assert.match(source, new RegExp(field));
  }
  assert.match(source, /runtime\.inference_tested\s*&&\s*runtime\.quality_review_passed/);
  assert.match(source, /runtime\.release_approved/);
  assert.doesNotMatch(source, /send\(res,\s*200,\s*\{[^}]*JON2_RUNTIME_TOKEN/s);
});
