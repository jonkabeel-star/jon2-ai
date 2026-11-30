# Jon2 Voice — Speaker Intake and Recording Checklist

This checklist is an operational gate for collecting a small, rights-cleared Arabic speech dataset. It does not replace local legal review or the separate written consent record.

## 1. Before inviting a speaker

- [ ] Confirm the participant is an adult (18+).
- [ ] Explain that the recordings may be used to research, train, evaluate, and improve an independent Jon2 text-to-speech model.
- [ ] Explain where the recordings will be stored, who can access them, how long they will be retained, and how a participant can request withdrawal.
- [ ] Explain that participation is voluntary, unpaid unless separately agreed, and can be stopped without penalty.
- [ ] Do not collect government IDs, home addresses, phone numbers, health details, or other unnecessary personal information in the dataset.
- [ ] Do not record another person's voice or include background voices without their separate informed permission.
- [ ] Obtain explicit written consent before recording. Keep the consent record separate from audio and transcripts.

## 2. Consent record — required fields

Store this record in a private, access-controlled location, never in the public Git repository.

- [ ] A random participant code (for example, `speaker_0001`); do not use a real name as the speaker ID.
- [ ] Confirmation that the participant is at least 18.
- [ ] Confirmation that the participant understands the intended uses: research, model training, evaluation, and generated speech.
- [ ] Confirmation that the participant grants permission for the agreed uses of their voice recordings and transcripts.
- [ ] Confirmation that the participant understands the storage, access, retention, and withdrawal process.
- [ ] Date and version of the consent text.
- [ ] A private method to verify the consent record if needed, stored separately from the dataset.

Do not treat a checked box, a recorded voice sample, or a chat message as a substitute for the approved consent process.

## 3. Recording session

- [ ] Record only the approved prompt text supplied for the session.
- [ ] Capture the intended language variety accurately: Modern Standard Arabic (MSA) or Egyptian Arabic. Do not relabel one as the other.
- [ ] Ask the speaker to use a natural, comfortable voice; do not pressure them to imitate another speaker.
- [ ] Record in a quiet room with a consistent microphone position and no music or effects.
- [ ] Avoid names, addresses, private stories, medical details, passwords, and other sensitive content.
- [ ] Re-record clipped, distorted, interrupted, or heavily noisy samples.
- [ ] Do not use synthetic or third-party generated speech as if it were a human volunteer recording.

## 4. Audio acceptance checks

The current dataset validator expects:

- [ ] WAV, mono, 16-bit PCM.
- [ ] Sample rate from 16 kHz through 48 kHz.
- [ ] Each sample from 0.5 through 20 seconds.
- [ ] One clear speaker per sample.
- [ ] A faithful Arabic transcript matching the spoken words.
- [ ] An anonymized speaker ID and explicit voice-synthesis consent reference.
- [ ] A SHA-256 checksum for every accepted audio file.
- [ ] No unlisted WAV files in the approved dataset directory.

Reject samples with clipping, silence-only content, corrupted audio, overlapping speakers, mismatched transcripts, or uncertain consent.

## 5. Dataset split and privacy

- [ ] Deduplicate identical or near-identical recordings before splitting.
- [ ] Split by speaker, not by individual utterance: a speaker must appear in only one of train, validation, or test.
- [ ] Keep MSA and Egyptian Arabic labels separate.
- [ ] Keep the test set sealed from training and tuning.
- [ ] Store consent records separately from audio, transcripts, and anonymized metadata.
- [ ] Restrict access to the minimum number of authorized project maintainers.
- [ ] Never commit raw audio, consent forms, participant contact details, or private keys to GitHub.
- [ ] Record provenance, rights basis, license/permission scope, reviewer, review date, and intended use in the approved manifest.

## 6. Withdrawal and deletion

- [ ] Provide the participant with a clear private contact route for withdrawal requests.
- [ ] Verify the request using the separate consent record without exposing identity in the dataset.
- [ ] Remove the participant's audio and transcripts from active dataset versions and rebuild affected manifests/checksums.
- [ ] Record the deletion action in a private audit log.
- [ ] Explain any limits on removing material already included in a released model; do not promise model unlearning unless it has been technically demonstrated.

## 7. Final approval gate

A dataset is **not approved for training** until all of the following are true:

- [ ] Consent and rights have been reviewed and approved.
- [ ] Every sample passes the technical and transcript checks.
- [ ] Speaker IDs are anonymized and splits are speaker-disjoint.
- [ ] Privacy and provenance review is complete.
- [ ] The manifest passes `ai_engine/speech_dataset.py` validation.
- [ ] A project maintainer explicitly approves the exact dataset version for the stated use.

Until that gate passes, keep the dataset quarantined and do not start training. The text-only evaluation prompt bank is not training data.
