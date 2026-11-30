# Jon2 Voice — Training Readiness Gate

**Status: BLOCKED UNTIL EVIDENCE IS REVIEWED. No training is authorized by this checklist.**

This gate is intended to prevent a technically valid dataset from being mistaken for a lawful, consented, or useful dataset. A checked box must point to evidence held in an approved private location. Do not place private evidence in GitHub.

## Gate A — Project and privacy approval

- [ ] Project owner has approved the final participant information and consent text.
- [ ] Applicable privacy/legal review has been completed for the intended collection and processing.
- [ ] A verified project contact and data-controller identity are documented.
- [ ] Purpose, lawful/rights basis, retention, access, deletion, and withdrawal process are documented.
- [ ] Storage and backups are private, access-controlled, encrypted, and deletion-tested.
- [ ] The project has documented whether any external processor or service provider can access the data.

**Stop condition:** any unchecked item blocks collection and ingestion.

## Gate B — Per-speaker permission and provenance

For every speaker and every source:

- [ ] Adult status is confirmed without putting identity details in the research dataset.
- [ ] Consent is authentic, dated, versioned, and explicitly covers each planned use.
- [ ] The recording was made by the consenting speaker or its rights holder has provided documented permission.
- [ ] No third-party voices, background speech, copyrighted readings, or other restricted material are present unless separately cleared.
- [ ] A private consent-register entry is linked to a random speaker ID.
- [ ] Withdrawal contact and handling route are operational.

**Stop condition:** missing, unclear, contradictory, or unverifiable rights evidence excludes the material.

## Gate C — Technical and linguistic acceptance

- [ ] Audio passes the repository's technical validator.
- [ ] File hash and source provenance are recorded in the private manifest.
- [ ] Transcript is checked against the recording by a qualified reviewer.
- [ ] Locale/dialect label is supported by review, not inferred from a filename.
- [ ] Clipping, noise, overlap, silence, corruption, and pronunciation issues are reviewed.
- [ ] Any preprocessing is reproducible and applied to a derived copy, preserving the original privately.
- [ ] Rejected clips and reasons are tracked without exposing personal information.

A schema pass is necessary but not sufficient; human rights, transcript, and audio-quality review remains required.

## Gate D — Dataset integrity and split

- [ ] Speaker IDs are random and do not encode names or contact information.
- [ ] Training, validation, and test sets are split by speaker, not by clip.
- [ ] No speaker, duplicate file, near-duplicate recording, or derived copy leaks across splits.
- [ ] MSA and Egyptian Arabic coverage is reported separately.
- [ ] The test set is held out and is not used for training or model selection.
- [ ] Dataset version, manifest hash, reviewer, and review date are recorded privately.

## Gate E — Baseline and compute feasibility

- [ ] A baseline evaluation plan is frozen before training.
- [ ] Evaluation includes held-out speakers and both intended Arabic varieties.
- [ ] Human listening review is planned with randomized, blinded sample ordering where practical.
- [ ] Pronunciation, intelligibility, naturalness, stability, latency, and failure cases are measured separately.
- [ ] CPU/memory/storage requirements have been measured on the actual available environment.
- [ ] Training is small and reversible at first; checkpoints and logs are private.
- [ ] No paid service, external API, or public upload is introduced without separate approval.

Do not choose a model architecture or promise quality until the approved dataset size, speaker diversity, and available compute are known.

## Final decision

- [ ] All gates A–E have evidence and reviewer sign-off.
- [ ] The project owner explicitly authorizes a named training run with a fixed dataset version and configuration.

Until both final boxes are checked, the status remains **NOT READY — DO NOT TRAIN**.

A successful training process does not establish release readiness. A separate evaluation and release decision is required before any model or generated voice is published.
