import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSpeechText } from "../voice/text-normalization.js";

test("Arabic punctuation is normalized for reliable sentence boundaries", () => {
  assert.equal(
    normalizeSpeechText("أهلاً بيك، عامل إيه؟ النهارده؛ هنجرّب الصوت…"),
    "أهلاً بيك, عامل إيه? النهارده; هنجرّب الصوت..."
  );
});

test("normalization preserves Arabic letters, numbers, and supplied tashkeel", () => {
  const input = "السَّلَامُ عَلَيْكُمْ، رقم ١٢";
  assert.equal(normalizeSpeechText(input), "السَّلَامُ عَلَيْكُمْ, رقم ١٢");
});

test("normalization removes tatweel and invisible direction marks only", () => {
  assert.equal(normalizeSpeechText("مـر‏حـبـا"), "مرحبا");
});

test("normalization rejects non-string input", () => {
  assert.throws(() => normalizeSpeechText(null), /string/);
});
