import { createRenderPlan, fitImage, chooseRecordingMimeType } from "./local-video-renderer-core.js";
import { LOCAL_RUN_KEY, transitionLocalRun, invalidateLocalRunStep } from "./automation-runner-core.js";

const $ = id => document.getElementById(id);
const state = { files: [], busy: false, voiceBusy: false, downloadUrl: null, generatedAudioBlob: null, generatedAudioUrl: null, voiceFrame: null, localRun: null, reviewPlaybackCompleted: false, outputBlob: null, youtubeConnected: false, youtubeStatusLoaded: false, uploadBusy: false, uploadSessionId: null, uploadFingerprint: null };
const canvas = $("preview");
const context = canvas.getContext("2d", { alpha: false });
const setStatus = message => { $("status").textContent = message; };
const HANDOFF_KEY = "jon2_local_renderer_handoff_v1";
const UPLOAD_SESSION_KEY = "jon2_youtube_upload_session_v1";

function saveUploadSession() {
  if (!state.uploadSessionId || !state.uploadFingerprint) return;
  try { localStorage.setItem(UPLOAD_SESSION_KEY, JSON.stringify({ sessionId: state.uploadSessionId, fingerprint: state.uploadFingerprint })); } catch { /* The active page can still resume in memory. */ }
}

function clearUploadSession() {
  state.uploadSessionId = null;
  state.uploadFingerprint = null;
  try { localStorage.removeItem(UPLOAD_SESSION_KEY); } catch { /* The session is already cleared in memory. */ }
}

function saveLocalRun() {
  if (!state.localRun) return;
  localStorage.setItem(LOCAL_RUN_KEY, JSON.stringify(state.localRun));
  renderRunPanel();
  updateControls();
}

function renderRunPanel() {
  const panel = $("workflowRunPanel");
  if (!panel || !state.localRun) return;
  panel.hidden = false;
  $("workflowRunName").textContent = "المسار: " + state.localRun.workflowName + " — رقم التشغيل: " + state.localRun.id;
  const labels = { pending: "بانتظار التنفيذ", in_progress: "قيد التنفيذ", completed: "اكتملت", skipped: "تم التخطي", blocked: "محجوبة", failed: "فشلت" };
  const list = $("workflowRunSteps");
  list.replaceChildren();
  for (const step of state.localRun.steps) {
    const item = document.createElement("li");
    item.dataset.state = step.state;
    const title = document.createElement("b");
    title.textContent = step.title + " — " + (labels[step.state] || step.state);
    const detail = document.createElement("small");
    detail.textContent = step.detail;
    item.append(title, detail);
    list.append(item);
  }
  const voice = state.localRun.steps.find(step => step.type === "voice");
  $("skipVoiceBtn").hidden = !voice || !["pending", "failed"].includes(voice.state);
  $("skipVoiceBtn").disabled = state.busy || state.voiceBusy;
  const review = state.localRun.steps.find(step => step.type === "review");
  $("approveReviewBtn").hidden = !review || review.state !== "pending";
  $("approveReviewBtn").disabled = !state.reviewPlaybackCompleted || state.busy;
  $("workflowRunStatus").textContent = "حالة التشغيل: " + state.localRun.status;
  const uploadedId = state.localRun.youtube?.videoId;
  $("youtubeGateStatus").textContent = uploadedId
    ? "تم رفع الفيديو إلى YouTube بعد موافقة المالك. المعرّف: " + uploadedId
    : state.localRun.approval?.approved
      ? "تم اعتماد الفيديو بعد المراجعة. يلزم ربط القناة ثم الضغط على زر الرفع يدويًا."
      : "YouTube محجوب حتى اكتمال مراجعة الفيديو وموافقة المالك.";
  if (uploadedId && /^[A-Za-z0-9_-]{11}$/.test(uploadedId)) {
    $("youtubeVideoLink").href = "https://www.youtube.com/watch?v=" + uploadedId;
    $("youtubeVideoLink").textContent = "فتح الفيديو المرفوع على YouTube";
    $("youtubeVideoLink").hidden = false;
  }
  updateYoutubeControls();
}

function updateRunStep(type, status, detail, timestamp) {
  if (!state.localRun) return;
  transitionLocalRun(state.localRun, type, status, detail, timestamp);
  saveLocalRun();
}

