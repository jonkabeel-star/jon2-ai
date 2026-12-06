/* Jon2 local Arabic TTS — text is synthesized in-browser; no text API is called. */
import { enhanceSpeechPcm, encodeVerifiedPcm16Wav } from "./voice/audio-quality.js";
import { normalizeSpeechText } from "./voice/text-normalization.js";
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const textInput = $("voiceStandaloneText");
  const loadBtn = $("jon2TtsLoad");
  const generateBtn = $("jon2TtsGenerate");
  const playBtn = $("jon2TtsPlay");
  const stopBtn = $("jon2TtsStop");
  const wavBtn = $("jon2TtsWav");
  const mp3Btn = $("jon2TtsMp3");
  const audioEl = $("jon2TtsAudio");
  const status = $("jon2TtsStatus");
  const progress = $("jon2TtsProgress");
  if (!textInput || !loadBtn || !generateBtn || !playBtn || !status || !audioEl) return;

  let engine = null;
  let engineAttemptIndex = -1;
  let currentBlob = null;
  let currentUrl = null;
  let currentAudio = null;
  let currentSampleRate = 24000;
  let playbackContext = null;
  let activeSource = null;
  let busy = false;

  function say(message) { status.textContent = message; }
  function setBusy(value) {
    busy = value;
    window.__jon2VoiceBusy = value;
    loadBtn.disabled = value;
    generateBtn.disabled = value || !textInput.value.trim();
    generateBtn.setAttribute("aria-busy", value ? "true" : "false");
    playBtn.disabled = value || !currentAudio;
    wavBtn.disabled = value || !currentBlob;
    mp3Btn.disabled = value || !currentBlob;
  }
  async function unlockPlaybackAudio() {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return null;
    if (!playbackContext || playbackContext.state === "closed") playbackContext = new AudioContextCtor();
    if (playbackContext.state !== "running") await playbackContext.resume();
    return playbackContext;
  }
  async function playPcm(audio, sampleRate, context) {
    if (activeSource) {
      try { activeSource.stop(); } catch {}
      activeSource = null;
    }
    const buffer = context.createBuffer(1, audio.length, sampleRate);
    buffer.copyToChannel(audio, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    activeSource = source;
    await new Promise((resolve, reject) => {
      source.onended = () => {
        if (activeSource === source) activeSource = null;
        resolve();
      };
      try { source.start(0); } catch (error) { activeSource = null; reject(error); }
    });
  }
  function clearAudio() {
    if (activeSource) {
      try { activeSource.stop(); } catch {}
      activeSource = null;
    }
    audioEl.pause();
    audioEl.removeAttribute("src");
    audioEl.load();
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = null;
    currentBlob = null;
    currentAudio = null;
    currentSampleRate = 24000;
    wavBtn.disabled = true;
    mp3Btn.disabled = true;
    playBtn.disabled = true;
  }
  function showBlob(blob, audio, sampleRate) {
    clearAudio();
    currentBlob = blob;
    currentAudio = audio;
    currentSampleRate = sampleRate;
    currentUrl = URL.createObjectURL(blob);
    audioEl.src = currentUrl;
    audioEl.load();
    wavBtn.disabled = false;
    mp3Btn.disabled = false;
    playBtn.disabled = false;
  }
  function errorText(error) {
    if (!error) return "سبب غير معروف";
    const name = error.name ? String(error.name) : "Error";
    const message = error.message ? String(error.message) : String(error);
    return (name + ": " + message).slice(0, 260);
  }
  function formatDiagnostic(error, phase) {
    const raw = errorText(error)
      .replace(/https?:\/\/[^\s|]+/gi, "[رابط ملف محجوب]")
      .replace(/(?:[A-Za-z]:)?\/[^\s|]+/g, "[مسار ملف محجوب]")
      .replace(/\s+/g, " ")
      .trim();
    const detail = raw.slice(0, 180) || "سبب غير معروف";
    return "فشل " + phase + ": " + detail + " — لم يُرسل النص إلى أي خدمة صوتية.";
  }

  async function loadEngine(startAt = 0) {
    if (engine) return engine;
    setBusy(true);
    progress.hidden = true;
    progress.value = 0;

    const attempts = [
      {
        label: "FP16 تلقائي",
        options: { dtype: "fp16", device: "auto", worker: true }
      },
      {
        label: "FP32 متوافق عبر WASM",
        options: { dtype: "fp32", device: "wasm", worker: true }
      },
    ];
    const failures = [];

    try {
      for (let index = startAt; index < attempts.length; index++) {
        const attempt = attempts[index];
        progress.value = 0;
        say("جارٍ تجهيز محرك الصوت...");
        try {
          const { NabraTTS } = await import("./voice/vendor/nabra-tts.js");
          engine = await NabraTTS.load({
            ...attempt.options,
            cache: false,
            wasmPaths: new URL("./voice/vendor/ort/", document.baseURI).href,
            diacritizerModelUrl: new URL("./voice/vendor/rawi_v2.int8.onnx", document.baseURI).href,
            diacritizerVocabUrl: new URL("./voice/vendor/rawi_v2.vocab.json", document.baseURI).href,
            onProgress: ({ file, loaded, total }) => {
              if (total > 0) {
                progress.value = Math.min(100, Math.round((loaded / total) * 100));
                const fileLabel = file === "model" ? "ملف النموذج" : file === "voice" ? "ملف الصوت" : "ملف التشكيل العربي";
                say("جارٍ تجهيز محرك الصوت...");
              }
            }
          });
          engineAttemptIndex = index;
          say("محرك الصوت جاهز.");
          generateBtn.disabled = false;
          return engine;
        } catch (error) {
          const detail = errorText(error);
          failures.push(attempt.label + " — " + detail);
          console.error("Jon2 TTS load attempt failed:", attempt.label, error);
          if (/failed to fetch|networkerror|network request failed/i.test(detail)) break;
        }
      }

      const details = failures.join(" | ");
      const memoryFailure = /out of memory|memory access out of bounds|allocation failed/i.test(details);
      say(memoryFailure
        ? "تعذر تجهيز الصوت على هذا الجهاز. أغلق بعض التطبيقات ثم أعد المحاولة."
        : "تعذر تجهيز محرك الصوت. تحقق من الاتصال ثم أعد المحاولة.");
      throw new Error(details || "All Nabra loading modes failed");
    } finally {
      progress.hidden = true;
      setBusy(false);
    }
  }
  async function synthesize(options = {}) {
    const text = textInput.value.trim();
    if (!text) { say("اكتب النص أولًا."); return null; }
    if (text.length > 4000) { say("قسّم النص إلى مقاطع أقصر من 4000 حرف للحصول على نتيجة مستقرة."); return null; }
    const speechText = normalizeSpeechText(text);
    let tts = await loadEngine();
    setBusy(true);
    const SPEECH_SPEED = 0.88;
    const synthesisStartedAt = performance.now();
    progress.hidden = false;
    progress.removeAttribute("value");
    say("جارٍ تحويل النص إلى صوت...");
    try {
      let audio;
      let sampleRate = 24000;
      let peak;
      let rms;
      let firstChunkMs = null;
      let streamElapsedMs = 0;
      let processingElapsedMs = 0;
      let encodingElapsedMs = 0;
      for (let synthesisAttempt = 0; synthesisAttempt < 3; synthesisAttempt++) {
        const streamStartedAt = performance.now();
        firstChunkMs = null;
        const audioParts = [];
        let totalSamples = 0;
        let sumSquares = 0;
        let invalidIndex = -1;
        let chunkNumber = 0;
        peak = 0;
        sampleRate = 24000;

        for await (const part of tts.stream(speechText, { speed: SPEECH_SPEED })) {
          if (firstChunkMs === null) firstChunkMs = performance.now() - streamStartedAt;
          chunkNumber++;
          const partAudio = part?.audio;
          const partRate = Number(part?.sampleRate);
          if (!(partAudio instanceof Float32Array) || !Number.isFinite(partRate) || partRate < 8000) {
            throw new Error("صيغة أحد مقاطع الصوت الناتج غير صالحة من المحرك.");
          }
          if (partRate !== sampleRate) throw new Error("تغيّر معدل عينات الصوت بين المقاطع.");
          audioParts.push(partAudio);
          totalSamples += partAudio.length;
          for (let i = 0; i < partAudio.length; i++) {
            const sample = partAudio[i];
            if (!Number.isFinite(sample)) { invalidIndex = totalSamples - partAudio.length + i; break; }
            const magnitude = Math.abs(sample);
            if (magnitude > peak) peak = magnitude;
            sumSquares += sample * sample;
          }
          
          if (invalidIndex >= 0) break;
        }

        streamElapsedMs = performance.now() - streamStartedAt;
        if (invalidIndex >= 0) {
          const badBackend = String(tts.device || "unknown");
          if (engineAttemptIndex >= 1) {
            throw new Error("الصوت الناتج يحتوي على عينة غير صالحة عند الموضع " + invalidIndex + " بعد تجربة أوضاع التشغيل المتوافقة.");
          }
          say("جارٍ إعادة تجهيز الصوت...");
          try { await tts.dispose?.(); } catch (disposeError) { console.warn("Jon2 TTS fallback dispose failed:", disposeError); }
          engine = null;
          tts = await loadEngine(engineAttemptIndex + 1);
          setBusy(true);
          continue;
        }
        if (!totalSamples) throw new Error("لم يُنتج المحرك أي مقاطع صوتية.");
        audio = new Float32Array(totalSamples);
        let offset = 0;
        for (const partAudio of audioParts) {
          audio.set(partAudio, offset);
          offset += partAudio.length;
        }
        if (audio.length < sampleRate * 0.08) {
          throw new Error("المحرك لم يُخرج مدة صوت كافية. جرّب نصًا أطول.");
        }
        rms = Math.sqrt(sumSquares / audio.length);
        break;
      }
      progress.hidden = true;
      if (!(audio instanceof Float32Array) || peak < 0.00001 || rms < 0.000001) {
        throw new Error("المحرك أعاد ملفًا صامتًا أو غير مكتمل. لن يتم تنزيل ملف فارغ.");
      }
      const processingStartedAt = performance.now();
      const conditioned = enhanceSpeechPcm(audio, sampleRate);
      const cleanAudio = conditioned.audio;
      processingElapsedMs = performance.now() - processingStartedAt;
      const encodingStartedAt = performance.now();
      const wav = encodeVerifiedPcm16Wav(cleanAudio, sampleRate);
      encodingElapsedMs = performance.now() - encodingStartedAt;
      if (!(wav instanceof Blob) || wav.size <= 44) throw new Error("تعذر إنشاء ملف WAV صالح من الصوت الناتج.");
      showBlob(wav, cleanAudio, sampleRate);
      const duration = conditioned.after.durationSeconds.toFixed(1);
      if (options.autoPlay !== false) {
        // Attempt automatic playback after synthesis. iOS Safari may block
        // playback after async model inference; the native player remains the fallback.
        audioEl.pause();
        audioEl.muted = false;
        audioEl.volume = 1;
        audioEl.currentTime = 0;
        const autoPlayback = audioEl.play();
        if (autoPlayback && typeof autoPlayback.then === "function") {
          autoPlayback.then(() => say("الصوت جاهز ويعمل الآن."))
            .catch(() => say("الصوت جاهز. اضغط تشغيل في مشغل الصوت إذا منع Safari التشغيل التلقائي."));
        }
      }
      const elapsed = ((performance.now() - synthesisStartedAt) / 1000).toFixed(1);
      console.info("Jon2 voice timing (local only):", { totalMs: performance.now() - synthesisStartedAt, firstChunkMs, streamElapsedMs, processingElapsedMs, encodingElapsedMs, durationSeconds: Number(duration) });
      say("الصوت جاهز · " + elapsed + " ثانية.");
      return { audio: cleanAudio, sampleRate, wav, quality: conditioned };
    } catch (error) {
      console.error("Jon2 TTS synthesis failed", error);
      say(formatDiagnostic(error, "توليد الصوت"));
      return null;
    } finally {
      progress.hidden = true;
      setBusy(false);
    }
  }
  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function loadLame() {
    if (window.lamejs) return Promise.resolve(window.lamejs);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "./voice/vendor/lamejs.js";
      script.onload = () => window.lamejs ? resolve(window.lamejs) : reject(new Error("MP3 encoder missing"));
      script.onerror = () => reject(new Error("MP3 encoder download failed"));
      document.head.appendChild(script);
    });
  }
  function encodeMp3(audio, sampleRate, lamejs) {
    const encoder = new lamejs.Mp3Encoder(1, sampleRate, 96);
    const samples = new Int16Array(audio.length);
    for (let i = 0; i < audio.length; i++) {
      const value = Math.max(-1, Math.min(1, audio[i]));
      samples[i] = value < 0 ? value * 32768 : value * 32767;
    }
    const chunks = [];
    const frameSize = 1152;
    for (let i = 0; i < samples.length; i += frameSize) {
      const chunk = encoder.encodeBuffer(samples.subarray(i, i + frameSize));
      if (chunk.length) chunks.push(new Uint8Array(chunk));
    }
    const tail = encoder.flush();
    if (tail.length) chunks.push(new Uint8Array(tail));
    return new Blob(chunks, { type: "audio/mpeg" });
  }

  loadBtn.addEventListener("click", () => loadEngine().catch(error => say(formatDiagnostic(error, "تحميل المحرك"))));
  generateBtn.addEventListener("click", async () => {
    try {
      await synthesize();
    } catch (error) {
      console.error("Jon2 TTS click handler failed", error);
      say(formatDiagnostic(error, "توليد الصوت"));
    }
  });

  playBtn.addEventListener("click", async () => {
    if (!currentBlob || !currentAudio) {
      say("ولّد الصوت أولًا، ثم اضغط تشغيل الصوت.");
      return;
    }
    // Start native WAV playback immediately in the user's tap. This avoids
    // losing iOS Safari's user-activation window during model loading.
    audioEl.pause();
    audioEl.muted = false;
    audioEl.volume = 1;
    audioEl.currentTime = 0;
    const nativePlayback = audioEl.play();
    // Unlock Web Audio in the same gesture as a fallback.
    const audioContextUnlock = unlockPlaybackAudio().catch((error) => {
      console.warn("Jon2 Web Audio unlock failed:", error);
      return null;
    });
    say("جارٍ بدء تشغيل الصوت من مشغل الجهاز…");
    try {
      await nativePlayback;
      say("بدأ تشغيل ملف الصوت. يمكنك التحكم فيه من مشغل الصوت أسفل الزر.");
      return;
    } catch (nativeError) {
      console.warn("Jon2 native WAV playback failed; trying Web Audio:", nativeError);
    }
    try {
      const context = await audioContextUnlock;
      if (!context) throw new Error("لا يدعم المتصفح تشغيل Web Audio.");
      if (context.state !== "running") await context.resume();
      await playPcm(currentAudio, currentSampleRate, context);
      say("انتهى تشغيل الصوت عبر Web Audio.");
    } catch (fallbackError) {
      console.error("Jon2 playback failed:", fallbackError);
      say("تم إنشاء ملف الصوت، لكن تعذر بدء التشغيل. اضغط زر التشغيل ▶ داخل مشغل الصوت نفسه، وتأكد من رفع صوت الجهاز وإلغاء وضع الصامت.");
    }
  });
  stopBtn?.addEventListener("click", () => { if (activeSource) { try { activeSource.stop(); } catch {} activeSource = null; } audioEl.pause(); audioEl.currentTime = 0; say("تم إيقاف التشغيل."); });
  wavBtn?.addEventListener("click", () => {
    if (currentBlob) download(currentBlob, "jon2-arabic-voice.wav");
  });
  mp3Btn?.addEventListener("click", async () => {
    try {
      if (!currentBlob) return;
      setBusy(true);
      say("جارٍ تجهيز ملف MP3 على جهازك…");
      if (!currentAudio) throw new Error("No generated audio is available");
      const lamejs = await loadLame();
      const mp3 = encodeMp3(currentAudio, currentSampleRate, lamejs);
      download(mp3, "jon2-arabic-voice.mp3");
      say("تم إنشاء ملف MP3 وتنزيله. لم يُرسل النص إلى خدمة صوتية.");
    } catch (error) {
      console.error("Jon2 MP3 export failed", error);
      say("تعذر إنشاء MP3. جرّب تنزيل WAV أو أعد المحاولة بعد تحميل أداة الترميز.");
    } finally { setBusy(false); }
  });
  textInput.addEventListener("input", () => {
    clearAudio();
    generateBtn.disabled = !textInput.value.trim() || busy;
    playBtn.disabled = true;
    if (textInput.value.trim()) {
      say("النص جاهز. اضغط «توليد الصوت»؛ سيُحمّل المحرك تلقائيًا إذا لم يكن جاهزًا.");
    } else {
      say("اكتب النص العربي لتفعيل زر توليد الصوت.");
    }
  });
  window.JON2_TTS_GENERATE_TEXT = async (text) => {
    const value = typeof text === "string" ? text.trim() : "";
    if (!value || value.length > 4000) throw new Error("نص الصوت يجب أن يكون بين حرف واحد و4000 حرف.");
    if (busy) throw new Error("محرك الصوت مشغول حاليًا. انتظر حتى ينتهي.");
    textInput.value = value;
    return await synthesize({ autoPlay: false });
  };
  window.__jon2VoiceEngineReady = true;
  window.__jon2VoiceEngineFailed = false;
  setBusy(false);
})();
