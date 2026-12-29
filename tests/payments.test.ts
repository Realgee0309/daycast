import { beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";

process.env.DAYCAST_MEMORY_DB = "1";
process.env.PAYMENTS_TEST_MODE = "1";

describe("payment ledger", () => {
  let sql: typeof import("../src/lib/db").sql;
  let payments: typeof import("../src/lib/payments");
  const userId = `user_${randomUUID()}`;

  beforeAll(async () => {
    const db = await import("../src/lib/db");
    payments = await import("../src/lib/payments");
    sql = db.sql;
    await sql(
      `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       values ($1, 'Pay Tester', $2, false, now(), now())`,
      [userId, `${userId}@example.test`],
    );
    await sql("insert into profile (user_id) values ($1)", [userId]);
  });

  it("starts a mocked live checkout and upgrades only after a verified payment", async () => {
    const reference = `dc_${randomUUID().replace(/-/g, "")}`;
    const started = await payments.startCheckout(
      {
        userId,
        email: "pay@example.test",
        plan: "studio",
        currency: "KES",
        amount: 1500,
        method: "mpesa",
        origin: "https://daycast.example",
      },
      {
        async initialize(input) {
          expect(input.method).toBe("mpesa");
          expect(input.currency).toBe("KES");
          return { authorizationUrl: "https://paystack.test/checkout", reference };
        },
        async verify() {
          return { paid: true, amount: 1500, currency: "KES" };
        },
      },
    );
    expect(started.checkoutUrl).toContain("paystack.test");
    expect(started.movedMoney).toBe(false);
    const before = await sql<{ plan: string }>("select plan from profile where user_id = $1", [userId]);
    expect(before[0].plan).toBe("free");

    const first = await payments.applyVerifiedPayment({ eventId: `evt:${reference}`, reference, paid: true });
    const second = await payments.applyVerifiedPayment({ eventId: `evt:${reference}`, reference, paid: true });
    expect(first.applied).toBe(true);
    expect(second.duplicate).toBe(true);
    const after = await sql<{ plan: string; plan_status: string }>("select plan, plan_status from profile where user_id = $1", [userId]);
    expect(after[0].plan).toBe("studio");
    expect(after[0].plan_status).toBe("active");
  });

  it("cancels renewal and drops to free after the paid period", async () => {
    await payments.cancelRenewal(userId);
    await sql("update profile set plan_renews_at = $1 where user_id = $2", [new Date(Date.now() - 1000).toISOString(), userId]);
    await payments.refreshPlan(userId);
    const row = await sql<{ plan: string; plan_status: string }>("select plan, plan_status from profile where user_id = $1", [userId]);
    expect(row[0].plan).toBe("free");
    expect(row[0].plan_status).toBe("canceled");
  });

  it("confirms a test checkout without claiming money moved", async () => {
    const started = await payments.startCheckout({
      userId,
      email: "pay@example.test",
      plan: "team",
      currency: "KES",
      amount: 3600,
      method: "card",
      origin: "https://daycast.example",
    });
    expect(started.mode).toBe("test");
    const confirmed = await payments.confirmTestCheckout(userId, started.reference);
    expect(confirmed.movedMoney).toBe(false);
    expect(confirmed.message).toMatch(/TEST MODE/);
    const again = await payments.confirmTestCheckout(userId, started.reference);
    expect(again.status).toBe("test_paid");
  });
});
