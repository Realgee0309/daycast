import { randomBytes, randomUUID } from "node:crypto";
import { actorFrom, isResponse, rejectCrossSite } from "@/lib/http";
import { bad, json } from "@/lib/access";
import { sql } from "@/lib/db";
import { runSimulation } from "@/engine/simulate";
import type { DaycastModel } from "@/engine/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const body = (await request.json().catch(() => null)) as { modelId?: string } | null;
  if (!body?.modelId) return bad("Choose a model.");
  const rows = await sql<{ body: DaycastModel }>("select body from model where id = $1 and workspace_id = $2", [
    body.modelId,
    actor.workspaceId,
  ]);
  if (!rows[0]) return bad("Model not found.", 404);
  const result = runSimulation(rows[0].body, { trials: Math.min(actor.plan.trials, 300), seed: 42, playback: false });
  const token = randomBytes(18).toString("base64url");
  const snapshot = {
    model: rows[0].body,
    plain: result.plain,
    recommendation: result.recommendation,
    primary: {
      label: result.primary.label,
      p10: result.primary.p10,
      p50: result.primary.p50,
      p90: result.primary.p90,
      probGoal: result.primary.probGoal,
      histogram: result.primary.histogram,
    },
    sharedBy: actor.name,
  };
  await sql(
    "insert into share_link (token, model_id, workspace_id, created_by, snapshot) values ($1, $2, $3, $4, $5::jsonb)",
    [token, body.modelId, actor.workspaceId, actor.id, JSON.stringify(snapshot)],
  );
  return json({ token, path: `/share/${token}` });
}

export async function PUT(request: Request) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const body = (await request.json().catch(() => null)) as { modelId?: string; title?: string; blurb?: string } | null;
  if (!body?.modelId || !body.title?.trim()) return bad("Add a title for the gallery listing.");
  const rows = await sql<{ body: DaycastModel; name: string }>(
    "select body, name from model where id = $1 and workspace_id = $2",
    [body.modelId, actor.workspaceId],
  );
  if (!rows[0]) return bad("Model not found.", 404);
  const id = randomUUID();
  await sql(
    `insert into gallery_listing (id, model_id, workspace_id, creator_id, creator_name, title, blurb, body)
     values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      id,
      body.modelId,
      actor.workspaceId,
      actor.id,
      actor.name,
      body.title.trim().slice(0, 80),
      (body.blurb ?? "").trim().slice(0, 280),
      JSON.stringify(rows[0].body),
    ],
  );
  return json({ id });
}
