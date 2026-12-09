"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { extractJson, generateVideoPackage } = require("./video-script");

test("extracts JSON from a model response without accepting prose-only output", () => {
  assert.deepEqual(extractJson('```json\n{"title":"اختبار"}\n```'), { title: "اختبار" });
  assert.throws(() => extractJson("هذه إجابة نصية فقط"));
});

test("uses only the injected original Jon2 generator and validates its scenes", async () => {
  let called = false;
  const result = await generateVideoPackage(async prompt => {
    called = prompt.includes("Jon2 الأصلي");
    return JSON.stringify({
      title: "رحلة إلى الفضاء",
      description: "فيديو وثائقي للأطفال.",
      tags: ["الفضاء", "الأطفال"],
      narration: "أهلًا بكم في رحلتنا.",
      scenes: [
        { id: "s1", durationSeconds: 90, narration: "المشهد الأول", visualPrompt: "الأرض من الفضاء", assetRights: "licensed" },
        { id: "s2", durationSeconds: 90, narration: "المشهد الثاني", visualPrompt: "القمر والكواكب", assetRights: "licensed" }
      ],
      factualClaims: [{ claim: "الأرض كوكب", sourceUrl: "", needsVerification: true }]
    });
  }, { brief: { topic: "الفضاء", audience: "أطفال", style: "وثائقي", durationSeconds: 180 } });
  assert.equal(called, true);
  assert.equal(result.engine, "jon2_original_only");
  assert.equal(result.scenes.length, 2);
  assert.equal(result.requiresHumanReview, true);
});

test("does not silently replace Jon2 when no original model adapter is supplied", async () => {
  await assert.rejects(() => generateVideoPackage(null, { brief: {} }), /Jon2 الأصلي/);
});
