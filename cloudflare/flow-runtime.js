const MAX_FLOW_BYTES = 32768;
const MAX_NODES = 40;
const MAX_EDGES = 80;
const NODE_TYPES = new Set(["trigger", "text", "condition", "transform", "output"]);
const TRANSFORMS = new Set(["trim", "lower", "upper"]);

function flowJson(payload, status = 200, origin = "") {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Vary": "Origin",
  };
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(payload), { status, headers });
}

function flowError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

async function flowReadJson(request) {
  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > MAX_FLOW_BYTES) throw flowError("request_too_large", 413);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_FLOW_BYTES) throw flowError("request_too_large", 413);
  try {
    const value = JSON.parse(raw || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid");
    return value;
  } catch {
    throw flowError("invalid_json", 400);
  }
}

async function flowAuth(request, env, requiredScope) {
  const authorization = request.headers.get("Authorization") || "";
  const key = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!key.startsWith("jon2_live_") || key.length > 160) return null;
  if (!env.JON2_DB || typeof env.JON2_DB.prepare !== "function") throw flowError("flow_store_not_configured", 503);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  const record = await env.JON2_DB.prepare(
    "SELECT id, scopes_json, status, expires_at FROM jon2_api_keys WHERE key_hash = ? LIMIT 1"
  ).bind(hash).first();
  if (!record || record.status !== "active" || !Number.isFinite(Date.parse(record.expires_at)) ||
      Date.parse(record.expires_at) <= Date.now()) return null;
  let scopes;
  try { scopes = JSON.parse(record.scopes_json); } catch { return null; }
  if (!Array.isArray(scopes) || !scopes.includes(requiredScope)) return null;
  return { keyId: record.id };
}

function validateFlowGraph(graph) {
  if (!graph || typeof graph !== "object" || Array.isArray(graph) ||
      !Array.isArray(graph.nodes) || !Array.isArray(graph.edges) ||
      graph.nodes.length < 1 || graph.nodes.length > MAX_NODES ||
      graph.edges.length > MAX_EDGES) throw flowError("invalid_workflow_graph");
  const ids = new Set();
  for (const n of graph.nodes) {
    if (!n || typeof n !== "object" || typeof n.id !== "string" || n.id.length > 80 ||
        ids.has(n.id) || !NODE_TYPES.has(n.type)) throw flowError("invalid_workflow_node");
    ids.add(n.id);
    if (n.name !== undefined && (typeof n.name !== "string" || n.name.length > 100)) throw flowError("invalid_node_name");
    if (n.value !== undefined && (typeof n.value !== "string" || n.value.length > 4000)) throw flowError("invalid_node_value");
    if (n.type === "transform" && !TRANSFORMS.has(n.operation || "trim")) throw flowError("invalid_transform");
  }
  const edgeKeys = new Set();
  for (const e of graph.edges) {
    if (!e || !ids.has(e.from) || !ids.has(e.to) || e.from === e.to ||
        !["next", "true", "false"].includes(e.port)) throw flowError("invalid_workflow_edge");
    const source = graph.nodes.find(n => n.id === e.from);
    if ((source.type === "condition" && !["true", "false"].includes(e.port)) ||
        (source.type !== "condition" && e.port !== "next")) throw flowError("invalid_edge_port");
    const key = e.from + ":" + e.port;
    if (edgeKeys.has(key)) throw flowError("duplicate_edge_port");
    edgeKeys.add(key);
  }
  if (graph.nodes.filter(n => n.type === "trigger").length !== 1) throw flowError("workflow_requires_one_trigger");
  return graph;
}

function executeFlow(graph) {
  const nodes = new Map(graph.nodes.map(n => [n.id, n]));
  const trigger = graph.nodes.find(n => n.type === "trigger");
  let current = trigger.id;
  let value = "";
  const steps = [];
  const visited = new Set();
  let output = null;
  for (let count = 0; count < 100; count += 1) {
    const n = nodes.get(current);
    if (!n) break;
    if (visited.has(n.id)) throw flowError("workflow_cycle_detected", 422);
    visited.add(n.id);
    if (n.type === "text") value = n.value || "";
    else if (n.type === "transform") {
      const op = n.operation || "trim";
      if (op === "trim") value = value.trim();
      if (op === "lower") value = value.toLowerCase();
      if (op === "upper") value = value.toUpperCase();
    } else if (n.type === "condition") {
      const matched = value.includes(n.value || "");
      steps.push({ nodeId: n.id, result: matched ? "true" : "false" });
      const edge = graph.edges.find(e => e.from === n.id && e.port === (matched ? "true" : "false"));
      if (!edge) break;
      current = edge.to;
      continue;
    } else if (n.type === "output") {
      output = value;
      steps.push({ nodeId: n.id, output });
      return { status: "completed", output, steps };
    }
    steps.push({ nodeId: n.id, value });
    const edge = graph.edges.find(e => e.from === n.id && e.port === "next");
    if (!edge) break;
    current = edge.to;
  }
  return { status: "completed_without_output", output, steps };
}

