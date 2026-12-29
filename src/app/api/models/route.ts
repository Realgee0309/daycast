import { randomUUID } from "node:crypto";
import { actorFrom, isResponse, rejectCrossSite } from "@/lib/http";
import { bad, json } from "@/lib/access";
import { sql } from "@/lib/db";
import { validateModel, type DaycastModel } from "@/engine/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const rows = await sql<{ id: string; name: string; sample: boolean; updated_at: string; body: DaycastModel }>(
    "select id, name, sample, updated_at, body from model where workspace_id = $1 order by updated_at desc",
    [actor.workspaceId],
  );
  return json({ models: rows });
}

export async function POST(request: Request) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const body = (await request.json().catch(() => null)) as { model?: DaycastModel } | null;
  const model = body?.model;
  if (!model) return bad("Send a model.");
  const issues = validateModel(model);
  if (issues.length) return bad(issues[0].message);
  const count = await sql<{ n: string }>("select count(*)::text as n from model where workspace_id = $1", [
    actor.workspaceId,
  ]);
  if (Number(count[0]?.n ?? 0) >= actor.plan.models) {
    return bad(`The ${actor.plan.name} plan holds ${actor.plan.models} saved models.`, 402);
  }
  const id = randomUUID();
  await sql(
    "insert into model (id, workspace_id, owner_id, name, body, sample) values ($1, $2, $3, $4, $5::jsonb, $6)",
    [id, actor.workspaceId, actor.id, model.name.slice(0, 120), JSON.stringify(model), Boolean(model.sample)],
  );
  return json({ id });
}
