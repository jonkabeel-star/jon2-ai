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