function localDateTimeValue(date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function updateScheduleControls() {
  const scheduled = $("youtubePublishMode").value === "scheduled";
  $("youtubePublishAtWrap").hidden = !scheduled;
  if (scheduled) $("youtubePrivacy").value = "private";
  $("youtubePrivacy").disabled = scheduled;
}

function updateYoutubeControls() {
  const panel = $("youtubeUploadPanel");
  if (!panel) return;
  const approved = Boolean(state.localRun?.approval?.approved);
  const uploaded = Boolean(state.localRun?.youtube?.videoId);
  const selectedFile = $("youtubeVideoFile")?.files?.[0];
  const hasVideo = Boolean(selectedFile || state.outputBlob);
  $("connectYoutubeBtn").hidden = state.youtubeConnected;
  $("disconnectYoutubeBtn").hidden = !state.youtubeConnected;
  $("uploadYoutubeBtn").disabled = !state.youtubeConnected || !approved || !hasVideo || state.uploadBusy || uploaded;
  if (!state.localRun) $("uploadYoutubeBtn").disabled = true;
}

async function checkYoutubeConnection() {
  try {
    const response = await fetch("/api/youtube/status", {
      credentials: "same-origin",
      headers: { Accept: "application/json" }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const reason = response.status === 401 ? "سجّل دخول المالك أولًا." :
        response.status === 503 ? "إعداد OAuth أو قاعدة البيانات غير مكتمل في Preview." :
        data.error || "تعذر التحقق من اتصال YouTube.";
      $("youtubeConnectionStatus").textContent = reason;
      state.youtubeConnected = false;
    } else {
      state.youtubeConnected = data.connected === true;
      $("youtubeConnectionStatus").textContent = state.youtubeConnected
        ? "قناة YouTube متصلة. لا يتم رفع أي فيديو إلا عند ضغطك على زر الرفع."
        : "لا توجد قناة متصلة. اربط قناتك للمتابعة.";
    }
  } catch {
    $("youtubeConnectionStatus").textContent = "تعذر الاتصال بخدمة ربط YouTube.";
    state.youtubeConnected = false;
  }
  state.youtubeStatusLoaded = true;
  updateYoutubeControls();
}

function xhrUploadRequest(sessionId, file, start, end, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", "/api/youtube/upload-chunk?sessionId=" + encodeURIComponent(sessionId), true);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("Content-Range", "bytes " + start + "-" + end + "/" + file.size);
    xhr.upload.onprogress = event => {
      if (event.lengthComputable && onProgress) onProgress(start + event.loaded, file.size);
    };
    xhr.onload = () => {
      const data = (() => { try { return JSON.parse(xhr.responseText || "{}"); } catch { return {}; } })();
      if (xhr.status >= 200 && xhr.status < 300) resolve({ status: xhr.status, ...data });
      else reject(new Error(data.error || "تعذر رفع جزء الفيديو (HTTP " + xhr.status + ")."));
    };
    xhr.onerror = () => reject(new Error("انقطع الاتصال أثناء رفع جزء من الفيديو."));
    xhr.ontimeout = () => reject(new Error("انتهت مهلة رفع جزء الفيديو."));
    xhr.timeout = 120000;
    xhr.send(file.slice(start, end + 1));
  });
}

async function xhrQueryUploadStatus(sessionId) {
  const response = await fetch("/api/youtube/upload-status", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ sessionId })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "تعذر التحقق من حالة جلسة الرفع.");
  return data;
}

function parseUploadedVideo(response) {
  return response?.complete === true && typeof response.videoId === "string" &&
    /^[A-Za-z0-9_-]{11}$/.test(response.videoId) ? { id: response.videoId } : null;
}

function nextUploadedByte(range) {
  const match = typeof range === "string" ? range.match(/^bytes=0-(\\d+)$/) : null;
  return match ? Number(match[1]) + 1 : null;
}

async function uploadYoutubeResumable(sessionId, file, onProgress) {
  const chunkSize = 8 * 1024 * 1024;
  let offset = 0;
  let retries = 0;
  const initialStatus = await xhrQueryUploadStatus(sessionId);
  const initialComplete = parseUploadedVideo(initialStatus);
  if (initialComplete) return initialComplete;
  offset = nextUploadedByte(initialStatus.range) ?? 0;
  if (onProgress) onProgress(offset, file.size);

  while (offset < file.size && retries < 6) {
    const start = offset;
    const end = Math.min(start + chunkSize, file.size) - 1;
    try {
      const response = await xhrUploadRequest(sessionId, file, start, end, onProgress);
      const completed = parseUploadedVideo(response);
      if (completed) return completed;
      const serverOffset = nextUploadedByte(response.range);
      const nextOffset = serverOffset === null ? offset : serverOffset;
      if (nextOffset <= offset) {
        retries += 1;
        await new Promise(resolve => setTimeout(resolve, Math.min(1000 * (2 ** (retries - 1)), 8000)));
      } else {
        offset = nextOffset;
        retries = 0;
      }
    } catch (error) {
      retries += 1;
      if (retries >= 6) throw error;
      try {
        const status = await xhrQueryUploadStatus(sessionId);
        const completed = parseUploadedVideo(status);
        if (completed) return completed;
        const serverOffset = nextUploadedByte(status.range);
        if (serverOffset !== null) offset = serverOffset;
      } catch (statusError) {
        if (statusError.message.includes("انتهت صلاحية") || statusError.message.includes("جلسة الرفع غير موجودة")) throw statusError;
      }
      await new Promise(resolve => setTimeout(resolve, Math.min(1000 * (2 ** (retries - 1)), 8000)));
    }
  }
  if (offset >= file.size) {
    const status = await xhrQueryUploadStatus(sessionId);
    const completed = parseUploadedVideo(status);
    if (completed) return completed;
  }
  throw new Error("لم يكتمل رفع الفيديو. يمكنك إعادة المحاولة باستخدام جلسة الرفع الحالية.");
}

