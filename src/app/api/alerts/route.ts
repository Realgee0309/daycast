import { actorFrom, isResponse, rejectCrossSite } from "@/lib/http";
import { json } from "@/lib/access";
import { sql } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const alerts = await sql(
    "select id, message, read, created_at, model_id from alert where user_id = $1 order by created_at desc limit 30",
    [actor.id],
  );
  return json({ alerts });
}

export async function POST(request: Request) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  await sql("update alert set read = true where user_id = $1", [actor.id]);
  return json({ ok: true });
}
