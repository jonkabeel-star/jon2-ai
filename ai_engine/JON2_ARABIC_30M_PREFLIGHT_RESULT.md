# Jon2 Arabic 30M Profile — Preflight Result

**Result: NOT READY. Training was not run.**  
Source: GitHub Actions artifact `jon2-arabic-30m-preflight`, produced by the read-only workflow on commit `c41959da9de9ef4cbf442827343a7a00a1847dc9`.

## Measured report

- Profile: `arabic_30m`
- Mode: read-only conservative upper-bound preflight; no training
- Corpus characters: 305,406
- Arabic-script characters: 237,831
- Latin characters: 6,882
- Digit characters: 2,507
- Other characters: 58,186
- Training tokens: 129,768
- Validation tokens: 63,751
- Total probe tokens: 193,519
- Estimated architecture parameters at target vocabulary: 29,938,688
- Existing tokenizer vocabulary in probe: 512
- Target vocabulary: 8,192
- Actual target tokenizer training: skipped
- Tokens per estimated parameter: 0.006464
- Minimum configured tokens per parameter: 20.0
- Context length: 1,024

## Blocking findings

The preflight marked readiness as `false` with two blockers:

1. `corpus_below_minimum_characters`
2. `insufficient_tokens_per_parameter`

The measured ratio (about 0.0065 tokens per estimated parameter) is far below the configured threshold of 20.0. This means the current corpus is nowhere near sufficient for the proposed approximately 30-million-parameter profile under this readiness rule.

## Important limitations

- This is a preflight report, not a training run, model benchmark, or quality evaluation.
- Parameter count is an architecture estimate; the report did not instantiate a model or inspect trained weights.
- The target 8,192-token tokenizer was not trained; the token estimate is explicitly an optimistic upper bound from the 512-token probe.
- Script counts do not classify Modern Standard Arabic versus Egyptian Arabic.
- The report says train/validation splitting is by approved source file and exact normalized Arabic paragraph overlap blocks the run; this does not establish speaker-disjoint speech data.
- It does not prove source rights, consent, privacy, factuality, or linguistic quality; those still require human review.

## Next decision

Do not start training this profile with the current corpus. First audit the source inventory and rights, remove non-Arabic or low-quality material where appropriate, annotate dialects with human review, and obtain substantially more approved, diverse Arabic text. Re-run the read-only preflight after the dataset has genuinely changed.

This report concerns the approximately 30M-parameter Arabic text-model profile, not the independent Jon2 Voice recording dataset. Text-model corpus readiness and voice-recording readiness are separate requirements.