async function uploadReviewedVideo() {
  if (state.uploadBusy || !state.localRun?.approval?.approved) return;
  const selectedFile = $("youtubeVideoFile").files?.[0];
  const file = selectedFile || (state.outputBlob
    ? new File([state.outputBlob], state.localRun.output?.fileName || ("jon2-video-output." + (state.outputBlob.type.includes("mp4") ? "mp4" : "webm")), { type: state.outputBlob.type || "video/webm" })
    : null);
  if (!file || !file.size || (!file.type.startsWith("video/") && file.type !== "application/octet-stream")) {
    $("youtubeUploadStatus").textContent = "اختر ملف فيديو صالحًا.";
    return;
  }
  if ($("youtubeMadeForKids").value === "" || $("youtubeSyntheticMedia").value === "") {
    $("youtubeUploadStatus").textContent = "حدد إجابة جمهور الأطفال والإفصاح عن المحتوى الاصطناعي قبل الرفع.";
    return;
  }
  const scheduled = $("youtubePublishMode").value === "scheduled";
  const privacyStatus = scheduled ? "private" : $("youtubePrivacy").value;
  let publishAt = "";
  if (scheduled) {
    const selectedDate = new Date($("youtubePublishAt").value);
    if (!Number.isFinite(selectedDate.getTime()) || selectedDate.getTime() < Date.now() + 15 * 60 * 1000) {
      $("youtubeUploadStatus").textContent = "اختر موعدًا صالحًا بعد 15 دقيقة على الأقل.";
      return;
    }
    if (!confirm("سيبقى الفيديو خاصًا حتى " + selectedDate.toLocaleString() + " ثم ينشره YouTube تلقائيًا. هل تؤكد الجدولة؟")) return;
    publishAt = selectedDate.toISOString();
  }
  const publishApproval = privacyStatus === "public" && confirm("تأكيد أخير: سيتم نشر هذا الفيديو للعامة على قناتك. هل توافق؟");
  if (privacyStatus === "public" && !publishApproval) {
    $("youtubeUploadStatus").textContent = "تم إلغاء النشر العام.";
    return;
  }
  if (!confirm("هل تريد رفع الفيديو الآن إلى قناة YouTube المتصلة؟")) return;

  const metadata = {
    title: $("youtubeTitle").value.trim(),
    description: $("youtubeDescription").value,
    runId: state.localRun.id,
    tags: $("youtubeTags").value.split(",").map(tag => tag.trim()).filter(Boolean),
    privacyStatus,
    publishAt,
    scheduleApproval: scheduled,
    publishApproval,
    selfDeclaredMadeForKids: $("youtubeMadeForKids").value === "true",
    containsSyntheticMedia: $("youtubeSyntheticMedia").value === "true",
    mimeType: file.type || "application/octet-stream",
    fileSize: file.size
  };
  const fingerprint = JSON.stringify({ name: file.name, size: file.size, type: file.type, metadata });
  state.uploadBusy = true;
  $("youtubeUploadProgress").value = 0;
  $("youtubeUploadStatus").textContent = "جارٍ تجهيز جلسة رفع آمنة...";
  updateYoutubeControls();
  try {
    if (!state.uploadSessionId || state.uploadFingerprint !== fingerprint) {
      const response = await fetch("/api/youtube/upload-session", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(metadata)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || typeof data.sessionId !== "string") throw new Error(data.error || "تعذر إنشاء جلسة الرفع.");
      state.uploadSessionId = data.sessionId;
      state.uploadFingerprint = fingerprint;
      saveUploadSession();
    }
    $("youtubeUploadStatus").textContent = "جارٍ رفع الفيديو إلى YouTube. اترك الصفحة مفتوحة حتى يكتمل النقل...";
    const result = await uploadYoutubeResumable(state.uploadSessionId, file, (loaded, total) => {
      $("youtubeUploadProgress").value = Math.min(99, Math.round(loaded / total * 100));
    });
    $("youtubeUploadProgress").value = 100;
    updateRunStep("youtube", "completed", result.id);
    if (state.localRun.youtube && publishAt) { state.localRun.youtube.publishAt = publishAt; saveLocalRun(); }
    clearUploadSession();
    const link = $("youtubeVideoLink");
    link.href = "https://www.youtube.com/watch?v=" + result.id;
    link.textContent = "فتح الفيديو المرفوع على YouTube";
    link.hidden = false;
    $("youtubeUploadStatus").textContent = publishAt
      ? "اكتمل الرفع. الفيديو خاص الآن ومجدول للنشر في " + new Date(publishAt).toLocaleString() + "."
      : "اكتمل الرفع. حالة العرض على YouTube: " + privacyStatus + ".";
  } catch (error) {
    if ((error.message || "").includes("انتهت صلاحية جلسة الرفع") || (error.message || "").includes("جلسة الرفع غير موجودة")) clearUploadSession();
    $("youtubeUploadStatus").textContent = error.message || "تعذر رفع الفيديو.";
  } finally {
    state.uploadBusy = false;
    updateYoutubeControls();
  }
}

