import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSpeechText } from "../voice/text-normalization.js";

test("normalizes Arabic punctuation and preserves words", () => {
  assert.equal(normalizeSpeechText("أهلاً بيك، عامل إيه؟ النهارده؛ هنجرّب الصوت…"), "أهلاً بيك, عامل إيه? النهارده; هنجرّب الصوت...");
});

test("preserves Arabic letters, digits and supplied tashkeel", () => {
  assert.equal(normalizeSpeechText("السَّلَامُ عَلَيْكُمْ، رقم ١٢"), "السَّلَامُ عَلَيْكُمْ, رقم ١٢");
});

test("removes tatweel and invisible direction marks", () => {
  assert.equal(normalizeSpeechText("مـر‏حـبـا"), "مرحبا");
});

test("rejects non-string input", () => {
  assert.throws(() => normalizeSpeechText(null), /string/);
});
