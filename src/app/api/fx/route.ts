import { actorFrom, isResponse, rejectCrossSite } from "@/lib/http";
import { bad, json } from "@/lib/access";
import { sql } from "@/lib/db";
import { SAMPLE_FX, SAMPLE_FX_NOTE } from "@/engine/templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const saved = await sql("select base, quote, rate, source, as_of from fx_rate where user_id = $1", [actor.id]);
  return json({
    saved,
    sample: SAMPLE_FX,
    sampleNote: SAMPLE_FX_NOTE,
  });
}

export async function POST(request: Request) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const body = (await request.json().catch(() => null)) as {
    action?: "save" | "fetch";
    base?: string;
    quote?: string;
    rate?: number;
  } | null;

  if (body?.action === "fetch") {
    const base = (body.base ?? "USD").toUpperCase();
    if (!/^[A-Z]{3}$/.test(base)) return bad("Choose a base currency.");
    try {
      const response = await fetch(`https://open.er-api.com/v6/latest/${base}`, { cache: "no-store" });
      if (!response.ok) return bad("The published rate service did not answer. No rate was invented.", 502);
      const data = (await response.json()) as {
        result?: string;
        time_last_update_utc?: string;
        rates?: Record<string, number>;
        provider?: string;
      };
      if (data.result !== "success" || !data.rates) {
        return bad("The published rate service returned no rates. No rate was invented.", 502);
      }
      return json({
        live: false,
        source: "ExchangeRate-API open endpoint",
        asOf: data.time_last_update_utc ?? null,
        note: "Published reference rates, not a bank dealing quote and not a promise of the rate you will get.",
        rates: data.rates,
      });
    } catch {
      return bad("Could not reach the published rate service. No rate was invented.", 502);
    }
  }

  const base = body?.base?.toUpperCase() ?? "";
  const quote = body?.quote?.toUpperCase() ?? "";
  const rate = Number(body?.rate);
  if (!/^[A-Z]{3}$/.test(base) || !/^[A-Z]{3}$/.test(quote) || !(rate > 0)) {
    return bad("Enter two currencies and a positive rate.");
  }
  await sql(
    `insert into fx_rate (user_id, base, quote, rate, source, as_of)
     values ($1, $2, $3, $4, $5, now())
     on conflict (user_id, base, quote) do update set rate = excluded.rate, source = excluded.source, as_of = now()`,
    [actor.id, base, quote, rate, "Entered by you"],
  );
  return json({ ok: true, source: "Entered by you" });
}
