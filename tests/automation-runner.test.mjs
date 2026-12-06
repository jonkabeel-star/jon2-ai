import test from "node:test";
import assert from "node:assert/strict";
import { createSampleWorkflow } from "../automation-graph.js";
import { createLocalRun, transitionLocalRun, invalidateLocalRunStep } from "../automation-runner-core.js";

test("creates a local run with honest node states and blocked publishing", () => {
  const run = createLocalRun(createSampleWorkflow(), "run-test-0001", "2026-12-06T12:00:00.000Z");
  assert.equal(run.status, "in_progress");
  assert.equal(run.safeguards.networkUpload, false);
  assert.equal(run.safeguards.youtubeUpload, false);
  assert.equal(run.steps.find(step => step.type === "trigger").state, "completed");
  assert.equal(run.steps.find(step => step.type === "script").state, "completed");
  assert.equal(run.steps.find(step => step.type === "voice").state, "pending");
  assert.equal(run.steps.find(step => step.type === "review").state, "pending");
  assert.equal(run.steps.find(step => step.type === "youtube").state, "blocked");
});

test("requires explicit voice completion or skip before rendering", () => {
  const run = createLocalRun(createSampleWorkflow(), "run-test-0002");
  assert.throws(() => transitionLocalRun(run, "render", "completed", "done"), /ولّد التعليق الصوتي/);
  transitionLocalRun(run, "voice", "skipped", "تم التخطي بطلب المستخدم");
  transitionLocalRun(run, "render", "completed", "تم إنتاج ملف فيديو محلي");
  assert.equal(run.steps.find(step => step.type === "render").state, "completed");
});

test("requires rendered video before human review approval", () => {
  const run = createLocalRun(createSampleWorkflow(), "run-test-0003");
  assert.throws(() => transitionLocalRun(run, "review", "completed", "approved"), /قبل اكتمال تركيبه/);
  transitionLocalRun(run, "voice", "skipped", "صامت");
  transitionLocalRun(run, "render", "completed", "تم");
  transitionLocalRun(run, "review", "completed", "تمت مشاهدة الفيديو واعتماده", "2026-12-06T12:10:00.000Z");
  assert.equal(run.approval.approved, true);
  assert.equal(run.approval.method, "explicit_local_user_action");
  assert.equal(run.steps.find(step => step.type === "youtube").state, "blocked");
  assert.equal(run.status, "awaiting_external_setup");
});

test("blocks YouTube until review approval and accepts only a real video ID after approval", () => {
  const run = createLocalRun(createSampleWorkflow(), "run-test-0004");
  assert.throws(() => transitionLocalRun(run, "youtube", "completed", "dQw4w9WgXcQ"), /مراجعة بشرية/);
  transitionLocalRun(run, "voice", "skipped", "صامت");
  transitionLocalRun(run, "render", "completed", "تم");
  transitionLocalRun(run, "review", "completed", "تمت المشاهدة");
  run.output = { localOnly: true };
  assert.throws(() => transitionLocalRun(run, "youtube", "completed", "not-a-valid-id"), /معرّف فيديو صالح/);
  transitionLocalRun(run, "youtube", "completed", "dQw4w9WgXcQ");
  assert.equal(run.youtube.videoId, "dQw4w9WgXcQ");
  assert.equal(run.output.localOnly, false);
  assert.equal(run.output.youtubeVideoId, "dQw4w9WgXcQ");
  assert.equal(run.status, "completed");
});

test("rejects unsupported idea-generation nodes instead of pretending to generate", () => {
  const workflow = createSampleWorkflow();
  workflow.nodes.push({ id: "idea", type: "idea", title: "فكرة", notes: "", config: {}, x: 0, y: 500 });
  workflow.edges.push({ from: "youtube", to: "idea" });
  assert.throws(() => createLocalRun(workflow, "run-test-0005"), /مولّد ذكاء اصطناعي/);
});

test("invalidates stale narration when scene text changes before rendering", () => {
  const run = createLocalRun(createSampleWorkflow(), "run-test-0006");
  transitionLocalRun(run, "voice", "completed", "تم توليد WAV");
  invalidateLocalRunStep(run, "voice", "تغيّر النص ويجب إعادة توليد الصوت");
  assert.equal(run.steps.find(step => step.type === "voice").state, "pending");
  assert.throws(() => invalidateLocalRunStep(run, "voice", "غير مسموح"), /لا يمكن إعادة فتح/);
});

test("rejects duplicate execution nodes rather than silently ignoring one", () => {
  const workflow = createSampleWorkflow();
  workflow.nodes.push({ id: "script-extra", type: "script", title: "سيناريو إضافي", notes: "", config: { scenes: ["مشهد إضافي"] }, x: 0, y: 600 });
  workflow.edges.push({ from: "youtube", to: "script-extra" });
  assert.throws(() => createLocalRun(workflow, "run-test-0007"), /عقدة واحدة فقط/);
});