function applyWorkflowHandoff() {
  try {
    const raw = localStorage.getItem(HANDOFF_KEY);
    if (!raw) return;
    const handoff = JSON.parse(raw);
    if (handoff?.version !== 1 || !Array.isArray(handoff.scenes) ||
        handoff.scenes.length < 1 || handoff.scenes.length > 60 ||
        handoff.scenes.some(scene => typeof scene !== "string" || !scene.trim() || scene.length > 1200)) {
      throw new Error("بيانات المشاهد المستلمة غير صالحة.");
    }
    $("title").value = typeof handoff.title === "string" ? handoff.title.slice(0, 100) : "فيديو من Jon2";
    $("youtubeTitle").value = $("title").value;
    const storedRun = handoff.run || JSON.parse(localStorage.getItem(LOCAL_RUN_KEY) || "null");
    if (storedRun?.version === 1 && Array.isArray(storedRun.steps)) {
      state.localRun = storedRun;
      saveLocalRun();
    }
    $("sceneText").value = handoff.scenes.join("\n");
    localStorage.removeItem(HANDOFF_KEY);
    setStatus("تم استلام " + handoff.scenes.length + " مشهدًا من Automation Studio. راجعها ثم ابدأ التركيب.");
  } catch (error) {
    setStatus(error.message || "تعذر استلام مشاهد سير العمل.");
  }
}
const revoke = url => { if (url) URL.revokeObjectURL(url); };

function sceneCaptions() {
  return $("sceneText").value.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 60);
}

function sceneCount() {
  return Math.max(state.files.length, sceneCaptions().length);
}

function clearGeneratedAudio() {
  const hadGeneratedAudio = Boolean(state.generatedAudioBlob);
  state.generatedAudioBlob = null;
  revoke(state.generatedAudioUrl);
  state.generatedAudioUrl = null;
  const player = $("generatedVoicePlayer");
  player.pause();
  player.removeAttribute("src");
  player.load();
  player.hidden = true;
  if (hadGeneratedAudio && state.localRun) {
    const voice = state.localRun.steps.find(step => step.type === "voice");
    if (voice?.state === "completed") {
      try { invalidateLocalRunStep(state.localRun, "voice", "تغيّر نص المشاهد؛ يجب تحديث التعليق الصوتي."); saveLocalRun(); } catch { /* A started render locks narration inputs. */ }
    }
  }
}

async function getVoiceRuntimeWindow() {
  if (state.voiceFrame?.contentWindow &&
      typeof state.voiceFrame.contentWindow.JON2_TTS_GENERATE_TEXT === "function") {
    return state.voiceFrame.contentWindow;
  }
  if (!state.voiceFrame) {
    const frame = document.createElement("iframe");
    frame.title = "Jon2 local Arabic voice runtime";
    frame.hidden = true;
    frame.src = "./voice-runtime-bridge.html";
    const loaded = new Promise((resolve, reject) => {
      frame.addEventListener("load", resolve, { once: true });
      frame.addEventListener("error", () => reject(new Error("تعذر فتح جسر محرك الصوت المحلي.")), { once: true });
    });
    document.body.append(frame);
    state.voiceFrame = frame;
    await loaded;
  }
  const frame = state.voiceFrame;
  return await new Promise((resolve, reject) => {
    const started = Date.now();
    const check = () => {
      try {
        const runtime = frame.contentWindow;
        if (typeof runtime?.JON2_TTS_GENERATE_TEXT === "function") {
          resolve(runtime);
          return;
        }
      } catch {
        reject(new Error("تعذر الوصول الآمن إلى محرك الصوت المحلي."));
        return;
      }
      if (Date.now() - started > 30000) {
        reject(new Error("انتهت مهلة تجهيز واجهة محرك الصوت. أعد تحميل الصفحة وحاول مرة أخرى."));
        return;
      }
      setTimeout(check, 200);
    };
    check();
  });
}

