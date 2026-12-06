import { createRenderPlan, fitImage, chooseRecordingMimeType } from "./local-video-renderer-core.js";

const $ = id => document.getElementById(id);
const state = { files: [], urls: [], audioFile: null, busy: false, downloadUrl: null };
const canvas = $("preview");
const context = canvas.getContext("2d", { alpha: false });
const setStatus = message => { $("status").textContent = message; };
const revoke = url => { if (url) URL.revokeObjectURL(url); };

function drawCover(image, title, caption, sceneIndex, total) {
  const w = canvas.width, h = canvas.height;
  const crop = fitImage(image.naturalWidth || image.width, image.naturalHeight || image.height, w, h);
  context.fillStyle = "#05080e";
  context.fillRect(0, 0, w, h);
  context.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
  const shade = context.createLinearGradient(0, h * .55, 0, h);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(1, "rgba(0,0,0,.78)");
  context.fillStyle = shade;
  context.fillRect(0, 0, w, h);
  context.fillStyle = "#ffffff";
  context.textAlign = "right";
  context.direction = "rtl";
  context.font = "bold " + Math.round(w * .035) + "px Arial";
  context.shadowColor = "#000";
  context.shadowBlur = 8;
  context.fillText(title, w - w * .055, h - h * .11, w * .88);
  context.shadowBlur = 0;
  context.fillStyle = "#5de5dc";
  context.fillRect(w * .055, h - h * .055, w * .89 * ((sceneIndex + 1) / total), Math.max(4, h * .006));
  context.font = Math.round(w * .014) + "px Arial";
  context.textAlign = "left";
  context.fillStyle = "#fff";
  context.fillText((sceneIndex + 1) + " / " + total, w * .055, h - h * .075);
}

function sceneCaptions() {\n  return $("sceneText").value.split(/\\r?\\n/).map(line => line.trim()).filter(Boolean).slice(0, 60);\n}\n\nfunction sceneCount() {\n  return Math.max(state.files.length, sceneCaptions().length);\n}\n\nfunction drawTextScene(title, caption, sceneIndex, total) {\n  const w = canvas.width, h = canvas.height;\n  const gradient = context.createLinearGradient(0, 0, w, h);\n  gradient.addColorStop(0, "#182b4b");\n  gradient.addColorStop(.55, "#27365d");\n  gradient.addColorStop(1, "#101827");\n  context.fillStyle = gradient;\n  context.fillRect(0, 0, w, h);\n  context.fillStyle = "#5de5dc";\n  context.fillRect(w * .08, h * .18, w * .10, Math.max(4, h * .008));\n  context.direction = "rtl";\n  context.textAlign = "right";\n  context.shadowColor = "#000";\n  context.shadowBlur = 10;\n  context.fillStyle = "#fff";\n  context.font = "bold " + Math.round(w * .045) + "px Arial";\n  context.fillText(title, w * .90, h * .34, w * .82);\n  context.font = "bold " + Math.round(w * .033) + "px Arial";\n  const words = (caption || " ").split(/\\s+/);\n  const lines = [];\n  let line = "";\n  for (const word of words) {\n    const candidate = line ? line + " " + word : word;\n    if (context.measureText(candidate).width > w * .82 && line) { lines.push(line); line = word; }\n    else line = candidate;\n  }\n  if (line) lines.push(line);\n  lines.slice(0, 6).forEach((value, index) => context.fillText(value, w * .90, h * .48 + index * h * .065, w * .82));\n  context.shadowBlur = 0;\n  context.fillStyle = "#5de5dc";\n  context.fillRect(w * .055, h - h * .055, w * .89 * ((sceneIndex + 1) / total), Math.max(4, h * .006));\n  context.direction = "ltr";\n  context.textAlign = "left";\n  context.font = Math.round(w * .014) + "px Arial";\n  context.fillStyle = "#fff";\n  context.fillText((sceneIndex + 1) + " / " + total, w * .055, h - h * .075);\n}\n\nfunction drawScene(index, title, total) {\n  const captions = sceneCaptions();\n  const caption = captions[index] || "";\n  if (state.files[index]) drawCover(state.files[index].image, title, caption, index, total);\n  else drawTextScene(title, caption, index, total);\n}\n\nfunction loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, url, file });
    image.onerror = () => { revoke(url); reject(new Error("تعذر قراءة صورة: " + file.name)); };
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
    });
    row.append(img, name, remove);
    list.append(row);
  });
}

function updateControls() {
  const ready = sceneCount() > 0 && sceneCount() <= 60 && !state.busy;
  $("renderBtn").disabled = !ready;
  $("previewBtn").disabled = !ready;
}

