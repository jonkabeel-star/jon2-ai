# Jon2 Voice — Private Dataset Handling Procedure

**Status: PROPOSED PROCEDURE — NOT AUTHORIZATION TO COLLECT OR TRAIN.**

This document describes minimum handling controls for a future rights-cleared speech dataset. It does not establish that any recording is approved, available, or suitable.

## 1. Before any recording

Do not record, import, or train unless all of the following are true:

- The project owner has approved the final participant consent form.
- The participant is an adult and has explicitly consented to each intended use.
- The source and rights basis for every audio file are documented and reviewed.
- The storage location, access list, retention period, and withdrawal contact are operational.
- The recording specification and dataset validator are available.
- A reviewer has approved the dataset manifest before training.

A public URL, freely downloadable file, or permissive-looking license is not by itself proof of permission to train a voice model.

## 2. Separate identity from research data

Maintain two separate private stores:

1. **Consent register:** participant identity, contact route, consent version, selected purposes, date, and withdrawal status.
2. **Research dataset:** random speaker ID, audio file, transcript, locale, recording metadata, and file hash.

Do not put names, email addresses, phone numbers, signatures, or consent forms in the research dataset, repository, issue tracker, or public artifacts. Restrict the mapping between participant identity and random speaker ID to the minimum authorized project roles.

## 3. Audio intake and validation

For each candidate recording:

- Assign a random, non-identifying speaker ID.
- Verify the speaker's consent covers the exact intended use.
- Check that the file meets RECORDING_SPEC.md and the dataset validator's technical requirements.
- Confirm transcript accuracy with a reviewer.
- Calculate SHA-256 and record it in the private manifest.
- Reject unclear, clipped, corrupted, unauthorized, or mismatched audio.
- Keep the original source file unchanged; perform any normalization on a derived copy and document the operation.

Never fabricate consent, speaker IDs, provenance, transcripts, or hashes.

## 4. Speaker-disjoint dataset split

Split by speaker, not by individual clip, so the same speaker cannot appear in more than one split.

- Training: only approved speakers and clips.
- Validation: different approved speakers, used for model selection.
- Test: different approved speakers, held back until final evaluation.

Keep split assignments stable and versioned in the private manifest. Report locale coverage separately for Modern Standard Arabic and Egyptian Arabic. Do not claim a dialect is supported if its held-out speaker coverage is inadequate.

## 5. Withdrawal and deletion

When a participant withdraws:

1. Verify the request through the private consent register.
2. Stop new use of that participant's material.
3. Locate all raw and derived files by speaker ID and recorded provenance.
4. Remove eligible files and derived copies from active datasets and future training manifests.
5. Record the action in a restricted audit log without copying personal details into public logs.
6. Explain any backups or previously trained model artifacts that cannot be immediately changed.

Do not promise removal from an already trained or distributed model unless a tested unlearning or retraining process exists. Where necessary, quarantine the affected model and retrain from a clean approved dataset.

## 6. Access, backups, and retention

Before collection, document named roles and least-privilege access. Encrypt storage and backups, test restore and deletion procedures, and define a retention/deletion date. Do not use public GitHub repositories, public CI artifacts, public issue attachments, or public model registries for raw audio, transcripts linked to a speaker, or consent records.

CI may validate schemas, tests, and synthetic fixtures. CI must not upload private recordings, private manifests, consent forms, or participant identifiers.

## 7. Release gate

Training is blocked until a reviewer confirms:

- Every included clip has a verified rights basis and matching consent.
- Every transcript and file hash has been checked.
- Speaker IDs are anonymized and splits are speaker-disjoint.
- The manifest passes the repository validator.
- Privacy, retention, access, backup, and withdrawal procedures are in place.
- The dataset has a documented version and reviewer approval.

A passing validator proves only that declared fields and technical checks passed. It does not independently prove that consent is genuine, rights are valid, or the audio is suitable for training.
