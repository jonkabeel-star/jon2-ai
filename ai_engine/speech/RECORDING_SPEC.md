# Jon2 Voice — Recording and Consent Specification

## Purpose

This specification is for collecting original Arabic speech recordings for a future Jon2 TTS research corpus. It is not a request to imitate any existing person or commercial voice. Do not record anyone until they have read and signed a separate, understandable consent agreement covering the exact intended uses.

## Pilot scope

- Start with a small, controlled pilot; do not claim it is enough to train a production-quality model.
- Record Modern Standard Arabic (MSA) and Egyptian Arabic as separate, explicitly labelled subsets.
- Use adult volunteers who can give informed consent. Participation must be voluntary and revocable under the agreed retention terms.
- Use neutral anonymized IDs such as `spk_msa_001`; never put names, phone numbers, email addresses, or other identifying details in filenames or manifests.
- Do not solicit recordings of public figures, family members, or other identifiable people for voice imitation without their explicit informed permission.

## Recording setup

- Quiet room with soft furnishings; disable TV, fans, music, and notifications.
- Keep the microphone fixed, approximately 15–20 cm from the speaker, slightly off-axis to reduce plosives.
- Use the same microphone and position for a speaker's session.
- Record WAV, mono, 16-bit PCM, 24 kHz or 48 kHz. Keep original uncompressed masters.
- Avoid automatic noise suppression, reverb, equalization, compression, and aggressive denoising on the master recording.
- Record a short room-tone sample at the beginning and end of each session.
- Stop and re-record clips with clipping, background speech, handling noise, cut-off words, or unnatural delivery.

## Prompt and transcript rules

- One sentence or short utterance per clip; target 2–12 seconds, with a hard maximum of 20 seconds for the current validator.
- Use exact verbatim transcripts. Preserve words, dialect, numbers, names, and meaningful repetitions.
- Mark dialect and speaking style as metadata; never silently convert Egyptian speech to MSA or vice versa.
- Include balanced sentence types: statements, questions, commands, dates, numbers, common names, and varied sentence lengths.
- Keep the delivery natural and conversational. Do not ask a speaker to imitate a named person or a copyrighted character.
- Review every transcript against the recording by a second pass; uncertain words must be flagged and excluded until resolved.

## Split and privacy rules

- Split train, validation, and test by speaker, never by randomly assigning clips from the same speaker to all splits.
- Keep source audio in private, access-controlled storage. Do not commit raw recordings to GitHub.
- Store a SHA-256 hash for each exact approved file. If audio changes, review and hash it again.
- Keep consent records separately from the model manifest, with access limited to the data steward.
- Honour withdrawal requests according to the consent agreement and document whether already-trained checkpoints can be withdrawn or must be retrained.
- Never attempt speaker identification. The manifest must keep `speaker_identification_allowed: false`.

## Required consent scope

Before recording, the volunteer must be told in plain language:
1. Their voice will be recorded and transcribed.
2. Whether the recordings will be used for research only, a public model, or a commercial model.
3. Where recordings and derived checkpoints will be stored and who can access them.
4. Whether audio will be shared or redistributed (default: no).
5. How long recordings will be retained and how to request withdrawal.
6. That generated speech may sound similar to their recorded voice and could be used to create new utterances.
7. That they may decline or stop without penalty.

A generic website upload, public availability, or permission to publish a recording is not sufficient evidence of consent for synthetic voice training.

## Dataset manifest

- Keep the public/research manifest free of personal data.
- Each sample must include path, SHA-256, exact transcript, anonymized speaker ID, and explicit `voice_synthesis_consent: true`.
- The dataset-level record must include exact license/rights basis, reviewer, review date, intended use, and `status: APPROVED` only after a human rights review.
- The starter manifest in this folder is intentionally `PENDING` with no samples. It must fail closed until reviewed and populated.
- The existing validator checks file structure and metadata; it does not verify that consent is genuine or that transcripts are correct.

## Exclusion checklist

Exclude a clip if any of these apply:
- no explicit synthetic-voice training consent;
- unclear ownership or license;
- identifiable third-party speech in the background;
- clipped, distorted, noisy, or incomplete speech;
- transcript mismatch or uncertain words;
- personal or sensitive information spoken in the recording;
- duplicate path, hash mismatch, or unreviewed audio file.

## Current status

No volunteer recordings have been collected or approved by this specification. No training is started by creating this document or the starter manifest.
