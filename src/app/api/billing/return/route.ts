import { actorFrom, isResponse } from "@/lib/http";
import { bad, json } from "@/lib/access";
import { applyVerifiedPayment, paystackClient, paystackReady } from "@/lib/payments";
import { sql } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const reference = new URL(request.url).searchParams.get("reference") ?? "";
  if (!reference) return bad("Missing payment reference.");
  const owned = await sql("select reference from payment_event where reference = $1 and user_id = $2", [reference, actor.id]);
  if (!owned[0]) return bad("That payment was not found.", 404);
  if (!paystackReady()) return bad("Paystack is not configured.", 503);
  const verified = await paystackClient().verify(reference);
  const result = await applyVerifiedPayment({
    eventId: `return:${reference}`,
    reference,
    paid: verified.paid,
  });
  return json({ paid: verified.paid, ...result });
}
