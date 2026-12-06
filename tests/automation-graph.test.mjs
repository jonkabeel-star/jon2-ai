import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { validateWorkflow, compileLocalPreviewPlan, createLocalRendererHandoff, createSampleWorkflow } from "../automation-graph.js";

const node = (id, type = "script") => ({ id, type, title: id, notes: "", config: {}, x: 0, y: 0 });
test("accepts a trigger followed by connected workflow steps", () => {
  const result = validateWorkflow({ nodes: [node("a", "trigger"), node("b"), node("c")], edges: [{ from: "a", to: "b" }, { from: "b", to: "c" }] });
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});
test("requires a trigger", () => {
  assert.match(validateWorkflow({ nodes: [node("a")], edges: [] }).errors.join(" "), /المُشغّل/);
});
test("rejects self loops and cycles", () => {
  const self = validateWorkflow({ nodes: [node("a", "trigger")], edges: [{ from: "a", to: "a" }] });
  assert.match(self.errors.join(" "), /بنفسها/);
  const cycle = validateWorkflow({ nodes: [node("a", "trigger"), node("b")], edges: [{ from: "a", to: "b" }, { from: "b", to: "a" }] });
  assert.match(cycle.errors.join(" "), /دائري/);
});
test("rejects missing endpoints and duplicate edges", () => {
  const missing = validateWorkflow({ nodes: [node("a", "trigger")], edges: [{ from: "a", to: "gone" }] });
  assert.match(missing.errors.join(" "), /غير موجودة/);
  const duplicate = validateWorkflow({ nodes: [node("a", "trigger"), node("b")], edges: [{ from: "a", to: "b" }, { from: "a", to: "b" }] });
  assert.match(duplicate.errors.join(" "), /مكرر/);
});
test("rejects duplicate node identifiers", () => {
  const result = validateWorkflow({ nodes: [node("x", "trigger"), node("x")], edges: [] });
  assert.match(result.errors.join(" "), /معرّف عقدة مكرر/);
});


test("builds an offline preview in topological order without enabling execution", () => {
  const workflow = {
    name: "فيديو",
    nodes: [node("t", "trigger"), node("r", "review"), node("y", "youtube")],
    edges: [{ from: "t", to: "r" }, { from: "r", to: "y" }]
  };
  const plan = compileLocalPreviewPlan(workflow);
  assert.deepEqual(plan.orderedSteps.map(step => step.nodeId), ["t", "r", "y"]);
  assert.equal(plan.status, "preview_only");
  assert.equal(plan.executionEnabled, false);
  assert.equal(plan.safeguards.youtubeUploadEnabled, false);
  assert.equal(plan.safeguards.reviewGateSatisfied, true);
});

test("offline preview rejects multiple triggers and disconnected nodes", () => {
  assert.throws(() => compileLocalPreviewPlan({
    nodes: [node("a", "trigger"), node("b", "trigger")], edges: []
  }), /المُشغّل مرة واحدة فقط/);
  assert.throws(() => compileLocalPreviewPlan({
    nodes: [node("a", "trigger"), node("b", "review"), node("c", "youtube")],
    edges: [{ from: "a", to: "b" }]
  }), /غير متصلة/);
});

test("offline preview rejects every path that bypasses human review before YouTube", () => {
  const workflow = {
    nodes: [node("t", "trigger"), node("r", "review"), node("y", "youtube"), node("b", "script")],
    edges: [
      { from: "t", to: "r" }, { from: "r", to: "y" },
      { from: "t", to: "b" }, { from: "b", to: "y" }
    ]
  };
  assert.throws(() => compileLocalPreviewPlan(workflow), /دون المرور بمراجعة/);
});


test("rejects unsupported node types, unsafe positions, and oversized local graphs", () => {
  const unsupported = validateWorkflow({ nodes: [node("a", "trigger"), node("b", "shell")], edges: [] });
  assert.match(unsupported.errors.join(" "), /نوع عقدة غير مدعوم/);
  const badPosition = validateWorkflow({ nodes: [{ ...node("a", "trigger"), x: Infinity }], edges: [] });
  assert.match(badPosition.errors.join(" "), /موضع إحدى العقد غير صالح/);
  const tooMany = validateWorkflow({
    nodes: [node("start", "trigger"), ...Array.from({ length: 100 }, (_, i) => node("n" + i))],
    edges: []
  });
  assert.match(tooMany.errors.join(" "), /100 عقدة/);
});

