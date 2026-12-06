import { compileLocalPreviewPlan, createLocalRendererHandoff } from "./automation-graph.js";

export const LOCAL_RUN_KEY = "jon2_automation_run_v1";
const VALID_STATES = new Set(["pending", "in_progress", "completed", "skipped", "blocked", "failed"]);

export function createLocalRun(workflow, runId, timestamp = new Date().toISOString()) {
  if (typeof runId !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(runId)) {
    throw new Error("معرّف التشغيل المحلي غير صالح.");
  }
  const plan = compileLocalPreviewPlan(workflow);
  const counts = type => workflow.nodes.filter(node => node.type === type).length;
  for (const type of ["script", "voice", "render", "review", "youtube"]) {
    if (counts(type) !== 1) throw new Error("التشغيل المحلي يحتاج عقدة واحدة فقط من النوع: " + type + ".");
  }
  for (const type of ["visuals", "youtube"]) {
    if (counts(type) > 1) throw new Error("لا يدعم التشغيل المحلي أكثر من عقدة واحدة من النوع: " + type + ".");
  }
  const handoff = createLocalRendererHandoff(workflow);
  if (plan.orderedSteps.some(step => step.type === "idea")) {
    throw new Error("عقدة توليد الفكرة غير متصلة بمولّد ذكاء اصطناعي بعد. احذفها أو أدخل الفكرة يدويًا في عقدة السيناريو.");
  }
  const steps = plan.orderedSteps.map(step => {
    const state = step.type === "trigger" || step.type === "script" || step.type === "visuals"
      ? "completed"
      : step.type === "youtube" ? "blocked" : "pending";
    const detail = {
      trigger: "تم تشغيل المسار يدويًا من داخل المتصفح.",
      script: "تم التحقق من وجود نص المشاهد. لم يتم توليد النص بالذكاء الاصطناعي.",
      visuals: "سيتم استخدام بطاقات نصية؛ الصور الاختيارية يضيفها المستخدم.",
      voice: "بانتظار توليد الصوت المحلي أو تخطيه صراحةً.",
      render: "بانتظار تركيب ملف الفيديو محليًا.",
      review: "بانتظار اكتمال تركيب الفيديو ومشاهدته بالكامل.",
      youtube: "محجوبة: ربط OAuth والرفع الرسمي غير منفذين."
    }[step.type] || "هذه العقدة غير مدعومة في التنفيذ المحلي الحالي.";
    return {
      nodeId: step.nodeId,
      type: step.type,
      title: step.title,
      state,
      detail,
      updatedAt: timestamp
    };
  });
  return {
    version: 1,
    id: runId,
    workflowName: handoff.title,
    status: "in_progress",
    startedAt: timestamp,
    updatedAt: timestamp,
    steps,
    output: null,
    approval: null,
    safeguards: { networkUpload: false, youtubeUpload: false, humanReviewRequired: true }
  };
}

export function transitionLocalRun(run, type, nextState, detail, timestamp = new Date().toISOString()) {
  if (!run || run.version !== 1 || !Array.isArray(run.steps) || !VALID_STATES.has(nextState)) {
    throw new Error("سجل التشغيل المحلي غير صالح.");
  }
  if (type === "youtube" && (nextState !== "completed" || !run.approval?.approved || !/^[A-Za-z0-9_-]{11}$/.test(String(detail || "")))) {
    throw new Error("رفع YouTube محجوب حتى اكتمال مراجعة بشرية صريحة وعودة معرّف فيديو صالح من YouTube.");
  }
  const step = run.steps.find(item => item.type === type);
  if (!step) throw new Error("الخطوة المطلوبة غير موجودة في سجل التشغيل.");
  if (step.state === "completed" || step.state === "skipped" ||
      (step.state === "blocked" && type !== "youtube")) {
    throw new Error("لا يمكن تغيير حالة هذه الخطوة بعد إغلاقها.");
  }
  if (type === "render" && nextState === "completed") {
    const voice = run.steps.find(item => item.type === "voice");
    if (voice && !["completed", "skipped"].includes(voice.state)) {
      throw new Error("ولّد التعليق الصوتي أو تخطّه صراحةً قبل تركيب الفيديو.");
    }
  }
  if (type === "youtube" && nextState === "completed") {
    run.youtube = { videoId: String(detail), uploadedAt: timestamp, approval: "human_reviewed" };
    if (run.output) {
      run.output.youtubeVideoId = String(detail);
      run.output.uploadedAt = timestamp;
      run.output.localOnly = false;
    }
    detail = "تم رفع الفيديو إلى YouTube بعد موافقة المالك. معرّف الفيديو: " + String(detail);
  }
  if (type === "review" && nextState === "completed") {
    const render = run.steps.find(item => item.type === "render");
    if (!render || render.state !== "completed") {
      throw new Error("لا يمكن اعتماد الفيديو قبل اكتمال تركيبه.");
    }
    run.approval = { approved: true, approvedAt: timestamp, method: "explicit_local_user_action" };
  }
  step.state = nextState;
  step.detail = String(detail || "").slice(0, 500);
  step.updatedAt = timestamp;
  run.updatedAt = timestamp;
  if (nextState === "failed") run.status = "failed";
  else if (run.steps.some(item => item.state === "failed")) run.status = "failed";
  else if (run.steps.some(item => item.state === "pending" || item.state === "in_progress")) run.status = "in_progress";
  else if (run.steps.some(item => item.state === "blocked")) run.status = "awaiting_external_setup";
  else run.status = "completed";
  return run;
}

export function invalidateLocalRunStep(run, type, detail, timestamp = new Date().toISOString()) {
  if (!run || run.version !== 1 || !Array.isArray(run.steps)) {
    throw new Error("سجل التشغيل المحلي غير صالح.");
  }
  const step = run.steps.find(item => item.type === type);
  const render = run.steps.find(item => item.type === "render");
  if (!step || !["voice"].includes(type) || step.state !== "completed" || render?.state !== "pending") {
    throw new Error("لا يمكن إعادة فتح هذه الخطوة بعد بدء تركيب الفيديو.");
  }
  step.state = "pending";
  step.detail = String(detail || "تغيّر نص المشاهد؛ يلزم تحديث التعليق الصوتي.").slice(0, 500);
  step.updatedAt = timestamp;
  run.updatedAt = timestamp;
  run.status = "in_progress";
  return run;
}
