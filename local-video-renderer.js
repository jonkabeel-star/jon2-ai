import { createRenderPlan, fitImage, chooseRecordingMimeType } from "./local-video-renderer-core.js";

const $ = id => document.getElementById(id);
const state = { files: [], busy: false, downloadUrl: null };
const canvas = $("preview");
const context = canvas.getContext("2d", { alpha: false });
const setStatus = message => { $("status").textContent = message; };
const HANDOFF_KEY = "jon2_local_renderer_handoff_v1";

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
    $("sceneText").value = handoff.scenes.join("\\n");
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
  const ready = sceneCount() > 0 && !state.busy;
  $("renderBtn").disabled = !ready;
  $("previewBtn").disabled = !ready;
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
  if (state.busy || !sceneCount()) return;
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

  const selectedAudio = $("audio").files[0];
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
        setStatus("مدة ملف الصوت أقصر من مدة الفيديو المخططة.");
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
    setStatus("اكتمل تركيب الفيديو محليًا. لم يتم رفع الملف إلى أي خادم.");
  } catch (error) {
    if (recorder.state !== "inactive") recorder.stop();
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
  updateControls();
  previewFirst();
});
$("title").addEventListener("input", previewFirst);
$("previewBtn").addEventListener("click", previewFirst);
$("renderBtn").addEventListener("click", renderVideo);
$("audio").addEventListener("change", event => {
  setStatus(event.target.files[0]
    ? "تم اختيار ملف الصوت: " + event.target.files[0].name
    : "لم يتم اختيار ملف صوت.");
});
applyWorkflowHandoff();
updateControls();