async function addImages(fileList) {
  const incoming = Array.from(fileList || []).filter(file => file.type.startsWith("image/"));
  if (!incoming.length) { setStatus("اختر ملفات صور صالحة."); return; }
  if (state.files.length + incoming.length > 60) { setStatus("الحد الأقصى 60 صورة."); return; }
  try {
    const loaded = await Promise.all(incoming.map(loadImage));
    state.files.push(...loaded);
    renderImageList();
    updateControls();
    await previewFirst();
    setStatus("تم تحميل " + state.files.length + " صورة محليًا على الجهاز.");
  } catch (error) { setStatus(error.message); }
}

async function previewFirst() {
  if (!state.files.length) return;
  const { width, height } = selectedSize();
  canvas.width = width;
  canvas.height = height;
  drawCover(state.files[0].image, $("title").value.trim() || "فيديو من Jon2", 0, state.files.length);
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
      imageCount: state.files.length,
      secondsPerImage: Number($("seconds").value),
      width, height, title: $("title").value
    });
  } catch (error) { setStatus(error.message); return; }

  if (!globalThis.MediaRecorder || !canvas.captureStream || !globalThis.AudioContext) {
    setStatus("المتصفح لا يوفر أدوات التسجيل المطلوبة. جرّب Safari محدثًا.");
    return;
  }
  let audioContext, source, audioBuffer;
  if ($("audio").files[0]) {
    try {
      audioContext = new AudioContext();
      audioBuffer = await audioContext.decodeAudioData(await $("audio").files[0].arrayBuffer());
      if (audioBuffer.duration + 0.5 < plan.durationSeconds) {
        await audioContext.close();
        setStatus("مدة ملف الصوت أقصر من مدة الفيديو المخططة.");
        return;
      }
    } catch {
      if (audioContext) await audioContext.close();
      setStatus("تعذر قراءة ملف الصوت. جرّب MP3 أو WAV أو M4A.");
      return;
    }
  }

  let mimeType;
  try { mimeType = chooseRecordingMimeType(type => MediaRecorder.isTypeSupported(type)); }
  catch (error) { if (audioContext) await audioContext.close(); setStatus(error.message); return; }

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
    source.connect(audioContext.destination);
    combinedStream = new MediaStream([...canvasStream.getVideoTracks(), ...destination.stream.getAudioTracks()]);
  }
  const chunks = [];
  let recorder;
  try {
    recorder = new MediaRecorder(combinedStream, { mimeType });
  } catch {
    state.busy = false;
    updateControls();
    if (audioContext) await audioContext.close();
    setStatus("تعذر بدء التسجيل بهذه الصيغة على هذا المتصفح.");
    return;
  }
  const finished = new Promise((resolve, reject) => {
    recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
    recorder.onerror = () => reject(new Error("حدث خطأ أثناء تسجيل الفيديو."));
    recorder.onstop = resolve;
  });
  const startTime = performance.now();
  const totalMs = plan.durationSeconds * 1000;
  try {
    recorder.start(1000);
    if (source) source.start(0);
    for (let i = 0; i < state.files.length; i++) {
      drawCover(state.files[i].image, plan.title, i, state.files.length);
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
    link.textContent = "تحميل الفيديو (" + extension.toUpperCase() + " — " + Math.round(blob.size / 1024 / 1024 * 10) / 10 + " MB)";
    link.hidden = false;
    setStatus("اكتمل تركيب الفيديو محليًا. لم يتم رفع الملف إلى أي خادم.");
  } catch (error) {
    if (recorder.state !== "inactive") recorder.stop();
    setStatus(error.message || "فشل تركيب الفيديو.");
  } finally {
    if (audioContext) await audioContext.close().catch(() => {});
    for (const track of combinedStream.getTracks()) track.stop();
    if (combinedStream !== canvasStream) for (const track of canvasStream.getTracks()) track.stop();
    state.busy = false;
    updateControls();
  }
}

$("images").addEventListener("change", event => addImages(event.target.files));
$("size").addEventListener("change", previewFirst);\n$("sceneText").addEventListener("input", () => { updateControls(); previewFirst(); });
$("title").addEventListener("input", previewFirst);
$("previewBtn").addEventListener("click", previewFirst);
$("renderBtn").addEventListener("click", renderVideo);
$("audio").addEventListener("change", event => {
  setStatus(event.target.files[0] ? "تم اختيار ملف الصوت: " + event.target.files[0].name : "لم يتم اختيار ملف صوت.");
});
updateControls();
