import test from "node:test";
import assert from "node:assert/strict";
import { validateWorkflow } from "../automation-graph.js";

const node = (id, type = "task") => ({ id, type });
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
