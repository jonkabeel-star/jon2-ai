# Jon2 Voice Evaluation Protocol

## Status and scope

This protocol evaluates speech output; it does not train a model. The companion `evaluation_prompts.v1.json` contains 50 text-only prompts: 25 Modern Standard Arabic (MSA) and 25 Egyptian Arabic. These prompts are evaluation material, not a speech corpus and not evidence of training-data rights.

No audio is included in this repository. Do not commit recordings, generated audio, speaker identities, or personal data.

## Controlled comparison

1. Use the exact same prompt text for every system.
2. Keep voice, language mode, speed, sample rate, device, browser, and output format fixed where possible.
3. Record the system/model version, asset revision, device/browser, date, and settings.
4. Randomize and anonymize playback order before human scoring. Listeners should not know which system produced each clip.
5. Repeat a subset at least twice to identify unstable output. Do not silently discard failed or poor clips.

## Listening scorecard

Score each dimension from 1 (poor) to 5 (excellent). Add a short note and mark any severe defect.

| Dimension | What to assess |
| --- | --- |
| Pronunciation | Correct Arabic letters, words, hamza, shadda, and dialect-specific sounds |
| Naturalness | Human-like rhythm and phrasing without robotic cadence |
| Prosody | Appropriate stress, intonation, pauses, and sentence endings |
| Intelligibility | Can a listener understand the words on first hearing? |
| Stability | No clipping, glitches, abrupt cut-offs, or inconsistent volume |
| Pacing | Comfortable speed without rushed or unnaturally stretched speech |

Score MSA and Egyptian Arabic separately. Do not average the two dialects into one score if one is materially weaker.

## Technical checks

For every generated file, record:
- Whether generation completed and playback succeeded.
- Duration and real-time factor (generation seconds divided by audio duration seconds).
- Sample rate, channel count, sample format, and peak level.
- Any NaN/infinite samples, clipping, silence, truncation, or playback errors.

Technical validity does not prove naturalness. A successful WAV file can still sound poor.

## Reporting

Publish the number of attempted, successful, and failed prompts, plus per-dialect score distributions and representative failure categories. Include all settings and disclose missing results. Do not claim a quality improvement unless the same prompt set and controlled conditions show a repeatable improvement.

## Release gate

Do not replace the current Nabra fallback until the original Jon2 model:
- passes rights and consent review for every training sample;
- has reproducible evaluation results on a held-out speaker-separated test set;
- meets an agreed minimum score for both MSA and Egyptian Arabic;
- has acceptable latency, stability, and memory use on the target device;
- passes human listening review and an explicit release approval.

Free CPU checks can validate metadata and evaluation scripts, but they do not establish that a competitive TTS model can be trained within free compute limits.


## Generate a report

1. Make a private working copy of `evaluation_results.template.json`; do not commit listener identities or audio files.
2. Set a unique evaluation ID and fill the run metadata.
3. Add one result object for each attempted prompt, using the exact `prompt_id` from the prompt bank. Record failures too; do not mark unattempted prompts as successful.
4. After scoring, run:

```bash
python ai_engine/speech/evaluation_report.py \
  --prompts ai_engine/speech/evaluation_prompts.v1.json \
  --results /private/path/evaluation-results.json \
  --output /private/path/evaluation-report.json
```

The report keeps MSA and Egyptian Arabic separate, counts missing/failed attempts, checks score ranges and duplicate IDs, and calculates real-time factor when both timing values exist. Keep raw recordings and identifiable notes outside the repository under appropriate access controls. The report is descriptive only and cannot approve training or release.
