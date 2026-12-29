import { actorFrom, isResponse, rejectCrossSite } from "@/lib/http";
import { bad, json } from "@/lib/access";
import { cancelRenewal, confirmTestCheckout, paymentMode, refreshPlan, startCheckout } from "@/lib/payments";
import { priceFor, type PlanId } from "@/lib/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  await refreshPlan(actor.id);
  return json({
    mode: paymentMode(),
    plan: actor.plan,
    currency: actor.currency,
    prices: {
      currency: priceFor(actor.currency, "studio").currency,
      studio: priceFor(actor.currency, "studio").amount,
      team: priceFor(actor.currency, "team").amount,
    },
    note: "These are Daycast list prices for the selected currency.",
  });
}

export async function POST(request: Request) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const body = (await request.json().catch(() => null)) as {
    action?: "start" | "confirm" | "cancel";
    plan?: PlanId;
    method?: "card" | "mpesa";
    phone?: string;
    reference?: string;
  } | null;
  try {
    if (body?.action === "cancel") {
      await cancelRenewal(actor.id);
      return json({ ok: true, message: "Renewal is canceled. The current plan stays until the paid period ends." });
    }
    if (body?.action === "confirm") {
      if (!body.reference) return bad("Missing test reference.");
      return json(await confirmTestCheckout(actor.id, body.reference));
    }
    const plan = body?.plan;
    if (plan !== "studio" && plan !== "team") return bad("Choose Studio or Team.");
    const method = body?.method === "mpesa" ? "mpesa" : "card";
    const price = priceFor(actor.currency, plan);
    const origin = request.headers.get("origin") || "";
    const result = await startCheckout({
      userId: actor.id,
      email: actor.email,
      plan,
      currency: price.currency,
      amount: price.amount,
      method,
      phone: body?.phone,
      origin,
    });
    return json(result);
  } catch (error) {
    return bad(error instanceof Error ? error.message : "Checkout failed.");
  }
}
