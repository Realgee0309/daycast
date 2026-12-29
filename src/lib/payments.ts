import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { sql } from "./db";
import { PLANS, type PlanId } from "./plans";

export interface CheckoutRequest {
  userId: string;
  email: string;
  plan: PlanId;
  currency: string;
  amount: number;
  method: "card" | "mpesa";
  phone?: string;
  origin: string;
}

export interface CheckoutResult {
  mode: "test" | "live" | "unavailable";
  provider: string;
  status: string;
  reference: string;
  message: string;
  movedMoney: boolean;
  checkoutUrl?: string;
}

export interface ProviderClient {
  initialize(input: {
    email: string;
    amount: number;
    currency: string;
    reference: string;
    method: "card" | "mpesa";
    callbackUrl: string;
    metadata: Record<string, string>;
  }): Promise<{ authorizationUrl: string; reference: string }>;
  verify(reference: string): Promise<{ paid: boolean; amount: number; currency: string }>;
}

export function paymentsTestMode(): boolean {
  if (process.env.PAYMENTS_TEST_MODE === "1") return true;
  if (process.env.PAYMENTS_TEST_MODE === "0") return false;
  const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
  if (published || process.env.NODE_ENV === "production") return false;
  return true;
}

export function paystackReady(): boolean {
  return Boolean(process.env.PAYSTACK_SECRET_KEY?.trim());
}

export function paymentMode(): { card: "test" | "live" | "unavailable"; mpesa: "test" | "live" | "unavailable" } {
  if (paystackReady()) return { card: "live", mpesa: "live" };
  if (paymentsTestMode()) return { card: "test", mpesa: "test" };
  return { card: "unavailable", mpesa: "unavailable" };
}

export function paystackClient(secret = process.env.PAYSTACK_SECRET_KEY?.trim() ?? ""): ProviderClient {
  return {
    async initialize(input) {
      const channels = input.method === "mpesa" ? ["mobile_money"] : ["card"];
      const response = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
        body: JSON.stringify({
          email: input.email,
          amount: Math.round(input.amount * 100),
          currency: input.currency,
          reference: input.reference,
          channels,
          callback_url: input.callbackUrl,
          metadata: input.metadata,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        status?: boolean;
        data?: { authorization_url?: string; reference?: string };
        message?: string;
      };
      if (!response.ok || !body.status || !body.data?.authorization_url) {
        throw new Error(body.message || "Paystack did not start the checkout. No plan change was made.");
      }
      return { authorizationUrl: body.data.authorization_url, reference: body.data.reference || input.reference };
    },
    async verify(reference) {
      const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { authorization: `Bearer ${secret}` },
      });
      const body = (await response.json().catch(() => ({}))) as {
        status?: boolean;
        data?: { status?: string; amount?: number; currency?: string };
      };
      const paid = Boolean(body.status && body.data?.status === "success");
      return {
        paid,
        amount: (body.data?.amount ?? 0) / 100,
        currency: body.data?.currency ?? "",
      };
    },
  };
}

