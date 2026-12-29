import { randomUUID } from "node:crypto";
import { actorFrom, isResponse, rejectCrossSite } from "@/lib/http";
import { bad, json } from "@/lib/access";
import { sql } from "@/lib/db";
import { TEMPLATES } from "@/engine/templates";
import type { DaycastModel } from "@/engine/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const listings = await sql<{
    id: string;
    title: string;
    blurb: string;
    creator_name: string;
    created_at: string;
    remix_count: number;
    rating: string | null;
    votes: string;
    body: DaycastModel;
  }>(
    `select g.id, g.title, g.blurb, g.creator_name, g.created_at, g.remix_count, g.body,
            avg(r.stars)::text as rating, count(r.stars)::text as votes
     from gallery_listing g
     left join listing_rating r on r.listing_id = g.id
     group by g.id
     order by coalesce(avg(r.stars), 0) desc, g.created_at desc
     limit 40`,
  );
  return json({
    templates: TEMPLATES.map((t) => ({
      id: t.templateId,
      title: t.name,
      blurb: t.summary,
      creator: "Daycast sample",
      sample: true,
      body: t,
    })),
    community: listings.map((row) => ({
      ...row,
      rating: row.rating ? Number(row.rating) : null,
      votes: Number(row.votes),
    })),
  });
}

export async function POST(request: Request) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const body = (await request.json().catch(() => null)) as {
    action?: "rate" | "remix";
    listingId?: string;
    stars?: number;
  } | null;
  if (!body?.listingId) return bad("Choose a listing.");
  const listings = await sql<{ id: string; body: DaycastModel; title: string }>(
    "select id, body, title from gallery_listing where id = $1",
    [body.listingId],
  );
  const listing = listings[0];
  if (!listing) return bad("That listing was not found.", 404);

  if (body.action === "rate") {
    const stars = Math.round(Number(body.stars));
    if (stars < 1 || stars > 5) return bad("Rate from 1 to 5.");
    await sql(
      `insert into listing_rating (listing_id, user_id, stars) values ($1, $2, $3)
       on conflict (listing_id, user_id) do update set stars = excluded.stars`,
      [listing.id, actor.id, stars],
    );
    return json({ ok: true });
  }

  if (body.action === "remix") {
    const count = await sql<{ n: string }>("select count(*)::text as n from model where workspace_id = $1", [actor.workspaceId]);
    if (Number(count[0]?.n ?? 0) >= actor.plan.models) {
      return bad(`The ${actor.plan.name} plan holds ${actor.plan.models} models.`, 402);
    }
    const model = structuredClone(listing.body);
    model.name = `${listing.title} remix`.slice(0, 80);
    model.sample = false;
    const id = randomUUID();
    await sql(
      "insert into model (id, workspace_id, owner_id, name, body, sample) values ($1, $2, $3, $4, $5::jsonb, false)",
      [id, actor.workspaceId, actor.id, model.name, JSON.stringify(model)],
    );
    await sql("update gallery_listing set remix_count = remix_count + 1 where id = $1", [listing.id]);
    return json({ id, name: model.name });
  }

  return bad("Unknown gallery action.");
}
