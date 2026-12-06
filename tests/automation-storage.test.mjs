import test from "node:test";
import assert from "node:assert/strict";
import { normalizeWorkflow } from "../functions/api/automation/_shared.js";

const valid = () => ({
  name: "فيديو يومي",
  description: "مسار تجريبي",
  nodes: [
    { id: "start", type: "trigger", title: "تشغيل", notes: "", config: {}, x: 10, y: 10 },
    { id: "script", type: "script", title: "سيناريو", notes: "", config: {}, x: 200, y: 10 }
  ],
  edges: [{ from: "start", to: "script" }]
});

test("normalizes a valid workflow and preserves stable ID on update", () => {
  const first = normalizeWorkflow(valid());
  assert.equal(first.nodes.length, 2);
  assert.equal(first.edges.length, 1);
  const updated = normalizeWorkflow({ ...valid(), id: first.id }, first.id);
  assert.equal(updated.id, first.id);
});

test("rejects workflows without trigger and invalid edge references", () => {
  const noTrigger = valid();
  noTrigger.nodes[0].type = "script";
  assert.throws(() => normalizeWorkflow(noTrigger), /المُشغّل/);
  const badEdge = valid();
  badEdge.edges[0].to = "missing";
  assert.throws(() => normalizeWorkflow(badEdge), /اتصال غير صالح/);
});

test("rejects cycles, duplicate identifiers and unsupported node types", () => {
  const cycle = valid();
  cycle.edges.push({ from: "script", to: "start" });
  assert.throws(() => normalizeWorkflow(cycle), /حلقة دائرية/);
  const duplicate = valid();
  duplicate.nodes[1].id = "start";
  assert.throws(() => normalizeWorkflow(duplicate), /معرّف أو نوع غير صالح/);
  const unsupported = valid();
  unsupported.nodes[1].type = "run_shell";
  assert.throws(() => normalizeWorkflow(unsupported), /معرّف أو نوع غير صالح/);
});

test("rejects oversized or malformed node settings", () => {
  const bad = valid();
  bad.nodes[1].config = [];
  assert.throws(() => normalizeWorkflow(bad), /إعدادات إحدى العقد غير صالحة/);
  const large = valid();
  large.nodes[1].notes = "x".repeat(1201);
  const normalized = normalizeWorkflow(large);
  assert.equal(normalized.nodes[1].notes.length, 1200);
});