async function generateLocalNarration() {
  if (state.voiceBusy || state.busy) return;
  const scenes = sceneCaptions();
  if (!scenes.length) {
    setStatus("اكتب المشاهد أولًا قبل توليد التعليق الصوتي.");
    return;
  }
  const narration = scenes.join("\n");
  if (narration.length > 4000) {
    setStatus("نص التعليق يتجاوز حد محرك الصوت المحلي البالغ 4000 حرف. قسّمه إلى مقاطع أقصر.");
    return;
  }
  state.voiceBusy = true;
  $("generateVoiceBtn").disabled = true;
  clearGeneratedAudio();
  setStatus("جارٍ تجهيز محرك الصوت العربي المحلي. قد يستغرق تحميل النموذج بعض الوقت في أول مرة...");
  try {
    const runtime = await getVoiceRuntimeWindow();
    const result = await runtime.JON2_TTS_GENERATE_TEXT(narration);
    if (!result?.wav || typeof result.wav.arrayBuffer !== "function" || result.wav.size <= 44) {
      throw new Error("لم يُنتج محرك الصوت ملف WAV صالحًا.");
    }
    state.generatedAudioBlob = result.wav;
    if (state.localRun) updateRunStep("voice", "completed", "تم توليد ملف WAV محليًا بمحرك Nabra.");
    state.generatedAudioUrl = URL.createObjectURL(result.wav);
    const player = $("generatedVoicePlayer");
    player.src = state.generatedAudioUrl;
    player.hidden = false;
    player.load();
    setStatus("تم توليد التعليق الصوتي محليًا. استمع إليه وراجع مدته قبل تركيب الفيديو.");
  } catch (error) {
    clearGeneratedAudio();
    setStatus(error.message || "تعذر توليد التعليق الصوتي المحلي.");
  } finally {
    state.voiceBusy = false;
    updateControls();
  }
}

function drawProgress(sceneIndex, total) {
  const w = canvas.width, h = canvas.height;
  context.fillStyle = "#5de5dc";
  context.fillRect(w * .055, h - h * .055, w * .89 * ((sceneIndex + 1) / total), Math.max(4, h * .006));
  context.direction = "ltr";
  context.textAlign = "left";
  context.font = Math.round(w * .014) + "px Arial";
  context.fillStyle = "#fff";
  context.fillText((sceneIndex + 1) + " / " + total, w * .055, h - h * .075);
}

function drawCover(image, title, caption, sceneIndex, total) {
  const w = canvas.width, h = canvas.height;
  const crop = fitImage(image.naturalWidth || image.width, image.naturalHeight || image.height, w, h);
  context.fillStyle = "#05080e";
  context.fillRect(0, 0, w, h);
  context.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
  const shade = context.createLinearGradient(0, h * .48, 0, h);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(1, "rgba(0,0,0,.82)");
  context.fillStyle = shade;
  context.fillRect(0, 0, w, h);
  context.fillStyle = "#fff";
  context.textAlign = "right";
  context.direction = "rtl";
  context.shadowColor = "#000";
  context.shadowBlur = 8;
  context.font = "bold " + Math.round(w * .035) + "px Arial";
  context.fillText(title, w - w * .055, h - h * (caption ? .17 : .11), w * .88);
  if (caption) {
    context.font = "bold " + Math.round(w * .026) + "px Arial";
    context.fillText(caption, w - w * .055, h - h * .09, w * .88);
  }
  context.shadowBlur = 0;
  drawProgress(sceneIndex, total);
}

function drawTextScene(title, caption, sceneIndex, total) {
  const w = canvas.width, h = canvas.height;
  const gradient = context.createLinearGradient(0, 0, w, h);
  gradient.addColorStop(0, "#182b4b");
  gradient.addColorStop(.55, "#27365d");
  gradient.addColorStop(1, "#101827");
  context.fillStyle = gradient;
  context.fillRect(0, 0, w, h);
  context.fillStyle = "#5de5dc";
  context.fillRect(w * .08, h * .18, w * .10, Math.max(4, h * .008));
  context.direction = "rtl";
  context.textAlign = "right";
  context.shadowColor = "#000";
  context.shadowBlur = 10;
  context.fillStyle = "#fff";
  context.font = "bold " + Math.round(w * .045) + "px Arial";
  context.fillText(title, w * .90, h * .34, w * .82);
  context.font = "bold " + Math.round(w * .033) + "px Arial";
  const words = (caption || " ").split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? line + " " + word : word;
    if (context.measureText(candidate).width > w * .82 && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, 6).forEach((value, index) => {
    context.fillText(value, w * .90, h * .48 + index * h * .065, w * .82);
  });
  context.shadowBlur = 0;
  drawProgress(sceneIndex, total);
}

function drawScene(index, title, total) {
  const caption = sceneCaptions()[index] || "";
  if (state.files[index]) {
    drawCover(state.files[index].image, title, caption, index, total);
  } else {
    drawTextScene(title, caption, index, total);
  }
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, url, file });
    image.onerror = () => {
      revoke(url);
      reject(new Error("تعذر قراءة صورة: " + file.name));
    };
    image.src = url;
  });
}

function renderImageList() {
  const list = $("imageList");
  list.replaceChildren();
  if (!state.files.length) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "لم تتم إضافة صور بعد.";
    list.append(p);
  }
  state.files.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "image-item";
    const img = document.createElement("img");
    img.src = item.url;
    img.alt = "";
    const name = document.createElement("span");
    name.textContent = (index + 1) + ". " + item.file.name;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "حذف";
    remove.addEventListener("click", () => {
      revoke(item.url);
      state.files.splice(index, 1);
      renderImageList();
      updateControls();
      previewFirst();
    });
    row.append(img, name, remove);
    list.append(row);
  });
}

