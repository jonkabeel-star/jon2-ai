# Private Storage Provider Decision — R2 Candidate

**Status: NOT SELECTED. NO BUCKET CREATED. NO COLLECTION AUTHORIZED.**

This document evaluates Cloudflare R2 as a possible storage component for a future private Jon2 speech dataset. It is a technical screening only, not a provider approval, legal review, or authorization to collect participant data.

## 1. Current pricing facts

According to Cloudflare's published R2 pricing:
- Standard storage includes 10 GB-month per month at no charge.
- Standard Class A operations include 1 million requests per month.
- Standard Class B operations include 10 million requests per month.
- Egress is listed as free.
- Usage above included allowances is billed at published rates. The current page lists Standard storage at $0.015 per GB-month, Class A at $4.50 per million requests, and Class B at $0.36 per million requests.
- The free allowance does not apply to Infrequent Access storage.

Sources:
- https://developers.cloudflare.com/r2/pricing/
- https://www.cloudflare.com/plans/

**Zero-cost conclusion:** R2 may fit a small pilot only if actual usage remains within the monthly free allowances. It is not a guaranteed $0 service at arbitrary scale. No storage may be uploaded until billing exposure and account-level spending safeguards are understood and verified. Do not enable paid storage tiers or accept overage charges for this project.

## 2. Security properties and limits

Cloudflare documents automatic encryption at rest using AES-256 and TLS for data in transit. These are useful baseline controls, but they do not by themselves establish that the complete Jon2 data-handling design is safe.

Source: https://developers.cloudflare.com/r2/reference/data-security/

Before any real participant data is considered, verify:
- Bucket is private; public access and public r2.dev access are disabled.
- No public custom domain, public listing, or anonymous read/write path exists.
- Credentials are least-privilege, scoped, revocable, and never committed to GitHub or exposed in browser code.
- Upload and download authorization is enforced server-side.
- Consent records and identity mapping are stored separately from pseudonymous audio objects.
- Access logs, incident response, retention, backup, and withdrawal/deletion procedures are defined and tested.
- Storage location/region, data residency, subprocessors, contractual terms, and applicable privacy requirements are reviewed before selection.
- For sensitive recordings, assess whether application-level/client-side encryption with separately controlled keys is required; provider-managed encryption alone may not satisfy the project's threat model.

## 3. Retention and deletion

Cloudflare documents lifecycle rules for expiring objects and notes that most lifecycle deletions occur within 24 hours, sometimes longer.

Source: https://developers.cloudflare.com/r2/buckets/object-lifecycles/

Do not promise immediate deletion or model unlearning. Before collection, test object deletion, lifecycle behavior, versioning/backup implications, and withdrawal handling with synthetic test files only. The project must document how copies in backups and logs are handled.

## 4. Decision gates — all must pass

- [ ] Account owner has reviewed current pricing and billing settings.
- [ ] A hard, verified way to prevent unexpected charges is available; if not, R2 is rejected for this $0-only project.
- [ ] Actual bucket location and provider terms are reviewed and accepted.
- [ ] Private-only access is configured and independently tested.
- [ ] Least-privilege credentials and rotation/revocation are tested.
- [ ] Synthetic upload, download, unauthorized-access denial, deletion, and recovery tests pass.
- [ ] Retention, backup, withdrawal, and incident procedures are operational.
- [ ] Participant information and separate recording/training consent documents have completed legal/privacy review.
- [ ] Project owner explicitly approves the final provider decision and collection readiness.

## 5. Current project status

- Provider: **NOT SELECTED**.
- R2: **CANDIDATE ONLY**.
- Bucket: **NOT CREATED OR VERIFIED**.
- Billing guardrails: **NOT VERIFIED**.
- Access controls: **NOT CONFIGURED OR TESTED**.
- Real participant recordings: **NONE COLLECTED**.
- Training: **NOT AUTHORIZED / NOT STARTED**.

Until every applicable gate is evidenced, keep all storage examples synthetic and keep participant information and recordings out of GitHub, GitHub Actions artifacts, public buckets, preview deployments, and the public website.