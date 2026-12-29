import { actorFrom, isResponse, rejectCrossSite } from "@/lib/http";
import { bad, json } from "@/lib/access";
import { confirmTestCheckout, paymentMode, startCheckout } from "@/lib/payments";
import { PLANS, type PlanId } from "@/lib/plans";
import { SAMPLE_FX, SAMPLE_FX_NOTE } from "@/engine/templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  return json({
    mode: paymentMode(),
    plan: actor.plan,
    currency: actor.currency,
    prices: localized(actor.currency),
    note: actor.currency === "USD" ? "Prices are in US dollars." : SAMPLE_FX_NOTE,
  });
}

export async function POST(request: Request) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const body = (await request.json().catch(() => null)) as {
    action?: "start" | "confirm";
    plan?: PlanId;
    method?: "card" | "mpesa";
    phone?: string;
    reference?: string;
  } | null;
  try {
    if (body?.action === "confirm") {
      if (!body.reference) return bad("Missing test reference.");
      return json(await confirmTestCheckout(actor.id, body.reference));
    }
    const plan = body?.plan;
    if (plan !== "studio" && plan !== "team") return bad("Choose Studio or Team.");
    const method = body?.method === "mpesa" ? "mpesa" : "card";
    const prices = localized(actor.currency);
    const amount = plan === "studio" ? prices.studio : prices.team;
    const result = await startCheckout({
      userId: actor.id,
      plan,
      currency: actor.currency,
      amount,
      method,
      phone: body?.phone,
    });
    return json(result);
  } catch (error) {
    return bad(error instanceof Error ? error.message : "Checkout failed.");
  }
}

function localized(currency: string) {
  const usd = SAMPLE_FX.USD;
  const quote = SAMPLE_FX[currency] ?? SAMPLE_FX.USD;
  const factor = currency === "USD" ? 1 : quote / usd;
  return {
    currency: SAMPLE_FX[currency] ? currency : "USD",
    studio: Math.round(PLANS.studio.monthlyUsd * factor),
    team: Math.round(PLANS.team.monthlyUsd * factor),
    sampleRate: currency !== "USD",
  };
}