export async function startCheckout(req: CheckoutRequest, client?: ProviderClient): Promise<CheckoutResult> {
  if (req.plan !== "studio" && req.plan !== "team") throw new Error("Choose Studio or Team.");
  if (!PLANS[req.plan]) throw new Error("Unknown plan.");

  if (paystackReady() || client) {
    const provider = client ?? paystackClient();
    const reference = `dc_${randomUUID().replace(/-/g, "")}`;
    const started = await provider.initialize({
      email: req.email,
      amount: req.amount,
      currency: req.currency,
      reference,
      method: req.method,
      callbackUrl: `${req.origin}/billing/return`,
      metadata: { userId: req.userId, plan: req.plan },
    });
    await sql(
      `insert into payment_event (id, user_id, provider, mode, plan, amount, currency, status, reference)
       values ($1, $2, 'paystack', 'live', $3, $4, $5, 'live_pending', $6)`,
      [randomUUID(), req.userId, req.plan, req.amount, req.currency, started.reference],
    );
    return {
      mode: "live",
      provider: "paystack",
      status: "live_pending",
      reference: started.reference,
      movedMoney: false,
      checkoutUrl: started.authorizationUrl,
      message: "Finish payment with Paystack. The plan changes only after Paystack confirms the payment.",
    };
  }

  if (!paymentsTestMode()) {
    return {
      mode: "unavailable",
      provider: "none",
      status: "unavailable",
      reference: "",
      movedMoney: false,
      message: "Paid plans are not open for checkout yet.",
    };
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
  if (!paymentsTestMode()) throw new Error("Test payments are off.");
  if (!reference.startsWith("test_")) throw new Error("Only a test checkout can be confirmed here.");
  const rows = await sql<{ plan: PlanId; status: string; provider: string }>(
    "select plan, status, provider from payment_event where reference = $1 and user_id = $2",
    [reference, userId],
  );
  const row = rows[0];
  if (!row) throw new Error("That test checkout was not found.");
  if (row.status === "test_paid") {
    return {
      mode: "test",
      provider: row.provider,
      status: "test_paid",
      reference,
      movedMoney: false,
      message: "TEST MODE: the plan is already unlocked for testing. No real money moved.",
    };
  }
  if (row.status !== "test_pending") throw new Error("That checkout cannot be confirmed.");
  await sql("update payment_event set status = 'test_paid' where reference = $1 and user_id = $2", [reference, userId]);
  await activatePlan(userId, row.plan, "test");
  return {
    mode: "test",
    provider: row.provider,
    status: "test_paid",
    reference,
    movedMoney: false,
    message: "TEST MODE: the plan is unlocked for testing. No real money moved.",
  };
}

export function verifyPaystackSignature(rawBody: string, signature: string, secret: string): boolean {
  if (!signature || !secret) return false;
  const digest = createHmac("sha512", secret).update(rawBody).digest("hex");
  const a = Buffer.from(digest);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function applyVerifiedPayment(input: {
  eventId: string;
  reference: string;
  paid: boolean;
}): Promise<{ applied: boolean; duplicate: boolean }> {
  const existing = await sql("select id from webhook_event where id = $1", [input.eventId]);
  if (existing.length) return { applied: false, duplicate: true };
  await sql("insert into webhook_event (id, provider, reference) values ($1, 'paystack', $2)", [input.eventId, input.reference]);
  if (!input.paid) return { applied: false, duplicate: false };
  const rows = await sql<{ user_id: string; plan: PlanId; status: string }>(
    "select user_id, plan, status from payment_event where reference = $1",
    [input.reference],
  );
  const row = rows[0];
  if (!row) return { applied: false, duplicate: false };
  if (row.status === "live_paid") return { applied: false, duplicate: true };
  await sql("update payment_event set status = 'live_paid' where reference = $1", [input.reference]);
  await activatePlan(row.user_id, row.plan, "paystack");
  return { applied: true, duplicate: false };
}

export async function cancelRenewal(userId: string): Promise<void> {
  await sql("update profile set cancel_at_period_end = true where user_id = $1", [userId]);
}

export async function refreshPlan(userId: string): Promise<void> {
  const rows = await sql<{ plan: string; plan_renews_at: string | null; cancel_at_period_end: boolean }>(
    "select plan, plan_renews_at, cancel_at_period_end from profile where user_id = $1",
    [userId],
  );
  const row = rows[0];
  if (!row || row.plan === "free" || !row.plan_renews_at) return;
  if (new Date(row.plan_renews_at).getTime() > Date.now()) return;
  if (row.cancel_at_period_end) {
    await sql("update profile set plan = 'free', plan_status = 'canceled', cancel_at_period_end = false where user_id = $1", [userId]);
  } else {
    await sql("update profile set plan_status = 'past_due' where user_id = $1", [userId]);
  }
}

async function activatePlan(userId: string, plan: PlanId, provider: string): Promise<void> {
  const renews = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  await sql(
    "update profile set plan = $1, plan_status = $2, plan_renews_at = $3, cancel_at_period_end = false, billing_provider = $4 where user_id = $5",
    [plan, provider === "test" ? "test" : "active", renews, provider, userId],
  );
}
