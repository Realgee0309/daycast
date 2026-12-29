import { randomBytes, randomUUID } from "node:crypto";
import { actorFrom, isResponse, rejectCrossSite } from "@/lib/http";
import { bad, json } from "@/lib/access";
import { sql } from "@/lib/db";
import { mailConfigured, sendMail } from "@/lib/mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const members = await sql<{ user_id: string; role: string; name: string; email: string }>(
    `select m.user_id, m.role, u.name, u.email
     from workspace_member m join "user" u on u.id = m.user_id
     where m.workspace_id = $1`,
    [actor.workspaceId],
  );
  const workspace = await sql<{ name: string; owner_id: string }>("select name, owner_id from workspace where id = $1", [
    actor.workspaceId,
  ]);
  return json({ workspace: workspace[0], members, seats: actor.plan.seats });
}

export async function POST(request: Request) {
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const actor = await actorFrom(request);
  if (isResponse(actor)) return actor;
  const body = (await request.json().catch(() => null)) as { action?: "invite" | "join"; email?: string; token?: string } | null;
  if (body?.action === "join") {
    const token = body.token?.trim() ?? "";
    const invites = await sql<{ id: string; workspace_id: string; email: string }>(
      "select id, workspace_id, email from workspace_invite where token = $1",
      [token],
    );
    const invite = invites[0];
    if (!invite) return bad("That invite is not valid.");
    if (invite.email.toLowerCase() !== actor.email.toLowerCase()) return bad("This invite was sent to a different email.");
    const seats = await sql<{ n: string }>("select count(*)::text as n from workspace_member where workspace_id = $1", [
      invite.workspace_id,
    ]);
    const ownerPlan = actor.plan.seats;
    if (Number(seats[0]?.n ?? 0) >= ownerPlan) return bad("That workspace has no free seat on its current plan.", 402);
    await sql(
      "insert into workspace_member (workspace_id, user_id, role) values ($1, $2, 'member') on conflict do nothing",
      [invite.workspace_id, actor.id],
    );
    await sql("delete from workspace_invite where id = $1", [invite.id]);
    return json({ ok: true, workspaceId: invite.workspace_id });
  }

  const email = body?.email?.trim().toLowerCase() ?? "";
  if (!email.includes("@")) return bad("Enter the teammate's email.");
  const members = await sql<{ n: string }>("select count(*)::text as n from workspace_member where workspace_id = $1", [
    actor.workspaceId,
  ]);
  if (Number(members[0]?.n ?? 0) >= actor.plan.seats) {
    return bad(`The ${actor.plan.name} plan includes ${actor.plan.seats} seat${actor.plan.seats === 1 ? "" : "s"}.`, 402);
  }
  const token = randomBytes(12).toString("base64url");
  await sql("insert into workspace_invite (id, workspace_id, email, token) values ($1, $2, $3, $4)", [
    randomUUID(),
    actor.workspaceId,
    email,
    token,
  ]);
  const origin = request.headers.get("origin") || "";
  let emailed = false;
  if (mailConfigured()) {
    const sent = await sendMail({
      to: email,
      subject: "You are invited to a Daycast workspace",
      text: `${actor.name} invited you to a Daycast workspace.\n\nSign in with this email, open Team, and join with this code:\n${token}\n\n${origin ? `${origin}/app` : ""}`,
    });
    emailed = sent.sent;
  }
  return json({
    token,
    emailed,
    note: emailed
      ? "Invite sent. The code is also shown here in case the email is delayed."
      : "Share this invite code with your teammate. Email is not connected, so the code is shown here.",
  });
}
