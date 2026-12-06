import { json, requireOwner, requireVideoDb, readJson, OWNER_ID } from "../video/_shared.js";

export { json, requireOwner, requireVideoDb, readJson, OWNER_ID };

export const NODE_TYPES = new Set(["trigger", "idea", "script", "visuals", "voice", "render", "review", "youtube"]);
const MAX_WORKFLOW_BYTES = 60 * 1024;
const MAX_NODES = 100;
const MAX_EDGES = 300;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

export function normalizeWorkflow(input, existingId = null) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw Object.assign(new Error("بيانات سير العمل غير صالحة."), { status: 400 });
  }
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 90) : "";
  const description = typeof input.description === "string" ? input.description.trim().slice(0, 180) : "";
  if (!name) throw Object.assign(new Error("اكتب اسم سير العمل."), { status: 400 });
  if (!Array.isArray(input.nodes) || input.nodes.length < 1 || input.nodes.length > MAX_NODES) {
    throw Object.assign(new Error("يجب أن يحتوي سير العمل على عقدة واحدة إلى 100 عقدة."), { status: 400 });
  }
  if (!Array.isArray(input.edges) || input.edges.length > MAX_EDGES) {
    throw Object.assign(new Error("عدد الاتصالات أكبر من الحد المسموح."), { status: 400 });
  }

  const ids = new Set();
  const nodes = input.nodes.map((node) => {
    if (!node || typeof node !== "object" || Array.isArray(node) ||
        typeof node.id !== "string" || !ID_PATTERN.test(node.id) || ids.has(node.id) ||
        !NODE_TYPES.has(node.type)) {
      throw Object.assign(new Error("توجد عقدة بمعرّف أو نوع غير صالح."), { status: 400 });
    }
    ids.add(node.id);
    const title = typeof node.title === "string" ? node.title.trim().slice(0, 80) : "";
    const notes = typeof node.notes === "string" ? node.notes.trim().slice(0, 1200) : "";
    const x = Number(node.x), y = Number(node.y);
    const config = node.config === undefined ? {} : node.config;
    if (!title || !Number.isFinite(x) || !Number.isFinite(y) ||
        Math.abs(x) > 10000 || Math.abs(y) > 10000 ||
        !config || typeof config !== "object" || Array.isArray(config)) {
      throw Object.assign(new Error("إعدادات إحدى العقد غير صالحة."), { status: 400 });
    }
    return { id: node.id, type: node.type, title, notes, config, x, y };
  });
  if (!nodes.some(node => node.type === "trigger")) {
    throw Object.assign(new Error("يجب إضافة عقدة المُشغّل."), { status: 400 });
  }

  const adjacency = new Map(nodes.map(node => [node.id, []]));
  const indegree = new Map(nodes.map(node => [node.id, 0]));
  const edgeKeys = new Set();
  const edges = input.edges.map(edge => {
    if (!edge || typeof edge.from !== "string" || typeof edge.to !== "string" ||
        !ids.has(edge.from) || !ids.has(edge.to) || edge.from === edge.to) {
      throw Object.assign(new Error("يوجد اتصال غير صالح أو يشير إلى عقدة غير موجودة."), { status: 400 });
    }
    const key = edge.from + "->" + edge.to;
    if (edgeKeys.has(key)) throw Object.assign(new Error("يوجد اتصال مكرر."), { status: 400 });
    edgeKeys.add(key);
    adjacency.get(edge.from).push(edge.to);
    indegree.set(edge.to, indegree.get(edge.to) + 1);
    return { from: edge.from, to: edge.to };
  });

  const queue = [...indegree.entries()].filter(([, count]) => count === 0).map(([id]) => id);
  let visited = 0;
  while (queue.length) {
    const id = queue.shift();
    visited += 1;
    for (const next of adjacency.get(id)) {
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) queue.push(next);
    }
  }
  if (visited !== nodes.length) {
    throw Object.assign(new Error("المسار يحتوي على حلقة دائرية."), { status: 400 });
  }

  const workflow = {
    version: 1,
    id: existingId || (typeof input.id === "string" && ID_PATTERN.test(input.id) ? input.id : crypto.randomUUID()),
    name, description, nodes, edges,
    createdAt: typeof input.createdAt === "string" ? input.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (new TextEncoder().encode(JSON.stringify(workflow)).byteLength > MAX_WORKFLOW_BYTES) {
    throw Object.assign(new Error("حجم سير العمل أكبر من الحد المسموح."), { status: 413 });
  }
  return workflow;
}