test("requires exactly one trigger before a workflow can be previewed", () => {
  const result = validateWorkflow({
    nodes: [node("a", "trigger"), node("b", "trigger")],
    edges: [{ from: "a", to: "b" }]
  });
  assert.match(result.errors.join(" "), /المُشغّل مرة واحدة فقط/);
});

test("builds a bounded local renderer handoff from configured scenes", () => {
  const workflow = {
    name: "رحلة عربية",
    nodes: [
      node("start", "trigger"),
      { ...node("script"), config: { scenes: ["المشهد الأول", "المشهد الثاني"] } },
      { ...node("visuals", "visuals"), config: {} }
    ]
  };
  const handoff = createLocalRendererHandoff(workflow);
  assert.equal(handoff.version, 1);
  assert.equal(handoff.title, "رحلة عربية");
  assert.deepEqual(handoff.scenes, ["المشهد الأول", "المشهد الثاني"]);
});

test("prefers visual scene copy and supports multiline script text", () => {
  const workflow = {
    name: "قصة",
    nodes: [
      { ...node("script"), config: { script: "سطر أول\nسطر ثانٍ" } },
      { ...node("visuals", "visuals"), config: { scenes: ["نسخة المشهد البصري"] } }
    ]
  };
  assert.deepEqual(createLocalRendererHandoff(workflow).scenes, ["نسخة المشهد البصري"]);
  workflow.nodes[1].config = {};
  assert.deepEqual(createLocalRendererHandoff(workflow).scenes, ["سطر أول", "سطر ثانٍ"]);
});

test("rejects missing, malformed, or oversized local render scenes", () => {
  assert.throws(() => createLocalRendererHandoff({ nodes: [node("script")] }), /أضف مشاهد/);
  assert.throws(() => createLocalRendererHandoff({ nodes: [{ ...node("script"), config: { scenes: [""] } }] }), /من 1 إلى 60/);
  assert.throws(() => createLocalRendererHandoff({ nodes: [{ ...node("script"), config: { scenes: ["x".repeat(1201)] } }] }), /1200 حرف/);
  assert.throws(() => createLocalRendererHandoff({ nodes: [{ ...node("script"), config: { scenes: Array(61).fill("مشهد") } }] }), /من 1 إلى 60/);
});

test("Automation Studio hands off scenes to the renderer using the shared local key", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const studioHtml = readFileSync(resolve(root, "automation-studio.html"), "utf8");
  const studioJs = readFileSync(resolve(root, "automation-studio.js"), "utf8");
  const rendererJs = readFileSync(resolve(root, "local-video-renderer.js"), "utf8");
  assert.match(studioHtml, /id="renderFromWorkflowButton"/);
  assert.match(studioHtml, /id="loadExampleButton"/);
  assert.match(studioJs, /createSampleWorkflow/);
  assert.match(studioHtml, /id="nodeScenes"/);
  assert.match(studioJs, /nodeScenesLabel/);
  assert.match(studioJs, /scenes.length > 60/);
  assert.match(studioJs, /jon2_local_renderer_handoff_v1/);
  assert.match(rendererJs, /jon2_local_renderer_handoff_v1/);
  assert.match(rendererJs, /applyWorkflowHandoff\(\);\s*updateScheduleControls\(\);\s*updateControls\(\);/);
});

test("one-click sample workflow validates and hands off Arabic scenes", () => {
  const sample = createSampleWorkflow();
  assert.equal(validateWorkflow(sample).valid, true);
  const plan = compileLocalPreviewPlan(sample);
  assert.equal(plan.executionEnabled, false);
  assert.equal(plan.safeguards.reviewGateSatisfied, true);
  assert.equal(plan.safeguards.youtubeUploadEnabled, false);
  const handoff = createLocalRendererHandoff(sample);
  assert.equal(handoff.scenes.length, 3);
  assert.ok(handoff.scenes[0].includes("صباح"));
});
