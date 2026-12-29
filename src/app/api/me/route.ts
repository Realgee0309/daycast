import { actorFrom, isResponse, rejectCrossSite } from "@/lib/http";
import { bad, json } from "@/lib/access";
import { sql } from "@/lib/db";
import { paymentMode } from "@/lib/payments";
import { PLANS } from "@/lib/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const models = await sql<{ n: string }>("select count(*)::text as n from model where workspace_id = $1", [
    actor.workspaceId,
  ]);
  const alerts = await sql<{ n: string }>(
    "select count(*)::text as n from alert where user_id = $1 and read = false",
    [actor.id],
  );
  return json({
    user: { id: actor.id, name: actor.name, email: actor.email },
    workspaceId: actor.workspaceId,
    currency: actor.currency,
    plan: actor.plan,
    plans: PLANS,
    usage: { models: Number(models[0]?.n ?? 0) },
    unreadAlerts: Number(alerts[0]?.n ?? 0),
    payments: paymentMode(),
  });
}

export async function POST(request: Request) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const body = (await request.json().catch(() => null)) as { currency?: string } | null;
  const currency = body?.currency?.toUpperCase() ?? "";
  if (!/^[A-Z]{3}$/.test(currency)) return bad("Choose a three-letter currency.");
  await sql("update profile set currency = $1 where user_id = $2", [currency, actor.id]);
  return json({ currency });
}
