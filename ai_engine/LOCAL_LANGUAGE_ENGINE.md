# Jon2 Local Language Engine (experimental)

This integration adds an **optional** local OpenAI-compatible inference engine. It does
not replace or modify the original Jon2 checkpoint. The original engine remains the
default unless `JON2_LANGUAGE_ENGINE=local_openai_compatible` is explicitly set.

## Recommended Arabic candidate

- Model: [QCRI/Fanar-1-9B-Instruct](https://huggingface.co/QCRI/Fanar-1-9B-Instruct)
- License stated by the publisher: Apache 2.0
- Languages: Arabic and English; the publisher specifically lists Egyptian Arabic
- Size: 8.7B parameters; official BF16 weights are too large for ordinary machines
- A community GGUF conversion may be used for local llama.cpp testing, but it is
  not an official QCRI artifact. Verify its source, license notice, file integrity,
  and Gemma chat template before use. A Q4_K_M conversion is about 5.4 GB for
  weights alone; runtime memory is higher.

Fanar-2-27B-Instruct is a future high-resource option, not the default local target:
its published BF16 files total about 54.1 GB. Do not attempt to run it on an iPhone,
inside a Cloudflare Worker, or on an ordinary low-memory laptop.

## Local runtime contract

Run a local inference server that exposes an OpenAI-compatible
`POST /v1/chat/completions` endpoint (for example, llama.cpp server). The Jon2
Python API and the inference server must be reachable from the same host.

Environment variables:

- `JON2_LANGUAGE_ENGINE=local_openai_compatible`
- `JON2_LOCAL_LLM_URL=http://127.0.0.1:1234/v1/chat/completions`
- `JON2_LOCAL_LLM_MODEL=QCRI/Fanar-1-9B-Instruct` (or the server's configured model name)
- `JON2_LOCAL_LLM_TOKEN=` (optional; keep secrets out of Git)
- `JON2_LOCAL_LLM_TIMEOUT_SECONDS=90`
- `JON2_LOCAL_LLM_MAX_TOKENS=700`

Remote endpoints are rejected by default. Only set
`JON2_ALLOW_REMOTE_LOCAL_LLM=true` after explicitly reviewing the network and
privacy boundary. Do not expose a local inference server directly to the public
internet.

## Independent release gates

The local engine is deliberately fail-closed. Chat stays unavailable until all
three flags are set after actual tests and human review:

- `JON2_LOCAL_LLM_INFERENCE_TESTED=true`
- `JON2_LOCAL_LLM_QUALITY_REVIEW_PASSED=true`
- `JON2_LOCAL_LLM_RELEASE_APPROVED=true`

The generic Arabic text-integrity check still runs before a reply is returned or
saved to memory. It is not a semantic/factual quality proof. Test Egyptian Arabic,
MSA, multi-turn memory, long questions, factual retrieval, repetition, refusals,
and tool/workflow intent before approving release.

## What this change does not do

- It does not download model weights into GitHub or the frontend.
- It does not create a database or alter existing memory tables.
- It does not modify the original Jon2 checkpoint or enable its public release.
- It does not provide free hosted GPU capacity. Local hardware is required.
- It does not deploy or merge itself into production.
