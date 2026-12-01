# Jon2 private Safari model bundle on Cloudflare R2

This branch adds a private R2 delivery path for the original Jon2 Safari bundle. It does not upload model weights to GitHub and does not deploy the Worker.

## Required Cloudflare setup

1. In Cloudflare R2, create a bucket named `jon2-private-models-r2`.
2. Keep public bucket access disabled. Do not enable an `r2.dev` public URL or custom public domain.
3. Upload exactly these objects:
   - `original-v1/manifest.json`
   - `original-v1/weights.bin`
4. In the Worker, add the R2 binding named `JON2_MODEL_BUCKET` pointing to that bucket. The matching Wrangler binding is already proposed in `wrangler.toml`.
5. Deploy the Worker only after the bucket and objects exist. Until then the new routes intentionally return an unavailable response.

## Export the private bundle

Run from the repository root on a machine that already has the private original checkpoint and the project's Python/PyTorch dependencies:

```bash
python ai_engine/export_safari_bundle.py --checkpoint /private/jon2-last.pt --output-dir /private/jon2-safari
```

The exporter creates `manifest.json` and `weights.bin`. Keep the output directory private. Before upload, confirm:
- `manifest.checkpoint.sha256` equals the approved checkpoint SHA pinned in the site.
- `manifest.weights_sha256` equals the approved weights SHA pinned in the site.
- The checkpoint is the original Jon2 model, not a replacement model.

The currently pinned values in `index.html` are:
- Checkpoint: `edf96971187f93642f36282e270c2d2f3a6db39565b30d7898e856a49e0eaec2`
- Safari weights: `814f39f3a02e66cdd387efaa09e6000f0f5ee42f67fae4a3207c7f6e14e94884`

If either value differs, stop. Do not change the pins or upload an unreviewed bundle.

## Create a restricted download key

The Worker accepts the restricted `model:read` scope. For compatibility, an existing read-only `api:read` key is also accepted. Prefer `model:read` for a newly issued download-only key. Example for a trusted local shell where the master key is already held in a local environment variable:

```bash
curl -X POST "https://jon2-ai.jonkabeel-star.workers.dev/api/keys/issue" \
  -H "Authorization: Bearer $JON2_MASTER_KEY" \
  -H "Content-Type: application/json" \
  --data '{"label":"Jon2 private Safari bundle","scopes":["model:read"],"expirationDays":365}'
```

Do not put the master key or issued API key in GitHub, source files, screenshots, or chat messages. Save the returned `jon2_live_...` key in the Jon2 site's local API-key panel. The browser sends it only to the HTTPS Cloudflare Worker bundle routes. An existing active `api:read` key can be used without changing its scope.

## Browser behavior

- The Worker checks the API key against D1 and requires the `model:read` scope.
- The Worker streams only the two fixed object paths from the private R2 bucket; clients cannot select arbitrary object keys.
- Safari verifies the checkpoint and weights SHA-256 pins while loading.
- On successful load, the browser saves the verified manifest and weights in IndexedDB.
- Later visits restore the saved bundle locally. Safari storage persistence is requested but browser eviction is still possible.
- The public chat calls the original local `generate()` function with recent user/assistant turns.
- The page withholds any generated result unless the worker reports `qualityPassed: true`. It does not replace rejected or unavailable output with a canned response.

## Verification limits

A passing SHA-256 check proves file identity, not Arabic understanding. The current quality gate detects malformed/repetitive text only; it does not prove semantic correctness, factuality, or conversational intelligence. The iPhone runtime, real bundle download, and Arabic dialogue suite still require execution on a real device after R2 is configured.

## Deployment boundary: Cloudflare Pages vs. the model Worker

The website deployment log may report that Pages skipped the repository's `wrangler.toml` because it is not a Pages configuration (it lacks `pages_build_output_dir`). That does not by itself mean the static site deployment failed.

Do not add `pages_build_output_dir` to this Worker configuration just to silence the Pages warning. The root `wrangler.toml` describes the standalone Worker entry point `cloudflare/worker.js` and its `JON2_MODEL_BUCKET` R2 binding. A Pages deployment that publishes assets and compiles `/functions` does not, by that fact alone, deploy this standalone Worker or attach its R2 binding.

Before the Safari bundle can be downloaded, the standalone Worker must be deployed separately using this Worker configuration, and its deployed environment must have both the existing `JON2_DB` D1 binding and the `JON2_MODEL_BUCKET` R2 binding. Verify the Worker health and authenticated model routes after deployment. Do not treat a successful Pages asset deployment as proof that the Worker routes or R2 binding are live.
