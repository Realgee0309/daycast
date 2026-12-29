import { bad, json } from "@/lib/access";
import { sql } from "@/lib/db";
import { runSimulation } from "@/engine/simulate";
import type { DaycastModel } from "@/engine/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(token)) return bad("Share link not found.", 404);
  const rows = await sql<{ snapshot: unknown }>("select snapshot from share_link where token = $1", [token]);
  if (!rows[0]) return bad("Share link not found.", 404);
  return json({ snapshot: rows[0].snapshot });
}

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(token)) return bad("Share link not found.", 404);
  const rows = await sql<{ snapshot: { model: DaycastModel } }>("select snapshot from share_link where token = $1", [
    token,
  ]);
  if (!rows[0]) return bad("Share link not found.", 404);
  const body = (await request.json().catch(() => ({}))) as { model?: DaycastModel };
  const model = body.model ?? rows[0].snapshot.model;
  try {
    const result = runSimulation(model, { trials: 250, seed: 7, playback: false });
    return json({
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
    });
  } catch (error) {
    return bad(error instanceof Error ? error.message : "Could not run that model.");
  }
}