function updateControls() {
  const voice = state.localRun?.steps.find(step => step.type === "voice");
  const voiceReady = !voice || ["completed", "skipped"].includes(voice.state);
  const renderStep = state.localRun?.steps.find(step => step.type === "render");
  const renderCanStart = !renderStep || ["pending", "failed"].includes(renderStep.state);
  const ready = sceneCount() > 0 && !state.busy && !state.voiceBusy;
  $("renderBtn").disabled = !ready || !voiceReady || !renderCanStart;
  const outputLocked = renderStep?.state === "completed";
  for (const id of ["sceneText", "images", "title", "seconds", "audio", "size"]) $(id).disabled = Boolean(outputLocked);
  $("previewBtn").disabled = !ready;
  $("generateVoiceBtn").disabled = !ready || state.voiceBusy || Boolean(outputLocked);
  if (state.localRun) renderRunPanel();
}

async function addImages(fileList) {
  const incoming = Array.from(fileList || []).filter(file => file.type.startsWith("image/"));
  if (!incoming.length) {
    setStatus("اختر ملفات صور صالحة.");
    return;
  }
  if (state.files.length + incoming.length > 60) {
    setStatus("الحد الأقصى 60 صورة.");
    return;
  }
  try {
    const loaded = await Promise.all(incoming.map(loadImage));
    state.files.push(...loaded);
    renderImageList();
    updateControls();
    await previewFirst();
    setStatus("تم تحميل " + state.files.length + " صورة محليًا على الجهاز.");
  } catch (error) {
    setStatus(error.message);
  }
}

async function previewFirst() {
  if (!sceneCount()) return;
  const { width, height } = selectedSize();
  canvas.width = width;
  canvas.height = height;
  drawScene(0, $("title").value.trim() || "فيديو من Jon2", sceneCount());
}

function selectedSize() {
  const [width, height] = $("size").value.split("x").map(Number);
  return { width, height };
}

