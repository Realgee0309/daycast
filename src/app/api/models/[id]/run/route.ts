import { randomUUID } from "node:crypto";
import { actorFrom, isResponse, rejectCrossSite } from "@/lib/http";
import { bad, json } from "@/lib/access";
import { sql } from "@/lib/db";
import { runSimulation } from "@/engine/simulate";
import { goalSeek, stressTest, valueOfInformation } from "@/engine/analysis";
import type { DaycastModel } from "@/engine/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const { id } = await context.params;
  const rows = await sql<{ body: DaycastModel }>("select body from model where id = $1 and workspace_id = $2", [
    id,
    actor.workspaceId,
  ]);
  if (!rows[0]) return bad("Model not found.", 404);
  const payload = (await request.json().catch(() => ({}))) as {
    trials?: number;
    seed?: number;
    kind?: "simulate" | "stress" | "goal" | "voi";
    overrides?: Record<string, number>;
  };
  const model = rows[0].body;
  const requested = Math.min(actor.plan.trials, Math.max(40, Math.round(payload.trials ?? 400)));
  const trials = model.operations ? Math.min(requested, 180) : requested;
  const seed = Number.isFinite(payload.seed) ? Number(payload.seed) >>> 0 : 2026;
  const kind = payload.kind ?? "simulate";
  if (kind !== "simulate" && !actor.plan.advanced) {
    return bad("Stress tests, goal seeking, and value of information are on the paid plans.", 402);
  }

  if (kind === "stress") return json({ kind, cases: stressTest(model, seed, Math.min(trials, 300)) });
  if (kind === "goal") return json({ kind, goal: goalSeek(model, seed, Math.min(trials, 160)) });
  if (kind === "voi") return json({ kind, voi: valueOfInformation(model, seed, Math.min(trials, 400)) });

  const previous = await sql<{ summary: { primary?: { probGoal?: number | null; mean?: number } } }>(
    "select summary from run where model_id = $1 order by created_at desc limit 1",
    [id],
  );
  const result = runSimulation(model, {
    trials,
    seed,
    overrides: payload.overrides,
    playback: true,
  });
  const summary = {
    seed: result.seed,
    trials: result.trials,
    primary: {
      id: result.primary.id,
      label: result.primary.label,
      mean: result.primary.mean,
      p10: result.primary.p10,
      p50: result.primary.p50,
      p90: result.primary.p90,
      probGoal: result.primary.probGoal,
    },
    recommendation: result.recommendation,
    plain: result.plain,
  };
  await sql(
    "insert into run (id, model_id, workspace_id, user_id, seed, trials, summary) values ($1, $2, $3, $4, $5, $6, $7::jsonb)",
    [randomUUID(), id, actor.workspaceId, actor.id, seed, trials, JSON.stringify(summary)],
  );
  const before = previous[0]?.summary?.primary?.probGoal;
  const after = result.primary.probGoal;
  if (before != null && after != null && Math.abs(after - before) >= 0.1) {
    await sql(
      "insert into alert (id, user_id, workspace_id, model_id, message) values ($1, $2, $3, $4, $5)",
      [
        randomUUID(),
        actor.id,
        actor.workspaceId,
        id,
        `Outlook changed for ${model.name}: the chance of the goal moved from ${Math.round(before * 100)}% to ${Math.round(after * 100)}%.`,
      ],
    );
  }
  return json({
    kind: "simulate",
    result: {
      ...result,
      outputs: result.outputs.map((o) => ({ ...o, samples: o.samples.slice(0, 400) })),
      primary: { ...result.primary, samples: result.primary.samples.slice(0, 400) },
    },
  });
}
