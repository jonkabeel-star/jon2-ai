# Jon2 Voice — Private Storage and Access-Control Plan

**Status: DESIGN ONLY — NO STORAGE PROVIDER APPROVED — NO COLLECTION AUTHORIZED**

**Approved project purpose:** private development and evaluation of Jon2 Voice inside Jon2 only. This document does not authorize public release, commercial use, redistribution, or third-party model training.

## 1. Non-negotiable rule

Do not collect, upload, or accept participant recordings until the project owner has selected and tested a private storage location and completed every storage, access, retention, withdrawal, and privacy item in this document.

The GitHub repository is for source code and synthetic test fixtures only. It is not a participant-data store.

Never commit or upload any of the following to Git, GitHub Issues/PRs, GitHub Actions artifacts/logs, public object storage, or public preview deployments:
- raw audio, edited audio, or voice samples;
- transcripts linked to a real person or identifiable speaker;
- signed consent forms, names, contact details, signatures, or identity documents;
- the identity-to-speaker-code mapping;
- private access tokens, encryption keys, recovery codes, or signed upload URLs.

## 2. Data separation

Maintain three logically and access-separated stores:

1. **Consent and identity register** — legal name/contact details, signed consent evidence, consent version/date, withdrawal contact and identity-to-speaker-code mapping. Access limited to the designated data steward. Never expose this register to model-training jobs.
2. **Research audio dataset** — pseudonymous speaker code, audio, transcript, dialect/locale, provenance, file hash, technical review and consent-eligibility flags. No names, email addresses, phone numbers, signatures, or direct identity mapping.
3. **Public code repository** — schemas, documentation, validators, evaluation prompts, and synthetic fixtures only. No real participant data or secrets.

A participant code is pseudonymous, not anonymous, while a separate mapping exists.

## 3. Storage provider selection — unresolved

No provider is approved yet. Before selection, document:
- provider and exact account/project/bucket or device location;
- data residency/region and applicable service terms;
- whether the provider or its subprocessors can access or process the data;
- encryption in transit and at rest, plus client-side encryption where feasible;
- account owner, MFA status, recovery method, and named access roles;
- backup location, encryption, retention and verified deletion behavior;
- expected cost and free-tier limits; do not assume a free tier is permanent;
- incident reporting and account-recovery procedure.

A private Cloudflare R2 bucket may be evaluated as one candidate, but it is **not selected or configured by this document**. If evaluated, it must remain private (no public bucket/domain), use least-privilege credentials held only as server-side secrets, enforce authenticated short-lived upload/download access, avoid logging audio or signed URLs, and verify actual provider terms, region, costs, encryption and deletion behavior before use. Never place credentials in frontend code or GitHub.

An encrypted offline store may also be evaluated for a very small pilot, but only if access, secure transfer, backup, recovery, and withdrawal can be operated reliably. Do not use ordinary unencrypted phone folders or public share links.

## 4. Access control

Before collection:
- appoint one named data steward and document their responsibilities privately;
- require MFA for every storage account with access to participant data;
- grant each person the minimum permissions needed; no public links or anonymous access;
- keep encryption keys and recovery codes separate from the data they protect;
- test access from an unauthorized account and confirm it is denied;
- test a legitimate upload, download, backup restore, and deletion using synthetic files only;
- ensure CI and model-training workflows have no access to the consent register or raw audio by default.

## 5. Upload and intake procedure

For each participant:
1. Provide the final participant information sheet and both separate consent choices.
2. Verify adult eligibility without copying identity documents into the research dataset.
3. Record the two independent decisions: recording permission and optional private-Jon2 AI-training permission.
4. Assign a random speaker code only after the private consent record is created.
5. Store signed consent and identity mapping in the consent store; store audio separately under the pseudonymous code.
6. Verify file format, duration, audio integrity, transcript accuracy, dialect label, provenance and SHA-256.
7. Mark a clip training-eligible only after a reviewer confirms both required permissions and all rights/quality checks.
8. Reject unclear, withdrawn, mismatched, third-party, or unlicensed material. Never infer consent from a recording being supplied.

## 6. Retention, withdrawal and deletion

Before collection, publish exact values for:
- retention period for raw audio;
- retention period for consent evidence;
- retention period for transcripts and derived features;
- backup retention window and deletion schedule;
- private withdrawal contact and expected response time.

A withdrawal request must be matched using the private identity mapping. Stop new use immediately while the request is reviewed. Remove eligible raw audio, transcripts, derived copies, and dataset entries from active storage; record the action in a private audit log. Apply the documented backup expiry/deletion process. If a checkpoint has already been trained, do not promise that a speaker can be removed from model weights; disclose the actual retraining/unlearning limitations before consent and determine whether retraining is required.

## 7. Security incident procedure

If data or credentials may have been exposed:
- stop uploads and revoke affected credentials or signed links;
- restrict or suspend affected access;
- preserve a private incident record without copying exposed personal data into GitHub;
- determine which data, people, providers and backups were affected;
- follow applicable notification and response obligations;
- do not resume collection until the project owner approves remediation.

## 8. Pre-collection acceptance checklist

Every item must be completed and evidenced privately:

- [ ] Legal project owner/data controller identity and responsibilities verified.
- [ ] Applicable legal/privacy review completed for the intended Egypt-based project and any other relevant jurisdictions.
- [ ] Final participant information sheet and separate consent forms approved and versioned.
- [ ] Private participant questions/withdrawal contact operational.
- [ ] Storage provider/location selected and provider terms, region and subprocessors reviewed.
- [ ] Encryption in transit and at rest verified; client-side encryption decision documented.
- [ ] MFA, least-privilege access, recovery and key separation configured.
- [ ] Synthetic upload/download/restore/unauthorized-access/deletion tests passed.
- [ ] Consent register separated from audio and inaccessible to training jobs.
- [ ] Retention, backup expiry and deletion procedures tested.
- [ ] Incident response procedure documented.
- [ ] Project owner signs a dated collection authorization for the named pilot and storage location.

**Until every item is checked and the project owner signs the collection authorization: NO RECORDING, NO UPLOAD, NO DATASET INGESTION, NO TRAINING.**

## 9. Current project status

- Storage provider: NOT SELECTED.
- Storage account/bucket: NOT CREATED OR VERIFIED.
- Encryption/access controls: NOT TESTED.
- Retention and withdrawal workflow: NOT OPERATIONAL.
- Participant recordings: NONE APPROVED BY THIS PLAN.
- Training authorization: NOT GRANTED.

This is a technical project-control document, not a substitute for applicable legal/privacy advice or a final participant-facing notice.
