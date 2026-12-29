import { applyVerifiedPayment, paystackClient, verifyPaystackSignature } from "@/lib/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const secret = process.env.PAYSTACK_SECRET_KEY?.trim() ?? "";
  if (!secret) return Response.json({ error: "Paystack is not configured." }, { status: 503 });
  const raw = await request.text();
  const signature = request.headers.get("x-paystack-signature") ?? "";
  if (!verifyPaystackSignature(raw, signature, secret)) {
    return Response.json({ error: "Invalid signature." }, { status: 401 });
  }
  const event = JSON.parse(raw) as {
    event?: string;
    data?: { reference?: string; id?: number; status?: string };
  };
  const reference = event.data?.reference ?? "";
  const eventId = `${event.event ?? "event"}:${event.data?.id ?? reference}`;
  if (!reference) return Response.json({ ok: true });
  let paid = event.event === "charge.success" && event.data?.status === "success";
  if (paid) {
    const verified = await paystackClient(secret).verify(reference);
    paid = verified.paid;
  }
  const result = await applyVerifiedPayment({ eventId, reference, paid });
  return Response.json({ ok: true, ...result });
}
