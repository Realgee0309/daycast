import { randomUUID } from "node:crypto";
import { sql } from "./db";
import { PLANS, type PlanId } from "./plans";

export interface CheckoutRequest {
  userId: string;
  plan: PlanId;
  currency: string;
  amount: number;
  method: "card" | "mpesa";
  phone?: string;
}

export interface CheckoutResult {
  mode: "test" | "live";
  provider: string;
  status: string;
  reference: string;
  message: string;
  movedMoney: boolean;
}

function liveCardReady(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

function liveMpesaReady(): boolean {
  return Boolean(
    process.env.MPESA_CONSUMER_KEY?.trim() &&
      process.env.MPESA_CONSUMER_SECRET?.trim() &&
      process.env.MPESA_PASSKEY?.trim() &&
      process.env.MPESA_SHORTCODE?.trim(),
  );
}

export function paymentMode(): { card: "test" | "live"; mpesa: "test" | "live" } {
  return {
    card: liveCardReady() ? "live" : "test",
    mpesa: liveMpesaReady() ? "live" : "test",
  };
}

/**
 * Payment provider abstraction.
 * With no keys, checkout stays in labeled test mode and never claims money moved.
 * Live adapters are wired only when the matching secrets are present.
 */
export async function startCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
  if (req.plan === "free") throw new Error("The free plan does not need a checkout.");
  const plan = PLANS[req.plan];
  if (!plan) throw new Error("Unknown plan.");

  if (req.method === "card" && liveCardReady()) {
    return liveCardCheckout(req);
  }
  if (req.method === "mpesa" && liveMpesaReady()) {
    return liveMpesaCheckout(req);
  }

  const reference = `test_${randomUUID()}`;
  await sql(
    `insert into payment_event (id, user_id, provider, mode, plan, amount, currency, status, reference)
     values ($1, $2, $3, 'test', $4, $5, $6, 'test_pending', $7)`,
    [randomUUID(), req.userId, req.method === "mpesa" ? "mpesa" : "card", req.plan, req.amount, req.currency, reference],
  );
  return {
    mode: "test",
    provider: req.method === "mpesa" ? "mpesa" : "card",
    status: "test_pending",
    reference,
    movedMoney: false,
    message:
      req.method === "mpesa"
        ? "TEST MODE: no M-Pesa prompt was sent and no money moved. Confirm the test payment to unlock the plan on this account."
        : "TEST MODE: no card was charged and no money moved. Confirm the test payment to unlock the plan on this account.",
  };
}

export async function confirmTestCheckout(userId: string, reference: string): Promise<CheckoutResult> {
  if (!reference.startsWith("test_")) throw new Error("Only a test checkout can be confirmed here.");
  const rows = await sql<{ plan: PlanId; status: string; provider: string; amount: number; currency: string }>(
    "select plan, status, provider, amount, currency from payment_event where reference = $1 and user_id = $2",
    [reference, userId],
  );
  const row = rows[0];
  if (!row) throw new Error("That test checkout was not found.");
  if (row.status !== "test_pending" && row.status !== "test_paid") throw new Error("That checkout cannot be confirmed.");
  await sql("update payment_event set status = 'test_paid' where reference = $1 and user_id = $2", [reference, userId]);
  await sql("update profile set plan = $1, plan_status = 'test' where user_id = $2", [row.plan, userId]);
  return {
    mode: "test",
    provider: row.provider,
    status: "test_paid",
    reference,
    movedMoney: false,
    message: "TEST MODE: the plan is unlocked for testing. No real money moved.",
  };
}

async function liveCardCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
  const key = process.env.STRIPE_SECRET_KEY!.trim();
  const body = new URLSearchParams();
  body.set("mode", "payment");
  body.set("success_url", "https://example.invalid/billing/success");
  body.set("cancel_url", "https://example.invalid/billing/cancel");
  body.set("line_items[0][quantity]", "1");
  body.set("line_items[0][price_data][currency]", req.currency.toLowerCase());
  body.set("line_items[0][price_data][unit_amount]", String(Math.round(req.amount * 100)));
  body.set("line_items[0][price_data][product_data][name]", `Daycast ${req.plan}`);
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body,
  });
  if (!response.ok) {
    throw new Error("The card provider refused the checkout. No plan change was made.");
  }
  const session = (await response.json()) as { id?: string; url?: string };
  const reference = session.id ?? randomUUID();
  await sql(
    `insert into payment_event (id, user_id, provider, mode, plan, amount, currency, status, reference)
     values ($1, $2, 'card', 'live', $3, $4, $5, 'live_pending', $6)`,
    [randomUUID(), req.userId, req.plan, req.amount, req.currency, reference],
  );
  return {
    mode: "live",
    provider: "card",
    status: "live_pending",
    reference,
    movedMoney: false,
    message: session.url
      ? `Card checkout created. Finish payment at the provider before the plan changes. ${session.url}`
      : "Card checkout created. The plan changes only after the provider confirms payment.",
  };
}

async function liveMpesaCheckout(req: CheckoutRequest): Promise<CheckoutResult> {
  // Daraja STK push. Called only when all M-Pesa secrets are present.
  const key = process.env.MPESA_CONSUMER_KEY!.trim();
  const secret = process.env.MPESA_CONSUMER_SECRET!.trim();
  const tokenRes = await fetch(
    "https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials",
    { headers: { authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}` } },
  );
  if (!tokenRes.ok) throw new Error("M-Pesa authentication failed. No money moved.");
  const token = ((await tokenRes.json()) as { access_token?: string }).access_token;
  if (!token) throw new Error("M-Pesa authentication failed. No money moved.");
  const shortcode = process.env.MPESA_SHORTCODE!.trim();
  const passkey = process.env.MPESA_PASSKEY!.trim();
  const timestamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString("base64");
  const phone = (req.phone ?? "").replace(/\D/g, "");
  if (phone.length < 9) throw new Error("Enter the M-Pesa phone number.");
  const stk = await fetch("https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      BusinessShortCode: shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: "CustomerPayBillOnline",
      Amount: Math.max(1, Math.round(req.amount)),
      PartyA: phone,
      PartyB: shortcode,
      PhoneNumber: phone,
      CallBackURL: "https://example.invalid/api/billing/mpesa",
      AccountReference: "Daycast",
      TransactionDesc: `Daycast ${req.plan}`,
    }),
  });
  if (!stk.ok) throw new Error("M-Pesa did not accept the request. No plan change was made.");
  const payload = (await stk.json()) as { CheckoutRequestID?: string };
  const reference = payload.CheckoutRequestID ?? randomUUID();
  await sql(
    `insert into payment_event (id, user_id, provider, mode, plan, amount, currency, status, reference)
     values ($1, $2, 'mpesa', 'live', $3, $4, $5, 'live_pending', $6)`,
    [randomUUID(), req.userId, req.plan, req.amount, req.currency, reference],
  );
  return {
    mode: "live",
    provider: "mpesa",
    status: "live_pending",
    reference,
    movedMoney: false,
    message: "An M-Pesa prompt was requested. The plan changes only after payment is confirmed.",
  };
}
