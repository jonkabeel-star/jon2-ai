# Jon2 Voice — Independent Model Roadmap

## Goal

Build an Arabic text-to-speech model that is genuinely developed for Jon2, with a documented rights chain for its training data, model code, checkpoints, and voice assets. The target is Modern Standard Arabic first, followed by Egyptian Arabic. Nabra remains a separately credited fallback until a Jon2 model passes the same quality and reliability gates.

"Owned by Jon2" means Jon2 controls the original training pipeline, model implementation, approved training corpus, checkpoints, voice assets, and release decisions. It does not mean relabeling or claiming third-party code, weights, recordings, or voices as exclusive Jon2 property.

## Current state — verified from the repository

- The website currently integrates Nabra-7M-Distill as a third-party neural TTS engine; it is not a Jon2-trained model.
- Rawi-v2 is a separate third-party Arabic diacritizer, not a speech synthesizer.
- The Nabra browser package/model are declared Apache-2.0 by their upstream project/model card. Its bundled eSpeak NG component is GPL-3.0-or-later and requires separate notice/source/license compliance before redistribution.
- The existing `ai_engine/speech_dataset.py` validator checks a reviewed manifest, hashes, WAV metadata, Arabic transcripts, anonymized speaker IDs, and explicit synthetic-voice consent. It does not train a model.
- No independently trained Jon2 TTS checkpoint or approved paired speech corpus is present in this repository.

## Non-negotiable rights and safety gates

1. Do not copy Nabra, Kokoro, StyleTTS2, or another third-party checkpoint and rename it Jon2.
2. Every recording must have a documented rights basis and explicit consent covering machine-learning voice synthesis, intended distribution, and (if applicable) commercial use.
3. Do not clone an identifiable real person's voice without their explicit, informed permission. Do not infer consent from a dataset being publicly downloadable.
4. Record exact dataset/version, license, attribution, speaker consent scope, permitted uses, retention/deletion terms, and SHA-256 hashes.
5. Keep source recordings private unless redistribution is explicitly permitted. Do not put private recordings, secrets, or model weights in the public Git repository.
6. A human rights review must approve the manifest before any training job can consume it. A structural validator pass is not legal approval.

## Technical stages

### Stage 0 — preserve the working voice feature

- Keep the current Nabra + Rawi-v2 integration as a fallback.
- Do not alter YouTube Story Studio, unrelated Jon2 workflows, or the current voice-generation path while building the research pipeline.
- Maintain reproducible tests for Arabic text normalization, PCM validity, output duration, and browser compatibility.

### Stage 1 — create a rights-cleared Arabic speech corpus

- Start with a small pilot recorded specifically for Jon2 by consenting adult speakers.
- Capture clean mono WAV audio in a quiet room with consistent microphone distance and documented recording settings.
- Collect exact verbatim transcripts, including pauses, numbers, names, and dialect labels.
- Include both fully-vowelled MSA material and natural Egyptian Arabic material; do not mix dialect labels.
- Split train/validation/test by speaker (not random clips) to prevent speaker leakage.
- Keep a private, encrypted source-audio store and a public metadata-only manifest where appropriate.
- Do not use Mozilla Common Voice or another public corpus for TTS until its current terms and recording-level permissions have been reviewed for this exact use.

### Stage 2 — benchmark before choosing an architecture

- Establish a reproducible baseline using the existing Nabra system for MSA only.
- Measure first-audio latency, total synthesis time, real-time factor, output sample rate, clipping/silence, and memory on supported devices.
- Evaluate intelligibility and naturalness with blind human listening, separately for MSA and Egyptian Arabic.
- Compare model families only after the data volume, speaker design, device target, and training budget are known.
- Do not promise iPhone-local training. iPhone is a target for inference/testing, not a practical training workstation.

### Stage 3 — train the first Jon2 checkpoint

- Begin with one clearly scoped target (MSA or Egyptian; one consenting speaker or a properly licensed multi-speaker design).
- Pin source code, dependencies, training configuration, dataset manifest hash, random seed, and checkpoint hashes.
- Keep training runs reproducible and checkpointed; never overwrite the original Nabra assets.
- Store weights outside the public repository. Do not deploy an unvalidated checkpoint.

### Stage 4 — quality and release gate

A Jon2 checkpoint is not eligible to replace Nabra until it passes:
- held-out, speaker-independent Arabic test prompts;
- human review for pronunciation, prosody, clarity, and naturalness;
- objective checks for valid PCM, clipping, silence, truncation, and timing;
- iPhone Safari tests for memory, startup time, generation speed, and repeated use;
- license, attribution, consent, and privacy review;
- an explicit user-approved release PR.

## Compute and cost reality

The repository can support free CPU-based validation, dataset auditing, and small experiments. That does not guarantee that training a competitive neural TTS model from scratch will be feasible on free CPU runners. Do not silently switch to a paid API, paid GPU, or commercial hosted voice. If the approved corpus and available free compute cannot meet the quality target, report the measured limitation and keep Nabra as the fallback rather than pretending a Jon2 model has been trained.

## Immediate next action

Complete a data-rights intake and recording specification before downloading or training on any speech corpus. The next implementation should add only metadata templates and validation tests; it must not fetch recordings, start training, publish weights, or change the live voice engine.
