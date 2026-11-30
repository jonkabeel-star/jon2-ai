import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../voice-ui-guard.js", import.meta.url), "utf8");

function makeElement() {
  const listeners = new Map();
  return {
    value: "",
    disabled: true,
    textContent: "",
    addEventListener(type, callback) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(callback);
    },
    dispatch(type, event = {}) {
      for (const callback of listeners.get(type) ?? []) callback(event);
    }
  };
}

test("voice generate button follows text input independently of TTS module", () => {
  const input = makeElement();
  const button = makeElement();
  const status = makeElement();
  const moduleScript = makeElement();
  const window = {};
  runInNewContext(source, {
    window,
    document: {
      getElementById(id) {
        return ({
          voiceStandaloneText: input,
          jon2TtsGenerate: button,
          jon2TtsStatus: status,
          jon2VoiceEngineModule: moduleScript
        })[id] ?? null;
      }
    }
  });

  assert.equal(button.disabled, true);
  input.value = "مرحبا بالعالم";
  input.dispatch("input");
  assert.equal(button.disabled, false);

  let prevented = false;
  let stopped = false;
  button.dispatch("click", {
    preventDefault() { prevented = true; },
    stopImmediatePropagation() { stopped = true; }
  });
  assert.equal(prevented, true);
  assert.equal(stopped, true);
  assert.match(status.textContent, /تهيئتها/);

  window.__jon2VoiceEngineReady = true;
  prevented = false;
  button.dispatch("click", {
    preventDefault() { prevented = true; },
    stopImmediatePropagation() {}
  });
  assert.equal(prevented, false);

  window.__jon2VoiceBusy = true;
  input.dispatch("input");
  assert.equal(button.disabled, true);
});

test("voice module load failure is surfaced instead of silently ignoring the button", () => {
  const input = makeElement();
  const button = makeElement();
  const status = makeElement();
  const moduleScript = makeElement();
  const window = {};
  runInNewContext(source, {
    window,
    document: {
      getElementById(id) {
        return ({
          voiceStandaloneText: input,
          jon2TtsGenerate: button,
          jon2TtsStatus: status,
          jon2VoiceEngineModule: moduleScript
        })[id] ?? null;
      }
    }
  });

  moduleScript.dispatch("error");
  assert.equal(window.__jon2VoiceEngineFailed, true);
  assert.match(status.textContent, /تعذر تحميل واجهة محرك الصوت/);
});
