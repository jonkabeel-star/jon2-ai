"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { safeLocalFile } = require("./ffmpeg-renderer");

test("accepts assets inside the configured media root", () => {
  assert.equal(safeLocalFile("/srv/jon2/assets/scene-1.png", "/srv/jon2/assets"), "/srv/jon2/assets/scene-1.png");
});

test("rejects path traversal outside the configured media root", () => {
  assert.throws(() => safeLocalFile("/srv/jon2/private/key.txt", "/srv/jon2/assets"), /خارج/);
});

test("rejects relative media paths", () => {
  assert.throws(() => safeLocalFile("scene.png", "/srv/jon2/assets"), /مطلق/);
});
