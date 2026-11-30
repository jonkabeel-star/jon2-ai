/* Independent classic-script guard for the Voice Studio controls.
   This file intentionally has no imports, so it still runs if the TTS module fails. */
(() => {
  "use strict";
  const textInput = document.getElementById("voiceStandaloneText");
  const generateBtn = document.getElementById("jon2TtsGenerate");
  const status = document.getElementById("jon2TtsStatus");
  const moduleScript = document.getElementById("jon2VoiceEngineModule");
  if (!textInput || !generateBtn || !status) return;

  window.__jon2VoiceEngineReady = false;
  window.__jon2VoiceEngineFailed = false;
  window.__jon2VoiceBusy = false;

  function syncButton() {
    generateBtn.disabled = !textInput.value.trim() || window.__jon2VoiceBusy === true;
  }

  textInput.addEventListener("input", syncButton);
  textInput.addEventListener("change", syncButton);

  moduleScript?.addEventListener("error", () => {
    window.__jon2VoiceEngineFailed = true;
    status.textContent = "تعذر تحميل واجهة محرك الصوت. زر التوليد سيظل ظاهرًا؛ أعد تحميل الصفحة، وإذا استمر العطل أرسل هذه الرسالة للدعم.";
  });

  generateBtn.addEventListener("click", event => {
    if (window.__jon2VoiceEngineReady === true) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    status.textContent = window.__jon2VoiceEngineFailed
      ? "لم يتم تحميل محرك الصوت بسبب خطأ في ملفاته. لم يبدأ التوليد. أعد تحميل الصفحة ثم أعد المحاولة."
      : "واجهة الصوت لم تكتمل تهيئتها بعد. انتظر لحظة ثم أعد الضغط؛ لم يبدأ التوليد.";
  }, true);

  syncButton();
})();
