export function validateWorkflow(workflow) {
  const errors = [];
  const nodes = Array.isArray(workflow?.nodes) ? workflow.nodes : [];
  const edges = Array.isArray(workflow?.edges) ? workflow.edges : [];
  const ids = new Set();
  for (const node of nodes) {
    if (!node || typeof node.id !== "string" || !node.id) errors.push("يوجد عنصر بمعرّف غير صالح.");
    else if (ids.has(node.id)) errors.push("يوجد معرّف عقدة مكرر.");
    else ids.add(node.id);
  }
  if (nodes.length === 0) errors.push("أضف عقدة واحدة على الأقل.");
  if (nodes.length && !nodes.some(node => node.type === "trigger")) errors.push("أضف عقدة المُشغّل لتحديد بداية المسار.");
  const incoming = new Map(nodes.map(node => [node.id, 0]));
  const adjacency = new Map(nodes.map(node => [node.id, []]));
  const edgeKeys = new Set();
  for (const edge of edges) {
    if (!ids.has(edge?.from) || !ids.has(edge?.to)) {
      errors.push("يوجد اتصال يشير إلى عقدة غير موجودة.");
      continue;
    }
    if (edge.from === edge.to) {
      errors.push("لا يمكن توصيل العقدة بنفسها.");
      continue;
    }
    const key = edge.from + "->" + edge.to;
    if (edgeKeys.has(key)) {
      errors.push("يوجد اتصال مكرر بين العقدتين.");
      continue;
    }
    edgeKeys.add(key);
    incoming.set(edge.to, incoming.get(edge.to) + 1);
    adjacency.get(edge.from).push(edge.to);
  }
  const queue = [...incoming.entries()].filter(([, count]) => count === 0).map(([id]) => id);
  let visited = 0;
  while (queue.length) {
    const id = queue.shift();
    visited += 1;
    for (const next of adjacency.get(id) || []) {
      incoming.set(next, incoming.get(next) - 1);
      if (incoming.get(next) === 0) queue.push(next);
    }
  }
  if (visited !== nodes.length) errors.push("يوجد مسار دائري؛ اجعل التدفق في اتجاه واحد دون حلقات.");
  const trigger = nodes.find(node => node.type === "trigger");
  if (trigger && edges.length && !edges.some(edge => edge.from === trigger.id)) {
    errors.push("عقدة المُشغّل غير متصلة بأي خطوة تالية.");
  }
  return { valid: errors.length === 0, errors, nodeCount: nodes.length, edgeCount: edges.length };
}


export function compileLocalPreviewPlan(input) {
  const validation = validateWorkflow(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(" "));
  }
  const nodes = input.nodes;
  const edges = input.edges;
  const triggers = nodes.filter(node => node.type === "trigger");
  if (triggers.length !== 1) {
    throw new Error("يجب أن يحتوي المسار على مُشغّل واحد فقط.");
  }

  const adjacency = new Map(nodes.map(node => [node.id, []]));
  const indegree = new Map(nodes.map(node => [node.id, 0]));
  for (const edge of edges) {
    adjacency.get(edge.from).push(edge.to);
    indegree.set(edge.to, indegree.get(edge.to) + 1);
  }

  const triggerId = triggers[0].id;
  const reachable = new Set([triggerId]);
  const pending = [triggerId];
  while (pending.length) {
    const current = pending.shift();
    for (const next of adjacency.get(current) || []) {
      if (!reachable.has(next)) {
        reachable.add(next);
        pending.push(next);
      }
    }
  }
  if (reachable.size !== nodes.length) {
    throw new Error("توجد عقد غير متصلة بمسار يبدأ من المُشغّل.");
  }

  const youtubeNodes = nodes.filter(node => node.type === "youtube");
  const reviewNodes = nodes.filter(node => node.type === "review");
  for (const youtube of youtubeNodes) {
    const seen = new Set([triggerId]);
    const stack = [triggerId];
    while (stack.length) {
      const current = stack.pop();
      if (current === youtube.id) {
        throw new Error("يوجد مسار يصل إلى YouTube دون المرور بمراجعة واعتماد بشرية.");
      }
      for (const next of adjacency.get(current) || []) {
        if (reviewNodes.some(review => review.id === next) || seen.has(next)) continue;
        seen.add(next);
        stack.push(next);
      }
    }
  }

  const queue = nodes.filter(node => indegree.get(node.id) === 0).map(node => node.id);
  const ordered = [];
  while (queue.length) {
    const id = queue.shift();
    ordered.push(id);
    for (const next of adjacency.get(id) || []) {
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) queue.push(next);
    }
  }

  return {
    workflowId: input.id || null,
    workflowName: input.name || "سير عمل بدون اسم",
    status: "preview_only",
    executionEnabled: false,
    orderedSteps: ordered.map((id, index) => {
      const node = nodes.find(item => item.id === id);
      return { order: index + 1, nodeId: node.id, type: node.type, title: node.title };
    }),
    safeguards: {
      humanApprovalRequired: youtubeNodes.length > 0,
      reviewGateSatisfied: youtubeNodes.length === 0 || reviewNodes.length > 0,
      externalServicesCalled: false,
      youtubeUploadEnabled: false
    },
    warnings: [
      "هذه معاينة محلية لترتيب الخطوات فقط؛ لا يتم تشغيل أي عقدة أو استدعاء خدمة خارجية."
    ]
  };
}
