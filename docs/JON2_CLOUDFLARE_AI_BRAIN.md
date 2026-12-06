# Jon2 Cloudflare AI chat runtime

This branch adds an alternative chat inference path that does **not** use the private-model owner login, private checkpoint download, Python runtime, or a new database.

## Architecture

- The browser calls the existing same-origin `POST /api/chat` route.
- The Pages Function forwards the request to `cloudflare/worker.js`.
- The Worker calls the Cloudflare Workers AI binding (`env.AI.run`) server-side.
- The default model is `@cf/google/gemma-4-26b-a4b-it`; it can be overridden with the non-secret `JON2_AI_MODEL` variable.
- The chat client sends the last eight turns from the current page session. This is short-term context only; it is not durable cross-device memory.
- The existing Jon2 original checkpoint and private-model authentication routes are not deleted or modified by this alternative.

## One-time Cloudflare setup

For the **Preview** environment first:

1. Open Cloudflare Dashboard → Workers & Pages → `jon2-ai`.
2. Open Settings → Bindings → Add → Workers AI.
3. Set the variable name to exactly `AI`.
4. Save and redeploy the Preview deployment.

Cloudflare Pages requires the binding to be configured in the dashboard. No owner password, session secret, API key, or new D1 database is required for this chat route.

After preview inference is verified, add the same binding to Production only when the owner explicitly approves a production release, then redeploy.

## Free usage boundary

Cloudflare currently documents 10,000 Neurons per day on Workers AI Free. When that daily allocation is exhausted, inference requests fail until the daily reset; this implementation does not switch to a paid plan or a paid external provider. Actual request count depends on model, input size, and generated tokens. Monitor usage in the Cloudflare dashboard.

## Security and privacy

- The model call happens server-side; no provider credential is exposed to the browser.
- The route accepts only the approved Jon2 browser origins and rejects requests with no Origin header.
- Request bodies are bounded by the existing Worker JSON reader.
- Origin checks are not user authentication and do not prevent a determined caller from spoofing an Origin header. Before broad public release, add Cloudflare rate limiting/WAF rules or an abuse-control mechanism.
- Do not send private conversations to third-party services through this route; it uses the Cloudflare Workers AI binding.
- The current-page conversation context is held in browser memory only and is cleared on reload.

## Verification status

Implemented in code, but **not yet runtime-tested**. The binding must be added in the Cloudflare Preview dashboard before `/api/health` reports the AI engine as available. Then test a real Arabic prompt and inspect the response quality, latency, and daily Neuron usage. Do not mark the model as quality-approved until those checks are completed.

## Suggested first test

Ask: `اشرحلي الفرق بين الذاكرة قصيرة المدى والذاكرة طويلة المدى بمثال بسيط باللهجة المصرية.`

Expected behavior: one coherent Egyptian Arabic answer that explains the distinction, gives an example, and does not repeat the question.