async function renderVideo() {
  if (state.busy || state.voiceBusy || !sceneCount()) return;
  const runVoice = state.localRun?.steps.find(step => step.type === "voice");
  if (runVoice && !["completed", "skipped"].includes(runVoice.state)) {
    setStatus("ولّد التعليق الصوتي أو اختر تخطيه صراحةً قبل تركيب الفيديو.");
    return;
  }
  let plan;
  try {
    const { width, height } = selectedSize();
    plan = createRenderPlan({
      sceneCount: sceneCount(),
      secondsPerScene: Number($("seconds").value),
      width,
      height,
      title: $("title").value
    });
  } catch (error) {
    setStatus(error.message);
    return;
  }

  const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!globalThis.MediaRecorder || !canvas.captureStream) {
    setStatus("المتصفح لا يوفر أدوات تسجيل الفيديو المطلوبة. جرّب Safari محدثًا.");
    return;
  }

  const selectedAudio = state.generatedAudioBlob || $("audio").files[0];
  if (selectedAudio && !AudioContextClass) {
    setStatus("المتصفح لا يدعم معالجة الصوت؛ يمكنك المتابعة بفيديو صامت أو استخدام متصفح أحدث.");
    return;
  }
  let audioContext, source, audioBuffer;
  if (selectedAudio) {
    try {
      audioContext = new AudioContextClass();
      audioBuffer = await audioContext.decodeAudioData(await selectedAudio.arrayBuffer());
      if (audioBuffer.duration + 0.5 < plan.durationSeconds) {
        await audioContext.close();
        setStatus("مدة الصوت أقصر من الفيديو. قلّل مدة المشهد أو أضف مشاهد/صوتًا أطول.");
        return;
      }
      if (audioBuffer.duration > plan.durationSeconds + 1.0) {
        await audioContext.close();
        setStatus("مدة الصوت أطول من الفيديو. زِد مدة المشهد أو قسّم التعليق إلى مشاهد أكثر حتى لا يُقص آخره.");
        return;
      }
      if (audioContext.state === "suspended") await audioContext.resume();
    } catch {
      if (audioContext) await audioContext.close();
      setStatus("تعذر قراءة ملف الصوت. جرّب MP3 أو WAV أو M4A.");
      return;
    }
  }

  let mimeType;
  try {
    mimeType = chooseRecordingMimeType(type => MediaRecorder.isTypeSupported(type));
  } catch (error) {
    if (audioContext) await audioContext.close();
    setStatus(error.message);
    return;
  }

  state.busy = true;
  if (state.localRun) {
    state.reviewPlaybackCompleted = false;
    updateRunStep("render", "in_progress", "جارٍ تركيب الفيديو داخل المتصفح.");
    $("renderedVideoReview").hidden = true;
    $("approveReviewBtn").disabled = true;
  }
  updateControls();
  $("download").hidden = true;
  revoke(state.downloadUrl);
  state.downloadUrl = null;
  $("progress").value = 0;
  canvas.width = plan.width;
  canvas.height = plan.height;

  const canvasStream = canvas.captureStream(30);
  let combinedStream = canvasStream;
  if (audioContext && audioBuffer) {
    const destination = audioContext.createMediaStreamDestination();
    source = audioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(destination);
    combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...destination.stream.getAudioTracks()
    ]);
  }

  const chunks = [];
  let recorder;
  try {
    recorder = new MediaRecorder(combinedStream, { mimeType });
  } catch {
    state.busy = false;
    updateControls();
    if (audioContext) await audioContext.close();
    for (const track of combinedStream.getTracks()) track.stop();
    setStatus("تعذر بدء التسجيل بهذه الصيغة على هذا المتصفح.");
    return;
  }

  const finished = new Promise((resolve, reject) => {
    recorder.ondataavailable = event => {
      if (event.data?.size) chunks.push(event.data);
    };
    recorder.onerror = () => reject(new Error("حدث خطأ أثناء تسجيل الفيديو."));
    recorder.onstop = resolve;
  });

  const startTime = performance.now();
  const totalMs = plan.durationSeconds * 1000;
  try {
    recorder.start(1000);
    if (source) source.start(0);
    for (let i = 0; i < plan.sceneCount; i++) {
      drawScene(i, plan.title, plan.sceneCount);
      const sceneStart = performance.now();
      while (performance.now() - sceneStart < plan.secondsPerScene * 1000) {
        const elapsed = performance.now() - startTime;
        $("progress").value = Math.min(99, Math.round(elapsed / totalMs * 100));
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
    }
    $("progress").value = 100;
    recorder.stop();
    await finished;
    const blob = new Blob(chunks, { type: recorder.mimeType || mimeType });
    if (!blob.size) throw new Error("ملف الفيديو الناتج فارغ.");
    state.downloadUrl = URL.createObjectURL(blob);
    const extension = (recorder.mimeType || mimeType).includes("mp4") ? "mp4" : "webm";
    const link = $("download");
    link.href = state.downloadUrl;
    link.download = "jon2-video-" + Date.now() + "." + extension;
    link.textContent = "تحميل الفيديو (" + extension.toUpperCase() + " — " +
      Math.round(blob.size / 1024 / 1024 * 10) / 10 + " MB)";
    link.hidden = false;
    if (state.localRun) {
      updateRunStep("render", "completed", "تم إنشاء ملف الفيديو محليًا بحجم " + Math.round(blob.size / 1024) + " كيلوبايت.");
      state.outputBlob = blob;
      state.localRun.output = { fileName: link.download, mimeType: blob.type || recorder.mimeType || mimeType, sizeBytes: blob.size, durationSeconds: plan.durationSeconds, localOnly: true };
      saveLocalRun();
      const reviewPlayer = $("renderedVideoReview");
      reviewPlayer.src = state.downloadUrl;
      reviewPlayer.hidden = false;
      $("reviewPlaybackStatus").textContent = "شغّل الفيديو هنا وشاهده حتى النهاية؛ بعدها سيُتاح اعتماد المراجعة البشرية.";
    }
    setStatus("اكتمل تركيب الفيديو محليًا. لم يتم رفع الملف إلى أي خادم.");
  } catch (error) {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    if (state.localRun) {
      const renderStep = state.localRun.steps.find(step => step.type === "render");
      if (renderStep?.state === "in_progress") updateRunStep("render", "failed", error.message || "فشل تركيب الفيديو.");
    }
    setStatus(error.message || "فشل تركيب الفيديو.");
  } finally {
    if (audioContext) await audioContext.close().catch(() => {});
    for (const track of combinedStream.getTracks()) track.stop();
    if (combinedStream !== canvasStream) {
      for (const track of canvasStream.getTracks()) track.stop();
    }
    state.busy = false;
    updateControls();
  }
}