export async function handleFlowRequest(request, env, origin = "") {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "");
  const method = request.method.toUpperCase();
  try {
    if (method === "POST" && path === "/api/flows") {
      const auth = await flowAuth(request, env, "api:write");
      if (!auth) return flowJson({ error: "unauthorized_or_insufficient_scope" }, 401, origin);
      const body = await flowReadJson(request);
      const graph = validateFlowGraph(body.graph);
      const id = typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : crypto.randomUUID();
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "Untitled workflow";
      const now = new Date().toISOString();
      await env.JON2_DB.prepare(
        "INSERT INTO jon2_workflows (id, owner_key_id, name, graph_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, graph_json = excluded.graph_json, updated_at = excluded.updated_at WHERE owner_key_id = excluded.owner_key_id"
      ).bind(id, auth.keyId, name || "Untitled workflow", JSON.stringify(graph), now, now).run();
      const saved = await env.JON2_DB.prepare(
        "SELECT id, name, created_at, updated_at FROM jon2_workflows WHERE id = ? AND owner_key_id = ?"
      ).bind(id, auth.keyId).first();
      if (!saved) return flowJson({ error: "workflow_save_conflict" }, 409, origin);
      return flowJson({ saved: true, workflow: saved }, 201, origin);
    }

    if (method === "GET" && path === "/api/flows") {
      const auth = await flowAuth(request, env, "api:read");
      if (!auth) return flowJson({ error: "unauthorized_or_insufficient_scope" }, 401, origin);
      const result = await env.JON2_DB.prepare(
        "SELECT id, name, created_at, updated_at FROM jon2_workflows WHERE owner_key_id = ? ORDER BY updated_at DESC LIMIT 100"
      ).bind(auth.keyId).all();
      return flowJson({ workflows: result.results || [] }, 200, origin);
    }

    const runsMatch = path.match(/^\\/api\\/flows\\/([0-9a-f-]{36})\\/runs$/i);
    if (method === "GET" && runsMatch) {
      const auth = await flowAuth(request, env, "api:read");
      if (!auth) return flowJson({ error: "unauthorized_or_insufficient_scope" }, 401, origin);
      const owned = await env.JON2_DB.prepare(
        "SELECT id FROM jon2_workflows WHERE id = ? AND owner_key_id = ?"
      ).bind(runsMatch[1], auth.keyId).first();
      if (!owned) return flowJson({ error: "workflow_not_found" }, 404, origin);
      const result = await env.JON2_DB.prepare(
        "SELECT id, status, result_json, created_at FROM jon2_workflow_runs WHERE workflow_id = ? AND owner_key_id = ? ORDER BY created_at DESC LIMIT 50"
      ).bind(runsMatch[1], auth.keyId).all();
      return flowJson({ runs: (result.results || []).map(row => ({ ...row, result: JSON.parse(row.result_json) })) }, 200, origin);
    }

    const runMatch = path.match(/^\/api\/flows\/([0-9a-f-]{36})\/run$/i);
    if (method === "POST" && runMatch) {
      const auth = await flowAuth(request, env, "api:write");
      if (!auth) return flowJson({ error: "unauthorized_or_insufficient_scope" }, 401, origin);
      const record = await env.JON2_DB.prepare(
        "SELECT graph_json FROM jon2_workflows WHERE id = ? AND owner_key_id = ?"
      ).bind(runMatch[1], auth.keyId).first();
      if (!record) return flowJson({ error: "workflow_not_found" }, 404, origin);
      const graph = validateFlowGraph(JSON.parse(record.graph_json));
      const result = executeFlow(graph);
      const runId = crypto.randomUUID();
      await env.JON2_DB.prepare(
        "INSERT INTO jon2_workflow_runs (id, workflow_id, owner_key_id, status, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      ).bind(runId, runMatch[1], auth.keyId, result.status, JSON.stringify(result), new Date().toISOString()).run();
      return flowJson({ runId, ...result }, 200, origin);
    }

    const detailMatch = path.match(/^\/api\/flows\/([0-9a-f-]{36})$/i);
    if (method === "GET" && detailMatch) {
      const auth = await flowAuth(request, env, "api:read");
      if (!auth) return flowJson({ error: "unauthorized_or_insufficient_scope" }, 401, origin);
      const record = await env.JON2_DB.prepare(
        "SELECT id, name, graph_json, created_at, updated_at FROM jon2_workflows WHERE id = ? AND owner_key_id = ?"
      ).bind(detailMatch[1], auth.keyId).first();
      if (!record) return flowJson({ error: "workflow_not_found" }, 404, origin);
      return flowJson({ workflow: { ...record, graph: JSON.parse(record.graph_json) } }, 200, origin);
    }

    return null;
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 503;
    return flowJson({ error: status >= 500 ? "flow_service_unavailable" : error.message }, status, origin);
  }
}
