import { json, requireOwner, readJson, compileWorkflowPlan } from "./_shared.js";

export async function onRequestPost({ request, env }) {
  const denied = await requireOwner(request, env, true);
  if (denied) return denied;
  try {
    const plan = compileWorkflowPlan(await readJson(request));
    return json(200, { plan });
  } catch (error) {
    return json(error.status || 503, { error: error.status ? error.message : "تعذر إعداد معاينة سير العمل." });
  }
}
