import { validateWorkflow, compileLocalPreviewPlan, createLocalRendererHandoff, createSampleWorkflow } from "./automation-graph.js";
import { createLocalRun, LOCAL_RUN_KEY } from "./automation-runner-core.js";

const $ = selector => document.querySelector(selector);
const TYPE_INFO = {
  trigger: ["المُشغّل", "◷"], idea: ["توليد فكرة", "✦"], script: ["كتابة السيناريو", "✎"],
  visuals: ["تجهيز المشاهد", "▧"], voice: ["التعليق الصوتي", "♫"], render: ["تركيب الفيديو", "▶"],
  review: ["مراجعة واعتماد", "✓"], youtube: ["YouTube", "▷"]
};
const STORAGE_KEY = "jon2_automation_workflow_v1";
const LOCAL_RENDERER_HANDOFF_KEY = "jon2_local_renderer_handoff_v1";
const workflow = { version: 1, id: null, name: "فيديو يومي تلقائي", description: "إنشاء فيديو ومراجعته ثم تجهيزه للنشر", nodes: [], edges: [] };
let selectedId = null;
let connectFrom = null;
let drag = null;
let sequence = 0;

function makeId() {
  return globalThis.crypto?.randomUUID?.() || "node-" + Date.now().toString(36) + "-" + (++sequence);
}
function nodeById(id) { return workflow.nodes.find(node => node.id === id); }
function setStatus(message) { $("#saveState").textContent = message; }
function addNode(type) {
  if (!TYPE_INFO[type]) return;
  const offset = workflow.nodes.length;
  const node = { id: makeId(), type, title: TYPE_INFO[type][0], notes: "", config: {}, x: 70 + (offset % 3) * 250, y: 55 + Math.floor(offset / 3) * 150 };
  workflow.nodes.push(node);
  selectedId = node.id;
  render();
  setStatus("تغييرات غير محفوظة");
}
function render() {
  const layer = $("#nodeLayer");
  layer.replaceChildren();
  for (const node of workflow.nodes) {
    const el = document.createElement("article");
    el.className = "flow-node" + (node.id === selectedId ? " selected" : "") + (node.id === connectFrom ? " connect-source" : "");
    el.dataset.id = node.id;
    el.style.left = node.x + "px";
    el.style.top = node.y + "px";
    const [typeName, symbol] = TYPE_INFO[node.type];
    el.innerHTML = '<span class="port in"></span><span class="port out"></span><div class="node-head"><span class="node-symbol"></span><b></b></div><div class="node-type"></div><div class="node-notes"></div>';
    el.querySelector(".node-symbol").textContent = symbol;
    el.querySelector(".node-head b").textContent = node.title;
    el.querySelector(".node-type").textContent = typeName;
    el.querySelector(".node-notes").textContent = node.notes || "اضغط لتكوين هذه الخطوة";
    el.addEventListener("pointerdown", event => startDrag(event, node, el));
    el.addEventListener("click", event => {
      event.stopPropagation();
      if (connectFrom && connectFrom !== node.id) {
        addEdge(connectFrom, node.id);
        connectFrom = null;
      } else {
        selectedId = node.id;
      }
      render();
    });
    layer.append(el);
  }
  $("#emptyCanvas").hidden = workflow.nodes.length > 0;
  $("#nodeCount").textContent = workflow.nodes.length;
  $("#edgeCount").textContent = workflow.edges.length + " اتصال";
  drawEdges();
  renderInspector();
}
function drawEdges() {
  const svg = $("#edgeLayer");
  svg.replaceChildren();
  svg.setAttribute("viewBox", "0 0 1100 760");
  for (const edge of workflow.edges) {
    const from = nodeById(edge.from), to = nodeById(edge.to);
    if (!from || !to) continue;
    const x1 = from.x, y1 = from.y + 45, x2 = to.x + 190, y2 = to.y + 45;
    const mid = (x1 + x2) / 2;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "#6e8ac2");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("stroke-linecap", "round");
    svg.append(path);
  }
}
function addEdge(from, to) {
  if (workflow.edges.some(edge => edge.from === from && edge.to === to)) return;
  workflow.edges.push({ from, to });
  setStatus("تغييرات غير محفوظة");
}
function renderInspector() {
  const node = nodeById(selectedId);
  $("#inspectorEmpty").hidden = !!node;
  $("#nodeForm").hidden = !node;
  if (!node) return;
  $("#nodeTitle").value = node.title;
  $("#nodeNotes").value = node.notes;
  const sceneEditorVisible = node.type === "script" || node.type === "visuals";
  $("#nodeScenesLabel").hidden = !sceneEditorVisible;
  $("#nodeScenes").hidden = !sceneEditorVisible;
  const configuredScenes = Array.isArray(node.config?.scenes)
    ? node.config.scenes
    : typeof node.config?.script === "string" ? node.config.script.split(/\r?\n/)
    : typeof node.config?.text === "string" ? node.config.text.split(/\r?\n/) : [];
  $("#nodeScenes").value = configuredScenes.join("\n");
  $("#nodeConfig").value = JSON.stringify(node.config || {}, null, 2);
}
function startDrag(event, node, element) {
  if (event.target.classList.contains("port")) return;
  if (connectFrom) return;
  drag = { id: node.id, startX: event.clientX, startY: event.clientY, x: node.x, y: node.y, element };
  element.setPointerCapture?.(event.pointerId);
  element.addEventListener("pointermove", moveDrag);
  element.addEventListener("pointerup", stopDrag, { once: true });
}
function moveDrag(event) {
  if (!drag) return;
  const node = nodeById(drag.id);
  if (!node) return;
  node.x = Math.max(8, drag.x + event.clientX - drag.startX);
  node.y = Math.max(8, drag.y + event.clientY - drag.startY);
  drag.element.style.left = node.x + "px";
  drag.element.style.top = node.y + "px";
  drawEdges();
}
function stopDrag() {
  if (!drag) return;
  drag.element.removeEventListener("pointermove", moveDrag);
  drag = null;
  setStatus("تغييرات غير محفوظة");
}
function validate() {
  const result = validateWorkflow(workflow);
  const box = $("#validationResult");
  $("#validationDot").style.background = result.valid ? "var(--cyan)" : "var(--red)";
  box.replaceChildren();
  const heading = document.createElement("b");
  heading.className = result.valid ? "ok" : "bad";
  heading.textContent = result.valid ? "البنية سليمة مبدئيًا" : "يحتاج المسار إلى تعديل";
  box.append(heading);
  const list = document.createElement("ul");
  const messages = result.valid ? ["تم التحقق من وجود المُشغّل وصحة الاتصالات وعدم وجود حلقات.", "هذا فحص بنيوي فقط؛ لا يعني أن الخدمات أو التنفيذ الخلفي جاهزان."] : result.errors;
  for (const message of messages) { const li = document.createElement("li"); li.textContent = message; list.append(li); }
  box.append(list);
}
async function refreshCloudWorkflows() {
  const select = $("#savedWorkflows");
  select.replaceChildren(new Option("جارٍ تحميل المسارات...", ""));
  try {
    const response = await fetch("/api/automation/workflows", { credentials: "same-origin", headers: { Accept: "application/json" } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "تعذر تحميل المسارات");
    select.replaceChildren(new Option("اختر مسارًا محفوظًا", ""));
    for (const item of data.workflows || []) {
      const option = new Option(item.name + " — " + item.status, item.id);
      select.append(option);
    }
    setStatus("تم تحميل قائمة المسارات من الحساب");
  } catch (error) {
    select.replaceChildren(new Option("تعذر تحميل المسارات", ""));
    setStatus(error.message || "تعذر الاتصال بالحساب");
  }
}
async function saveCloud() {
  workflow.name = $("#workflowName").value.trim() || "سير عمل بدون اسم";
  workflow.description = $("#workflowDescription").value.trim();
  const check = validateWorkflow(workflow);
  if (!check.valid) { validate(); alert("أصلح أخطاء المسار قبل الحفظ على الحساب."); return; }
  const isUpdate = Boolean(workflow.id);
  const url = isUpdate ? "/api/automation/workflows/" + encodeURIComponent(workflow.id) : "/api/automation/workflows";
  setStatus("جارٍ الحفظ على الحساب...");
  try {
    const response = await fetch(url, {
      method: isUpdate ? "PUT" : "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(workflow)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "تعذر حفظ المسار");
    Object.assign(workflow, data.workflow);
    setStatus("تم الحفظ على حساب المالك");
    await refreshCloudWorkflows();
    $("#savedWorkflows").value = workflow.id;
  } catch (error) {
    setStatus("لم يتم الحفظ على الحساب");
    alert(error.message + "\nاحتفظ بنسخة JSON محلية إذا أردت.");
  }
}
async function loadCloudWorkflow() {
  const id = $("#savedWorkflows").value;
  if (!id) { alert("اختر مسارًا من القائمة أولًا."); return; }
  try {
    const response = await fetch("/api/automation/workflows/" + encodeURIComponent(id), { credentials: "same-origin", headers: { Accept: "application/json" } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "تعذر تحميل المسار");
    const incoming = data.workflow;
    workflow.id = incoming.id;
    workflow.name = incoming.name;
    workflow.description = incoming.description || "";
    workflow.nodes = incoming.nodes;
    workflow.edges = incoming.edges;
    $("#workflowName").value = workflow.name;
    $("#workflowDescription").value = workflow.description;
    selectedId = null; connectFrom = null; render();
    setStatus("تم تحميل المسار من الحساب");
  } catch (error) { alert(error.message); }
}
async function archiveCloudWorkflow() {
  const id = $("#savedWorkflows").value;
  if (!id) { alert("اختر مسارًا من القائمة أولًا."); return; }
  if (!confirm("سيتم أرشفة المسار وإخفاؤه من القائمة. هل تريد المتابعة؟")) return;
  try {
    const response = await fetch("/api/automation/workflows/" + encodeURIComponent(id), {
      method: "DELETE",
      credentials: "same-origin",
      headers: { Accept: "application/json" }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "تعذرت أرشفة المسار");
    if (workflow.id === id) workflow.id = null;
    setStatus("تمت أرشفة المسار");
    await refreshCloudWorkflows();
  } catch (error) {
    setStatus("لم تتم الأرشفة");
    alert(error.message || "تعذر الاتصال بالحساب");
  }
}

function saveLocal() {
  workflow.id = null;
  workflow.name = $("#workflowName").value.trim() || "سير عمل بدون اسم";
  workflow.description = $("#workflowDescription").value.trim();
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(workflow)); setStatus("تم حفظ المسودة على هذا الجهاز"); }
  catch { setStatus("تعذر الحفظ المحلي في هذا المتصفح"); alert("تعذر الوصول إلى التخزين المحلي. صدّر JSON للاحتفاظ بنسخة من المسار."); }
}
function downloadJson() {
  workflow.name = $("#workflowName").value.trim() || "سير عمل بدون اسم";
  workflow.description = $("#workflowDescription").value.trim();
  const blob = new Blob([JSON.stringify(workflow, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = "jon2-workflow.json"; link.click();
  URL.revokeObjectURL(url);
}
function importJson(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      if (parsed?.version !== 1 || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) throw new Error("invalid");
      const check = validateWorkflow(parsed);
      if (!check.valid) throw new Error(check.errors.join(" "));
      workflow.id = null;
      workflow.name = String(parsed.name || "سير عمل مستورد");
      workflow.description = String(parsed.description || "");
      workflow.nodes = parsed.nodes.map(node => ({ ...node, x: Number(node.x) || 20, y: Number(node.y) || 20 }));
      workflow.edges = parsed.edges.map(edge => ({ from: edge.from, to: edge.to }));
      $("#workflowName").value = workflow.name;
      $("#workflowDescription").value = workflow.description;
      selectedId = null; connectFrom = null; render(); setStatus("تم استيراد المسودة — احفظها");
    } catch (error) { alert("تعذر استيراد الملف: " + (error.message || "صيغة غير صالحة")); }
  };
  reader.readAsText(file);
}

function appendAiMessage(role, text) {
  const chat = $("#aiChat");
  const item = document.createElement("div");
  item.className = "ai-message " + role;
  const name = document.createElement("b");
  name.textContent = role === "user" ? "أنت" : "Jon2";
  const body = document.createElement("span");
  body.textContent = text;
  item.append(name, body);
  chat.append(item);
  chat.scrollTop = chat.scrollHeight;
}
function relayoutWorkflow() {
  workflow.nodes.forEach((node, index) => {
    node.x = 50 + (index % 3) * 250;
    node.y = 45 + Math.floor(index / 3) * 155;
  });
}
function insertStage(type, title, notes, afterType) {
  if (workflow.nodes.some(node => node.type === type)) return false;
  const node = { id: makeId(), type, title, notes, config: type === "youtube" ? { enabled: false, privacy: "private" } : {}, x: 50, y: 45 };
  workflow.nodes.push(node);
  const previous = workflow.nodes.find(item => item.type === afterType);
  if (previous) {
    const outgoing = workflow.edges.filter(edge => edge.from === previous.id);
    workflow.edges = workflow.edges.filter(edge => edge.from !== previous.id);
    workflow.edges.push({ from: previous.id, to: node.id });
    for (const edge of outgoing) workflow.edges.push({ from: node.id, to: edge.to });
  }
  else {
    const trigger = workflow.nodes.find(item => item.type === "trigger");
    if (trigger && trigger.id !== node.id) workflow.edges.push({ from: trigger.id, to: node.id });
  }
  relayoutWorkflow();
  return true;
}
function removeStage(type) {
  const removed = workflow.nodes.filter(node => node.type === type);
  if (!removed.length) return false;
  const ids = new Set(removed.map(node => node.id));
  const incoming = workflow.edges.filter(edge => ids.has(edge.to) && !ids.has(edge.from)).map(edge => edge.from);
  const outgoing = workflow.edges.filter(edge => ids.has(edge.from) && !ids.has(edge.to)).map(edge => edge.to);
  workflow.nodes = workflow.nodes.filter(node => !ids.has(node.id));
  workflow.edges = workflow.edges.filter(edge => !ids.has(edge.from) && !ids.has(edge.to));
  for (const from of incoming) for (const to of outgoing) {
    if (from !== to && !workflow.edges.some(edge => edge.from === from && edge.to === to)) workflow.edges.push({ from, to });
  }
  if (ids.has(selectedId)) selectedId = null;
  relayoutWorkflow();
  return true;
}
function normalizeArabic(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[ًٌٍَُِّْـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[،؛؟!.,:()[\]{}"'`]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function firstMatch(text, patterns) {
  for (const [pattern, value] of patterns) if (pattern.test(text)) return value;
  return "";
}
function parseVideoRequest(raw) {
  const text = normalizeArabic(raw);
  const durationMatch = text.match(/(\d{1,3})\s*(دقيقه|دقايق|دقائق|ثانيه|ثواني|ساعه|ساعات)/);
  const duration = durationMatch ? Number(durationMatch[1]) : 0;
  const unit = durationMatch ? durationMatch[2] : "";
  const topicMatch = text.match(/(?:عن|حول|بخصوص|موضوعه|موضوع الفيديو)\s+(.+?)(?=\s+(?:مدته|لمده|مده|باللهجه|بالفصحي|للاطفال|للطلاب|للجمهور|على يوتيوب|لليوتيوب|باسلوب|بشكل|عمودي|افقي)|$)/);
  const audience = firstMatch(text, [
    [/للاطفال|للاطفال الصغار|للصغار/, "أطفال"],
    [/للطلاب|للطلبة|للمدرسه|للتعليم/, "طلاب"],
    [/للمبتدئين/, "مبتدئون"],
    [/للمحترفين/, "محترفون"],
    [/للعائلات/, "عائلات"]
  ]);
  const dialect = firstMatch(text, [
    [/مصري|بالعاميه المصريه|باللهجه المصريه|عاميه/, "ar-EG"],
    [/فصحي|بالعربيه الفصحي|عربي فصيح/, "ar"],
    [/خليجي/, "ar-Gulf"],
    [/شامي|سوري|لبناني/, "ar-Shami"]
  ]);
  const style = firstMatch(text, [
    [/وثائقي|وثائقيه/, "documentary"],
    [/تعليمي|شرح|تعليميه/, "educational"],
    [/كوميدي|كوميديا|مضحك/, "comedy"],
    [/قصصي|قصه|حكايه/, "story"],
    [/تسويقي|اعلاني|اعلان/, "marketing"],
    [/اخباري|اخبار/, "news"],
    [/سينمائي|سينمائيه/, "cinematic"]
  ]);
  const format = firstMatch(text, [
    [/عمودي|راسي|shorts|ريلز|reels|تيك توك/, "vertical"],
    [/افقي|يوتيوب طويل|فيديو طويل/, "horizontal"]
  ]);
  const platform = /يوتيوب|youtube/.test(text) ? "youtube" : /تيك توك|tiktok/.test(text) ? "tiktok" : /انستجرام|انستغرام|instagram|ريلز|reels/.test(text) ? "instagram" : "";
  const wants = {
    research: /بحث|مصادر|مراجع|تحقق من المعلومات|ابحث/.test(text),
    script: /سيناريو|سكريبت|نص|قصه|حوار|اكتب/.test(text),
    visuals: /صور|مشاهد|لقطات|صور متحركه|بصري/.test(text),
    voice: /صوت|تعليق|راوي|موسيقي|موسيقى/.test(text),
    subtitles: /ترجمه|ترجمه|كابشن|ترجمه مكتوبه|subtitles/.test(text),
    publish: /انشر|نشر|ارفع|رفع|يوتيوب|youtube/.test(text)
  };
  const remove = /احذف|شيل|الغ|بدون|من غير|لا اريد|مش عايز|مش عاوز|remove|delete/.test(text);
  const topic = topicMatch ? topicMatch[1].trim().slice(0, 180) : "";
  return {
    raw: String(raw).slice(0, 4000),
    normalized: text.slice(0, 4000),
    topic,
    duration: duration ? { value: duration, unit: /ثاني/.test(unit) ? "seconds" : /ساع/.test(unit) ? "hours" : "minutes" } : null,
    audience, dialect, style, format, platform, wants, remove
  };
}
function makeWorkflowStages(brief) {
  const stages = [
    ["trigger", "بدء المشروع", "مشروع جديد — لن يبدأ أي نشر دون مراجعتك"],
    ...(brief.wants.research ? [["idea", "البحث والتحقق", "جمع معلومات ومراجع موثوقة قبل كتابة المحتوى"]] : [["idea", "الفكرة والجمهور", "تحديد الفكرة والهدف والجمهور من وصفك"]]),
    ["script", "كتابة السيناريو", "إعداد مقدمة وتسلسل مشاهد وحوار وخاتمة وفق موجز المشروع"],
    ["visuals", "الصور والمشاهد", "إعداد وصف بصري ولقطات متسقة لكل مشهد"],
    ["voice", "الصوت والتعليق", "تجهيز نص الراوي وخيارات الصوت والموسيقى المرخصة"],
    ["render", "تركيب الفيديو", "ترتيب المشاهد والصوت والترجمة وفق المدة والتنسيق المطلوبين"],
    ["review", "المراجعة والاعتماد", "مراجعة الجودة والحقوق والمحتوى قبل النشر"],
    ...(brief.wants.publish ? [["youtube", "تجهيز النشر", "إعداد بيانات المنصة — الرفع يحتاج ربط الحساب وموافقة صريحة"]] : [])
  ];
  return stages.map(([type, title, notes], index) => ({
    id: makeId(), type, title, notes,
    config: {
      ...(type === "trigger" ? { mode: "manual" } : {}),
      ...(type === "review" ? { required: true } : {}),
      ...(type === "youtube" ? { enabled: false, privacy: "private" } : {}),
      ...(type === "script" || type === "visuals" || type === "voice" || type === "render" ? { brief } : {}),
      ...(type === "render" && brief.duration ? { targetDuration: brief.duration.value, durationUnit: brief.duration.unit } : {}),
      ...(type === "render" && brief.format ? { format: brief.format } : {}),
      ...(type === "render" && brief.wants.subtitles ? { subtitles: true } : {}),
      ...(type === "script" && brief.dialect ? { language: brief.dialect, dialect: brief.dialect === "ar-EG" ? "مصري" : brief.dialect === "ar" ? "فصحى" : brief.dialect } : {}),
      ...(type === "script" && brief.style ? { style: brief.style } : {}),
      ...(type === "script" && brief.audience ? { audience: brief.audience } : {})
    },
    x: 50 + (index % 3) * 250, y: 45 + Math.floor(index / 3) * 155
  }));
}
function applyWorkflowEdit(prompt) {
  const brief = parseVideoRequest(prompt);
  const text = brief.normalized;
  const remove = brief.remove;
  let changed = false;
  if (/ترجمه|كابشن|subtitles/.test(text)) {
    const render = workflow.nodes.find(node => node.type === "render");
    if (render) { render.config = { ...(render.config || {}), subtitles: !remove }; changed = true; }
  }
  if (/بحث|مصادر|مراجع/.test(text)) {
    const idea = workflow.nodes.find(node => node.type === "idea");
    if (idea) { idea.title = remove ? "الفكرة والجمهور" : "البحث والتحقق"; idea.notes = remove ? "تحديد الفكرة والجمهور" : "جمع معلومات ومراجع موثوقة قبل كتابة المحتوى"; changed = true; }
  }
  const stagePatterns = [
    ["voice", /صوت|تعليق|راوي|موسيقي|موسيقى/, "الصوت والتعليق", "تجهيز نص الراوي والصوت المناسب", "script"],
    ["visuals", /صور|مشاهد|لقطات|بصري/, "الصور والمشاهد", "إعداد وصف بصري لكل لقطة", "script"],
    ["youtube", /يوتيوب|youtube|نشر|انشر|ارفع/, "تجهيز YouTube", "إعداد العنوان والوصف — النشر يتطلب ربط القناة وموافقتك", "review"]
  ];
  for (const [type, pattern, title, notes, after] of stagePatterns) if (pattern.test(text)) {
    if (remove) changed = removeStage(type) || changed;
    else changed = insertStage(type, title, notes, after) || changed;
  }
  const script = workflow.nodes.find(node => node.type === "script");
  if (script && brief.dialect) { script.config = { ...(script.config || {}), language: brief.dialect, dialect: brief.dialect }; changed = true; }
  if (script && brief.audience) { script.config = { ...(script.config || {}), audience: brief.audience }; changed = true; }
  if (script && brief.style) { script.config = { ...(script.config || {}), style: brief.style }; changed = true; }
  const render = workflow.nodes.find(node => node.type === "render");
  if (render && brief.duration) { render.config = { ...(render.config || {}), targetDuration: brief.duration.value, durationUnit: brief.duration.unit }; changed = true; }
  if (render && brief.format) { render.config = { ...(render.config || {}), format: brief.format }; changed = true; }
  if (brief.topic) {
    for (const node of workflow.nodes) if (["idea", "script", "visuals"].includes(node.type)) {
      node.config = { ...(node.config || {}), topic: brief.topic };
    }
    changed = true;
  }
  if (!changed) return false;
  workflow.id = null;
  workflow.description = "تحديث موجز المشروع بناءً على طلبك: " + prompt.slice(0, 180);
  $("#workflowDescription").value = workflow.description;
  connectFrom = null; render(); validate();
  setStatus("تم تحديث إعدادات المشروع محليًا");
  appendAiMessage("assistant", "حدّثت إعدادات المشروع. التغيير محفوظ كمسودة محلية؛ راجع التفاصيل قبل التشغيل. محرك الفهم الحالي محلي وليس نموذجًا لغويًا متصلًا.");
  return true;
}
let lastSubmittedPrompt = "";
let lastSubmittedAt = 0;
function buildWorkflowFromPrompt(rawPrompt) {
  const prompt = rawPrompt.trim();
  if (!prompt) { $("#aiPrompt").focus(); return; }
  const normalizedSubmission = normalizeArabic(prompt);
  const now = Date.now();
  if (normalizedSubmission === lastSubmittedPrompt && now - lastSubmittedAt < 2500) return;
  lastSubmittedPrompt = normalizedSubmission;
  lastSubmittedAt = now;
  appendAiMessage("user", prompt);
  if (workflow.nodes.length && applyWorkflowEdit(prompt)) { $("#aiPrompt").value = ""; return; }
  const brief = parseVideoRequest(prompt);
  const stages = makeWorkflowStages(brief);
  workflow.id = null;
  workflow.name = brief.topic ? "فيديو عن " + brief.topic.slice(0, 48) : prompt.length > 64 ? prompt.slice(0, 61) + "…" : prompt;
  workflow.description = [
    brief.topic ? "الموضوع: " + brief.topic : "الموضوع: يحتاج تحديدًا",
    brief.duration ? "المدة: " + brief.duration.value + " " + (brief.duration.unit === "seconds" ? "ثانية" : brief.duration.unit === "hours" ? "ساعة" : "دقيقة") : "",
    brief.audience ? "الجمهور: " + brief.audience : "",
    brief.dialect ? "اللغة: " + (brief.dialect === "ar-EG" ? "المصرية" : brief.dialect === "ar" ? "الفصحى" : brief.dialect) : "",
    brief.style ? "الأسلوب: " + brief.style : "",
    brief.format ? "التنسيق: " + (brief.format === "vertical" ? "عمودي" : "أفقي") : "",
    brief.platform ? "المنصة: " + brief.platform : ""
  ].filter(Boolean).join(" — ");
  workflow.nodes = stages;
  workflow.edges = workflow.nodes.slice(1).map((node, index) => ({ from: workflow.nodes[index].id, to: node.id }));
  $("#workflowName").value = workflow.name;
  $("#workflowDescription").value = workflow.description;
  selectedId = null; connectFrom = null;
  render(); validate();
  setStatus("تم استخراج موجز المشروع وبناء مسودة محلية");
  const details = [
    brief.topic ? "الموضوع " + brief.topic : "الموضوع لم يُحدد بوضوح",
    brief.duration ? "المدة " + brief.duration.value + " " + brief.duration.unit : "المدة غير محددة",
    brief.audience ? "الجمهور " + brief.audience : "",
    brief.dialect ? "اللهجة " + brief.dialect : "",
    brief.style ? "الأسلوب " + brief.style : "",
    brief.format ? "التنسيق " + brief.format : ""
  ].filter(Boolean).join("، ");
  appendAiMessage("assistant", "استخرجت موجزًا للمشروع: " + details + ". جهّزت مسودة مراحل مترابطة. هذه مرحلة فهم محلي منظمة؛ لا تُنشئ بعد سيناريو نهائيًا أو صورًا مولدة، ولا تتصل بنموذج Jon2 الأصلي.");
  $("#aiPrompt").value = "";
}
$("#aiBuildButton").addEventListener("click", () => buildWorkflowFromPrompt($("#aiPrompt").value));
$("#aiPrompt").addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); buildWorkflowFromPrompt($("#aiPrompt").value); }
});
document.querySelectorAll("[data-prompt]").forEach(button => button.addEventListener("click", () => {
  $("#aiPrompt").value = button.dataset.prompt;
  buildWorkflowFromPrompt(button.dataset.prompt);
}));
$("#nodeLibrary").addEventListener("click", event => {
  const button = event.target.closest("[data-type]");
  if (button) addNode(button.dataset.type);
});
$("#nodeForm").addEventListener("submit", event => {
  event.preventDefault();
  const node = nodeById(selectedId); if (!node) return;
  let config;
  try { config = JSON.parse($("#nodeConfig").value || "{}"); }
  catch { alert("إعدادات JSON غير صحيحة."); return; }
  if (!config || Array.isArray(config) || typeof config !== "object") { alert("يجب أن تكون الإعدادات كائن JSON."); return; }
  if (node.type === "script" || node.type === "visuals") {
    const scenes = $("#nodeScenes").value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (scenes.length > 60 || scenes.some(scene => scene.length > 1200)) {
      alert("الحد الأقصى 60 مشهدًا، وبحد أقصى 1200 حرف لكل مشهد.");
      return;
    }
    if (scenes.length) config.scenes = scenes;
    else delete config.scenes;
  }
  node.title = $("#nodeTitle").value.trim() || TYPE_INFO[node.type][0];
  node.notes = $("#nodeNotes").value.trim(); node.config = config;
  render(); setStatus("تغييرات غير محفوظة");
});
$("#deleteNodeButton").addEventListener("click", () => {
  if (!selectedId) return;
  workflow.nodes = workflow.nodes.filter(node => node.id !== selectedId);
  workflow.edges = workflow.edges.filter(edge => edge.from !== selectedId && edge.to !== selectedId);
  selectedId = null; render(); setStatus("تغييرات غير محفوظة");
});
$("#loadExampleButton").addEventListener("click", () => {
  if (workflow.nodes.length && !confirm("سيتم استبدال المسار الحالي بالنموذج الجاهز. هل تريد المتابعة؟")) return;
  Object.assign(workflow, createSampleWorkflow());
  $("#workflowName").value = workflow.name;
  $("#workflowDescription").value = workflow.description;
  selectedId = null;
  connectFrom = null;
  render();
  validate();
  setStatus("تم تحميل نموذج القصة العربية. يمكنك تعديل المشاهد أو تجهيز الفيديو مباشرة.");
});
$("#connectButton").addEventListener("click", () => {
  if (!selectedId) { alert("حدد العقدة الأولى من مساحة العمل أولًا."); return; }
  connectFrom = selectedId;
  $("#canvasHint").textContent = "اختر العقدة الثانية لإتمام الاتصال";
  render();
});
$("#validateButton").addEventListener("click", validate);
$("#previewPlanButton").addEventListener("click", () => {
  workflow.name = $("#workflowName").value.trim() || "سير عمل بدون اسم";
  workflow.description = $("#workflowDescription").value.trim();
  try {
    const plan = compileLocalPreviewPlan(workflow);
    const steps = plan.orderedSteps.map(step => step.order + ". " + step.title + " (" + step.type + ")").join("\n");
    const warnings = plan.warnings.join("\n");
    alert("معاينة محلية فقط — لا يوجد تشغيل فعلي ولا اتصال بخدمات خارجية\n\n" + steps + "\n\n" + warnings);
    setStatus("اكتملت المعاينة المحلية دون تسجيل دخول أو تشغيل");
  } catch (error) {
    setStatus("المسار يحتاج إلى تعديل");
    validate();
    alert(error.message || "تعذرت معاينة المسار.");
  }
});
$("#renderFromWorkflowButton").addEventListener("click", () => {
  workflow.name = $("#workflowName").value.trim() || "فيديو من Jon2";
  workflow.description = $("#workflowDescription").value.trim();
  try {
    compileLocalPreviewPlan(workflow);
    const runId = "run-" + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + "-" + (++sequence));
    const run = createLocalRun(workflow, runId);
    const handoff = { ...createLocalRendererHandoff(workflow), run };
    localStorage.setItem(LOCAL_RUN_KEY, JSON.stringify(run));
    localStorage.setItem(LOCAL_RENDERER_HANDOFF_KEY, JSON.stringify(handoff));
    setStatus("بدأ التشغيل المحلي " + run.id + "؛ جارٍ فتح مُصيّر الفيديو");
    window.location.href = "./local-video-renderer.html";
  } catch (error) {
    setStatus("تعذر تجهيز الفيديو من هذا المسار");
    alert(error.message || "تحقق من ربط العقد وإعدادات السيناريو.");
  }
});
$("#saveButton").addEventListener("click", saveLocal);
$("#cloudSaveButton").addEventListener("click", saveCloud);
$("#refreshWorkflows").addEventListener("click", refreshCloudWorkflows);
$("#loadWorkflow").addEventListener("click", loadCloudWorkflow);
$("#archiveWorkflow").addEventListener("click", archiveCloudWorkflow);
$("#exportButton").addEventListener("click", downloadJson);
$("#importButton").addEventListener("click", () => $("#importFile").click());
$("#importFile").addEventListener("change", event => { if (event.target.files?.[0]) importJson(event.target.files[0]); event.target.value = ""; });
$("#clearButton").addEventListener("click", () => {
  if (!confirm("هل تريد مسح كل العقد والاتصالات؟")) return;
  workflow.nodes = []; workflow.edges = []; selectedId = null; connectFrom = null; render(); setStatus("مسار فارغ — لم يتم حفظه بعد");
});
$("#workflowName").addEventListener("input", () => setStatus("تغييرات غير محفوظة"));
$("#workflowDescription").addEventListener("input", () => setStatus("تغييرات غير محفوظة"));
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  if (saved?.version === 1 && Array.isArray(saved.nodes) && Array.isArray(saved.edges) && validateWorkflow(saved).valid) {
    workflow.name = saved.name || workflow.name; workflow.description = saved.description || "";
    workflow.id = typeof saved.id === "string" ? saved.id : null; workflow.nodes = saved.nodes; workflow.edges = saved.edges;
    $("#workflowName").value = workflow.name; $("#workflowDescription").value = workflow.description;
  }
} catch { /* Ignore unavailable or malformed local storage; the editor remains usable. */ }
render();


document.querySelectorAll(".studio-stage-button").forEach(button => button.addEventListener("click", () => {
  const type = button.dataset.stage;
  if (!TYPE_INFO[type]) return;
  const existing = workflow.nodes.find(node => node.type === type);
  if (existing) {
    selectedId = existing.id;
    render();
  } else {
    addNode(type);
  }
  const details = document.querySelector(".workflow-details");
  if (details) details.open = true;
  document.querySelector(".workflow-details")?.scrollIntoView({ behavior: "smooth", block: "start" });
  setStatus("تم فتح خطوة " + TYPE_INFO[type][0] + " — أضف المحتوى وراجع الإعدادات");
}));

document.querySelectorAll("[data-tool-prompt]").forEach(button => button.addEventListener("click", () => {
  const prompt = $("#aiPrompt");
  prompt.value = button.dataset.toolPrompt + (prompt.value.trim() ? " — " + prompt.value.trim() : "");
  prompt.focus();
  prompt.scrollIntoView({ behavior: "smooth", block: "center" });
}));