export function validWorkflowId(value) {
  return typeof value === "string" && ID_PATTERN.test(value);
}


export function compileWorkflowPlan(input) {
  const workflow = normalizeWorkflow(input);
  const triggerNodes = workflow.nodes.filter(node => node.type === "trigger");
  if (triggerNodes.length !== 1) {
    throw Object.assign(new Error("يجب أن يحتوي المسار على مُشغّل واحد فقط."), { status: 400 });
  }
  const adjacency = new Map(workflow.nodes.map(node => [node.id, []]));
  const indegree = new Map(workflow.nodes.map(node => [node.id, 0]));
  for (const edge of workflow.edges) {
    adjacency.get(edge.from).push(edge.to);
    indegree.set(edge.to, indegree.get(edge.to) + 1);
  }
  const queue = workflow.nodes.filter(node => indegree.get(node.id) === 0).map(node => node.id);
  const ordered = [];
  while (queue.length) {
    const id = queue.shift();
    ordered.push(id);
    for (const next of adjacency.get(id)) {
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) queue.push(next);
    }
  }
  const triggerId = triggerNodes[0].id;
  const reachable = new Set([triggerId]);
  const pending = [triggerId];
  while (pending.length) {
    for (const next of adjacency.get(pending.shift()) || []) {
      if (!reachable.has(next)) { reachable.add(next); pending.push(next); }
    }
  }
  if (reachable.size !== workflow.nodes.length) {
    throw Object.assign(new Error("توجد عقد غير متصلة بمسار يبدأ من المُشغّل."), { status: 400 });
  }
  const youtubeNodes = workflow.nodes.filter(node => node.type === "youtube");
  const reviewNodes = workflow.nodes.filter(node => node.type === "review");
  const canReach = (from, target) => {
    const seen = new Set([from]), stack = [from];
    while (stack.length) {
      const current = stack.pop();
      if (current === target) return true;
      for (const next of adjacency.get(current) || []) {
        if (!seen.has(next)) { seen.add(next); stack.push(next); }
      }
    }
    return false;
  };
  const missingReviewGate = youtubeNodes.some(youtube => {
    const hasReviewPath = reviewNodes.some(review =>
      canReach(triggerId, review.id) && canReach(review.id, youtube.id)
    );
    const seenWithoutReview = new Set([triggerId]);
    const stackWithoutReview = [triggerId];
    while (stackWithoutReview.length) {
      const current = stackWithoutReview.pop();
      if (current === youtube.id) return true;
      for (const next of adjacency.get(current) || []) {
        if (reviewNodes.some(review => review.id === next)) continue;
        if (!seenWithoutReview.has(next)) {
          seenWithoutReview.add(next);
          stackWithoutReview.push(next);
        }
      }
    }
    return !hasReviewPath;
  });
  return {
    workflowId: workflow.id,
    workflowName: workflow.name,
    status: "preview_only",
    executionEnabled: false,
    orderedSteps: ordered.map((id, index) => {
      const node = workflow.nodes.find(item => item.id === id);
      return { order: index + 1, nodeId: node.id, type: node.type, title: node.title };
    }),
    safeguards: {
      humanApprovalRequired: youtubeNodes.length > 0,
      reviewGateSatisfied: youtubeNodes.length === 0 || !missingReviewGate,
      externalServicesCalled: false,
      youtubeUploadEnabled: false
    },
    warnings: [
      ...(missingReviewGate ? ["أضف عقدة مراجعة واعتماد في مسار يصل إلى YouTube."] : []),
      "هذه معاينة ترتيب فقط؛ لا يتم تشغيل أي عقدة أو استدعاء خدمة خارجية."
    ]
  };
}
