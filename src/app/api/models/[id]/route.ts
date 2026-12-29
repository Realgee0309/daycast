import { actorFrom, isResponse, rejectCrossSite } from "@/lib/http";
import { bad, json } from "@/lib/access";
import { sql } from "@/lib/db";
import { validateModel, type DaycastModel } from "@/engine/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function load(workspaceId: string, id: string) {
  const rows = await sql<{ id: string; body: DaycastModel; name: string; sample: boolean }>(
    "select id, body, name, sample from model where id = $1 and workspace_id = $2",
    [id, workspaceId],
  );
  return rows[0] ?? null;
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const { id } = await context.params;
  const row = await load(actor.workspaceId, id);
  if (!row) return bad("Model not found.", 404);
  const runs = await sql(
    "select id, seed, trials, summary, created_at from run where model_id = $1 and workspace_id = $2 order by created_at desc limit 8",
    [id, actor.workspaceId],
  );
  return json({ model: row, runs });
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const { id } = await context.params;
  const existing = await load(actor.workspaceId, id);
  if (!existing) return bad("Model not found.", 404);
  const body = (await request.json().catch(() => null)) as { model?: DaycastModel } | null;
  if (!body?.model) return bad("Send a model.");
  const issues = validateModel(body.model);
  if (issues.length) return bad(issues[0].message);
  await sql("update model set name = $1, body = $2::jsonb, sample = $3, updated_at = now() where id = $4 and workspace_id = $5", [
    body.model.name.slice(0, 120),
    JSON.stringify(body.model),
    Boolean(body.model.sample),
    id,
    actor.workspaceId,
  ]);
  return json({ ok: true });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const { id } = await context.params;
  await sql("delete from model where id = $1 and workspace_id = $2", [id, actor.workspaceId]);
  return json({ ok: true });
}
