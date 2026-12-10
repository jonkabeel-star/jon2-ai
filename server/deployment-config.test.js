"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("deployment example points to the original Jon2 chat contract", () => {
  const env = fs.readFileSync(path.join(__dirname, ".env.example"), "utf8");
  assert.match(env, /^AI_MODEL_URL=https:\/\/[^\s]+\/v1\/chat$/m);
  assert.match(env, /^JON2_RUNTIME_TOKEN=.+$/m);
  assert.doesNotMatch(env, /^AI_MODEL_URL=.*\/api\/chat$/m);
});
