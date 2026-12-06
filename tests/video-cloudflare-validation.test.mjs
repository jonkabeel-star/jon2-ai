import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sourceText = await readFile(new URL("../functions/api/video/_shared.js", import.meta.url), "utf8");
const source = await import("data:text/javascript;base64," + Buffer.from(sourceText).toString("base64"));

test("normalizes a valid Arabic video project", () => {
  const project = source.normalizeProject({
    title: "رحلة قطرة ماء",
    idea: "قصة تعليمية أصلية تشرح رحلة قطرة الماء عبر الطبيعة.",
    audience: "العائلة",
    language: "ar-EG",
    durationSeconds: 180,
    genre: "educational"
  });
  assert.equal(project.stage, "idea");
  assert.equal(project.rights.script, false);
  assert.equal(project.durationSeconds, 180);
});

test("rejects unsupported duration and short ideas", () => {
  assert.throws(() => source.normalizeProject({
    idea: "قصيرة", audience: "العائلة", language: "ar-EG", durationSeconds: 180
  }), /20 و3000/);
  assert.throws(() => source.normalizeProject({
    idea: "هذه فكرة فيديو تعليمية طويلة بما يكفي للاختبار.", audience: "العائلة",
    language: "ar-EG", durationSeconds: 999
  }), /مدة الفيديو/);
});

test("accepts a storyboard only within the requested duration tolerance", () => {
  const project = source.normalizeProject({
    idea: "قصة تعليمية أصلية تشرح رحلة قطرة الماء عبر الطبيعة.",
    audience: "العائلة", language: "ar-EG", durationSeconds: 180
  });
  const storyboard = source.normalizeStoryboard(project, {
    visualStyle: "رسوم ثلاثية الأبعاد دافئة",
    scenes: [
      { durationSeconds: 90, visualDescription: "قطرة ماء تتكون داخل سحابة بيضاء فوق واد أخضر." },
      { durationSeconds: 90, visualDescription: "قطرة الماء تهبط نحو نهر صاف وسط الطبيعة." }
    ]
  });
  assert.equal(storyboard.plannedDurationSeconds, 180);
  assert.equal(storyboard.promptPack[0].status, "prompt_ready_generation_not_run");
});

test("rejects storyboard duration outside tolerance", () => {
  const project = source.normalizeProject({
    idea: "قصة تعليمية أصلية تشرح رحلة قطرة الماء عبر الطبيعة.",
    audience: "العائلة", language: "ar-EG", durationSeconds: 180
  });
  assert.throws(() => source.normalizeStoryboard(project, {
    scenes: [{ durationSeconds: 20, visualDescription: "مشهد قصير." }]
  }), /80% و120%/);
});

test("bounds request body size before JSON parsing", async () => {
  const oversized = new Request("https://example.test/api/video/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idea: "x".repeat(70 * 1024) })
  });
  await assert.rejects(() => source.readJson(oversized), error => error.status === 413);
});

test("rejects malformed JSON bodies", async () => {
  const malformed = new Request("https://example.test/api/video/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{"
  });
  await assert.rejects(() => source.readJson(malformed), error => error.status === 400);
});
