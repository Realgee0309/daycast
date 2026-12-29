import { json } from "@/lib/access";
import { sql } from "@/lib/db";
import { TEMPLATES } from "@/engine/templates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const listings = await sql<{
    id: string;
    title: string;
    blurb: string;
    creator_name: string;
    created_at: string;
    body: unknown;
  }>("select id, title, blurb, creator_name, created_at, body from gallery_listing order by created_at desc limit 40");
  return json({
    templates: TEMPLATES.map((t) => ({
      id: t.templateId,
      title: t.name,
      blurb: t.summary,
      creator: "Daycast sample",
      sample: true,
      body: t,
    })),
    community: listings,
  });
}
