import { randomUUID } from "node:crypto";
import { sql } from "./db";
import { planOf, type Plan } from "./plans";

export interface Actor {
  id: string;
  email: string;
  name: string;
  workspaceId: string;
  plan: Plan;
  currency: string;
}

export async function ensureActor(user: { id: string; email: string; name: string }): Promise<Actor> {
  const profiles = await sql<{ currency: string; plan: string }>(
    "select currency, plan from profile where user_id = $1",
    [user.id],
  );
  if (!profiles[0]) {
    await sql("insert into profile (user_id) values ($1) on conflict (user_id) do nothing", [user.id]);
  }
  let membership = await sql<{ workspace_id: string }>(
    "select workspace_id from workspace_member where user_id = $1 order by workspace_id limit 1",
    [user.id],
  );
  if (!membership[0]) {
    const workspaceId = randomUUID();
    await sql("insert into workspace (id, name, owner_id) values ($1, $2, $3)", [
      workspaceId,
      `${user.name || "My"} workspace`,
      user.id,
    ]);
    await sql("insert into workspace_member (workspace_id, user_id, role) values ($1, $2, $3)", [
      workspaceId,
      user.id,
      "owner",
    ]);
    membership = [{ workspace_id: workspaceId }];
  }
  const profile = (
    await sql<{ currency: string; plan: string }>("select currency, plan from profile where user_id = $1", [user.id])
  )[0];
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    workspaceId: membership[0].workspace_id,
    plan: planOf(profile?.plan),
    currency: profile?.currency ?? "KES",
  };
}

export async function requireMember(userId: string, workspaceId: string): Promise<boolean> {
  const rows = await sql("select 1 from workspace_member where workspace_id = $1 and user_id = $2", [
    workspaceId,
    userId,
  ]);
  return rows.length > 0;
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export function bad(message: string, status = 400): Response {
  return json({ error: message }, status);
}
