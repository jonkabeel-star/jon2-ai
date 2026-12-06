const NODE_TYPES = new Set(["trigger", "idea", "script", "visuals", "voice", "render", "review", "youtube"]);
const ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;
const MAX_NODES = 100;
const MAX_EDGES = 300;
const MAX_WORKFLOW_BYTES = 60 * 1024;

export function validateWorkflow(workflow) {
  const errors = [];
  if (!workflow || typeof workflow !== "object" || Array.isArray(workflow)) {
    return { valid: false, errors: ["بيانات سير العمل غير صالحة."], nodeCount: 0, edgeCount: 0 };
  }
  const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
  const edges = Array.isArray(workflow.edges) ? workflow.edges : [];
  if (!Array.isArray(workflow.nodes)) errors.push("قائمة العقد غير صالحة.");
  if (!Array.isArray(workflow.edges)) errors.push("قائمة الاتصالات غير صالحة.");
  if (nodes.length < 1 || nodes.length > MAX_NODES) errors.push("يجب أن يحتوي المسار على عقدة واحدة إلى 100 عقدة.");
  if (edges.length > MAX_EDGES) errors.push("عدد الاتصالات أكبر من 300 اتصال.");
  const ids = new Set();
  for (const node of nodes) {
    if (!node || typeof node !== "object" || Array.isArray(node) ||
        typeof node.id !== "string" || !ID_PATTERN.test(node.id)) {
      errors.push("يوجد عنصر بمعرّف غير صالح.");
      continue;
    }
    if (ids.has(node.id)) errors.push("يوجد معرّف عقدة مكرر.");
    ids.add(node.id);
    if (!NODE_TYPES.has(node.type)) errors.push("يوجد نوع عقدة غير مدعوم.");
    if (typeof node.title !== "string" || !node.title.trim() || node.title.length > 80) {
      errors.push("اسم إحدى العقد غير صالح.");
    }
    if (node.notes !== undefined && (typeof node.notes !== "string" || node.notes.length > 1200)) {
      errors.push("تعليمات إحدى العقد غير صالحة.");
    }
    if (!Number.isFinite(Number(node.x)) || !Number.isFinite(Number(node.y)) ||
        Math.abs(Number(node.x)) > 10000 || Math.abs(Number(node.y)) > 10000) {
      errors.push("موضع إحدى العقد غير صالح.");
    }
    if (node.config !== undefined && (!node.config || typeof node.config !== "object" || Array.isArray(node.config))) {
      errors.push("إعدادات إحدى العقد غير صالحة.");
    }
  }
  const triggers = nodes.filter(node => node?.type === "trigger");
  if (triggers.length !== 1) errors.push("يجب أن يحتوي المسار على عقدة المُشغّل مرة واحدة فقط.");
  const adjacency = new Map([...ids].map(id => [id, []]));
  const incoming = new Map([...ids].map(id => [id, 0]));
  const edgeKeys = new Set();
  for (const edge of edges) {
    if (!edge || typeof edge.from !== "string" || typeof edge.to !== "string" ||
        !ids.has(edge.from) || !ids.has(edge.to)) {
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
    adjacency.get(edge.from).push(edge.to);
    incoming.set(edge.to, incoming.get(edge.to) + 1);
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
  if (visited !== ids.size) errors.push("يوجد مسار دائري؛ اجعل التدفق في اتجاه واحد دون حلقات.");
  const trigger = triggers[0];
  if (trigger && edges.length && !edges.some(edge => edge?.from === trigger.id)) {
    errors.push("عقدة المُشغّل غير متصلة بأي خطوة تالية.");
  }
  try {
    if (new TextEncoder().encode(JSON.stringify(workflow)).byteLength > MAX_WORKFLOW_BYTES) {
      errors.push("حجم سير العمل أكبر من 60 كيلوبايت.");
    }
  } catch {
    errors.push("تعذر قراءة بيانات سير العمل.");
  }
  return { valid: errors.length === 0, errors: [...new Set(errors)], nodeCount: nodes.length, edgeCount: edges.length };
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


export function createLocalRendererHandoff(workflow) {
  if (!workflow || !Array.isArray(workflow.nodes)) {
    throw new Error("بيانات سير العمل غير صالحة.");
  }
  const scriptNode = workflow.nodes.find(node => node.type === "script");
  const visualsNode = workflow.nodes.find(node => node.type === "visuals");
  const visualScenes = visualsNode?.config?.scenes;
  const scriptScenes = scriptNode?.config?.scenes;
  let scenes;
  if (Array.isArray(visualScenes) && visualScenes.length) {
    scenes = visualScenes;
  } else if (Array.isArray(scriptScenes) && scriptScenes.length) {
    scenes = scriptScenes;
  } else {
    const scriptText = scriptNode?.config?.script ?? scriptNode?.config?.text;
    scenes = typeof scriptText === "string"
      ? scriptText.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
      : [];
  }
  if (!scenes.length) {
    throw new Error('أضف مشاهد داخل إعدادات عقدة السيناريو أو المشاهد بصيغة JSON: {"scenes":["المشهد الأول","المشهد الثاني"]}.');
  }
  if (scenes.length > 60 || scenes.some(scene =>
    typeof scene !== "string" || !scene.trim() || scene.length > 1200
  )) {
    throw new Error("يجب أن تكون المشاهد من 1 إلى 60 نصًا، وكل مشهد لا يتجاوز 1200 حرف.");
  }
  return {
    version: 1,
    title: typeof workflow.name === "string" ? workflow.name.trim().slice(0, 100) : "فيديو من Jon2",
    scenes: scenes.map(scene => scene.trim())
  };
}


export function createSampleWorkflow() {
  const nodes = [
    { id: "start", type: "trigger", title: "تشغيل يدوي", notes: "ابدأ عند الضغط على تجهيز الفيديو", config: { mode: "manual" }, x: 30, y: 50 },
    { id: "script", type: "script", title: "سيناريو القصة", notes: "مشهد واحد في كل سطر", config: { scenes: [
      "في صباح هادئ، قرر شاب أن يبدأ خطوة جديدة نحو حلمه.",
      "واجهته صعوبات كثيرة، لكنه تعلّم أن الاستمرار أهم من السرعة.",
      "ومع كل محاولة، اقترب أكثر من هدفه حتى صنع قصته بنفسه."
    ] }, x: 290, y: 50 },
    { id: "visuals", type: "visuals", title: "المشاهد البصرية", notes: "أضف صورًا اختيارية لكل مشهد داخل المُصيّر", config: {}, x: 550, y: 50 },
    { id: "voice", type: "voice", title: "التعليق الصوتي", notes: "يمكن توليد التعليق بمحرك Nabra المحلي من صفحة المُصيّر", config: { engine: "local_nabra", automatic: false }, x: 30, y: 220 },
    { id: "render", type: "render", title: "تركيب الفيديو", notes: "تركيب محلي داخل المتصفح بعد مراجعة المشاهد والصوت", config: { mode: "browser_local" }, x: 290, y: 220 },
    { id: "review", type: "review", title: "مراجعة بشرية", notes: "راجع الفيديو بنفسك قبل أي نشر", config: { required: true }, x: 550, y: 220 },
    { id: "youtube", type: "youtube", title: "YouTube — غير مفعّل", notes: "عقدة تخطيط فقط؛ لا يوجد OAuth أو رفع في هذه النسخة", config: { enabled: false, privacy: "private" }, x: 290, y: 390 }
  ];
  return {
    version: 1,
    id: null,
    name: "حكاية عربية قصيرة — نموذج",
    description: "نموذج محلي لتجربة السيناريو والتعليق وتركيب الفيديو مع بوابة مراجعة بشرية.",
    nodes,
    edges: nodes.slice(1).map((node, index) => ({ from: nodes[index].id, to: node.id }))
  };
}
