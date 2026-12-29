import { json } from "@/lib/access";
import { mailConfigured } from "@/lib/mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return json({
    configured: mailConfigured(),
    note: mailConfigured()
      ? "Password reset and invites can be sent by email."
      : "Email is not connected. Invite codes and password help stay on screen.",
  });
}
