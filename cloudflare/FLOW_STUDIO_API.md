# Jon2 Flow Studio API — Preview only

Apply D1 migration `0002_create_jon2_workflows.sql` after the existing API-key migration. The endpoints use the existing API key system and require `api:read` or `api:write` scope. Plaintext API keys are never stored.

- `POST /api/flows`: create/update a workflow owned by the calling API key.
- `GET /api/flows`: list the caller's workflows.
- `GET /api/flows/:id`: retrieve one caller-owned workflow.
- `POST /api/flows/:id/run`: execute the saved graph and persist a run record.\n- `GET /api/flows/:id/runs`: retrieve the latest 50 run records for that workflow.

The server validates a bounded graph (40 nodes, 80 edges, 32 KiB request), permits only trigger/text/condition/trim|lower|upper/output nodes, rejects invalid edges, and stops cycles. It does not execute arbitrary JavaScript, call external URLs, run schedules, or process webhooks.

These endpoints are code-only until migration is applied and the feature branch is deployed to an isolated Preview with a test API key. No production configuration or deployment is performed by this change.