$("images").addEventListener("change", event => addImages(event.target.files));
$("size").addEventListener("change", previewFirst);
$("sceneText").addEventListener("input", () => {
  if (state.generatedAudioBlob) clearGeneratedAudio();
  updateControls();
  previewFirst();
});
$("title").addEventListener("input", previewFirst);
$("previewBtn").addEventListener("click", previewFirst);
$("renderBtn").addEventListener("click", renderVideo);
$("skipVoiceBtn").addEventListener("click", () => {
  if (!state.localRun) return;
  try {
    updateRunStep("voice", "skipped", "اختار المستخدم متابعة الفيديو دون تعليق صوتي.");
    setStatus("تم تخطي الصوت صراحةً. يمكنك تركيب فيديو صامت.");
  } catch (error) { setStatus(error.message); }
});
$("renderedVideoReview").addEventListener("ended", () => {
  const video = $("renderedVideoReview");
  let coveredSeconds = 0;
  for (let index = 0; index < video.played.length; index++) {
    coveredSeconds += video.played.end(index) - video.played.start(index);
  }
  const coverage = video.duration > 0 ? coveredSeconds / video.duration : 0;
  state.reviewPlaybackCompleted = coverage >= 0.98;
  $("reviewPlaybackStatus").textContent = state.reviewPlaybackCompleted
    ? "اكتملت مشاهدة 98٪ على الأقل من الفيديو. يمكنك الآن اعتماد المراجعة البشرية."
    : "لم تتم مشاهدة الفيديو بالكامل؛ أعد تشغيله من البداية حتى لا يتم تجاوز أجزاء منه.";
  renderRunPanel();
});
$("approveReviewBtn").addEventListener("click", async () => {
  if (!state.localRun || !state.reviewPlaybackCompleted) return;
  const button = $("approveReviewBtn");
  button.disabled = true;
  try {
    const response = await fetch("/api/automation/reviews", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ runId: state.localRun.id })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || typeof data.approvedAt !== "string") {
      throw new Error(data.error || "تعذر حفظ موافقة المراجعة على الخادم.");
    }
    updateRunStep("review", "completed", "شاهد المستخدم الفيديو بالكامل ثم اعتمده صراحةً؛ حُفظ الاعتماد على الخادم.", data.approvedAt);
    setStatus("تم حفظ موافقة المراجعة على الخادم. يمكنك الآن ربط القناة وبدء الرفع يدويًا.");
  } catch (error) {
    button.disabled = false;
    setStatus(error.message || "تعذر تسجيل موافقة المراجعة.");
  }
});
$("generateVoiceBtn").addEventListener("click", generateLocalNarration);
$("connectYoutubeBtn").addEventListener("click", () => {
  const popup = window.open("about:blank", "_blank");
  if (popup) {
    popup.opener = null;
    popup.location.href = "/api/youtube/connect";
  } else {
    window.location.href = "/api/youtube/connect";
  }
});
$("refreshYoutubeStatusBtn").addEventListener("click", checkYoutubeConnection);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") checkYoutubeConnection();
});
$("disconnectYoutubeBtn").addEventListener("click", async () => {
  if (!confirm("هل تريد فصل قناة YouTube؟ سيحذف Jon2 الرمز المشفر ويحاول إلغاء الإذن من Google.")) return;
  try {
    const response = await fetch("/api/youtube/disconnect", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: "{}" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "تعذر فصل القناة.");
    state.youtubeConnected = false;
    $("youtubeConnectionStatus").textContent = data.googleGrantRevoked
      ? "تم فصل القناة وإلغاء الإذن من Google."
      : "حُذف الرمز المحلي، لكن تعذر تأكيد إلغاء الإذن من Google. راجع إعدادات أمان حساب Google."; updateYoutubeControls();
  } catch (error) { $("youtubeConnectionStatus").textContent = error.message; }
});
$("youtubeVideoFile").addEventListener("change", updateYoutubeControls);
$("youtubePrivacy").addEventListener("change", updateYoutubeControls);
$("youtubePublishMode").addEventListener("change", updateScheduleControls);
$("youtubePublishAt").min = localDateTimeValue(new Date(Date.now() + 15 * 60 * 1000));
$("uploadYoutubeBtn").addEventListener("click", uploadReviewedVideo);
$("audio").addEventListener("change", event => {
  if (event.target.files[0]) clearGeneratedAudio();
  if (state.localRun) {
    const voice = state.localRun.steps.find(step => step.type === "voice");
    if (event.target.files[0] && voice?.state === "pending") updateRunStep("voice", "completed", "اختار المستخدم ملف صوت محليًا.");
    else if (!event.target.files[0] && voice?.state === "completed" && !state.generatedAudioBlob) {
      try { invalidateLocalRunStep(state.localRun, "voice", "أزيل ملف الصوت؛ يلزم توليد الصوت أو تخطيه."); saveLocalRun(); } catch { /* Rendering locks audio selection. */ }
    }
  }
  setStatus(event.target.files[0]
    ? "تم اختيار ملف الصوت: " + event.target.files[0].name
    : "لم يتم اختيار ملف صوت.");
});
try {
  const savedUpload = JSON.parse(localStorage.getItem(UPLOAD_SESSION_KEY) || "null");
  if (savedUpload?.sessionId && savedUpload?.fingerprint) {
    state.uploadSessionId = savedUpload.sessionId;
    state.uploadFingerprint = savedUpload.fingerprint;
  }
} catch { /* Ignore a malformed resumable upload reference. */ }
try {
  const savedRun = JSON.parse(localStorage.getItem(LOCAL_RUN_KEY) || "null");
  if (savedRun?.version === 1 && Array.isArray(savedRun.steps)) {
    state.localRun = savedRun;
    if (savedRun.workflowName) $("youtubeTitle").value = savedRun.workflowName.slice(0, 100);
  }
} catch { /* Ignore a malformed local run ledger. */ }
applyWorkflowHandoff();
updateScheduleControls();
updateControls();
checkYoutubeConnection();
