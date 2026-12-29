import { randomUUID } from "node:crypto";
import { actorFrom, isResponse, rejectCrossSite } from "@/lib/http";
import { bad, json } from "@/lib/access";
import { sql } from "@/lib/db";
import { backtest, fitColumn, parseCsv } from "@/engine/analysis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  if (!actor.plan.advanced) return bad("Fitting history and backtesting are on the paid plans.", 402);
  const body = (await request.json().catch(() => null)) as {
    csv?: string;
    column?: string;
    modelId?: string;
    label?: string;
    predicted?: number;
    actual?: number;
    predictionId?: string;
  } | null;

  if (body?.predictionId && body.actual != null) {
    await sql("update prediction set actual = $1 where id = $2 and user_id = $3 and workspace_id = $4", [
      body.actual,
      body.predictionId,
      actor.id,
      actor.workspaceId,
    ]);
    return json({ ok: true });
  }

  if (body?.modelId && body.predicted != null && body.label) {
    const id = randomUUID();
    await sql(
      "insert into prediction (id, model_id, workspace_id, user_id, label, predicted) values ($1, $2, $3, $4, $5, $6)",
      [id, body.modelId, actor.workspaceId, actor.id, body.label.slice(0, 80), body.predicted],
    );
    return json({ id });
  }

  if (!body?.csv || !body.column) return bad("Upload a CSV and choose a column.");
  if (body.csv.length > 400_000) return bad("That CSV is too large.");
  try {
    const parsed = parseCsv(body.csv);
    if (!parsed.headers.includes(body.column)) return bad("That column is not in the file.");
    const values = parsed.rows.map((row) => Number(String(row[body.column!]).replace(/,/g, ""))).filter((n) => Number.isFinite(n));
    const fit = fitColumn(body.column, values);
    const history = values.length >= 12 ? backtest(values, Math.min(8, Math.floor(values.length / 3))) : null;
    const predictions = body.modelId
      ? await sql(
          "select id, label, predicted, actual, created_at from prediction where model_id = $1 and workspace_id = $2 order by created_at desc limit 20",
          [body.modelId, actor.workspaceId],
        )
      : [];
    return json({ fit, history, rows: values.length, predictions });
  } catch (error) {
    return bad(error instanceof Error ? error.message : "Could not read that CSV.");
  }
}

export async function GET(request: Request) {
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const url = new URL(request.url);
  const modelId = url.searchParams.get("modelId");
  if (!modelId) return bad("Choose a model.");
  const predictions = await sql(
    "select id, label, predicted, actual, created_at from prediction where model_id = $1 and workspace_id = $2 order by created_at desc limit 30",
    [modelId, actor.workspaceId],
  );
  return json({ predictions });
}
