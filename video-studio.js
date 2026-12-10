let csrfToken = "";
let connections = [];
let latestTrends = [];
let latestPackage = null;
let latestBrief = null;
let latestProjectId = null;
let latestVersion = null;
let uploadedImages = [];
let narrationAssetId = null;
let musicAssetId = null;
const $ = id => document.getElementById(id);
async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body) headers["Content-Type"] = "application/json";
  if (options.method && options.method !== "GET" && csrfToken) headers["X-CSRF-Token"] = csrfToken;
  const response = await fetch(path, { credentials: "include", ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || ("HTTP " + response.status));
  return data;
}
function status(id, message, error = false) { $(id).textContent = message; $(id).classList.toggle("error", error); }
function renderItems(target, items, mapper) {
  const root = $(target); root.replaceChildren();
  for (const item of items) { const node = document.createElement("div"); node.className = "item"; mapper(node, item); root.append(node); }
}
$("login").onclick = async () => {
  try {
    const result = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email: $("authEmail").value, password: $("authPassword").value }) });
    await refreshSession();
    status("authStatus", "تم تسجيل الدخول. " + (result.message || ""));
    await refreshConnections();
    await loadProjects();
  } catch(e) { status("authStatus", e.message, true); }
};
$("register").onclick = async () => {
  try {
    const result = await api("/api/auth/register", { method: "POST", body: JSON.stringify({ email: $("authEmail").value, password: $("authPassword").value }) });
    status("authStatus", result.message || "إذا كان البريد صالحًا، ستصلك رسالة تأكيد.");
  } catch(e) { status("authStatus", e.message, true); }
};
$("logout").onclick = async () => {
  try {
    await refreshSession();
    await api("/api/auth/logout", { method: "POST", body: "{}" });
    csrfToken = "";
    status("authStatus", "تم تسجيل الخروج.");
  } catch(e) { status("authStatus", e.message, true); }
};
async function refreshSession() {
  const data = await api("/api/auth/me");
  csrfToken = data.csrfToken || "";
  if (!csrfToken) throw new Error("سجّل الدخول أولًا.");
}
async function refreshConnections() {
  const data = await api("/api/youtube/connections");
  connections = data.connections || [];
  $("connection").replaceChildren(new Option("اختر قناة", ""));
  for (const c of connections) $("connection").add(new Option(c.channel_title || c.channel_id, c.id));
  $("channelList").textContent = connections.length ? connections.map(c => c.channel_title || c.channel_id).join("، ") : "لا توجد قناة متصلة حتى الآن.";
}
$("connect").onclick = async () => {
  try { await refreshSession(); const data = await api("/api/youtube/connect", { method: "POST", body: "{}" }); location.href = data.authorizationUrl; }
  catch (e) { status("channelStatus", e.message, true); }
};
$("analyzeChannel").onclick = async () => {
  try {
    await refreshSession();
    if (!$("connection").value) throw new Error("اختر قناة متصلة أولًا.");
    status("channelStatus", "جارٍ تحليل آخر فيديوهات القناة وبياناتها العامة…");
    const data = await api("/api/youtube/analysis?connectionId=" + encodeURIComponent($("connection").value));
    renderItems("channelAnalysis", [
      { title: "عدد المشتركين", value: data.channel.subscriberCount },
      { title: "عدد الفيديوهات", value: data.channel.videoCount },
      { title: "متوسط المشاهدات في العينة", value: data.averageViews },
      { title: "أكثر كلمات العناوين تكرارًا", value: (data.topTitleTerms || []).map(x => x.term).join("، ") || "لا توجد عينة كافية" }
    ], (node, item) => { const title=document.createElement("strong");title.textContent=item.title;const value=document.createElement("small");value.textContent=String(item.value);node.append(title,value); });
    status("channelStatus", "اكتمل تحليل " + data.sampleSize + " فيديو. لا يتضمن ذلك بيانات YouTube Analytics الخاصة.");
  } catch(e) { status("channelStatus", e.message, true); }
};
$("refreshChannels").onclick = async () => { try { await refreshSession(); await refreshConnections(); status("channelStatus", "تم تحديث القنوات."); } catch(e) { status("channelStatus", e.message, true); } };
$("saveProfile").onclick = async () => {
  try {
    await refreshSession();
    if (!$("connection").value) throw new Error("اربط قناة YouTube واخترها أولًا.");
    const data = {
      connectionId: $("connection").value, niche: $("niche").value, audience: $("audience").value,
      language: $("language").value, formats: [$("formats").value],
      topics: $("topics").value.split(",").map(x => x.trim()).filter(Boolean),
      avoidTopics: $("avoidTopics").value.split(",").map(x => x.trim()).filter(Boolean),
      brandVoice: $("brandVoice").value
    };
    await api("/api/video/channel-profile", { method: "POST", body: JSON.stringify(data) });
    status("profileStatus", "تم حفظ ملف القناة.");
  } catch(e) { status("profileStatus", e.message, true); }
};
$("collectTrends").onclick = async () => {
  try {
    await refreshSession(); status("trendStatus", "جارٍ الاتصال بمصادر الترند…");
    const data = await api("/api/video/trends", { method: "POST", body: JSON.stringify({ connectionId: $("connection").value || null }) });
    latestTrends = data.candidates || [];
    status("trendStatus", "تم جمع " + latestTrends.length + " نتيجة. المصادر: " + data.sources.map(s => s.source + ": " + (s.ok ? s.count : "تعذر الاتصال")).join(" — "));
    renderItems("trendList", latestTrends, (node, item) => {
      const title = document.createElement("strong"); title.textContent = item.title;
      const source = document.createElement("small"); source.textContent = item.source + " • " + item.observedAt + (item.score !== undefined ? " • تقييم الملاءمة: " + item.score + "/100" : "");
      const link = document.createElement("a"); link.href = item.sourceUrl; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "فتح المصدر"; link.className = "muted";
      node.append(title, source, link);
    });
  } catch(e) { status("trendStatus", e.message, true); }
};
$("loadIdeaPlans").onclick = async () => {
  try {
    await refreshSession();
    const data = await api("/api/video/idea-plans");
    renderItems("ideaPlanList", data.plans, (node, plan) => {
      const title = document.createElement("strong");
      title.textContent = (plan.plan_type === "weekly" ? "الخطة الأسبوعية" : "أفكار اليوم") + " • " + plan.period_start;
      node.append(title);
      for (const idea of (plan.ideas || []).slice(0, 10)) {
        const line = document.createElement("small");
        line.textContent = idea.title + " — " + idea.score + "/100";
        node.append(line);
      }
    });
    status("trendStatus", "تم تحميل " + data.plans.length + " خطة محفوظة. التحديث التلقائي يتطلب تشغيل عامل الأفكار.");
  } catch(e) { status("trendStatus", e.message, true); }
};
$("loadTrends").onclick = async () => {
  try { await refreshSession(); const data = await api("/api/video/trends"); latestTrends = data.candidates || []; renderItems("trendList", data.candidates, (node, item) => { const title=document.createElement("strong");title.textContent=item.title;const source=document.createElement("small");source.textContent=item.source_name+" • "+item.observed_at;const link=document.createElement("a");link.href=item.source_url;link.target="_blank";link.rel="noopener noreferrer";link.textContent="فتح المصدر";node.append(title,source,link); }); status("trendStatus", "تم تحميل النتائج المحفوظة."); }
  catch(e) { status("trendStatus", e.message, true); }
};
$("generate").onclick = async () => {
  latestPackage = null; $("saveProject").disabled = true; $("scriptResult").replaceChildren();
  try {
    await refreshSession();
    const brief = { topic: $("topic").value, audience: $("audience").value || "الجمهور العام", style: $("style").value, durationSeconds: Number($("duration").value), language: $("language").value, dialect: $("dialect").value, aspectRatio: $("aspect").value, factuality: "documentary" };
    latestBrief = brief; status("scriptStatus", "جارٍ طلب السكريبت من محرك Jon2 الأصلي…");
    latestPackage = await api("/api/video/script", { method: "POST", body: JSON.stringify({ brief, sources: latestTrends.slice(0, 12).map(item => ({ title: item.title, url: item.sourceUrl || item.source_url })) }) });
    const pre = document.createElement("pre"); pre.textContent = latestPackage.narration; $("scriptResult").append(pre);
    for (const scene of latestPackage.scenes) {
      const box = document.createElement("div"); box.className = "scene";
      const title = document.createElement("strong"); title.textContent = scene.id + " • " + scene.durationSeconds + " ثانية";
      const narration = document.createElement("p"); narration.textContent = scene.narration;
      const visual = document.createElement("p"); visual.textContent = "الوصف البصري: " + scene.visualPrompt;
      box.append(title, narration, visual); $("scriptResult").append(box);
    }
    status("scriptStatus", "تم إنشاء مسودة من Jon2 الأصلي. راجع النص والمشاهد والمصادر قبل الإنتاج.");
    $("saveProject").disabled = false;
  } catch(e) { status("scriptStatus", e.message, true); }
};
$("saveProject").onclick = async () => {
  try {
    await refreshSession();
    const data = await api("/api/video/projects", { method: "POST", body: JSON.stringify({ brief: latestBrief, title: latestPackage.title, connectionId: $("connection").value || null, idempotencyKey: crypto.randomUUID() }) });
    latestProjectId = data.project.id; uploadedImages = []; narrationAssetId = null; musicAssetId = null; latestVersion = null; $("renderVideo").disabled = false; $("queueUpload").disabled = true; status("scriptStatus", "تم حفظ المشروع. يمكنك الآن رفع صور المشاهد والصوت لتركيب MP4.");
    $("saveProject").disabled = true; await loadProjects();
  } catch(e) { status("scriptStatus", e.message, true); }
};
async function uploadOneAsset(file, mediaType) {
  const params = new URLSearchParams({ mediaType, rightsStatus: $("rights").value });
  const response = await fetch("/api/video/projects/" + encodeURIComponent(latestProjectId) + "/assets?" + params, {
    method: "PUT", credentials: "include", headers: { "Content-Type": file.type, "X-CSRF-Token": csrfToken }, body: file
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "فشل رفع ملف الوسائط.");
  return data.asset;
}
$("uploadAssets").onclick = async () => {
  try {
    await refreshSession();
    if (!latestProjectId) throw new Error("احفظ مشروع الفيديو أولًا.");
    const images = Array.from($("imageFiles").files || []);
    if (!images.length) throw new Error("اختر صور المشاهد أولًا.");
    status("renderStatus", "جارٍ رفع الصور والملفات الصوتية إلى التخزين الخاص…");
    for (const file of images) uploadedImages.push(await uploadOneAsset(file, "image"));
    if ($("audioFile").files[0]) narrationAssetId = (await uploadOneAsset($("audioFile").files[0], "audio")).id;
    if ($("musicFile").files[0]) musicAssetId = (await uploadOneAsset($("musicFile").files[0], "audio")).id;
    status("renderStatus", "تم رفع " + uploadedImages.length + " صورة." + (narrationAssetId ? " تم رفع التعليق الصوتي." : "") + (musicAssetId ? " تم رفع الموسيقى." : ""));
  } catch(e) { status("renderStatus", e.message, true); }
};
$("renderVideo").onclick = async () => {
  try {
    await refreshSession();
    if (!latestProjectId || !latestPackage) throw new Error("أنشئ السكريبت واحفظ المشروع أولًا.");
    if (uploadedImages.length < latestPackage.scenes.length) throw new Error("ارفع صورة لكل مشهد على الأقل وبنفس ترتيب المشاهد.");
    status("renderStatus", "جارٍ تنزيل الأصول وتشغيل FFmpeg…");
    const data = await api("/api/video/projects/" + encodeURIComponent(latestProjectId) + "/render", {
      method: "POST",
      body: JSON.stringify({
        aspectRatio: latestBrief.aspectRatio,
        scenes: latestPackage.scenes.map((scene, i) => ({ assetId: uploadedImages[i].id, durationSeconds: scene.durationSeconds })),
        narrationAssetId, musicAssetId
      })
    });
    latestVersion = data.version;
    $("queueUpload").disabled = false;
    const line = document.createElement("pre");
    line.textContent = ["تم إنتاج MP4", "المدة: " + data.render.durationSeconds + " ثانية", "الحجم: " + data.render.sizeBytes + " بايت", "SHA-256: " + latestVersion.mp4_sha256].join("\n");
    $("versionResult").replaceChildren(line);
    status("renderStatus", "اكتمل الرندر والتحقق من الملف.");
  } catch(e) { status("renderStatus", e.message, true); }
};
$("queueUpload").onclick = async () => {
  try {
    await refreshSession();
    if (!latestProjectId || !latestVersion) throw new Error("لا توجد نسخة MP4 جاهزة للمراجعة.");
    if (!$("connection").value) throw new Error("اربط قناة YouTube واخترها.");
    const approval = await api("/api/video/approvals", { method: "POST", body: JSON.stringify({ projectId: latestProjectId, sha256: latestVersion.mp4_sha256 }) });
    const publishAt = $("scheduleAt").value ? new Date($("scheduleAt").value).toISOString() : null;
    const queued = await api("/api/video/upload-queue", {
      method: "POST",
      body: JSON.stringify({
        projectId: latestProjectId, connectionId: $("connection").value, approvalId: approval.approval.id,
        sha256: latestVersion.mp4_sha256,
        metadata: { title: latestPackage.title, description: latestPackage.description, tags: latestPackage.tags, publishAt }
      })
    });
    status("uploadStatus", queued.created ? "تم اعتماد النسخة وإضافتها إلى قائمة الرفع الخاص. يلزم تشغيل عامل YouTube على الخادم لإتمام الرفع." : "هذه النسخة موجودة بالفعل في قائمة الرفع.");
    await loadUploadJobs();
  } catch(e) { status("uploadStatus", e.message, true); }
};
$("loadUploadJobs").onclick = async () => { try { await refreshSession(); await loadUploadJobs(); } catch(e) { status("uploadStatus", e.message, true); } };
async function loadUploadJobs() {
  const data = await api("/api/video/upload-jobs");
  renderItems("uploadList", data.jobs, (node, job) => {
    const title = document.createElement("strong"); title.textContent = job.status + " • " + job.privacy_status;
    const meta = document.createElement("small"); meta.textContent = "المشروع: " + job.project_id + " • " + (job.scheduled_at || "بدون جدولة") + (job.youtube_video_id ? " • YouTube ID: " + job.youtube_video_id : "");
    node.append(title, meta);
  });
}

async function loadProjects() {
  const data = await api("/api/video/projects");
  renderItems("projectList", data.projects, (node, item) => { const title=document.createElement("strong");title.textContent=item.title;const meta=document.createElement("small");meta.textContent="المشروع: "+item.status+" • المهمة: "+(item.job_status||"—")+" • "+new Date(item.created_at).toLocaleString("ar-EG");node.append(title,meta); });
}
$("loadProjects").onclick = async () => { try { await refreshSession(); await loadProjects(); } catch(e) { status("scriptStatus", e.message, true); } };
(async () => {
  if (new URLSearchParams(location.search).get("youtube") === "connected") status("channelStatus", "تم ربط قناة YouTube. حدّث القنوات.");
  try { await refreshSession(); await refreshConnections(); await loadProjects(); }
  catch(e) { status("channelStatus", e.message, true); }
})();
