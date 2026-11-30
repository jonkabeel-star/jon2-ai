/**
 * Conservative Arabic text preparation for Nabra TTS.
 *
 * Preserve wording, letters, numbers and user-supplied tashkeel. Only normalize
 * Unicode presentation noise and map Arabic punctuation to the punctuation
 * forms used by Nabra's sentence chunker / eSpeak front end.
 */
export function normalizeSpeechText(input) {
  if (typeof input !== "string") throw new TypeError("Speech text must be a string.");

  return input
    .normalize("NFC")
    .replace(/[\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/،/g, ",")
    .replace(/؛/g, ";")
    .replace(/؟/g, "?")
    .replace(/۔/g, ".")
    .replace(/…/g, "...")
    .replace(/[\t\v\f ]+/g, " ")
    .replace(/ *([,;!?]+|\\.{1,3}) */g, "$1 ")
    .replace(/ {2,}/g, " ")
    .trim();
}
