"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { validateUploadMetadata } = require("./youtube-upload");

test("defaults YouTube uploads to private", () => {
  const metadata = validateUploadMetadata({ title: "عنوان", description: "وصف" });
  assert.equal(metadata.status.privacyStatus, "private");
});

test("requires explicit permission for public visibility", () => {
  assert.throws(() => validateUploadMetadata({ title: "عنوان", privacyStatus: "public" }), /النشر العام/);
  assert.equal(validateUploadMetadata({ title: "عنوان", privacyStatus: "public", allowPublic: true }).status.privacyStatus, "public");
});

test("only schedules a future private video", () => {
  assert.throws(() => validateUploadMetadata({ title: "عنوان", publishAt: "2020-01-01T00:00:00Z" }), /موعد الجدولة/);
  assert.throws(() => validateUploadMetadata({ title: "عنوان", privacyStatus: "public", allowPublic: true, publishAt: "2099-01-01T00:00:00Z" }), /موعد الجدولة/);
});

test("validates title and description limits", () => {
  assert.throws(() => validateUploadMetadata({ title: "" }), /عنوان أو وصف/);
  assert.throws(() => validateUploadMetadata({ title: "x".repeat(101) }), /عنوان أو وصف/);
});
